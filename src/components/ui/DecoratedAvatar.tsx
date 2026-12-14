import { useId } from 'react';
import type { ChildProfile } from '@/src/types/domain';

interface DecoratedAvatarProps {
  avatarEmoji: string;
  equippedItems?: ChildProfile['equippedAvatarItems'];
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<DecoratedAvatarProps['size']>, string> = {
  sm: 'h-11 w-11',
  md: 'h-16 w-16',
  lg: 'h-20 w-20',
  xl: 'h-28 w-28',
};

const EMOJI_SIZES: Record<NonNullable<DecoratedAvatarProps['size']>, string> = {
  sm: 'text-xl',
  md: 'text-3xl',
  lg: 'text-4xl',
  xl: 'text-5xl',
};

const HAT_SIZES: Record<NonNullable<DecoratedAvatarProps['size']>, string> = {
  sm: 'text-xs -top-1',
  md: 'text-base -top-1.5',
  lg: 'text-xl -top-2',
  xl: 'text-2xl -top-2.5',
};

const OUTFIT_SIZES: Record<NonNullable<DecoratedAvatarProps['size']>, string> = {
  sm: 'text-[10px] -bottom-0.5 -right-0.5 h-4 w-4',
  md: 'text-xs -bottom-1 -right-1 h-5 w-5',
  lg: 'text-sm -bottom-1 -right-1 h-6 w-6',
  xl: 'text-base -bottom-1 -right-1 h-8 w-8',
};

function getHatVisual(hatId?: string): string | null {
  if (hatId === 'avatar_hat_crown') return '👑';
  if (hatId === 'avatar_hat_explorer') return '👒';
  if (hatId === 'avatar_hat_star') return '🧢';
  return null;
}

function getOutfitVisual(outfitId?: string): { icon: string; bg: string } | null {
  if (outfitId === 'avatar_outfit_royal') {
    return { icon: '🏅', bg: 'bg-amber-400 text-slate-950' };
  }
  if (outfitId === 'avatar_outfit_scout') {
    return { icon: '🦺', bg: 'bg-orange-400 text-slate-950' };
  }
  if (outfitId === 'avatar_outfit_starter') {
    return { icon: '🦸', bg: 'bg-teal-600 text-white' };
  }
  return null;
}

/**
 * §8. Аватарын чимэглэл (inline SVG + emoji, гадны сангүй).
 */
export function DecoratedAvatar({
  avatarEmoji,
  equippedItems,
  size = 'md',
  className = '',
}: DecoratedAvatarProps) {
  const uid = useId().replace(/:/g, '');
  const bgId = equippedItems?.backgroundId;
  const frameId = equippedItems?.frameId;
  const hatVisual = getHatVisual(equippedItems?.hatId);
  const outfitVisual = getOutfitVisual(equippedItems?.outfitId);

  const bgGradientStops =
    bgId === 'avatar_bg_starlight'
      ? ['#1e1b4b', '#312e81']
      : bgId === 'avatar_bg_sunrise'
        ? ['#fef3c7', '#fed7aa']
        : bgId === 'avatar_bg_steppe'
          ? ['#e0f2fe', '#ccfbf1']
          : ['#fef3c7', '#fde68a'];

  const frameStroke =
    frameId === 'avatar_frame_gold'
      ? '#f59e0b'
      : frameId === 'avatar_frame_aurora'
        ? `url(#aurora_${uid})`
        : frameId === 'avatar_frame_teal'
          ? '#0d9488'
          : 'rgba(148, 163, 184, 0.35)';

  return (
    <div
      className={[
        'relative inline-flex shrink-0 items-center justify-center select-none',
        SIZE_CLASSES[size],
        className,
      ].join(' ')}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 100 100"
        className="h-full w-full rounded-2xl overflow-visible"
      >
        <defs>
          <linearGradient id={`bg_${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={bgGradientStops[0]} />
            <stop offset="100%" stopColor={bgGradientStops[1]} />
          </linearGradient>
          <linearGradient id={`aurora_${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0d9488" />
            <stop offset="50%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#ec4899" />
          </linearGradient>
        </defs>

        <rect
          x="4"
          y="4"
          width="92"
          height="92"
          rx="22"
          fill={`url(#bg_${uid})`}
          stroke={frameStroke}
          strokeWidth={frameId ? 6 : 2}
        />

        {bgId === 'avatar_bg_starlight' ? (
          <g fill="#fde68a" opacity="0.85">
            <circle cx="22" cy="24" r="2.2" />
            <circle cx="78" cy="22" r="2.5" />
            <circle cx="74" cy="76" r="1.8" />
            <circle cx="26" cy="74" r="1.5" />
          </g>
        ) : bgId === 'avatar_bg_sunrise' ? (
          <circle cx="76" cy="24" r="9" fill="#fbbf24" opacity="0.45" />
        ) : bgId === 'avatar_bg_steppe' ? (
          <path
            d="M12 78 L34 56 L52 72 L72 52 L88 78 Z"
            fill="#0d9488"
            opacity="0.16"
          />
        ) : null}

        {frameId === 'avatar_frame_gold' || frameId === 'avatar_frame_aurora' ? (
          <g fill="#f59e0b">
            <polygon points="16,10 18,15 23,15 19,18 20,23 16,20 12,23 13,18 9,15 14,15" />
            <polygon points="84,10 86,15 91,15 87,18 88,23 84,20 80,23 81,18 77,15 82,15" />
          </g>
        ) : null}
      </svg>

      <span
        className={[
          'absolute inset-0 flex items-center justify-center leading-none',
          EMOJI_SIZES[size],
        ].join(' ')}
      >
        {avatarEmoji}
      </span>

      {hatVisual ? (
        <span
          className={[
            'absolute left-1/2 -translate-x-1/2 leading-none drop-shadow-xs',
            HAT_SIZES[size],
          ].join(' ')}
        >
          {hatVisual}
        </span>
      ) : null}

      {outfitVisual ? (
        <span
          className={[
            'absolute flex items-center justify-center rounded-full shadow-xs border border-white dark:border-slate-900 leading-none',
            outfitVisual.bg,
            OUTFIT_SIZES[size],
          ].join(' ')}
        >
          {outfitVisual.icon}
        </span>
      ) : null}
    </div>
  );
}
