// ============================================================================
// Section 1A — Exact Standard MIDI File (.mid) Binary Parser
// Supports SMF Format 0 & 1, running status, tempo meta-events, track names.
// ============================================================================

import { MidiTrackSummary, NoteEvent, ParsedMidiFile } from '../types/studio';
import { MAX_MIDI, MIN_MIDI } from './musicTheory';

interface RawNoteTick {
  pitch: number;
  startTick: number;
  endTick: number;
  velocity: number;
}

interface TempoChange {
  tick: number;
  microsecondsPerQuarter: number;
}

function readUint16(view: DataView, offset: number): number {
  return view.getUint16(offset, false);
}

function readUint32(view: DataView, offset: number): number {
  return view.getUint32(offset, false);
}

function readVarLen(bytes: Uint8Array, offset: number): { value: number; next: number } {
  let value = 0;
  let pos = offset;
  for (let i = 0; i < 4 && pos < bytes.length; i++) {
    const b = bytes[pos++];
    value = (value << 7) | (b & 0x7f);
    if ((b & 0x80) === 0) break;
  }
  return { value, next: pos };
}

function tickToSeconds(
  tick: number,
  ticksPerQuarter: number,
  tempoMap: TempoChange[]
): number {
  let sec = 0;
  let lastTick = 0;
  let currentUsPerQuarter = 500000; // 120 BPM default

  for (const tc of tempoMap) {
    if (tc.tick >= tick) break;
    const dtTicks = tc.tick - lastTick;
    sec += (dtTicks / ticksPerQuarter) * (currentUsPerQuarter / 1_000_000);
    lastTick = tc.tick;
    currentUsPerQuarter = tc.microsecondsPerQuarter;
  }
  const rem = tick - lastTick;
  sec += (rem / ticksPerQuarter) * (currentUsPerQuarter / 1_000_000);
  return sec;
}

export function parseMidiBuffer(buffer: ArrayBuffer, fileName = 'imported.mid'): ParsedMidiFile {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  if (bytes.length < 14) {
    throw new Error('MIDI file is too short.');
  }
  const headerTag = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (headerTag !== 'MThd') {
    throw new Error('Invalid MIDI header (expected MThd).');
  }

  const headerLen = readUint32(view, 4);
  const trackCount = readUint16(view, 10);
  const division = readUint16(view, 12);
  const ticksPerQuarter = division & 0x8000 ? 480 : Math.max(1, division);

  let pos = 8 + headerLen;
  const tempoMap: TempoChange[] = [];
  const rawTracks: Array<{ name: string; notes: RawNoteTick[] }> = [];

  for (let t = 0; t < trackCount && pos + 8 <= bytes.length; t++) {
    const tag = String.fromCharCode(
      bytes[pos],
      bytes[pos + 1],
      bytes[pos + 2],
      bytes[pos + 3]
    );
    const len = readUint32(view, pos + 4);
    pos += 8;
    const trackEnd = Math.min(bytes.length, pos + len);
    if (tag !== 'MTrk') {
      pos = trackEnd;
      continue;
    }

    let absTick = 0;
    let runningStatus = 0;
    let trackName = `Track ${t + 1}`;
    const activeNotes = new Map<string, { startTick: number; velocity: number }>();
    const finishedNotes: RawNoteTick[] = [];

    while (pos < trackEnd) {
      const vl = readVarLen(bytes, pos);
      absTick += vl.value;
      pos = vl.next;
      if (pos >= trackEnd) break;

      let status = bytes[pos];
      if (status < 0x80) {
        status = runningStatus;
      } else {
        pos += 1;
        if (status < 0xf0) runningStatus = status;
      }

      if (status === 0xff) {
        // Meta event
        const metaType = bytes[pos++];
        const metaLenVl = readVarLen(bytes, pos);
        pos = metaLenVl.next;
        const metaLen = metaLenVl.value;
        if (metaType === 0x51 && metaLen === 3 && pos + 2 < trackEnd) {
          const us = (bytes[pos] << 16) | (bytes[pos + 1] << 8) | bytes[pos + 2];
          tempoMap.push({ tick: absTick, microsecondsPerQuarter: us });
        } else if (metaType === 0x03 && metaLen > 0) {
          const slice = bytes.slice(pos, Math.min(trackEnd, pos + metaLen));
          const decoded = new TextDecoder().decode(slice).trim();
          if (decoded) trackName = decoded;
        }
        pos += metaLen;
      } else if (status === 0xf0 || status === 0xf7) {
        const sysexLen = readVarLen(bytes, pos);
        pos = sysexLen.next + sysexLen.value;
      } else {
        const type = status & 0xf0;
        const channel = status & 0x0f;
        if (type === 0xc0 || type === 0xd0) {
          pos += 1;
        } else {
          const d1 = bytes[pos++] ?? 0;
          const d2 = bytes[pos++] ?? 0;
          if (type === 0x90 && d2 > 0) {
            const key = `${channel}_${d1}`;
            const prev = activeNotes.get(key);
            if (prev) {
              finishedNotes.push({
                pitch: d1,
                startTick: prev.startTick,
                endTick: Math.max(prev.startTick + 1, absTick),
                velocity: prev.velocity,
              });
            }
            activeNotes.set(key, { startTick: absTick, velocity: d2 / 127 });
          } else if (type === 0x80 || (type === 0x90 && d2 === 0)) {
            const key = `${channel}_${d1}`;
            const prev = activeNotes.get(key);
            if (prev) {
              finishedNotes.push({
                pitch: d1,
                startTick: prev.startTick,
                endTick: Math.max(prev.startTick + 1, absTick),
                velocity: prev.velocity,
              });
              activeNotes.delete(key);
            }
          }
        }
      }
    }

    // Close lingering notes
    for (const [key, prev] of activeNotes.entries()) {
      const pitch = Number(key.split('_')[1]);
      finishedNotes.push({
        pitch,
        startTick: prev.startTick,
        endTick: Math.max(prev.startTick + ticksPerQuarter / 2, absTick),
        velocity: prev.velocity,
      });
    }

    if (finishedNotes.length > 0) {
      rawTracks.push({ name: trackName, notes: finishedNotes });
    }
    pos = trackEnd;
  }

  tempoMap.sort((a, b) => a.tick - b.tick);
  const firstTempoUs = tempoMap[0]?.microsecondsPerQuarter ?? 500000;
  const bpm = Math.round((60_000_000 / firstTempoUs) * 10) / 10;

  const tracks: MidiTrackSummary[] = rawTracks.map((rt, idx) => {
    let minP = 127;
    let maxP = 0;
    const notes: NoteEvent[] = rt.notes
      .map((n, nIdx) => {
        const clampedPitch = Math.max(MIN_MIDI, Math.min(MAX_MIDI, n.pitch));
        if (clampedPitch < minP) minP = clampedPitch;
        if (clampedPitch > maxP) maxP = clampedPitch;
        const startSec = tickToSeconds(n.startTick, ticksPerQuarter, tempoMap);
        const endSec = tickToSeconds(n.endTick, ticksPerQuarter, tempoMap);
        return {
          id: `midi_t${idx}_n${nIdx}`,
          pitch: clampedPitch,
          startSec: Math.round(startSec * 1000) / 1000,
          durSec: Math.max(0.05, Math.round((endSec - startSec) * 1000) / 1000),
          velocity: Math.max(0.1, Math.min(1, Math.round(n.velocity * 100) / 100)),
          reverbSend: 0.25,
          echoSend: 0.15,
          trackIndex: 0,
        };
      })
      .sort((a, b) => a.startSec - b.startSec || a.pitch - b.pitch);

    // Shift earliest note to 0.35s if track starts after 1.5s of silence
    const earliest = notes[0]?.startSec ?? 0;
    if (earliest > 1.5) {
      const shift = earliest - 0.35;
      for (const n of notes) {
        n.startSec = Math.max(0, Math.round((n.startSec - shift) * 1000) / 1000);
      }
    }

    return {
      index: idx,
      name: rt.name,
      noteCount: notes.length,
      minPitch: minP,
      maxPitch: maxP,
      notes,
    };
  });

  return {
    name: fileName,
    bpm: Math.max(40, Math.min(240, bpm || 120)),
    tracks,
  };
}

/**
 * Helper to synthesize a minimal valid Type-0 MIDI buffer (useful for unit tests & demo export).
 */
export function buildTestMidiBuffer(
  notes: Array<{ pitch: number; startBeat: number; durBeat: number; velocity?: number }>,
  bpm = 120
): ArrayBuffer {
  const tpq = 480;
  const usPerQ = Math.round(60_000_000 / bpm);
  interface Ev { tick: number; bytes: number[] }
  const events: Ev[] = [
    { tick: 0, bytes: [0xff, 0x51, 0x03, (usPerQ >> 16) & 0xff, (usPerQ >> 8) & 0xff, usPerQ & 0xff] },
  ];
  for (const n of notes) {
    const t0 = Math.round(n.startBeat * tpq);
    const t1 = Math.round((n.startBeat + n.durBeat) * tpq);
    const vel = Math.max(1, Math.min(127, Math.round((n.velocity ?? 0.8) * 127)));
    events.push({ tick: t0, bytes: [0x90, n.pitch, vel] });
    events.push({ tick: t1, bytes: [0x80, n.pitch, 0] });
  }
  events.sort((a, b) => a.tick - b.tick);

  const trackData: number[] = [];
  const pushVlq = (val: number) => {
    let v = val;
    const chunks = [v & 0x7f];
    while ((v >>= 7) > 0) chunks.push((v & 0x7f) | 0x80);
    for (let i = chunks.length - 1; i >= 0; i--) trackData.push(chunks[i]);
  };
  let prevTick = 0;
  for (const ev of events) {
    pushVlq(ev.tick - prevTick);
    prevTick = ev.tick;
    trackData.push(...ev.bytes);
  }
  pushVlq(0);
  trackData.push(0xff, 0x2f, 0x00);

  const out = new Uint8Array(14 + 8 + trackData.length);
  const dv = new DataView(out.buffer);
  out.set([0x4d, 0x54, 0x68, 0x64], 0);
  dv.setUint32(4, 6, false);
  dv.setUint16(8, 0, false);
  dv.setUint16(10, 1, false);
  dv.setUint16(12, tpq, false);
  out.set([0x4d, 0x54, 0x72, 0x6b], 14);
  dv.setUint32(18, trackData.length, false);
  out.set(trackData, 22);
  return out.buffer;
}
