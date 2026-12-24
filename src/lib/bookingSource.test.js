import { beforeEach, describe, expect, it, vi } from 'vitest'

let lib
beforeEach(async () => {
  vi.resetModules() // clears the in-memory fallback between tests
  lib = await import('./bookingSource')
})

function fakeWindow(href, { blocked = false, data = {} } = {}) {
  const win = {
    location: { href },
    history: { state: { idx: 1 }, replaceState: vi.fn((_state, _title, next) => {
      const target = new URL(next, win.location.href)
      if (target.origin !== new URL(href).origin) throw new Error('SecurityError')
      win.location.href = target.href
    }) },
  }
  const storage = { getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = v } }
  Object.defineProperty(win, 'sessionStorage', {
    get() { if (blocked) throw new Error('SecurityError'); return storage },
  })
  return win
}
const HOST = 'https://book.example.test'

describe('normaliseSource', () => {
  it('accepts every known source', () => {
    for (const { key } of lib.BOOKING_SOURCES) expect(lib.normaliseSource(key)).toBe(key)
  })
  it('ignores case and spaces', () => expect(lib.normaliseSource(' Google_Ads ')).toBe('google_ads'))
  it('turns unknown tags into other', () => expect(lib.normaliseSource('instagrm')).toBe('other'))
  it('treats blank as no tag', () => {
    for (const v of ['', '  ', null, undefined]) expect(lib.normaliseSource(v)).toBe(null)
  })
})

describe('sourceInfo', () => {
  it('returns the label', () => expect(lib.sourceInfo('google_ads').label).toBe('Google Ads'))
  it('is null when nothing was recorded', () => expect(lib.sourceInfo(null)).toBe(null))
})

describe('captureSource and currentSource', () => {
  it('is direct with no tag, and leaves the address alone', () => {
    const win = fakeWindow(`${HOST}/reservations?date=2030-01-07`)
    lib.captureSource(win)
    expect(lib.currentSource(win)).toBe('direct')
    expect(win.history.replaceState).not.toHaveBeenCalled()
  })
  it('remembers the tag and removes only src from the address', () => {
    const win = fakeWindow(`${HOST}/?a=1&src=instagram&b=2#top`)
    lib.captureSource(win)
    expect(lib.currentSource(win)).toBe('instagram')
    expect(win.history.replaceState).toHaveBeenCalledWith({ idx: 1 }, '', `${HOST}/?a=1&b=2#top`)
  })
  it('uses the last tag when an ad adds one to a tagged link', () => {
    const win = fakeWindow(`${HOST}/?src=google&src=google_ads`)
    lib.captureSource(win)
    expect(lib.currentSource(win)).toBe('google_ads')
    expect(win.location.href).toBe(`${HOST}/`)
  })
  it('handles a link typed with a double slash', () => {
    const win = fakeWindow(`${HOST}//reservations?src=google`)
    expect(() => lib.captureSource(win)).not.toThrow()
    expect(lib.currentSource(win)).toBe('google')
    expect(win.location.href).toBe(`${HOST}//reservations`)
  })
  it('survives a full page load to an untagged page in the same tab', async () => {
    const data = {}
    lib.captureSource(fakeWindow(`${HOST}/?src=google`, { data }))
    vi.resetModules()
    const reloaded = await import('./bookingSource')
    const next = fakeWindow(`${HOST}/reservations`, { data })
    reloaded.captureSource(next)
    expect(reloaded.currentSource(next)).toBe('google')
  })
  it('lets the latest tagged link win', () => {
    const data = {}
    lib.captureSource(fakeWindow(`${HOST}/?src=google`, { data }))
    const second = fakeWindow(`${HOST}/?src=whatsapp`, { data })
    lib.captureSource(second)
    expect(lib.currentSource(second)).toBe('whatsapp')
  })
  it('does not let a blank tag erase an earlier one', () => {
    const data = {}
    lib.captureSource(fakeWindow(`${HOST}/?src=google`, { data }))
    const second = fakeWindow(`${HOST}/?src=`, { data })
    lib.captureSource(second)
    expect(lib.currentSource(second)).toBe('google')
  })
  it('falls back to memory when storage is blocked', () => {
    const win = fakeWindow(`${HOST}/?src=google`, { blocked: true })
    expect(() => lib.captureSource(win)).not.toThrow()
    expect(lib.currentSource(win)).toBe('google')
  })
  it('is direct when storage is blocked and there is no tag', () => {
    expect(lib.currentSource(fakeWindow(`${HOST}/`, { blocked: true }))).toBe('direct')
  })
})
