import type { CSSProperties } from 'react';
import { cx } from '../lib/cx';

interface AvatarProps {
  name: string;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  /** Avatars are decorative when a visible name sits beside them. */
  decorative?: boolean;
}

const SIZES = {
  sm: 'h-8 w-8 text-sm',
  md: 'h-11 w-11 text-base',
  lg: 'h-14 w-14 text-lg',
};

const PIXEL_BOX: Record<NonNullable<AvatarProps['size']>, CSSProperties> = {
  sm: { width: 32, height: 32, minWidth: 32, minHeight: 32, maxWidth: 32, maxHeight: 32 },
  md: { width: 44, height: 44, minWidth: 44, minHeight: 44, maxWidth: 44, maxHeight: 44 },
  lg: { width: 56, height: 56, minWidth: 56, minHeight: 56, maxWidth: 56, maxHeight: 56 },
};

export function monogram(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase() || '?';
}

export function Avatar({ name, src, size = 'md', className, decorative = true }: AvatarProps) {
  const classes = cx(
    'inline-flex shrink-0 aspect-square items-center justify-center overflow-hidden rounded-full bg-accent-soft font-semibold text-accent',
    SIZES[size],
    className,
  );
  const boxStyle = PIXEL_BOX[size];
  if (src) {
    return (
      <img
        src={src}
        alt={decorative ? '' : name}
        style={boxStyle}
        className={cx(classes, 'object-cover object-center')}
      />
    );
  }
  return (
    <span
      style={boxStyle}
      className={classes}
      aria-hidden={decorative || undefined}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : name}
    >
      {monogram(name)}
    </span>
  );
}