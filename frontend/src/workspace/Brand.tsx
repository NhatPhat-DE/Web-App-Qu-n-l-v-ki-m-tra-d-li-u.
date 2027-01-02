import { useId } from 'react'

export function BrandMark({ className = '', width, height }: { className?: string; width?: number; height?: number }) {
  const gradient = useId()
  return <svg width={width} height={height} className={className} viewBox="0 0 40 44" fill="none" aria-hidden="true">
    <defs><linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1"><stop className="dg-logo-start" stopColor="currentColor"/><stop className="dg-logo-end" offset="1" stopColor="currentColor"/></linearGradient></defs>
    <path d="M20 2 36 8v13c0 10-7 16-16 21C11 37 4 31 4 21V8L20 2Z" fill={`url(#${gradient})`} />
    <path d="M13 15h5v15h-5V15Zm9-5h5v20h-5V10Z" fill="white" />
    <path d="m12 32 7 4 10-7" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
}
export default function Brand() {
  return <span className="dg-brand"><BrandMark /><span className="dg-wordmark">DataGuard <small>SME</small></span></span>
}
