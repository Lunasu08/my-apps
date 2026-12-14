import { useEffect, useRef } from 'react';
import { Award, PartyPopper, TrendingUp, Volume2, VolumeX } from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import {
  playCelebrationSound,
  useSoundMute,
  type CelebrationSoundKind,
} from '@/src/utils/sound';
import { Button } from '@/src/components/ui/Button';

interface ConfettiCelebrationProps {
  open: boolean;
  kind?: CelebrationSoundKind;
  title?: string;
  subtitle?: string;
  wishTitle?: string;
  onClose: () => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  vr: number;
  life: number;
}

const CONFETTI_COLORS = [
  '#F59E0B',
  '#0D9488',
  '#EF4444',
  '#3B82F6',
  '#10B981',
  '#F97316',
];

export function ConfettiCelebration({
  open,
  kind = 'wish',
  title,
  subtitle,
  wishTitle,
  onClose,
}: ConfettiCelebrationProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { muted, toggleMuted } = useSoundMute();

  useEffect(() => {
    if (!open) return;
    playCelebrationSound(kind);
  }, [open, kind]);

  useEffect(() => {
    if (!open) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const particles: Particle[] = Array.from({ length: 90 }, () => ({
      x: canvas.width * (0.15 + Math.random() * 0.7),
      y: canvas.height * (0.2 + Math.random() * 0.25),
      vx: (Math.random() - 0.5) * 9,
      vy: -Math.random() * 9 - 3,
      size: 6 + Math.random() * 6,
      color:
        CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
      rotation: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.22,
      life: 1,
    }));

    let rafId = 0;
    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = false;
      for (const p of particles) {
        if (p.life <= 0 || p.y > canvas.height + 24) continue;
        alive = true;
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.28;
        p.vx *= 0.99;
        p.rotation += p.vr;
        p.life -= 0.008;

        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
        ctx.restore();
      }
      if (alive) {
        rafId = window.requestAnimationFrame(render);
      }
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [open]);

  if (!open) return null;

  const resolvedTitle =
    title ??
    (kind === 'level_up'
      ? mn.childUI.achievements.celebrationLevelUpTitle
      : kind === 'record_break'
        ? mn.childUI.achievements.celebrationRecordTitle
        : mn.childUI.wishes.celebrationTitle);

  const resolvedSubtitle = subtitle ?? (wishTitle ? `«${wishTitle}»` : '');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confetti-celebration-title"
    >
      <canvas
        ref={canvasRef}
        className="pointer-events-none fixed inset-0 z-0"
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-sm rounded-2xl border border-amber-300 dark:border-amber-600 bg-white dark:bg-slate-900 p-6 text-center shadow-2xl space-y-4">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300">
          {kind === 'level_up' ? (
            <Award className="h-7 w-7" aria-hidden="true" />
          ) : kind === 'record_break' ? (
            <TrendingUp className="h-7 w-7" aria-hidden="true" />
          ) : (
            <PartyPopper className="h-7 w-7" aria-hidden="true" />
          )}
        </div>
        <div className="space-y-1.5">
          <h3
            id="confetti-celebration-title"
            className="font-display text-xl font-extrabold text-slate-900 dark:text-slate-100"
          >
            {resolvedTitle}
          </h3>
          {resolvedSubtitle ? (
            <p className="text-sm font-semibold text-teal-700 dark:text-teal-300">
              {resolvedSubtitle}
            </p>
          ) : null}
        </div>
        <div className="space-y-2">
          <Button variant="warm" size="child" fullWidth onClick={onClose}>
            {mn.childUI.wishes.celebrationClose}
          </Button>
          <button
            type="button"
            onClick={toggleMuted}
            className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer"
          >
            {muted ? (
              <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{muted ? mn.sound.unmute : mn.sound.mute}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
