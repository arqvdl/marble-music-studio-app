// ============================================================================
// Section 1B — Built-in Exact Melody Library (12 Curated Melodies)
// 8 Public-Domain / Folk / Nursery Classics + 4 Original Studio Loops
// ============================================================================

import { LibraryMelody, NoteEvent } from '../types/studio';

function seqToNotes(
  bpm: number,
  items: Array<[number, number, number?, number?]>, // [pitch, durBeats, velocity?, gapBeats?]
  startBeat = 0.5
): Omit<NoteEvent, 'id' | 'reverbSend' | 'echoSend'>[] {
  const beatSec = 60 / bpm;
  let cursor = startBeat;
  const out: Omit<NoteEvent, 'id' | 'reverbSend' | 'echoSend'>[] = [];
  for (const [pitch, durBeats, velocity = 0.84, gapBeats = 0] of items) {
    if (pitch > 0) {
      out.push({
        pitch,
        startSec: Math.round(cursor * beatSec * 1000) / 1000,
        durSec: Math.max(0.08, Math.round(durBeats * beatSec * 0.92 * 1000) / 1000),
        velocity,
        trackIndex: 0,
      });
    }
    cursor += durBeats + gapBeats;
  }
  return out;
}

export const LIBRARY_MELODIES: LibraryMelody[] = [
  {
    id: 'ode-to-joy',
    title: 'Ode to Joy (Beethoven)',
    category: 'Folk & Classic',
    bpm: 120,
    keyRoot: 0,
    scale: 'major',
    defaultInstrument: 'music-box',
    notes: seqToNotes(120, [
      [64, 1], [64, 1], [65, 1], [67, 1],
      [67, 1], [65, 1], [64, 1], [62, 1],
      [60, 1], [60, 1], [62, 1], [64, 1],
      [64, 1.5], [62, 0.5], [62, 2],
      [64, 1], [64, 1], [65, 1], [67, 1],
      [67, 1], [65, 1], [64, 1], [62, 1],
      [60, 1], [60, 1], [62, 1], [64, 1],
      [62, 1.5], [60, 0.5], [60, 2],
    ]),
  },
  {
    id: 'fur-elise',
    title: 'Für Elise Motif (Beethoven)',
    category: 'Folk & Classic',
    bpm: 126,
    keyRoot: 9,
    scale: 'minor',
    defaultInstrument: 'piano',
    notes: seqToNotes(126, [
      [76, 0.5], [75, 0.5], [76, 0.5], [75, 0.5], [76, 0.5], [71, 0.5], [74, 0.5], [72, 0.5],
      [69, 1.5], [60, 0.5], [64, 0.5], [69, 0.5], [71, 1.5], [64, 0.5], [68, 0.5], [71, 0.5],
      [72, 1.5], [64, 0.5], [76, 0.5], [75, 0.5], [76, 0.5], [75, 0.5], [76, 0.5], [71, 0.5],
      [74, 0.5], [72, 0.5], [69, 2],
    ]),
  },
  {
    id: 'canon-in-d',
    title: 'Canon in D Lead (Pachelbel)',
    category: 'Folk & Classic',
    bpm: 108,
    keyRoot: 2,
    scale: 'major',
    defaultInstrument: 'glass-bell',
    notes: seqToNotes(108, [
      [78, 2], [76, 2], [74, 2], [73, 2],
      [71, 2], [69, 2], [71, 2], [73, 2],
      [74, 1], [78, 1], [76, 1], [73, 1],
      [74, 1], [71, 1], [69, 1], [73, 1],
      [74, 0.5], [76, 0.5], [78, 0.5], [79, 0.5], [81, 2],
    ]),
  },
  {
    id: 'turkish-march',
    title: 'Rondo Alla Turca (Mozart)',
    category: 'Folk & Classic',
    bpm: 136,
    keyRoot: 9,
    scale: 'minor',
    defaultInstrument: 'marimba',
    notes: seqToNotes(136, [
      [71, 0.5], [69, 0.5], [68, 0.5], [69, 0.5], [72, 1], [0, 0.5],
      [74, 0.5], [72, 0.5], [71, 0.5], [72, 0.5], [76, 1], [0, 0.5],
      [77, 0.5], [76, 0.5], [75, 0.5], [76, 0.5],
      [83, 0.5], [81, 0.5], [80, 0.5], [81, 0.5],
      [83, 0.5], [81, 0.5], [80, 0.5], [81, 0.5], [84, 1.5],
    ]),
  },
  {
    id: 'greensleeves',
    title: 'Greensleeves (Traditional)',
    category: 'Folk & Classic',
    bpm: 112,
    keyRoot: 9,
    scale: 'dorian',
    defaultInstrument: 'music-box',
    notes: seqToNotes(112, [
      [69, 1], [72, 2], [74, 1], [76, 1.5], [77, 0.5], [76, 1],
      [74, 2], [71, 1], [67, 1.5], [69, 0.5], [71, 1],
      [72, 2], [69, 1], [69, 1.5], [68, 0.5], [69, 1],
      [71, 2], [68, 1], [64, 2],
    ]),
  },
  {
    id: 'twinkle-star',
    title: 'Twinkle Twinkle Little Star',
    category: 'Nursery',
    bpm: 120,
    keyRoot: 0,
    scale: 'major',
    defaultInstrument: 'music-box',
    notes: seqToNotes(120, [
      [60, 1], [60, 1], [67, 1], [67, 1], [69, 1], [69, 1], [67, 2],
      [65, 1], [65, 1], [64, 1], [64, 1], [62, 1], [62, 1], [60, 2],
      [67, 1], [67, 1], [65, 1], [65, 1], [64, 1], [64, 1], [62, 2],
      [60, 1], [60, 1], [67, 1], [67, 1], [69, 1], [69, 1], [67, 2],
    ]),
  },
  {
    id: 'mary-lamb',
    title: 'Mary Had a Little Lamb',
    category: 'Nursery',
    bpm: 124,
    keyRoot: 0,
    scale: 'major',
    defaultInstrument: 'marimba',
    notes: seqToNotes(124, [
      [64, 1], [62, 1], [60, 1], [62, 1], [64, 1], [64, 1], [64, 2],
      [62, 1], [62, 1], [62, 2], [64, 1], [67, 1], [67, 2],
      [64, 1], [62, 1], [60, 1], [62, 1], [64, 1], [64, 1], [64, 1], [64, 1],
      [62, 1], [62, 1], [64, 1], [62, 1], [60, 2],
    ]),
  },
  {
    id: 'frere-jacques',
    title: 'Frère Jacques (Traditional)',
    category: 'Nursery',
    bpm: 120,
    keyRoot: 0,
    scale: 'major',
    defaultInstrument: 'glass-bell',
    notes: seqToNotes(120, [
      [60, 1], [62, 1], [64, 1], [60, 1],
      [60, 1], [62, 1], [64, 1], [60, 1],
      [64, 1], [65, 1], [67, 2],
      [64, 1], [65, 1], [67, 2],
      [67, 0.5], [69, 0.5], [67, 0.5], [65, 0.5], [64, 1], [60, 1],
      [67, 0.5], [69, 0.5], [67, 0.5], [65, 0.5], [64, 1], [60, 1],
      [60, 1], [55, 1], [60, 2],
    ]),
  },
  // --- 4 Original Studio Loops ---
  {
    id: 'orig-crystal-cascade',
    title: 'Crystal Cascade (Original)',
    category: 'Original Loop',
    bpm: 128,
    keyRoot: 0,
    scale: 'pentatonic-major',
    defaultInstrument: 'glass-bell',
    notes: seqToNotes(128, [
      [60, 0.5], [64, 0.5], [67, 0.5], [72, 0.5], [76, 0.5], [79, 0.5], [76, 0.5], [72, 0.5],
      [62, 0.5], [67, 0.5], [71, 0.5], [74, 0.5], [79, 0.5], [81, 0.5], [79, 0.5], [74, 0.5],
      [64, 0.5], [67, 0.5], [72, 0.5], [76, 0.5], [84, 1], [79, 0.5], [76, 0.5],
      [74, 1], [72, 1.5],
    ]),
  },
  {
    id: 'orig-midnight-pulse',
    title: 'Midnight Pluck Pulse (Original)',
    category: 'Original Loop',
    bpm: 132,
    keyRoot: 9,
    scale: 'pentatonic-minor',
    defaultInstrument: 'synth-pluck',
    notes: seqToNotes(132, [
      [57, 0.5], [64, 0.5], [67, 0.5], [69, 0.5], [72, 0.5], [69, 0.5], [67, 0.5], [64, 0.5],
      [60, 0.5], [67, 0.5], [72, 0.5], [74, 0.5], [76, 0.5], [74, 0.5], [72, 0.5], [67, 0.5],
      [62, 0.5], [69, 0.5], [72, 0.5], [76, 0.5], [79, 1], [76, 0.5], [72, 0.5],
      [69, 1.5],
    ]),
  },
  {
    id: 'orig-marimba-sprint',
    title: 'Marimba Sprint (Original)',
    category: 'Original Loop',
    bpm: 140,
    keyRoot: 5,
    scale: 'major',
    defaultInstrument: 'marimba',
    notes: seqToNotes(140, [
      [65, 0.5], [69, 0.5], [72, 0.5], [74, 0.5], [77, 1], [74, 0.5], [72, 0.5],
      [67, 0.5], [70, 0.5], [74, 0.5], [77, 0.5], [79, 1], [77, 0.5], [74, 0.5],
      [69, 0.5], [72, 0.5], [76, 0.5], [79, 0.5], [81, 0.5], [79, 0.5], [76, 0.5], [72, 0.5],
      [77, 1.5],
    ]),
  },
  {
    id: 'orig-velvet-stairway',
    title: 'Velvet Stairway (Original)',
    category: 'Original Loop',
    bpm: 116,
    keyRoot: 2,
    scale: 'dorian',
    defaultInstrument: 'piano',
    notes: seqToNotes(116, [
      [62, 0.75], [65, 0.75], [69, 0.5], [72, 1], [74, 1],
      [76, 0.75], [74, 0.75], [72, 0.5], [69, 1], [67, 1],
      [65, 0.75], [67, 0.75], [69, 0.5], [74, 1], [72, 1],
      [69, 0.5], [65, 0.5], [62, 2],
    ]),
  },
];

let idCounter = 1;
export function createNoteId(prefix = 'n'): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}`;
}

export function instantiateLibraryMelody(melody: LibraryMelody): NoteEvent[] {
  return melody.notes.map((n, idx) => ({
    ...n,
    id: `${melody.id}_${idx}_${createNoteId('lib')}`,
    reverbSend: 0.28,
    echoSend: 0.16,
  }));
}
