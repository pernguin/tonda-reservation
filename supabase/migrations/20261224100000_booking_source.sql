-- Package 14: record where a booking came from (?src= on the booking link).
-- Idempotent. Apply with `supabase db push` (owner runs it), BEFORE the app that sends p_source goes live.

alter table public.reservations add column if not exists source text;

alter table public.reservations drop constraint if exists reservations_source_known;
alter table public.reservations add constraint reservations_source_known
  check (source is null or source in ('google', 'google_ads', 'instagram', 'whatsapp', 'website', 'direct', 'other'));

-- A call without p_source must match exactly one function, so the eight-parameter version goes.
drop function if exists public.create_reservation_atomic(date, time without time zone, text, integer, uuid, text, integer, boolean);

CREATE OR REPLACE FUNCTION public.create_reservation_atomic(p_reservation_date date, p_reservation_time time without time zone, p_day_type text, p_guest_count integer, p_customer_id uuid, p_notes text, p_baby_chairs integer, p_pets boolean, p_source text DEFAULT NULL::text)
 RETURNS reservations
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  declare
  v_blocked record;
  v_day_name text;
  v_hours record;
  v_slot_rule record;
  v_duration_minutes integer;
  v_valid_time boolean;
  v_blackout record;
  v_booking_start_mins integer;
  v_booking_end_mins integer;
  v_window_start_mins integer;
  v_window_end_mins integer;
  v_total_small_capacity integer;
  v_booked_small_seats integer;
  v_big_table_booked boolean;
  v_table_type text;
  v_tables_count integer;
  v_auto_confirm boolean;
  v_status text;
  v_reservation public.reservations;
  v_table_ids uuid[];
  v_flagged boolean;
  v_day_type text;
  v_today date;
  v_now_mins integer;
  v_source text;
  begin
if p_guest_count is null or p_guest_count < 1 then
raise exception 'invalid_guest_count: Guest count must be at least 1.';
end if;
if p_guest_count > 10 then
raise exception 'party_too_large: Sorry, we can only take online bookings for up to 10 guests. Please contact us directly.';
end if;
v_today := (now() at time zone 'Asia/Kuala_Lumpur')::date;
if p_reservation_date < v_today then
raise exception 'past_date: Sorry, that date has already passed.';
end if;
if p_reservation_date = v_today then
v_now_mins := extract(hour from (now() at time zone 'Asia/Kuala_Lumpur'))::int * 60
+ extract(minute from (now() at time zone 'Asia/Kuala_Lumpur'))::int;
-- 30 = LEAD_TIME_MINUTES in src/lib/slotCutoff.js
if extract(hour from p_reservation_time)::int * 60 + extract(minute from p_reservation_time)::int < v_now_mins + 30 then
raise exception 'time_passed: Sorry, that time has already passed. Please choose a later time.';
end if;
end if;
select * into v_blocked from blocked_dates where blocked_date = p_reservation_date;
if v_blocked.is_closed then
raise exception 'date_closed: Sorry, reservations are not available on this date.';
end if;
if v_blocked.max_pax is not null and p_guest_count > v_blocked.max_pax then
raise exception 'max_pax_exceeded: Sorry, we can only accommodate up to % guests on this date.', v_blocked.max_pax;
end if;
v_day_name := case extract(dow from p_reservation_date)::int
when 0 then 'Sunday' when 1 then 'Monday' when 2 then 'Tuesday'
when 3 then 'Wednesday' when 4 then 'Thursday' when 5 then 'Friday'
else 'Saturday' end;
-- p_day_type is accepted for signature compatibility and ignored: the client must not choose it.
v_day_type := case when extract(dow from p_reservation_date)::int in (5, 6) then 'weekend' else 'weekday' end;
select * into v_hours from operating_hours where day_type = v_day_type;
if v_hours.closed_days is not null and v_hours.closed_days ? v_day_name then
raise exception 'date_closed: Sorry, we are closed on %.', v_day_name;
end if;
select * into v_slot_rule from slot_rules where day_type = v_day_type;
v_duration_minutes := coalesce(v_slot_rule.hold_duration_minutes, 120);
if v_slot_rule.rule_type = 'session' then
v_valid_time := exists (
select 1 from jsonb_array_elements(coalesce(v_slot_rule.sessions, '[]'::jsonb)) s
where (s->>'start')::time = p_reservation_time
);
if not v_valid_time then
raise exception 'invalid_time_slot: Please select a valid time slot.';
end if;
else
v_valid_time := exists (
select 1 from jsonb_array_elements(coalesce(v_hours.sessions, '[]'::jsonb)) s
where p_reservation_time >= (s->>'start')::time
and p_reservation_time <= coalesce((s->>'last_booking')::time, (s->>'end')::time)
);
if v_hours.sessions is not null and not v_valid_time then
raise exception 'invalid_time_slot: Sorry, that time is outside our booking hours.';
end if;
end if;
v_booking_start_mins := extract(hour from p_reservation_time)::int * 60 + extract(minute from p_reservation_time)::int;
v_booking_end_mins := v_booking_start_mins + v_duration_minutes;
for v_blackout in select * from blackout_dates where block_date = p_reservation_date loop
if v_blackout.start_time is null and v_blackout.end_time is null then
raise exception 'blacked_out: Sorry, reservations are not available at this time.';
end if;
v_window_start_mins := extract(hour from coalesce(v_blackout.start_time, '00:00'::time))::int * 60
+ extract(minute from coalesce(v_blackout.start_time, '00:00'::time))::int;
v_window_end_mins := extract(hour from coalesce(v_blackout.end_time, '23:59'::time))::int * 60
+ extract(minute from coalesce(v_blackout.end_time, '23:59'::time))::int;
if v_booking_start_mins < v_window_end_mins and v_booking_end_mins > v_window_start_mins then
raise exception 'blacked_out: Sorry, reservations are not available at this time.';
end if;
end loop;
perform pg_advisory_xact_lock(hashtext(p_reservation_date::text));
select coalesce(sum(capacity), 0) into v_total_small_capacity
from restaurant_tables
where is_bookable = true and table_number <> 'BT' and capacity >= 2;
select
coalesce(sum(case when r.table_type is distinct from 'big' then r.guest_count else 0 end), 0),
coalesce(bool_or(r.table_type = 'big'), false)
into v_booked_small_seats, v_big_table_booked
from reservations r
where r.reservation_date = p_reservation_date
and r.status in ('confirmed', 'pending', 'seated')
and (extract(hour from r.reservation_time)::int * 60 + extract(minute from r.reservation_time)::int) < v_booking_end_mins
and (extract(hour from r.reservation_time)::int * 60 + extract(minute from r.reservation_time)::int + v_duration_minutes) > v_booking_start_mins;
if p_guest_count between 6 and 8 and not v_big_table_booked then
v_table_type := 'big'; v_tables_count := 1; v_auto_confirm := true;
elsif p_guest_count > 8 and not v_big_table_booked then
v_table_type := 'big'; v_tables_count := 1; v_auto_confirm := false;
else
if p_guest_count <= 2 then
v_tables_count := 1;
elsif p_guest_count <= 10 then
v_tables_count := ceil((p_guest_count - 2) / 2.0);
else
raise exception 'party_too_large: Party size too large — please contact us directly.';
end if;
if p_guest_count > (v_total_small_capacity - v_booked_small_seats) then
raise exception 'capacity_unavailable: Sorry, we don''t have enough tables for this time slot. Please choose a different time.';
end if;
v_table_type := 'small';
v_auto_confirm := true;
end if;
v_status := case when v_auto_confirm then 'confirmed' else 'pending' end;
select a.table_ids, a.flagged into v_table_ids, v_flagged
from public.assign_tables(p_reservation_date, p_reservation_time, p_guest_count, v_duration_minutes, null::uuid) a;
-- A bad tag must never stop a booking: blank is saved as empty, unknown as 'other'.
v_source := nullif(lower(btrim(p_source, E' \t\r\n')), '');
if v_source not in ('google', 'google_ads', 'instagram', 'whatsapp', 'website', 'direct', 'other') then
v_source := 'other';
end if;
insert into reservations (
customer_id, reservation_date, reservation_time, guest_count,
notes, baby_chairs, pets, status, table_type, tables_count,
table_ids, needs_manual_assignment, source
) values (
p_customer_id, p_reservation_date, p_reservation_time, p_guest_count,
p_notes, p_baby_chairs, p_pets, v_status, v_table_type, v_tables_count,
case when v_table_ids is null then null else to_jsonb(v_table_ids) end, coalesce(v_flagged, false), v_source
) returning * into v_reservation;
if v_table_ids is not null then
  update restaurant_tables
     set locked_until = ((p_reservation_date + p_reservation_time) at time zone 'Asia/Kuala_Lumpur')
                        + make_interval(mins => v_duration_minutes),
         locked_by_reservation = v_reservation.id
   where id = any(v_table_ids);
end if;
return v_reservation;
end;
$function$
;

-- Dropping the old version dropped its grants.
revoke all on function public.create_reservation_atomic(date, time without time zone, text, integer, uuid, text, integer, boolean, text) from public;
grant execute on function public.create_reservation_atomic(date, time without time zone, text, integer, uuid, text, integer, boolean, text) to anon, authenticated, service_role;

-- Bookings per source, by the Malaysian day the booking was made (both dates included).
-- security invoker: row level security on reservations still applies to the caller.
create or replace function public.booking_source_stats(p_from date, p_to date)
 returns table (source text, bookings integer, guests integer, completed integer, no_show integer, cancelled integer)
 language sql
 stable
 security invoker
 set search_path to 'public'
as $function$
  select r.source,
         count(*)::integer,
         coalesce(sum(r.guest_count), 0)::integer,
         count(*) filter (where r.status = 'completed')::integer,
         count(*) filter (where r.status = 'no_show')::integer,
         count(*) filter (where r.status = 'cancelled')::integer
    from public.reservations r
   where r.created_at >= (p_from::timestamp at time zone 'Asia/Kuala_Lumpur')
     and r.created_at < ((p_to + 1)::timestamp at time zone 'Asia/Kuala_Lumpur')
   group by r.source
$function$;

revoke all on function public.booking_source_stats(date, date) from public, anon;
grant execute on function public.booking_source_stats(date, date) to authenticated;

notify pgrst, 'reload schema';
