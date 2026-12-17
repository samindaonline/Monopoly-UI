import type { NotificationCategory } from '../types/monopoly';

const SOUND_PREF_KEY = 'monovault_sound_enabled_v1';

let audioCtx: AudioContext | null = null;
let unlockBound = false;
let soundEnabledCache: boolean | null = null;
let lastToneTimestamp = 0;

function readInitialSoundPref(): boolean {
  if (soundEnabledCache !== null) return soundEnabledCache;
  try {
    const raw = window.localStorage.getItem(SOUND_PREF_KEY);
    soundEnabledCache = raw === null ? true : raw === '1';
  } catch {
    soundEnabledCache = true;
  }
  return soundEnabledCache;
}

export function isSoundEnabled(): boolean {
  return readInitialSoundPref();
}

export function setSoundEnabledPref(enabled: boolean): void {
  soundEnabledCache = enabled;
  try {
    window.localStorage.setItem(SOUND_PREF_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage quota / privacy errors
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {
      // Autoplay lock until next user gesture
    });
  }
  return audioCtx;
}

export function initSoundUnlock(): void {
  if (typeof window === 'undefined' || unlockBound) return;
  unlockBound = true;
  const unlock = () => {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
}

interface ToneNote {
  freq: number;
  startOffset: number;
  duration: number;
  type?: OscillatorType;
  gain?: number;
}

function playSequence(notes: ToneNote[], minGapMs = 90): void {
  if (!readInitialSoundPref()) return;
  const nowMs = Date.now();
  if (nowMs - lastToneTimestamp < minGapMs) return;
  lastToneTimestamp = nowMs;

  const ctx = getAudioContext();
  if (!ctx || ctx.state === 'suspended') return;

  const baseTime = ctx.currentTime + 0.01;
  for (const n of notes) {
    try {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      osc.type = n.type || 'sine';
      osc.frequency.setValueAtTime(n.freq, baseTime + n.startOffset);

      const peak = n.gain ?? 0.11;
      const start = baseTime + n.startOffset;
      const end = start + n.duration;

      gainNode.gain.setValueAtTime(0.0001, start);
      gainNode.gain.exponentialRampToValueAtTime(peak, start + 0.014);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, end);

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);
      osc.start(start);
      osc.stop(end + 0.02);
    } catch {
      // Ignore audio scheduling errors
    }
  }
}

export function playMoneyReceived(): void {
  playSequence([
    { freq: 1046.5, startOffset: 0, duration: 0.12, type: 'triangle', gain: 0.1 },
    { freq: 1318.51, startOffset: 0.075, duration: 0.14, type: 'triangle', gain: 0.11 },
    { freq: 1567.98, startOffset: 0.15, duration: 0.24, type: 'sine', gain: 0.12 },
  ]);
}

export function playMoneySent(): void {
  playSequence([
    { freq: 783.99, startOffset: 0, duration: 0.1, type: 'sine', gain: 0.09 },
    { freq: 587.33, startOffset: 0.07, duration: 0.16, type: 'triangle', gain: 0.09 },
  ]);
}

export function playPassGo(): void {
  playSequence([
    { freq: 523.25, startOffset: 0, duration: 0.1, type: 'triangle', gain: 0.1 },
    { freq: 659.25, startOffset: 0.07, duration: 0.1, type: 'triangle', gain: 0.1 },
    { freq: 783.99, startOffset: 0.14, duration: 0.11, type: 'triangle', gain: 0.11 },
    { freq: 1046.5, startOffset: 0.21, duration: 0.26, type: 'sine', gain: 0.13 },
  ]);
}

export function playClauseMarked(): void {
  playSequence([
    { freq: 880, startOffset: 0, duration: 0.09, type: 'sine', gain: 0.09 },
    { freq: 1318.51, startOffset: 0.07, duration: 0.18, type: 'triangle', gain: 0.1 },
  ]);
}

export function playErrorTone(): void {
  playSequence([
    { freq: 220, startOffset: 0, duration: 0.12, type: 'triangle', gain: 0.1 },
    { freq: 174.61, startOffset: 0.1, duration: 0.18, type: 'triangle', gain: 0.1 },
  ]);
}

export function playNotificationTone(category: NotificationCategory): void {
  switch (category) {
    case 'bank_payout':
      playSequence(
        [
          { freq: 659.25, startOffset: 0, duration: 0.11, type: 'triangle', gain: 0.1 },
          { freq: 880, startOffset: 0.075, duration: 0.12, type: 'triangle', gain: 0.1 },
          { freq: 1174.66, startOffset: 0.15, duration: 0.22, type: 'sine', gain: 0.11 },
        ],
        180
      );
      break;
    case 'bank_collect':
      playSequence(
        [
          { freq: 440, startOffset: 0, duration: 0.1, type: 'sine', gain: 0.08 },
          { freq: 349.23, startOffset: 0.08, duration: 0.16, type: 'triangle', gain: 0.08 },
        ],
        180
      );
      break;
    case 'loan':
      playSequence(
        [
          { freq: 587.33, startOffset: 0, duration: 0.1, type: 'triangle', gain: 0.09 },
          { freq: 880, startOffset: 0.08, duration: 0.19, type: 'sine', gain: 0.1 },
        ],
        180
      );
      break;
    case 'agreement':
      playSequence(
        [
          { freq: 587.33, startOffset: 0, duration: 0.12, type: 'sine', gain: 0.08 },
          { freq: 739.99, startOffset: 0.06, duration: 0.14, type: 'sine', gain: 0.08 },
          { freq: 880, startOffset: 0.12, duration: 0.22, type: 'triangle', gain: 0.1 },
        ],
        180
      );
      break;
    case 'transfer':
      playSequence(
        [
          { freq: 783.99, startOffset: 0, duration: 0.1, type: 'sine', gain: 0.09 },
          { freq: 987.77, startOffset: 0.075, duration: 0.18, type: 'sine', gain: 0.1 },
        ],
        180
      );
      break;
    case 'room':
    default:
      playSequence(
        [
          { freq: 523.25, startOffset: 0, duration: 0.1, type: 'sine', gain: 0.07 },
          { freq: 659.25, startOffset: 0.07, duration: 0.15, type: 'sine', gain: 0.08 },
        ],
        180
      );
      break;
  }
}

export function playSoundToggleConfirm(): void {
  playSequence(
    [
      { freq: 783.99, startOffset: 0, duration: 0.08, type: 'sine', gain: 0.08 },
      { freq: 1046.5, startOffset: 0.06, duration: 0.14, type: 'sine', gain: 0.09 },
    ],
    20
  );
}

export function playDiceRoll(): void {
  playSequence(
    [
      { freq: 340, startOffset: 0, duration: 0.05, type: 'triangle', gain: 0.08 },
      { freq: 470, startOffset: 0.06, duration: 0.05, type: 'triangle', gain: 0.08 },
      { freq: 390, startOffset: 0.12, duration: 0.06, type: 'triangle', gain: 0.09 },
      { freq: 620, startOffset: 0.19, duration: 0.08, type: 'sine', gain: 0.1 },
    ],
    150
  );
}

export function playBoardStep(): void {
  playSequence(
    [{ freq: 660, startOffset: 0, duration: 0.045, type: 'sine', gain: 0.04 }],
    55
  );
}

export function playCardDraw(): void {
  playSequence(
    [
      { freq: 523.25, startOffset: 0, duration: 0.09, type: 'triangle', gain: 0.08 },
      { freq: 783.99, startOffset: 0.07, duration: 0.15, type: 'sine', gain: 0.1 },
    ],
    140
  );
}

export function playAuctionStart(): void {
  playSequence(
    [
      { freq: 440, startOffset: 0, duration: 0.08, type: 'triangle', gain: 0.09 },
      { freq: 554.37, startOffset: 0.07, duration: 0.09, type: 'triangle', gain: 0.09 },
      { freq: 659.25, startOffset: 0.14, duration: 0.16, type: 'sine', gain: 0.1 },
    ],
    140
  );
}

export function playAuctionBid(): void {
  playSequence(
    [
      { freq: 880, startOffset: 0, duration: 0.06, type: 'triangle', gain: 0.08 },
      { freq: 1174.66, startOffset: 0.05, duration: 0.1, type: 'sine', gain: 0.09 },
    ],
    90
  );
}

export function playAuctionWon(): void {
  playSequence(
    [
      { freq: 523.25, startOffset: 0, duration: 0.09, type: 'triangle', gain: 0.1 },
      { freq: 659.25, startOffset: 0.08, duration: 0.09, type: 'triangle', gain: 0.1 },
      { freq: 783.99, startOffset: 0.16, duration: 0.1, type: 'triangle', gain: 0.11 },
      { freq: 1046.5, startOffset: 0.24, duration: 0.25, type: 'sine', gain: 0.12 },
    ],
    160
  );
}

