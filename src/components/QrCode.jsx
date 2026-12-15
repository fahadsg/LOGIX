import { useMemo } from 'react'
import QRCode from 'qrcode'

// QR code drawn as one SVG path (crisp when printed).
export default function QrCode({ value, size = 128, label }) {
  const { n, d } = useMemo(() => {
    const m = QRCode.create(value, { errorCorrectionLevel: 'M' }).modules
    let path = ''
    for (let y = 0; y < m.size; y++)
      for (let x = 0; x < m.size; x++) if (m.data[y * m.size + x]) path += `M${x + 4} ${y + 4}h1v1h-1z`
    return { n: m.size + 8, d: path }
  }, [value])
  return (
    <svg role="img" aria-label={label} width={size} height={size} viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges" data-qr={value}>
      <rect width={n} height={n} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  )
}
