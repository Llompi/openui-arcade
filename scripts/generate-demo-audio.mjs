/**
 * Pure Node ESM chiptune + synchronized 8-bit UI SFX WAV synthesizer.
 * Zero external dependencies. Outputs 44.1 kHz 16-bit signed PCM stereo WAV.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SAMPLE_RATE = 44100;
const CHANNELS = 2;
const BIT_DEPTH = 16;
const BPM = 128;
const STEP_SEC = 60 / BPM / 4; // 16th note = 0.1171875 s

const VALID_SFX_KINDS = new Set(['click', 'confirm', 'slam', 'coin', 'alert', 'theme', 'boss']);

function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Smooth band-limited pulse waveform (avoids Nyquist aliasing on chip leads). */
function warmPulse(phase, duty = 0.25, harmonics = 9) {
  let sum = 0;
  for (let k = 1; k <= harmonics; k += 1) {
    const windowWeight = Math.cos(((k - 1) / (harmonics * 2)) * (Math.PI * 0.5));
    const coeff = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty) * windowWeight;
    sum += coeff * Math.sin(k * phase);
  }
  return sum * 1.35;
}

/** Warm triangle + subtle even harmonic bass wave. */
function warmBassWave(phase) {
  return 0.72 * Math.sin(phase) + 0.22 * Math.sin(2 * phase) + 0.08 * Math.sin(3 * phase);
}

/** Deterministic PRNG for reproducible percussion noise textures. */
function makeNoiseRng(seed = 0x51a9c0de) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return (state / 0xffffffff) * 2 - 1;
  };
}

/** Musical progression tables by 4-act arc. */
const CHORDS = {
  Dm: [50, 62, 65, 69],
  Bb: [46, 58, 62, 65],
  C: [48, 60, 64, 67],
  A7: [45, 57, 61, 67],
  Gm: [43, 55, 58, 62],
  F: [41, 53, 57, 60],
  C_E: [40, 55, 60, 64],
};

// 16-step melody patterns (MIDI note or null for rest)
const ACT1_MELODY = [74, null, 77, null, 81, null, 79, null, 77, null, 74, 72, 74, null, 69, null];
const ACT2_MELODY_A = [74, null, 77, 79, 81, null, 86, null, 84, 81, 79, null, 77, 74, 76, null];
const ACT2_MELODY_B = [77, null, 74, 72, 70, null, 74, null, 72, null, 76, 79, 77, null, 76, 73];
const ACT3_MELODY = [77, null, 81, null, 84, null, 81, 86, 84, null, 81, 79, 77, null, 79, null];
const ACT4_MELODY = [86, 81, 86, null, 89, 86, 84, 81, 82, 81, 79, 77, 81, null, 73, 76];

function pickSectionForProgress(barIdx, progress) {
  if (progress < 0.2) {
    const cycle = [CHORDS.Dm, CHORDS.Bb, CHORDS.C, CHORDS.A7];
    return {
      chord: cycle[barIdx % cycle.length],
      melody: barIdx === 0 ? null : ACT1_MELODY,
      drumsFull: barIdx >= 1,
      drive: 0.72,
    };
  }
  if (progress < 0.48) {
    const cycle = [CHORDS.Dm, CHORDS.Bb, CHORDS.C, CHORDS.A7, CHORDS.Gm, CHORDS.Dm, CHORDS.A7, CHORDS.Dm];
    const bar = barIdx % cycle.length;
    return {
      chord: cycle[bar],
      melody: bar % 2 === 0 ? ACT2_MELODY_A : ACT2_MELODY_B,
      drumsFull: true,
      drive: 0.92,
    };
  }
  if (progress < 0.72) {
    const cycle = [CHORDS.F, CHORDS.C_E, CHORDS.Dm, CHORDS.Bb, CHORDS.F, CHORDS.C, CHORDS.Bb, CHORDS.C];
    return {
      chord: cycle[barIdx % cycle.length],
      melody: ACT3_MELODY,
      drumsFull: true,
      drive: 0.96,
    };
  }
  const cycle = [CHORDS.Dm, CHORDS.Bb, CHORDS.Gm, CHORDS.A7];
  return {
    chord: cycle[barIdx % cycle.length],
    melody: ACT4_MELODY,
    drumsFull: true,
    drive: 1.05,
  };
}

/** Add an 8-bit chiptune SFX event directly into stereo mix buffers. */
function renderSfxCue(left, right, timeSec, kind) {
  const startSample = Math.max(0, Math.round(timeSec * SAMPLE_RATE));
  if (startSample >= left.length) return;

  const mixSample = (idx, lVal, rVal = lVal) => {
    if (idx < 0 || idx >= left.length) return;
    left[idx] += lVal;
    right[idx] += rVal;
  };

  const rand = makeNoiseRng((Math.round(timeSec * 1000) ^ kind.charCodeAt(0)) >>> 0);

  switch (kind) {
    case 'click': {
      const len = Math.round(0.065 * SAMPLE_RATE);
      let phase = 0;
      for (let i = 0; i < len; i += 1) {
        const u = i / len;
        const freq = u < 0.45 ? 880 : 1320;
        phase += (2 * Math.PI * freq) / SAMPLE_RATE;
        const env = (1 - u) * Math.min(1, i / 45);
        const s = warmPulse(phase, 0.25, 7) * env * 0.28;
        mixSample(startSample + i, s, s);
      }
      break;
    }

    case 'confirm': {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      const seg = Math.round(0.044 * SAMPLE_RATE);
      let phase = 0;
      for (let n = 0; n < notes.length; n += 1) {
        for (let i = 0; i < seg; i += 1) {
          const u = i / seg;
          phase += (2 * Math.PI * notes[n]) / SAMPLE_RATE;
          const env = Math.sin(Math.PI * Math.min(1, u * 1.15)) * (1 - 0.15 * n);
          const s = warmPulse(phase, 0.25, 7) * env * 0.26;
          mixSample(startSample + n * seg + i, s * 0.95, s * 1.05);
        }
      }
      break;
    }

    case 'slam': {
      const len = Math.round(0.16 * SAMPLE_RATE);
      let phase = 0;
      let lp = 0;
      for (let i = 0; i < len; i += 1) {
        const u = i / len;
        const freq = 145 * Math.pow(0.28, u);
        phase += (2 * Math.PI * freq) / SAMPLE_RATE;
        lp = lp * 0.78 + rand() * 0.22;
        const thump = Math.sin(phase) * Math.exp(-u * 6.5) * 0.46;
        const grit = lp * Math.exp(-u * 14) * 0.34;
        const s = thump + grit;
        mixSample(startSample + i, s, s);
      }
      break;
    }

    case 'coin': {
      const len = Math.round(0.2 * SAMPLE_RATE);
      const split = Math.round(0.065 * SAMPLE_RATE);
      let phase = 0;
      for (let i = 0; i < len; i += 1) {
        const freq = i < split ? 987.77 : 1318.51;
        phase += (2 * Math.PI * freq) / SAMPLE_RATE;
        const env = Math.exp(-((i >= split ? i - split : i * 0.35) / SAMPLE_RATE) * 14);
        const s = warmPulse(phase, 0.5, 7) * env * 0.28;
        mixSample(startSample + i, s, s);
      }
      break;
    }

    case 'alert': {
      const len = Math.round(0.18 * SAMPLE_RATE);
      let phase = 0;
      for (let i = 0; i < len; i += 1) {
        const u = i / len;
        const freq = u < 0.5 ? 880 : 698.46;
        phase += (2 * Math.PI * freq) / SAMPLE_RATE;
        const gate = u > 0.44 && u < 0.5 ? 0.1 : 1;
        const env = gate * (1 - u) * Math.min(1, i / 60);
        const s = warmPulse(phase, 0.25, 7) * env * 0.3;
        mixSample(startSample + i, s * 1.05, s * 0.95);
      }
      break;
    }

    case 'theme': {
      const freqs = [440, 554.37, 659.25, 880];
      const len = Math.round(0.17 * SAMPLE_RATE);
      for (let c = 0; c < freqs.length; c += 1) {
        const delay = c * Math.round(0.022 * SAMPLE_RATE);
        let phase = 0;
        for (let i = 0; i < len; i += 1) {
          const u = i / len;
          phase += (2 * Math.PI * freqs[c]) / SAMPLE_RATE;
          const env = Math.sin(Math.PI * u) * 0.14;
          const s = warmPulse(phase, 0.25, 6) * env;
          mixSample(startSample + delay + i, s * (c % 2 === 0 ? 1.15 : 0.85), s * (c % 2 === 0 ? 0.85 : 1.15));
        }
      }
      break;
    }

    case 'boss': {
      const len = Math.round(0.28 * SAMPLE_RATE);
      let phA = 0;
      let phB = 0;
      for (let i = 0; i < len; i += 1) {
        const u = i / len;
        const base = 110 + (1 - u) * 36;
        phA += (2 * Math.PI * base) / SAMPLE_RATE;
        phB += (2 * Math.PI * base * 1.5) / SAMPLE_RATE;
        const env = Math.min(1, i / 220) * Math.exp(-u * 3.8);
        const s = (warmPulse(phA, 0.25, 8) * 0.24 + warmPulse(phB, 0.25, 6) * 0.18) * env;
        mixSample(startSample + i, s, s);
      }
      break;
    }

    default:
      console.warn(`Unknown cue kind "${kind}" skipped.`);
  }
}

/** Generate complete stereo buffers for a given duration + optional SFX cue list. */
export function synthesizeTrackBuffers(durationSec, cues = []) {
  const totalSamples = Math.round(durationSec * SAMPLE_RATE);
  const left = new Float64Array(totalSamples);
  const right = new Float64Array(totalSamples);

  // Pre-allocate stereo ping-pong delay buffers for lead melody (3/16 note echo)
  const delaySamples = Math.round(3 * STEP_SEC * SAMPLE_RATE);
  const delayL = new Float64Array(delaySamples);
  const delayR = new Float64Array(delaySamples);
  let delayIdx = 0;

  let leadPhase = 0;
  let bassPhase = 0;
  let arpPhase = 0;
  let kickPhase = 0;
  let snarePhase = 0;
  let snareLp = 0;
  let hatHpPrev = 0;
  let prevNoise = 0;

  const rand = makeNoiseRng(0x16b17);

  let prevStep = -1;
  let kickAge = 99;
  let snareAge = 99;
  let hatAge = 99;
  let leadStepAge = 0;
  let leadMidi = null;
  let bassMidi = 38;
  let arpMidi = 62;
  let sectionDrive = 0.8;
  let drumsEnabled = true;

  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / SAMPLE_RATE;
    const progress = t / durationSec;
    const step = Math.floor(t / STEP_SEC);
    const barIdx = Math.floor(step / 16);
    const stepInBar = step % 16;

    if (step !== prevStep) {
      prevStep = step;
      const section = pickSectionForProgress(barIdx, progress);
      sectionDrive = section.drive;
      drumsEnabled = section.drumsFull;

      const chord = section.chord;
      bassMidi = chord[0] - (step % 2 === 1 ? 0 : 12);
      const arpNotes = [chord[1], chord[2], chord[3], chord[2]];
      arpMidi = arpNotes[stepInBar % arpNotes.length] + (progress > 0.48 && progress < 0.72 ? 12 : 0);

      if (section.melody) {
        const nextLead = section.melody[stepInBar];
        if (nextLead !== null) {
          leadMidi = nextLead;
          leadStepAge = 0;
        }
      } else {
        leadMidi = null;
      }

      // Drum triggers on 16th grid
      if (drumsEnabled) {
        const isFillBar = barIdx % 4 === 3 && stepInBar >= 12;
        if (stepInBar === 0 || stepInBar === 8 || (stepInBar === 10 && barIdx % 2 === 1)) {
          kickAge = 0;
          kickPhase = 0;
        }
        if (stepInBar === 4 || stepInBar === 12 || (isFillBar && stepInBar % 2 === 0)) {
          snareAge = 0;
          snarePhase = 0;
        }
        if (stepInBar % 2 === 0 || stepInBar % 4 === 3) {
          hatAge = 0;
        }
      } else if (stepInBar % 4 === 0) {
        hatAge = 0;
      }
    }

    // 1. Lead melody + gentle vibrato + stereo ping-pong delay
    let leadDry = 0;
    if (leadMidi !== null) {
      const vibrato = leadStepAge > 0.2 ? Math.sin(2 * Math.PI * 5.6 * t) * 0.004 : 0;
      const freq = midiToHz(leadMidi) * (1 + vibrato);
      leadPhase += (2 * Math.PI * freq) / SAMPLE_RATE;
      const attack = Math.min(1, leadStepAge / 0.012);
      const decay = Math.exp(-leadStepAge * 3.1);
      leadDry = warmPulse(leadPhase, progress > 0.48 ? 0.5 : 0.25, 9) * attack * decay * 0.16 * sectionDrive;
    }
    const echoL = delayL[delayIdx];
    const echoR = delayR[delayIdx];
    delayL[delayIdx] = leadDry * 0.34 + echoR * 0.28;
    delayR[delayIdx] = leadDry * 0.12 + echoL * 0.28;
    delayIdx = (delayIdx + 1) % delaySamples;

    // 2. Driving 8th-note bass
    const stepPos = (t % STEP_SEC) / STEP_SEC;
    const bassFreq = midiToHz(bassMidi);
    bassPhase += (2 * Math.PI * bassFreq) / SAMPLE_RATE;
    const bassEnv = Math.min(1, stepPos * 10) * Math.exp(-stepPos * 1.4);
    const bassVal = warmBassWave(bassPhase) * bassEnv * 0.24 * (drumsEnabled ? 1 : 0.55);

    // 3. Stereo 16th-note arp pad
    const arpFreq = midiToHz(arpMidi);
    arpPhase += (2 * Math.PI * arpFreq) / SAMPLE_RATE;
    const arpEnv = Math.min(1, stepPos * 8) * Math.exp(-stepPos * 3.4);
    const arpVal = warmPulse(arpPhase, 0.125, 6) * arpEnv * 0.11;
    const pan = stepInBar % 2 === 0 ? 0.22 : -0.22;

    // 4. 8-bit drums
    let kickVal = 0;
    if (kickAge < 0.13) {
      const f = 46 + 115 * Math.exp(-kickAge * 36);
      kickPhase += (2 * Math.PI * f) / SAMPLE_RATE;
      kickVal = Math.sin(kickPhase) * Math.exp(-kickAge * 18) * 0.36;
    }

    const noise = rand();
    let snareVal = 0;
    if (snareAge < 0.14) {
      snareLp = snareLp * 0.72 + noise * 0.28;
      snarePhase += (2 * Math.PI * 195 * Math.exp(-snareAge * 10)) / SAMPLE_RATE;
      snareVal = (snareLp * 0.24 + Math.sin(snarePhase) * 0.16) * Math.exp(-snareAge * 20);
    }

    let hatVal = 0;
    const hp = 0.85 * (hatHpPrev + noise - prevNoise);
    hatHpPrev = hp;
    prevNoise = noise;
    if (hatAge < 0.045) {
      const accent = stepInBar % 4 === 2 ? 1.0 : 0.55;
      hatVal = hp * Math.exp(-hatAge * 75) * 0.075 * accent;
    }

    left[i] = leadDry + echoL + bassVal + arpVal * (1 - pan) + kickVal + snareVal * 0.96 + hatVal * 1.08;
    right[i] = leadDry + echoR + bassVal + arpVal * (1 + pan) + kickVal + snareVal * 1.04 + hatVal * 0.92;

    const dt = 1 / SAMPLE_RATE;
    leadStepAge += dt;
    kickAge += dt;
    snareAge += dt;
    hatAge += dt;
  }

  // 5. Overlay synchronized UI SFX cues
  for (const cue of cues) {
    if (!cue || typeof cue.timeSec !== 'number' || !Number.isFinite(cue.timeSec)) {
      throw new Error(`Invalid cue entry: ${JSON.stringify(cue)}`);
    }
    const kind = String(cue.kind || 'click');
    if (!VALID_SFX_KINDS.has(kind)) {
      console.warn(`Unknown cue kind "${kind}" skipped.`);
      continue;
    }
    renderSfxCue(left, right, cue.timeSec, kind);
  }

  // Smooth fade-in (0.08s) and cosine fade-out over final 2.0s (or 25% of short clips)
  const fadeInSamples = Math.min(totalSamples, Math.round(0.08 * SAMPLE_RATE));
  const fadeOutSec = Math.min(2.0, durationSec * 0.25);
  const fadeOutSamples = Math.max(1, Math.round(fadeOutSec * SAMPLE_RATE));
  const fadeOutStart = Math.max(0, totalSamples - fadeOutSamples);

  let maxAbs = 0;
  for (let i = 0; i < totalSamples; i += 1) {
    let env = 1;
    if (i < fadeInSamples) {
      env *= i / fadeInSamples;
    }
    if (i >= fadeOutStart) {
      const u = (i - fadeOutStart) / fadeOutSamples;
      env *= Math.pow(0.5 * (1 + Math.cos(Math.PI * Math.min(1, u))), 1.7);
    }
    const l = Math.tanh(left[i] * 1.25) * env;
    const r = Math.tanh(right[i] * 1.25) * env;
    if (!Number.isFinite(l) || !Number.isFinite(r)) {
      throw new Error(`Non-finite audio sample at index ${i}`);
    }
    left[i] = l;
    right[i] = r;
    const a = Math.max(Math.abs(l), Math.abs(r));
    if (a > maxAbs) maxAbs = a;
  }

  // Normalize peak cleanly to -1.0 dBFS (~0.891)
  const targetPeak = 0.891;
  const gain = maxAbs > 0.0001 ? targetPeak / maxAbs : 1;
  for (let i = 0; i < totalSamples; i += 1) {
    left[i] *= gain;
    right[i] *= gain;
  }

  return { left, right, totalSamples };
}

/** Encode stereo float samples [-1..1] into a 44-byte RIFF/WAVE Buffer. */
export function encodeStereoWav(left, right) {
  const totalSamples = left.length;
  const dataBytes = totalSamples * CHANNELS * (BIT_DEPTH / 8);
  const buf = Buffer.alloc(44 + dataBytes);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); // PCM fmt chunk size
  buf.writeUInt16LE(1, 20); // PCM linear quantization
  buf.writeUInt16LE(CHANNELS, 22);
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * CHANNELS * (BIT_DEPTH / 8), 28);
  buf.writeUInt16LE(CHANNELS * (BIT_DEPTH / 8), 32);
  buf.writeUInt16LE(BIT_DEPTH, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  let offset = 44;
  for (let i = 0; i < totalSamples; i += 1) {
    const lInt = Math.max(-32767, Math.min(32767, Math.round(left[i] * 32767)));
    const rInt = Math.max(-32767, Math.min(32767, Math.round(right[i] * 32767)));
    buf.writeInt16LE(lInt, offset);
    buf.writeInt16LE(rInt, offset + 2);
    offset += 4;
  }
  return buf;
}

function measureWavStats(wavBuf, expectedSamples) {
  if (wavBuf.toString('ascii', 0, 4) !== 'RIFF' || wavBuf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Invalid RIFF/WAVE header');
  }
  const channels = wavBuf.readUInt16LE(22);
  const sampleRate = wavBuf.readUInt32LE(24);
  const bitDepth = wavBuf.readUInt16LE(34);
  const dataBytes = wavBuf.readUInt32LE(40);
  const frameCount = dataBytes / (channels * (bitDepth / 8));
  if (channels !== CHANNELS || sampleRate !== SAMPLE_RATE || bitDepth !== BIT_DEPTH) {
    throw new Error(`Unexpected format: ${sampleRate}Hz ${channels}ch ${bitDepth}-bit`);
  }
  if (frameCount !== expectedSamples) {
    throw new Error(`Expected ${expectedSamples} frames, found ${frameCount}`);
  }

  let peak = 0;
  let sumSq = 0;
  let tailSumSq = 0;
  const tailFrames = Math.round(0.5 * SAMPLE_RATE);
  const tailStart = Math.max(0, frameCount - tailFrames);
  let tailSamples = 0;

  for (let f = 0; f < frameCount; f += 1) {
    const base = 44 + f * 4;
    const l = wavBuf.readInt16LE(base) / 32767;
    const r = wavBuf.readInt16LE(base + 2) / 32767;
    const m = Math.max(Math.abs(l), Math.abs(r));
    if (m > peak) peak = m;
    const sq = 0.5 * (l * l + r * r);
    sumSq += sq;
    if (f >= tailStart) {
      tailSumSq += sq;
      tailSamples += 1;
    }
  }

  return {
    bytes: wavBuf.length,
    sampleRate,
    channels,
    bitDepth,
    peak: Number(peak.toFixed(4)),
    rms: Number(Math.sqrt(sumSq / frameCount).toFixed(4)),
    tailRms: Number(Math.sqrt(tailSumSq / Math.max(1, tailSamples)).toFixed(4)),
  };
}

function parseCliArgs(argv) {
  const opts = { duration: 60, out: null, cues: null, selfTest: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--self-test') {
      opts.selfTest = true;
    } else if (arg === '--duration') {
      opts.duration = Number(argv[++i]);
    } else if (arg === '--out') {
      opts.out = argv[++i] ?? null;
    } else if (arg === '--cues') {
      opts.cues = argv[++i] ?? null;
    } else {
      throw new Error(`Unknown CLI flag: ${arg}`);
    }
  }
  if (!Number.isFinite(opts.duration) || opts.duration < 1 || opts.duration > 300) {
    throw new Error(`--duration must be between 1 and 300 seconds, got ${opts.duration}`);
  }
  if (!opts.selfTest && !opts.out) {
    throw new Error('Missing required --out <wavPath> (or pass --self-test)');
  }
  return opts;
}

function runSelfTest() {
  const sampleCues = [
    { timeSec: 1.0, kind: 'click' },
    { timeSec: 2.2, kind: 'confirm' },
    { timeSec: 3.5, kind: 'slam' },
    { timeSec: 4.8, kind: 'coin' },
    { timeSec: 6.1, kind: 'alert' },
    { timeSec: 7.4, kind: 'theme' },
    { timeSec: 8.6, kind: 'boss' },
  ];
  const { left, right, totalSamples } = synthesizeTrackBuffers(12, sampleCues);
  const wavBuf = encodeStereoWav(left, right);
  const tmpFile = path.join(os.tmpdir(), `openui-arcade-audio-selftest-${process.pid}.wav`);
  try {
    fs.writeFileSync(tmpFile, wavBuf);
    const readBack = fs.readFileSync(tmpFile);
    const stats = measureWavStats(readBack, totalSamples);
    if (stats.peak > 0.92) throw new Error(`Peak too hot: ${stats.peak}`);
    if (stats.rms < 0.06) throw new Error(`RMS too quiet: ${stats.rms}`);
    if (stats.tailRms > 0.01) throw new Error(`Tail fade incomplete: ${stats.tailRms}`);
    console.log(JSON.stringify({ ok: true, ...stats }, null, 2));
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
if (isMain) {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.selfTest) {
    runSelfTest();
  } else {
    let cues = [];
    if (opts.cues) {
      const raw = fs.readFileSync(opts.cues, 'utf8');
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        throw new Error(`Expected JSON array in --cues file: ${opts.cues}`);
      }
      cues = parsed;
    }
    const { left, right, totalSamples } = synthesizeTrackBuffers(opts.duration, cues);
    const wavBuf = encodeStereoWav(left, right);
    fs.mkdirSync(path.dirname(path.resolve(opts.out)), { recursive: true });
    fs.writeFileSync(opts.out, wavBuf);
    const stats = measureWavStats(wavBuf, totalSamples);
    console.log(JSON.stringify({ ok: true, out: path.resolve(opts.out), durationSec: opts.duration, cuesCount: cues.length, ...stats }, null, 2));
  }
}
