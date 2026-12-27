// ============================================================================
// Section 2 — Pure Piano-Roll Note Operations, Bulk Tools & Undo/Redo History
// All operations are pure functions for deterministic unit testing (T1, T9).
// ============================================================================

import { NoteEvent, ScaleName, SnapDivision } from '../types/studio';
import {
  MAX_MIDI,
  MIN_MIDI,
  snapPitchToScale,
  snapStepSeconds,
  snapTime,
} from './musicTheory';

export function sortNotes(notes: NoteEvent[]): NoteEvent[] {
  return [...notes].sort(
    (a, b) => a.startSec - b.startSec || a.pitch - b.pitch || a.id.localeCompare(b.id)
  );
}

export function cloneNotes(notes: NoteEvent[]): NoteEvent[] {
  return notes.map((n) => ({ ...n }));
}

export function addNote(
  notes: NoteEvent[],
  note: NoteEvent
): NoteEvent[] {
  const sanitized: NoteEvent = {
    ...note,
    pitch: Math.max(MIN_MIDI, Math.min(MAX_MIDI, Math.round(note.pitch))),
    startSec: Math.max(0, Math.round(note.startSec * 1000) / 1000),
    durSec: Math.max(0.04, Math.round(note.durSec * 1000) / 1000),
    velocity: Math.max(0.05, Math.min(1, Math.round(note.velocity * 100) / 100)),
    reverbSend: Math.max(0, Math.min(1, Math.round(note.reverbSend * 100) / 100)),
    echoSend: Math.max(0, Math.min(1, Math.round(note.echoSend * 100) / 100)),
  };
  return sortNotes([...notes, sanitized]);
}

export function removeNotes(notes: NoteEvent[], ids: Set<string>): NoteEvent[] {
  return notes.filter((n) => !ids.has(n.id));
}

export function updateNoteFields(
  notes: NoteEvent[],
  ids: Set<string>,
  patch: Partial<Omit<NoteEvent, 'id'>>
): NoteEvent[] {
  return sortNotes(
    notes.map((n) => {
      if (!ids.has(n.id)) return n;
      const next = { ...n, ...patch };
      next.pitch = Math.max(MIN_MIDI, Math.min(MAX_MIDI, Math.round(next.pitch)));
      next.startSec = Math.max(0, Math.round(next.startSec * 1000) / 1000);
      next.durSec = Math.max(0.04, Math.round(next.durSec * 1000) / 1000);
      next.velocity = Math.max(0.05, Math.min(1, Math.round(next.velocity * 100) / 100));
      next.reverbSend = Math.max(0, Math.min(1, Math.round(next.reverbSend * 100) / 100));
      next.echoSend = Math.max(0, Math.min(1, Math.round(next.echoSend * 100) / 100));
      return next;
    })
  );
}

export function moveNotes(
  notes: NoteEvent[],
  ids: Set<string>,
  deltaPitch: number,
  deltaSec: number,
  snap: SnapDivision,
  bpm: number
): NoteEvent[] {
  const targetIds = ids.size > 0 ? ids : new Set(notes.map((n) => n.id));
  return sortNotes(
    notes.map((n) => {
      if (!targetIds.has(n.id)) return n;
      const newPitch = Math.max(MIN_MIDI, Math.min(MAX_MIDI, Math.round(n.pitch + deltaPitch)));
      const rawTime = Math.max(0, n.startSec + deltaSec);
      const newStart = snapTime(rawTime, snap, bpm);
      return {
        ...n,
        pitch: newPitch,
        startSec: Math.round(newStart * 1000) / 1000,
      };
    })
  );
}

export function resizeNotesDuration(
  notes: NoteEvent[],
  ids: Set<string>,
  deltaDurSec: number,
  snap: SnapDivision,
  bpm: number
): NoteEvent[] {
  return notes.map((n) => {
    if (!ids.has(n.id)) return n;
    const rawEnd = Math.max(n.startSec + 0.04, n.startSec + n.durSec + deltaDurSec);
    const snappedEnd = snap === 'off' ? rawEnd : Math.max(n.startSec + snapStepSeconds(snap, bpm) * 0.5, snapTime(rawEnd, snap, bpm));
    return {
      ...n,
      durSec: Math.max(0.04, Math.round((snappedEnd - n.startSec) * 1000) / 1000),
    };
  });
}

export function transposeNotes(
  notes: NoteEvent[],
  ids: Set<string>,
  semitones: number
): NoteEvent[] {
  const applyAll = ids.size === 0;
  return sortNotes(
    notes.map((n) => {
      if (!applyAll && !ids.has(n.id)) return n;
      return {
        ...n,
        pitch: Math.max(MIN_MIDI, Math.min(MAX_MIDI, n.pitch + semitones)),
      };
    })
  );
}

export function invertNotesAroundPitch(
  notes: NoteEvent[],
  ids: Set<string>,
  pivotPitch: number
): NoteEvent[] {
  const applyAll = ids.size === 0;
  return sortNotes(
    notes.map((n) => {
      if (!applyAll && !ids.has(n.id)) return n;
      const mirrored = pivotPitch * 2 - n.pitch;
      return {
        ...n,
        pitch: Math.max(MIN_MIDI, Math.min(MAX_MIDI, Math.round(mirrored))),
      };
    })
  );
}

export function reverseNotesInTime(
  notes: NoteEvent[],
  ids: Set<string>
): NoteEvent[] {
  const applyAll = ids.size === 0;
  const targets = applyAll ? notes : notes.filter((n) => ids.has(n.id));
  if (targets.length < 2) return notes;

  const minStart = Math.min(...targets.map((n) => n.startSec));
  const maxEnd = Math.max(...targets.map((n) => n.startSec + n.durSec));

  return sortNotes(
    notes.map((n) => {
      if (!applyAll && !ids.has(n.id)) return n;
      const newStart = minStart + (maxEnd - (n.startSec + n.durSec));
      return {
        ...n,
        startSec: Math.max(0, Math.round(newStart * 1000) / 1000),
      };
    })
  );
}

export function stretchNotesInTime(
  notes: NoteEvent[],
  ids: Set<string>,
  factor: number // 0.5..2.0
): NoteEvent[] {
  const clampedFactor = Math.max(0.25, Math.min(4, factor));
  const applyAll = ids.size === 0;
  const targets = applyAll ? notes : notes.filter((n) => ids.has(n.id));
  if (targets.length === 0) return notes;

  const anchor = Math.min(...targets.map((n) => n.startSec));
  return sortNotes(
    notes.map((n) => {
      if (!applyAll && !ids.has(n.id)) return n;
      const rel = n.startSec - anchor;
      return {
        ...n,
        startSec: Math.max(0, Math.round((anchor + rel * clampedFactor) * 1000) / 1000),
        durSec: Math.max(0.04, Math.round(n.durSec * clampedFactor * 1000) / 1000),
      };
    })
  );
}

// Seeded PRNG for deterministic humanize when testing
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function humanizeNotes(
  notes: NoteEvent[],
  ids: Set<string>,
  amount: number, // 0..1
  seed = Date.now()
): NoteEvent[] {
  const applyAll = ids.size === 0;
  const rng = mulberry32(seed);
  const maxTimeJitterSec = 0.032 * amount;
  const maxVelJitter = 0.22 * amount;

  return sortNotes(
    notes.map((n) => {
      if (!applyAll && !ids.has(n.id)) return n;
      const dt = (rng() * 2 - 1) * maxTimeJitterSec;
      const dv = (rng() * 2 - 1) * maxVelJitter;
      return {
        ...n,
        startSec: Math.max(0, Math.round((n.startSec + dt) * 1000) / 1000),
        velocity: Math.max(0.1, Math.min(1, Math.round((n.velocity + dv) * 100) / 100)),
      };
    })
  );
}

export function quantizeNotesWithStrength(
  notes: NoteEvent[],
  ids: Set<string>,
  division: Exclude<SnapDivision, 'off'>,
  bpm: number,
  strengthPct: number // 0..100
): NoteEvent[] {
  const applyAll = ids.size === 0;
  const s = Math.max(0, Math.min(1, strengthPct / 100));
  const step = snapStepSeconds(division, bpm);

  return sortNotes(
    notes.map((n) => {
      if (!applyAll && !ids.has(n.id)) return n;
      const grid = Math.round(n.startSec / step) * step;
      const blended = n.startSec + (grid - n.startSec) * s;
      return {
        ...n,
        startSec: Math.max(0, Math.round(blended * 1000) / 1000),
      };
    })
  );
}

export function snapSelectionToScale(
  notes: NoteEvent[],
  ids: Set<string>,
  keyRoot: number,
  scale: ScaleName
): NoteEvent[] {
  const applyAll = ids.size === 0;
  return sortNotes(
    notes.map((n) => {
      if (!applyAll && !ids.has(n.id)) return n;
      return {
        ...n,
        pitch: snapPitchToScale(n.pitch, keyRoot, scale),
      };
    })
  );
}

export function duplicateNotes(
  notes: NoteEvent[],
  ids: Set<string>,
  idFactory: () => string,
  offsetSec?: number
): { notes: NoteEvent[]; newIds: string[] } {
  const targets = notes.filter((n) => ids.has(n.id));
  if (targets.length === 0) return { notes, newIds: [] };
  const minS = Math.min(...targets.map((n) => n.startSec));
  const maxE = Math.max(...targets.map((n) => n.startSec + n.durSec));
  const shift = offsetSec ?? Math.max(0.25, Math.round((maxE - minS) * 1000) / 1000);
  const copies: NoteEvent[] = [];
  const newIds: string[] = [];
  for (const n of targets) {
    const id = idFactory();
    newIds.push(id);
    copies.push({
      ...n,
      id,
      startSec: Math.round((n.startSec + shift) * 1000) / 1000,
    });
  }
  return { notes: sortNotes([...notes, ...copies]), newIds };
}

export function pasteNotesAt(
  notes: NoteEvent[],
  clipboard: NoteEvent[],
  pasteStartSec: number,
  idFactory: () => string
): { notes: NoteEvent[]; newIds: string[] } {
  if (clipboard.length === 0) return { notes, newIds: [] };
  const minS = Math.min(...clipboard.map((n) => n.startSec));
  const copies: NoteEvent[] = [];
  const newIds: string[] = [];
  for (const n of clipboard) {
    const id = idFactory();
    newIds.push(id);
    copies.push({
      ...n,
      id,
      startSec: Math.max(0, Math.round((pasteStartSec + (n.startSec - minS)) * 1000) / 1000),
    });
  }
  return { notes: sortNotes([...notes, ...copies]), newIds };
}

export function shiftNotesForTrim(
  notes: NoteEvent[],
  trimStartSec: number,
  trimEndSec: number
): NoteEvent[] {
  return sortNotes(
    notes
      .filter((n) => n.startSec >= trimStartSec - 0.001 && n.startSec <= trimEndSec + 0.001)
      .map((n) => ({
        ...n,
        startSec: Math.max(0, Math.round((n.startSec - trimStartSec) * 1000) / 1000),
      }))
  );
}

// --- Pure Undo/Redo History Stack ---
export interface HistoryState<T> {
  past: T[];
  present: T;
  future: T[];
}

export function createHistory<T>(initial: T): HistoryState<T> {
  return { past: [], present: initial, future: [] };
}

export function pushHistory<T>(
  history: HistoryState<T>,
  next: T,
  maxDepth = 80
): HistoryState<T> {
  const past = [...history.past, history.present];
  if (past.length > maxDepth) past.shift();
  return {
    past,
    present: next,
    future: [],
  };
}

export function undoHistory<T>(history: HistoryState<T>): HistoryState<T> {
  if (history.past.length === 0) return history;
  const previous = history.past[history.past.length - 1];
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function redoHistory<T>(history: HistoryState<T>): HistoryState<T> {
  if (history.future.length === 0) return history;
  const next = history.future[0];
  return {
    past: [...history.past, history.present],
    present: next,
    future: history.future.slice(1),
  };
}
