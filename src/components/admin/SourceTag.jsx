import { sourceInfo } from '../../lib/bookingSource'

export default function SourceTag({ source }) {
  const info = sourceInfo(source)
  if (!info) return null
  return (
    <span className={`text-xs px-2 py-0.5 rounded-full font-medium whitespace-nowrap border bg-white ${info.className}`}
      title="Where this booking came from">
      {info.label}
    </span>
  )
}
