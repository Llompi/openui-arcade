/**
 * Pure Web Audio API 8-bit chiptune SFX synthesizer.
 *
 * Headless / SSR safe: if `window` or any AudioContext implementation is
 * unavailable, every method silently no-ops. The {@link AudioContext} is only
 * created lazily on the first sound that actually needs to play.
 */

type AudioContextConstructor = new () => AudioContext;

type PlayableOscillatorType = OscillatorType;

interface ToneSpec {
  type: PlayableOscillatorType;
  frequency: number;
  endFrequency?: number;
  startTime: number;
  duration: number;
  gain: number;
}

interface NoiseSpec {
  startTime: number;
  duration: number;
  gain: number;
  lowpass?: number;
}

const MIN_TOKEN_BLIP_INTERVAL_MS = 35;
const GAIN_EPSILON = 0.0001;

/** Musical note frequencies (Hz) used by the built-in SFX. */
const NOTE = {
  B5: 987.77,
  C6: 1046.5,
  E6: 1318.51,
  G6: 1567.98,
  C5: 523.25,
  E5: 659.25,
  G5: 783.99,
  C4: 261.63,
  E4: 329.63,
} as const;

function resolveAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof globalThis === 'undefined') return null;
  const scope = globalThis as typeof globalThis & {
    AudioContext?: AudioContextConstructor;
    webkitAudioContext?: AudioContextConstructor;
  };
  return scope.AudioContext ?? scope.webkitAudioContext ?? null;
}

function clampGain(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return GAIN_EPSILON;
  if (value >= 1) return 1;
  return value;
}

export class ArcadeAudio {
  private context: AudioContext | null = null;
  private muted = false;
  private lastTokenBlipAt = -Infinity;
  private lastError: string | null = null;

  /** Return the most recent Web Audio failure, if any, for diagnostics. */
  getLastError(): string | null {
    return this.lastError;
  }

  private recordError(stage: string, err: unknown): void {
    const detail = err instanceof Error ? err.message : String(err);
    this.lastError = `${stage}: ${detail}`;
    console.debug('[ArcadeAudio]', this.lastError);
  }

  /** Whether audio output is currently suppressed. */
  isMuted(): boolean {
    return this.muted;
  }

  /** Enable or disable all sound output. */
  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.suspendContext();
    }
  }

  /** Unlock / resume Web Audio inside a user touch or click gesture (required on iOS Safari). */
  unlock(): void {
    this.ensureContext();
  }

  /** Ultra-short quiet blip played while OpenUI tokens stream in. Throttled. */
  playTokenBlip(pitchIndex?: number): void {
    const now = Date.now();
    if (now - this.lastTokenBlipAt < MIN_TOKEN_BLIP_INTERVAL_MS) return;
    this.lastTokenBlipAt = now;

    const index = typeof pitchIndex === 'number' && Number.isFinite(pitchIndex) ? Math.abs(Math.trunc(pitchIndex)) : 0;
    const frequency = 520 + (index % 12) * 42;
    this.playTone({
      type: 'square',
      frequency,
      startTime: 0,
      duration: 0.028,
      gain: 0.045,
    });
  }

  /** Subtle high tick for hover / focus changes. */
  playHover(): void {
    this.playTone({
      type: 'triangle',
      frequency: 1760,
      endFrequency: 1980,
      startTime: 0,
      duration: 0.03,
      gain: 0.05,
    });
  }

  /** Punchy UI button click. */
  playClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.playTone({
      type: 'square',
      frequency: 880,
      endFrequency: 440,
      startTime: 0,
      duration: 0.055,
      gain: 0.12,
    });
    this.playNoise({ startTime: 0, duration: 0.03, gain: 0.06, lowpass: 4000 }, t);
  }

  /** Two-note ascending 8-bit confirm chime. */
  playConfirm(): void {
    this.playTone({ type: 'square', frequency: NOTE.E5, startTime: 0, duration: 0.07, gain: 0.11 });
    this.playTone({ type: 'square', frequency: NOTE.B5, startTime: 0.075, duration: 0.12, gain: 0.11 });
  }

  /** Descending noise / sawtooth retro hit for dragon combat. */
  playHit(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.playTone({
      type: 'sawtooth',
      frequency: 320,
      endFrequency: 70,
      startTime: 0,
      duration: 0.22,
      gain: 0.16,
    });
    this.playNoise({ startTime: 0, duration: 0.18, gain: 0.12, lowpass: 1600 }, t);
  }

  /** Classic two-tone coin pickup (B5 -> E6). */
  playCoin(): void {
    this.playTone({ type: 'square', frequency: NOTE.B5, startTime: 0, duration: 0.07, gain: 0.11 });
    this.playTone({ type: 'square', frequency: NOTE.E6, startTime: 0.07, duration: 0.22, gain: 0.11 });
  }

  /** Short 4-note victory arpeggio. */
  playFanfare(): void {
    const notes = [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6];
    notes.forEach((frequency, i) => {
      this.playTone({
        type: 'square',
        frequency,
        startTime: i * 0.1,
        duration: i === notes.length - 1 ? 0.28 : 0.09,
        gain: 0.1,
      });
    });
  }

  /** Release the underlying AudioContext. Safe to call repeatedly. */
  dispose(): void {
    const ctx = this.context;
    this.context = null;
    if (!ctx) return;
    try {
      void ctx.close();
    } catch (err) {
      this.recordError('dispose', err);
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (this.context) {
      this.resumeContext(this.context);
      return this.context;
    }
    const Ctor = resolveAudioContextConstructor();
    if (!Ctor) return null;
    try {
      this.context = new Ctor();
    } catch {
      this.context = null;
      return null;
    }
    this.resumeContext(this.context);
    return this.context;
  }

  private resumeContext(ctx: AudioContext): void {
    if (ctx.state !== 'running') {
      try {
        const resumeResult = ctx.resume();
        if (resumeResult && typeof resumeResult.catch === 'function') {
          resumeResult.catch((err) => this.recordError('resumeContextAsync', err));
        }
      } catch (err) {
        this.recordError('resumeContext', err);
      }
    }
  }

  private suspendContext(): void {
    const ctx = this.context;
    if (!ctx) return;
    try {
      if (ctx.state === 'running') {
        const suspendResult = ctx.suspend();
        if (suspendResult && typeof suspendResult.catch === 'function') {
          suspendResult.catch((err) => this.recordError('suspendContextAsync', err));
        }
      }
    } catch (err) {
      this.recordError('suspendContext', err);
    }
  }

  private playTone(spec: ToneSpec): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const start = ctx.currentTime + spec.startTime;
      const end = start + spec.duration;

      const oscillator = ctx.createOscillator();
      oscillator.type = spec.type;
      oscillator.frequency.setValueAtTime(spec.frequency, start);
      if (typeof spec.endFrequency === 'number') {
        oscillator.frequency.linearRampToValueAtTime(spec.endFrequency, end);
      }

      const gainNode = ctx.createGain();
      const peak = clampGain(spec.gain);
      gainNode.gain.setValueAtTime(GAIN_EPSILON, start);
      gainNode.gain.linearRampToValueAtTime(peak, start + 0.006);
      gainNode.gain.exponentialRampToValueAtTime(GAIN_EPSILON, end);

      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);

      oscillator.start(start);
      oscillator.stop(end + 0.02);
    } catch (err) {
      this.recordError('playTone', err);
    }
  }

  private playNoise(spec: NoiseSpec, baseTime: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const start = baseTime + spec.startTime;
      const end = start + spec.duration;
      const frameCount = Math.max(1, Math.floor(ctx.sampleRate * spec.duration));
      const buffer = ctx.createBuffer(1, frameCount, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < frameCount; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(spec.lowpass ?? 2200, start);

      const gainNode = ctx.createGain();
      const peak = clampGain(spec.gain);
      gainNode.gain.setValueAtTime(peak, start);
      gainNode.gain.exponentialRampToValueAtTime(GAIN_EPSILON, end);

      source.connect(filter);
      filter.connect(gainNode);
      gainNode.connect(ctx.destination);

      source.start(start);
      source.stop(end + 0.02);
    } catch (err) {
      this.recordError('playNoise', err);
    }
  }
}

export const arcadeAudio = new ArcadeAudio();

export default arcadeAudio;
