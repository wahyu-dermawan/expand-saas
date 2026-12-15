import { parseIconValue } from '../lib/iconRegistry'

export interface EntityIconProps {
  value?: string | null
  color?: string
  size?: 'xs' | 'sm' | 'md' | 'lg'
  variant?: 'plain' | 'soft' | 'solid'
  className?: string
}

const SIZE_MAP = {
  xs: { box: 'h-6 w-6 rounded-lg', icon: 'h-3.5 w-3.5', mono: 'text-[10px]', emoji: 'text-xs' },
  sm: { box: 'h-8 w-8 rounded-xl', icon: 'h-4 w-4', mono: 'text-[11px]', emoji: 'text-sm' },
  md: { box: 'h-10 w-10 rounded-xl', icon: 'h-5 w-5', mono: 'text-xs', emoji: 'text-base' },
  lg: { box: 'h-12 w-12 rounded-2xl', icon: 'h-6 w-6', mono: 'text-sm', emoji: 'text-xl' },
} as const

export default function EntityIcon({
  value,
  color = 'var(--primary)',
  size = 'md',
  variant = 'soft',
  className = '',
}: EntityIconProps) {
  const parsed = parseIconValue(value)
  const dims = SIZE_MAP[size]

  if (variant === 'plain') {
    if (parsed.kind === 'vector') {
      const IconComp = parsed.Icon
      return (
        <IconComp
          className={`shrink-0 ${dims.icon} ${className}`}
          style={{ color }}
          strokeWidth={2}
          aria-hidden="true"
        />
      )
    }
    if (parsed.kind === 'mono') {
      return (
        <span
          className={`inline-flex shrink-0 items-center justify-center font-extrabold tracking-tight ${dims.mono} ${className}`}
          style={{ color }}
          aria-hidden="true"
        >
          {parsed.letters}
        </span>
      )
    }
    return (
      <span className={`inline-flex shrink-0 items-center justify-center leading-none ${dims.emoji} ${className}`} aria-hidden="true">
        {parsed.emoji}
      </span>
    )
  }

  const isSolid = variant === 'solid'
  const bgStyle = isSolid
    ? { backgroundColor: color, color: 'var(--primary-foreground)' }
    : {
        backgroundColor: color.startsWith('#') ? `${color}1A` : 'var(--primary-soft)',
        color,
      }

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center ${dims.box} ${className}`}
      style={bgStyle}
      aria-hidden="true"
    >
      {parsed.kind === 'vector' ? (
        <parsed.Icon className={dims.icon} strokeWidth={1.9} />
      ) : parsed.kind === 'mono' ? (
        <span className={`font-extrabold tracking-tight leading-none ${dims.mono}`}>
          {parsed.letters}
        </span>
      ) : (
        <span className={`leading-none ${dims.emoji}`}>{parsed.emoji}</span>
      )}
    </span>
  )
}
