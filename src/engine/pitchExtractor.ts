// ============================================================================
// Section 1D — APPROXIMATE Audio Melody Extraction (YIN-style + Onset Detection)
// Always marked approximate in UI; produces per-note confidence scores (0..1).
// ============================================================================

import { NoteEvent } from '../types/studio';
import { freqToMidi, MAX_MIDI, MIN_MIDI } from './musicTheory';

export interface ExtractionResult {
  notes: NoteEvent[];
  estimatedBpm: number;
  waveformPeaks: number[]; // downsampled 0..1 peaks for trim UI
  durationSec: number;
}

/**
 * YIN-inspired cumulative mean normalized difference pitch estimator.
 * Returns { freq, confidence } for a single mono audio frame.
 */
export function detectPitchYIN(
  frame: Float32Array,
  sampleRate: number,
  minFreq = 70,
  maxFreq = 1800
): { freq: number; confidence: number } {
  const n = frame.length;
  // Energy gate
  let energy = 0;
  for (let i = 0; i < n; i++) energy += frame[i] * frame[i];
  const rms = Math.sqrt(energy / n);
  if (rms < 0.015) return { freq: 0, confidence: 0 };

  const minLag = Math.max(2, Math.floor(sampleRate / maxFreq));
  const maxLag = Math.min(Math.floor(n / 2), Math.ceil(sampleRate / minFreq));
  if (maxLag <= minLag) return { freq: 0, confidence: 0 };

  const diff = new Float32Array(maxLag + 1);
  for (let tau = 1; tau <= maxLag; tau++) {
    let sum = 0;
    const limit = n - maxLag;
    for (let j = 0; j < limit; j++) {
      const d = frame[j] - frame[j + tau];
      sum += d * d;
    }
    diff[tau] = sum;
  }

  // Cumulative mean normalized difference function (CMNDF)
  const cmndf = new Float32Array(maxLag + 1);
  cmndf[0] = 1;
  let runningSum = 0;
  for (let tau = 1; tau <= maxLag; tau++) {
    runningSum += diff[tau];
    cmndf[tau] = runningSum > 0 ? (diff[tau] * tau) / runningSum : 1;
  }

  // Find first dip below threshold or global minimum
  const threshold = 0.22;
  let bestTau = -1;
  let bestVal = 1;
  for (let tau = minLag; tau <= maxLag; tau++) {
    if (cmndf[tau] < bestVal) {
      bestVal = cmndf[tau];
      bestTau = tau;
    }
    if (cmndf[tau] < threshold) {
      while (tau + 1 <= maxLag && cmndf[tau + 1] < cmndf[tau]) {
        tau++;
      }
      bestTau = tau;
      bestVal = cmndf[tau];
      break;
    }
  }

  if (bestTau < minLag || bestVal > 0.55) {
    return { freq: 0, confidence: 0 };
  }

  // Parabolic interpolation around bestTau
  let refinedTau = bestTau;
  if (bestTau > minLag && bestTau < maxLag) {
    const s0 = cmndf[bestTau - 1];
    const s1 = cmndf[bestTau];
    const s2 = cmndf[bestTau + 1];
    const denom = 2 * (2 * s1 - s2 - s0);
    if (Math.abs(denom) > 1e-6) {
      refinedTau = bestTau + (s2 - s0) / denom;
    }
  }

  const freq = sampleRate / refinedTau;
  const confidence = Math.max(0.1, Math.min(0.99, 1 - bestVal));
  return { freq, confidence };
}

export function computeWaveformPeaks(
  samples: Float32Array,
  bucketCount = 240
): number[] {
  const peaks: number[] = [];
  const step = Math.max(1, Math.floor(samples.length / bucketCount));
  for (let i = 0; i < bucketCount; i++) {
    const start = i * step;
    const end = Math.min(samples.length, start + step);
    let maxAbs = 0;
    for (let j = start; j < end; j++) {
      const v = Math.abs(samples[j]);
      if (v > maxAbs) maxAbs = v;
    }
    peaks.push(Math.min(1, maxAbs));
  }
  return peaks;
}

/**
 * Extracts approximate monophonic melody notes from mono PCM samples.
 * Combines frame RMS onset detection with YIN pitch estimation.
 */
export function extractMelodyFromPCM(
  samples: Float32Array,
  sampleRate: number,
  maxDurationSec = 60
): ExtractionResult {
  const durationSec = samples.length / sampleRate;
  const analyzeLen = Math.min(samples.length, Math.floor(maxDurationSec * sampleRate));
  const slice = samples.subarray(0, analyzeLen);

  const frameSize = 2048;
  const hopSize = 512;
  const frames: Array<{
    timeSec: number;
    rms: number;
    midi: number;
    confidence: number;
  }> = [];

  for (let offset = 0; offset + frameSize <= slice.length; offset += hopSize) {
    const frame = slice.subarray(offset, offset + frameSize);
    let sumSq = 0;
    for (let i = 0; i < frame.length; i++) sumSq += frame[i] * frame[i];
    const rms = Math.sqrt(sumSq / frame.length);
    const { freq, confidence } = detectPitchYIN(frame, sampleRate);
    const midi = freq > 0 ? Math.max(MIN_MIDI, Math.min(MAX_MIDI, Math.round(freqToMidi(freq)))) : -1;
    frames.push({
      timeSec: offset / sampleRate,
      rms,
      midi,
      confidence,
    });
  }

  // Group contiguous frames into note events using pitch changes + energy onsets
  const notes: NoteEvent[] = [];
  let active: {
    pitch: number;
    startSec: number;
    lastSec: number;
    confSum: number;
    rmsMax: number;
    count: number;
  } | null = null;

  const commitActive = () => {
    if (!active) return;
    const dur = active.lastSec - active.startSec + hopSize / sampleRate;
    if (dur >= 0.085) {
      const avgConf = Math.max(0.15, Math.min(0.98, active.confSum / active.count));
      notes.push({
        id: `ext_${notes.length}_${Math.round(active.startSec * 1000)}`,
        pitch: active.pitch,
        startSec: Math.round(active.startSec * 1000) / 1000,
        durSec: Math.round(dur * 1000) / 1000,
        velocity: Math.max(0.35, Math.min(1, Math.round(active.rmsMax * 3.2 * 100) / 100)),
        reverbSend: 0.2,
        echoSend: 0.12,
        confidence: Math.round(avgConf * 100) / 100,
        trackIndex: 0,
      });
    }
    active = null;
  };

  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    const prevRms = i > 0 ? frames[i - 1].rms : 0;
    const isStrongOnset = f.rms > 0.035 && f.rms > prevRms * 1.65;

    if (f.midi < 0 || f.confidence < 0.25) {
      commitActive();
      continue;
    }

    if (!active) {
      active = {
        pitch: f.midi,
        startSec: f.timeSec,
        lastSec: f.timeSec,
        confSum: f.confidence,
        rmsMax: f.rms,
        count: 1,
      };
    } else if (f.midi !== active.pitch || (isStrongOnset && f.timeSec - active.startSec > 0.12)) {
      commitActive();
      active = {
        pitch: f.midi,
        startSec: f.timeSec,
        lastSec: f.timeSec,
        confSum: f.confidence,
        rmsMax: f.rms,
        count: 1,
      };
    } else {
      active.lastSec = f.timeSec;
      active.confSum += f.confidence;
      if (f.rms > active.rmsMax) active.rmsMax = f.rms;
      active.count += 1;
    }
  }
  commitActive();

  // Estimate rough BPM from inter-onset intervals
  let estimatedBpm = 120;
  if (notes.length >= 4) {
    const iois: number[] = [];
    for (let i = 1; i < notes.length; i++) {
      const dt = notes[i].startSec - notes[i - 1].startSec;
      if (dt >= 0.15 && dt <= 1.2) iois.push(dt);
    }
    if (iois.length > 0) {
      iois.sort((a, b) => a - b);
      const med = iois[Math.floor(iois.length / 2)];
      let cand = 60 / med;
      while (cand < 75) cand *= 2;
      while (cand > 165) cand /= 2;
      estimatedBpm = Math.round(cand);
    }
  }

  return {
    notes,
    estimatedBpm,
    waveformPeaks: computeWaveformPeaks(samples, 260),
    durationSec,
  };
}

export async function decodeAndExtractAudioFile(
  file: File
): Promise<{ audioBuffer: AudioBuffer; extraction: ExtractionResult }> {
  const arrayBuffer = await file.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
    // Downmix to mono
    const len = audioBuffer.length;
    const mono = new Float32Array(len);
    const numCh = audioBuffer.numberOfChannels;
    for (let ch = 0; ch < numCh; ch++) {
      const data = audioBuffer.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        mono[i] += data[i] / numCh;
      }
    }
    const extraction = extractMelodyFromPCM(mono, audioBuffer.sampleRate, 60);
    return { audioBuffer, extraction };
  } finally {
    await ctx.close().catch(() => undefined);
  }
}
