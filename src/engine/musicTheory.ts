// ============================================================================
// Section 2 — Music Theory, Pitch & Scale Helpers
// ============================================================================

import { ScaleName, SnapDivision } from '../types/studio';

export const MIN_MIDI = 36; // C2
export const MAX_MIDI = 96; // C7

export const NOTE_NAMES = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
] as const;

export const SCALE_INTERVALS: Record<ScaleName, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  'pentatonic-major': [0, 2, 4, 7, 9],
  'pentatonic-minor': [0, 3, 5, 7, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  'harmonic-minor': [0, 2, 3, 5, 7, 8, 11],
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};

export const SCALE_LABELS: Record<ScaleName, string> = {
  major: 'Major',
  minor: 'Natural Minor',
  'pentatonic-major': 'Major Pentatonic',
  'pentatonic-minor': 'Minor Pentatonic',
  dorian: 'Dorian',
  'harmonic-minor': 'Harmonic Minor',
  chromatic: 'Chromatic (All)',
};

export function midiToNoteName(midi: number): string {
  const clamped = Math.max(0, Math.min(127, Math.round(midi)));
  const pc = clamped % 12;
  const octave = Math.floor(clamped / 12) - 1;
  return `${NOTE_NAMES[pc]}${octave}`;
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function freqToMidi(freq: number): number {
  if (freq <= 0) return 60;
  return 69 + 12 * Math.log2(freq / 440);
}

export function isBlackKey(midi: number): boolean {
  const pc = ((midi % 12) + 12) % 12;
  return pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10;
}

export function isPitchInScale(
  midi: number,
  keyRoot: number,
  scale: ScaleName
): boolean {
  const rel = (((midi - keyRoot) % 12) + 12) % 12;
  return SCALE_INTERVALS[scale].includes(rel);
}

/**
 * Returns a scale degree label (1..7 or 1..5 for pentatonic, or chromatic #degree)
 * for the given pitch relative to keyRoot and scale.
 */
export function getScaleDegreeLabel(
  midi: number,
  keyRoot: number,
  scale: ScaleName
): string {
  const rel = (((midi - keyRoot) % 12) + 12) % 12;
  const intervals = SCALE_INTERVALS[scale];
  const exactIdx = intervals.indexOf(rel);
  if (exactIdx !== -1) {
    return String(exactIdx + 1);
  }
  // Find closest lower scale degree and mark with sharp
  let prevIdx = 0;
  for (let i = 0; i < intervals.length; i++) {
    if (intervals[i] < rel) prevIdx = i;
  }
  return `${prevIdx + 1}#`;
}

export function snapPitchToScale(
  midi: number,
  keyRoot: number,
  scale: ScaleName
): number {
  const rounded = Math.max(MIN_MIDI, Math.min(MAX_MIDI, Math.round(midi)));
  if (isPitchInScale(rounded, keyRoot, scale)) return rounded;
  for (let offset = 1; offset <= 6; offset++) {
    if (
      rounded + offset <= MAX_MIDI &&
      isPitchInScale(rounded + offset, keyRoot, scale)
    ) {
      return rounded + offset;
    }
    if (
      rounded - offset >= MIN_MIDI &&
      isPitchInScale(rounded - offset, keyRoot, scale)
    ) {
      return rounded - offset;
    }
  }
  return rounded;
}

export function snapStepSeconds(snap: SnapDivision, bpm: number): number {
  if (snap === 'off') return 0.001; // 1 ms free resolution
  const beatSec = 60 / Math.max(30, bpm);
  switch (snap) {
    case '1/4':
      return beatSec;
    case '1/8':
      return beatSec / 2;
    case '1/16':
      return beatSec / 4;
    case '1/32':
      return beatSec / 8;
  }
}

export function snapTime(
  sec: number,
  snap: SnapDivision,
  bpm: number
): number {
  const clamped = Math.max(0, sec);
  if (snap === 'off') {
    return Math.round(clamped * 1000) / 1000;
  }
  const step = snapStepSeconds(snap, bpm);
  return Math.max(0, Math.round(clamped / step) * step);
}

export function secToBeat(sec: number, bpm: number): number {
  return (sec * bpm) / 60;
}

export function beatToSec(beat: number, bpm: number): number {
  return (beat * 60) / Math.max(30, bpm);
}
