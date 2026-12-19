import { cn } from '@/lib/cn'

/** Brand mark: three stacked trace spans forming an abstract "A". */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('size-7', className)} aria-hidden>
      <defs>
        <linearGradient id="ats-logo" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#7c6dff" />
          <stop offset="55%" stopColor="#b052f5" />
          <stop offset="100%" stopColor="#f0569b" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="9" fill="url(#ats-logo)" />
      <rect
        x="1.5"
        y="1.5"
        width="29"
        height="29"
        rx="8.5"
        fill="none"
        stroke="white"
        strokeOpacity="0.25"
      />
      <rect x="7" y="8" width="11" height="3.2" rx="1.6" fill="white" />
      <rect x="11" y="14.4" width="14" height="3.2" rx="1.6" fill="white" fillOpacity="0.85" />
      <rect x="9" y="20.8" width="8" height="3.2" rx="1.6" fill="white" fillOpacity="0.7" />
      <circle cx="22" cy="22.4" r="1.9" fill="white" />
    </svg>
  )
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark />
      <span className="text-[14px] font-semibold tracking-tight text-fg">
        Agent Trace <span className="text-accent-gradient">Studio</span>
      </span>
    </span>
  )
}
