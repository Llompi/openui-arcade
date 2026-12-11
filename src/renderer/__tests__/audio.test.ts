import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ArcadeAudio, arcadeAudio } from '../audio.ts';

type MockParam = {
  setValueAtTime: ReturnType<typeof vi.fn>;
  linearRampToValueAtTime: ReturnType<typeof vi.fn>;
  exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
};

type MockNode = {
  connect: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
};

interface MockOscillator extends MockNode {
  type: string;
  frequency: MockParam;
}

interface MockGain extends MockNode {
  gain: MockParam;
}

interface MockFilter extends MockNode {
  type: string;
  frequency: MockParam;
}

interface MockBufferSource extends MockNode {
  buffer: unknown;
}

interface MockAudioContext {
  currentTime: number;
  sampleRate: number;
  state: string;
  destination: Record<string, never>;
  createOscillator: () => MockOscillator;
  createGain: () => MockGain;
  createBiquadFilter: () => MockFilter;
  createBufferSource: () => MockBufferSource;
  createBuffer: (channels: number, length: number, sampleRate: number) => {
    getChannelData: (channel: number) => Float32Array;
  };
  resume: ReturnType<typeof vi.fn>;
  suspend: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
}

function makeParam(): MockParam {
  return {
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  };
}

function makeMockContext(): MockAudioContext {
  const oscillators: MockOscillator[] = [];
  const gains: MockGain[] = [];
  const filters: MockFilter[] = [];
  const sources: MockBufferSource[] = [];

  const ctx: MockAudioContext & {
    __oscillators: MockOscillator[];
    __gains: MockGain[];
    __filters: MockFilter[];
    __sources: MockBufferSource[];
  } = {
    currentTime: 0,
    sampleRate: 44100,
    state: 'running',
    destination: {},
    createOscillator() {
      const osc: MockOscillator = {
        type: 'sine',
        frequency: makeParam(),
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      oscillators.push(osc);
      return osc;
    },
    createGain() {
      const gain: MockGain = {
        gain: makeParam(),
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      gains.push(gain);
      return gain;
    },
    createBiquadFilter() {
      const filter: MockFilter = {
        type: 'lowpass',
        frequency: makeParam(),
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      filters.push(filter);
      return filter;
    },
    createBufferSource() {
      const source: MockBufferSource = {
        buffer: null,
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      sources.push(source);
      return source;
    },
    createBuffer(_channels: number, length: number) {
      return {
        getChannelData: () => new Float32Array(length),
      };
    },
    resume: vi.fn().mockResolvedValue(undefined),
    suspend: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
    __oscillators: oscillators,
    __gains: gains,
    __filters: filters,
    __sources: sources,
  };

  return ctx;
}

const globalScope = globalThis as unknown as Record<string, unknown>;

describe('ArcadeAudio', () => {
  const savedAudioContext = globalScope.AudioContext;
  const savedWebkitAudioContext = globalScope.webkitAudioContext;

  beforeEach(() => {
    delete globalScope.AudioContext;
    delete globalScope.webkitAudioContext;
  });

  afterEach(() => {
    if (savedAudioContext === undefined) {
      delete globalScope.AudioContext;
    } else {
      globalScope.AudioContext = savedAudioContext;
    }
    if (savedWebkitAudioContext === undefined) {
      delete globalScope.webkitAudioContext;
    } else {
      globalScope.webkitAudioContext = savedWebkitAudioContext;
    }
    vi.restoreAllMocks();
  });

  it('exports a default singleton instance', () => {
    expect(arcadeAudio).toBeInstanceOf(ArcadeAudio);
  });

  it('toggles mute state', () => {
    const audio = new ArcadeAudio();
    expect(audio.isMuted()).toBe(false);
    audio.setMuted(true);
    expect(audio.isMuted()).toBe(true);
    audio.setMuted(false);
    expect(audio.isMuted()).toBe(false);
  });

  it('defaults to unmuted on fresh instances', () => {
    expect(new ArcadeAudio().isMuted()).toBe(false);
  });

  describe('without AudioContext (Node / SSR)', () => {
    it('does not throw for any play method', () => {
      const audio = new ArcadeAudio();
      expect(() => {
        audio.playTokenBlip();
        audio.playTokenBlip(3);
        audio.playHover();
        audio.playClick();
        audio.playConfirm();
        audio.playHit();
        audio.playCoin();
        audio.playFanfare();
      }).not.toThrow();
    });

    it('does not create an AudioContext when unavailable', () => {
      const audio = new ArcadeAudio();
      audio.playClick();
      expect((audio as unknown as { context: unknown }).context).toBeNull();
    });

    it('does not throw when muted', () => {
      const audio = new ArcadeAudio();
      audio.setMuted(true);
      expect(() => audio.playFanfare()).not.toThrow();
    });
  });

  describe('with a mocked AudioContext', () => {
    let ctx: MockAudioContext & {
      __oscillators: MockOscillator[];
      __gains: MockGain[];
      __filters: MockFilter[];
      __sources: MockBufferSource[];
    };

    beforeEach(() => {
      ctx = makeMockContext() as typeof ctx;
      globalScope.AudioContext = function MockAudioContextCtor(this: unknown) {
        return ctx;
      } as unknown as typeof AudioContext;
    });

    it('creates oscillators and gain nodes and starts/stops them', () => {
      const audio = new ArcadeAudio();
      audio.playCoin();

      expect(ctx.__oscillators.length).toBe(2);
      expect(ctx.__gains.length).toBe(2);

      for (const osc of ctx.__oscillators) {
        expect(osc.connect).toHaveBeenCalled();
        expect(osc.start).toHaveBeenCalled();
        expect(osc.stop).toHaveBeenCalled();
        expect(osc.frequency.setValueAtTime).toHaveBeenCalled();
      }

      for (const gain of ctx.__gains) {
        expect(gain.connect).toHaveBeenCalledWith(ctx.destination);
        expect(gain.gain.exponentialRampToValueAtTime).toHaveBeenCalled();
      }
    });

    it('plays the two-note coin at distinct frequencies (B5 -> E6)', () => {
      const audio = new ArcadeAudio();
      audio.playCoin();
      const frequencies = ctx.__oscillators.map(
        (osc) => osc.frequency.setValueAtTime.mock.calls[0][0] as number,
      );
      expect(frequencies[0]).toBeCloseTo(987.77, 1);
      expect(frequencies[1]).toBeCloseTo(1318.51, 1);
    });

    it('creates a noise buffer source for the hit effect', () => {
      const audio = new ArcadeAudio();
      audio.playHit();
      expect(ctx.__oscillators.length).toBe(1);
      expect(ctx.__sources.length).toBe(1);
      expect(ctx.__filters.length).toBe(1);
      expect(ctx.__sources[0].start).toHaveBeenCalled();
      expect(ctx.__sources[0].stop).toHaveBeenCalled();
    });

    it('plays a four-note fanfare arpeggio', () => {
      const audio = new ArcadeAudio();
      audio.playFanfare();
      expect(ctx.__oscillators.length).toBe(4);
    });

    it('resumes a suspended context before playing', () => {
      ctx.state = 'suspended';
      const audio = new ArcadeAudio();
      audio.playHover();
      expect(ctx.resume).toHaveBeenCalled();
    });

    it('suppresses audio creation while muted', () => {
      const audio = new ArcadeAudio();
      audio.setMuted(true);

      audio.playTokenBlip();
      audio.playHover();
      audio.playClick();
      audio.playConfirm();
      audio.playHit();
      audio.playCoin();
      audio.playFanfare();

      expect(ctx.__oscillators.length).toBe(0);
      expect(ctx.__sources.length).toBe(0);
      expect((audio as unknown as { context: unknown }).context).toBeNull();
    });

    it('resumes producing audio after unmuting', () => {
      const audio = new ArcadeAudio();
      audio.setMuted(true);
      audio.playClick();
      expect(ctx.__oscillators.length).toBe(0);

      audio.setMuted(false);
      audio.playClick();
      expect(ctx.__oscillators.length).toBeGreaterThan(0);
    });

    it('throttles token blips to at least 35ms apart', () => {
      const audio = new ArcadeAudio();
      const nowSpy = vi.spyOn(Date, 'now');

      nowSpy.mockReturnValue(1000);
      audio.playTokenBlip();
      expect(ctx.__oscillators.length).toBe(1);

      nowSpy.mockReturnValue(1010);
      audio.playTokenBlip();
      expect(ctx.__oscillators.length).toBe(1);

      nowSpy.mockReturnValue(1040);
      audio.playTokenBlip();
      expect(ctx.__oscillators.length).toBe(2);
    });

    it('disposes the AudioContext without throwing', () => {
      const audio = new ArcadeAudio();
      audio.playClick();
      expect((audio as unknown as { context: unknown }).context).not.toBeNull();
      expect(() => audio.dispose()).not.toThrow();
      expect(ctx.close).toHaveBeenCalled();
      expect((audio as unknown as { context: unknown }).context).toBeNull();
    });
  });

  it('falls back to webkitAudioContext when AudioContext is absent', () => {
    const ctx = makeMockContext() as MockAudioContext & {
      __oscillators: MockOscillator[];
    };
    globalScope.webkitAudioContext = function MockWebkitCtor(this: unknown) {
      return ctx;
    } as unknown as typeof AudioContext;

    const audio = new ArcadeAudio();
    audio.playConfirm();
    expect(ctx.__oscillators.length).toBe(2);
  });
});
