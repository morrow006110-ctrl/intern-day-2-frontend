/**
 * 线性图标集合。
 *
 * 全部使用 currentColor 描边，尺寸由外部 CSS 控制，
 * 统一 24 视框、1.6 描边、圆角端点，与莫兰迪柔和的视觉保持一致。
 */

type IconProps = {
  className?: string
  size?: number
}

function base(size: number) {
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    focusable: 'false' as const,
  }
}

export function IconPlus({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

export function IconSparkle({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M12 3.5 13.7 9l5.5 1.7-5.5 1.7L12 18l-1.7-5.6L4.8 10.7 10.3 9 12 3.5Z" />
      <path d="M18.5 15.5 19.2 18l2.5.7-2.5.7-.7 2.5-.7-2.5-2.5-.7 2.5-.7.7-2.5Z" />
    </svg>
  )
}

export function IconToday({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3.5" />
      <path d="M8 3.5v3M16 3.5v3M3.5 10h17" />
      <circle cx="12" cy="14.5" r="1.6" />
    </svg>
  )
}

export function IconSliders({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M4 7h9M17 7h3M4 12h4M12 12h8M4 17h10M18 17h2" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="10" cy="12" r="2" />
      <circle cx="16" cy="17" r="2" />
    </svg>
  )
}

export function IconChart({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M4 20h16" />
      <rect x="5.5" y="11" width="3.4" height="6.4" rx="1.4" />
      <rect x="10.3" y="7" width="3.4" height="10.4" rx="1.4" />
      <rect x="15.1" y="13.5" width="3.4" height="3.9" rx="1.4" />
    </svg>
  )
}

export function IconChevronLeft({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M14.5 5.5 8 12l6.5 6.5" />
    </svg>
  )
}

export function IconChevronRight({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M9.5 5.5 16 12l-6.5 6.5" />
    </svg>
  )
}

export function IconReport({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M6.5 3.5h7.6l4.4 4.5v12.5h-12z" />
      <path d="M14 3.5V8h4.4" />
      <path d="M9 11.5h6M9 14.5h6M9 8.5h2.2" />
    </svg>
  )
}

export function IconWallet({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M4 8.5A3.5 3.5 0 0 1 7.5 5h9A3.5 3.5 0 0 1 20 8.5v7A3.5 3.5 0 0 1 16.5 19h-9A3.5 3.5 0 0 1 4 15.5v-7Z" />
      <path d="M4 9.5h16" />
      <circle cx="16" cy="13.8" r="1.3" />
    </svg>
  )
}

export function IconRobot({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <rect x="4" y="7.5" width="16" height="11" rx="3.5" />
      <path d="M12 4v3.5" />
      <circle cx="9.2" cy="12.6" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="14.8" cy="12.6" r="1.1" fill="currentColor" stroke="none" />
      <path d="M9.5 15.6h5" />
    </svg>
  )
}

export function IconLogout({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M14.5 5.5h2A2.5 2.5 0 0 1 19 8v8a2.5 2.5 0 0 1-2.5 2.5h-2" />
      <path d="M11 8.5 7.5 12l3.5 3.5M7.5 12H15" />
    </svg>
  )
}

export function IconLeaf({ size = 20, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M11.5 18.5c-3.6 0-6.5-2.6-6.5-6C5 8 8.4 4.5 13 4c3.6-.4 6 1.6 6 4.4 0 1.6-1 2.9-2.6 3.3-1.1.3-2-.4-2-1.4 0-.9.7-1.5 1.5-1.6" />
      <path d="M6.5 19c1.2-3.2 3.6-5.6 6.8-7" />
    </svg>
  )
}

export function IconDone({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <circle cx="12" cy="12" r="8.2" />
      <path d="M8.6 12.2l2.3 2.3 4.6-4.9" />
    </svg>
  )
}

export function IconClock({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <circle cx="12" cy="12" r="8.2" />
      <path d="M12 7.8V12l2.9 1.9" />
    </svg>
  )
}

export function IconPlan({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <rect x="4.5" y="4.5" width="15" height="15" rx="4" />
      <path d="M8.6 10h6.8M8.6 14h4.2" />
    </svg>
  )
}

export function IconSkip({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size)} className={className}>
      <circle cx="12" cy="12" r="8.2" />
      <path d="M9.2 9.2l5.6 5.6M14.8 9.2l-5.6 5.6" />
    </svg>
  )
}
