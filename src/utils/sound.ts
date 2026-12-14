import { useCallback, useEffect, useState } from 'react';

const SOUND_MUTED_STORAGE_KEY = 'geriyn-baatar-sound-muted';
const SOUND_CHANGE_EVENT = 'geriyn-baatar-sound-change';

export type CelebrationSoundKind = 'wish' | 'level_up' | 'record_break';

let memoryMutedFallback = false;

export function isSoundMuted(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) {
    return memoryMutedFallback;
  }
  try {
    return window.localStorage.getItem(SOUND_MUTED_STORAGE_KEY) === 'true';
  } catch {
    return memoryMutedFallback;
  }
}

export function setSoundMuted(muted: boolean): void {
  memoryMutedFallback = muted;
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(
      SOUND_MUTED_STORAGE_KEY,
      muted ? 'true' : 'false',
    );
    window.dispatchEvent(new CustomEvent(SOUND_CHANGE_EVENT, { detail: muted }));
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export function useSoundMute() {
  const [muted, setMutedState] = useState<boolean>(() => isSoundMuted());

  useEffect(() => {
    const sync = () => setMutedState(isSoundMuted());
    window.addEventListener(SOUND_CHANGE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(SOUND_CHANGE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const toggleMuted = useCallback(() => {
    const next = !isSoundMuted();
    setSoundMuted(next);
    setMutedState(next);
  }, []);

  const updateMuted = useCallback((next: boolean) => {
    setSoundMuted(next);
    setMutedState(next);
  }, []);

  return { muted, toggleMuted, setMuted: updateMuted };
}

/**
 * Гадны аудио файлгүйгээр Web Audio API ашиглан зөөлөн баярын ая тоглуулна.
 * Дуу унтраалттай үед эсвэл AudioContext дэмжээгүй орчинд чимээгүй алгасна.
 */
export function playCelebrationSound(kind: CelebrationSoundKind = 'wish'): void {
  if (typeof window === 'undefined' || isSoundMuted()) {
    return;
  }
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const notes =
      kind === 'record_break'
        ? [523.25, 659.25, 783.99, 1046.5]
        : kind === 'level_up'
          ? [440, 554.37, 659.25, 880]
          : [523.25, 659.25, 783.99];

    const startTime = ctx.currentTime + 0.02;
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, startTime + idx * 0.09);

      gain.gain.setValueAtTime(0.0001, startTime + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(
        0.09,
        startTime + idx * 0.09 + 0.02,
      );
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        startTime + idx * 0.09 + 0.28,
      );

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime + idx * 0.09);
      osc.stop(startTime + idx * 0.09 + 0.3);
    });

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Ignore autoplay policy restrictions safely
  }
}
