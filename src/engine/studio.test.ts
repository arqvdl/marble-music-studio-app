// ============================================================================
// Section 8 — Automated Acceptance & Unit Test Suite (node:test)
// Covers T1, T2, T3 kinematics, T4 FX sends & IR, T5 Comparison, T7 Route D,
// T8 Round-trip JSON + missing audio, T9 10-step Undo/Redo, MIDI Parser.
// ============================================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import { LIBRARY_MELODIES, instantiateLibraryMelody } from './library';
import {
  addNote,
  createHistory,
  duplicateNotes,
  humanizeNotes,
  invertNotesAroundPitch,
  moveNotes,
  pushHistory,
  quantizeNotesWithStrength,
  redoHistory,
  removeNotes,
  resizeNotesDuration,
  reverseNotesInTime,
  stretchNotesInTime,
  transposeNotes,
  undoHistory,
  updateNoteFields,
} from './noteOperations';
import { generateAndSolveTrack, sampleMarblePosition } from './trackSolver';
import { generateImpulseResponseData, MarbleAudioEngine } from './audioEngine';
import { DEFAULT_AUDIO_FX } from './audioPresets';
import {
  buildPublishingHelper,
  compileModeTimeline,
  createDefaultProject,
  deserializeProject,
  serializeProject,
} from './projectStorage';
import { buildTestMidiBuffer, parseMidiBuffer } from './midiParser';
import { extractMelodyFromPCM } from './pitchExtractor';

test('T1: Editor freedom — drag up 1 octave + 0.5s later, disable snap, place off-grid note', () => {
  const mel = LIBRARY_MELODIES[0];
  let notes = instantiateLibraryMelody(mel);
  const first = notes[0];
  const origPitch = first.pitch;
  const origStart = first.startSec;

  // Drag up 12 semitones and +0.5s later
  notes = moveNotes(notes, new Set([first.id]), 12, 0.5, 'off', mel.bpm);
  const moved = notes.find((n) => n.id === first.id)!;
  assert.equal(moved.pitch, origPitch + 12);
  assert.ok(Math.abs(moved.startSec - (origStart + 0.5)) < 0.002);

  // Place off-grid note at 1.373s with snap OFF
  const offGrid = {
    id: 'offgrid_1',
    pitch: 73,
    startSec: 1.373,
    durSec: 0.215,
    velocity: 0.9,
    reverbSend: 0.2,
    echoSend: 0.1,
  };
  notes = addNote(notes, offGrid);
  const found = notes.find((n) => n.id === 'offgrid_1')!;
  assert.equal(found.startSec, 1.373);
  assert.equal(found.pitch, 73);

  // Verify track & sync solver immediately reflect the edits
  const solved = generateAndSolveTrack(
    notes.map((n) => ({ ...n, songIndex: 0, flashColor: '#ffd43b' })),
    createDefaultProject().track,
    0,
    'major'
  );
  const offBlock = solved.blocks.find((b) => b.noteId === 'offgrid_1');
  assert.ok(offBlock, 'Off-grid note appears as a 3D track block');
  assert.equal(offBlock!.targetTimeSec, 1.373);
});

test('T2: Sync solver — 20-note library melody at 120 BPM <= 40ms in <= 5 iterations', () => {
  const mel = LIBRARY_MELODIES[0]; // 120 BPM
  const notes20 = instantiateLibraryMelody(mel).slice(0, 20);
  assert.equal(notes20.length, 20);

  const solved = generateAndSolveTrack(
    notes20.map((n) => ({ ...n, songIndex: 0, flashColor: '#ffd43b' })),
    createDefaultProject().track,
    mel.keyRoot,
    mel.scale
  );

  assert.equal(solved.syncReport.passed, true);
  assert.ok(
    solved.syncReport.iterations <= 5,
    `Expected <= 5 iterations, got ${solved.syncReport.iterations}`
  );
  assert.ok(
    solved.syncReport.maxErrorMs <= 40,
    `Expected maxErrorMs <= 40, got ${solved.syncReport.maxErrorMs}`
  );
  assert.equal(solved.syncReport.noteReports.length, 20);
});

test('T3: Playback kinematics & instrumented flash timing >= 95% within 16ms frame', () => {
  const mel = LIBRARY_MELODIES[0];
  const notes = instantiateLibraryMelody(mel).slice(0, 20);
  const solved = generateAndSolveTrack(
    notes.map((n) => ({ ...n, songIndex: 0, flashColor: '#ffd43b' })),
    createDefaultProject().track,
    mel.keyRoot,
    mel.scale
  );

  // Simulate 60fps frame loop triggering flashes at songSec >= targetTimeSec - 0.004
  const frameDt = 1 / 60;
  const triggered = new Set<string>();
  const deltasMs: number[] = [];

  for (let t = 0; t <= solved.totalDurationSec; t += frameDt) {
    // Ensure marble position stays finite and smooth
    const sample = sampleMarblePosition(solved.segments, 0, t);
    assert.ok(Number.isFinite(sample.position.x) && Number.isFinite(sample.position.y));
    for (const blk of solved.blocks) {
      if (!triggered.has(blk.noteId) && t - blk.targetTimeSec >= -0.004) {
        triggered.add(blk.noteId);
        deltasMs.push(Math.abs((t - blk.targetTimeSec) * 1000));
      }
    }
  }

  assert.equal(triggered.size, solved.blocks.length);
  const within16 = deltasMs.filter((d) => d <= 16).length;
  const pct = (within16 / deltasMs.length) * 100;
  assert.ok(pct >= 95, `Expected >=95% within 16ms, got ${pct.toFixed(1)}%`);
});

test('T4: Reverb IR generation & per-note send isolation (1 wet note, others dry)', () => {
  const ir = generateImpulseResponseData(44100, 6.0, 80, 35);
  assert.equal(ir.left.length, Math.floor(44100 * 6.0));
  assert.equal(ir.right.length, Math.floor(44100 * 6.0));

  // Verify non-zero tail energy around 3 seconds
  let midEnergy = 0;
  for (let i = 44100 * 2; i < 44100 * 2 + 2000; i++) {
    midEnergy += ir.left[i] * ir.left[i];
  }
  assert.ok(midEnergy > 0.0001, '6s impulse response must retain audible tail');

  const fxWet = { ...DEFAULT_AUDIO_FX, reverbWet: 80, reverbDecay: 6.0 };
  const wetNoteGains = MarbleAudioEngine.computeNoteSendGains(
    { reverbSend: 0.8, echoSend: 0 },
    fxWet
  );
  const dryNoteGains = MarbleAudioEngine.computeNoteSendGains(
    { reverbSend: 0, echoSend: 0 },
    fxWet
  );

  assert.ok(wetNoteGains.reverbSendGain > 0.7, 'Selected wet note feeds reverb strongly');
  assert.equal(dryNoteGains.reverbSendGain, 0, 'Dry notes send exactly 0 to reverb');
});

test('T5: Comparison mode — 3 songs, labels 1/2/3, 3 flash colours, runtime = sum +/- 0.5s', () => {
  const project = createDefaultProject();
  project.modeSettings.mode = 'comparison';
  project.overlays.title.text = 'Which Hit Hits Harder?';

  const compiled = compileModeTimeline(project);
  assert.equal(compiled.songSpans.length, 3);
  assert.deepEqual(
    compiled.songSpans.map((s) => s.numberLabel),
    [1, 2, 3]
  );
  const uniqueColors = new Set(compiled.songSpans.map((s) => s.flashColor));
  assert.equal(uniqueColors.size, 3);

  const sumSpans = compiled.songSpans.reduce(
    (sum, s) => sum + (s.endSec - s.startSec),
    0
  );
  const diff = Math.abs(
    compiled.totalDurationSec - (sumSpans + project.modeSettings.comparisonEndVoteSec)
  );
  assert.ok(diff <= 0.05, `Runtime mismatch: ${diff}`);

  const pub = buildPublishingHelper(project, compiled);
  assert.ok(pub.description.includes('1.'));
  assert.ok(pub.description.includes('2.'));
  assert.ok(pub.description.includes('3.'));
});

test('T7: Route D approximate YIN pitch extraction detects synthetic sine melody with confidence', () => {
  const sr = 44100;
  // Build 1.5s buffer: 0.5s of A4 (440 Hz), 0.1s silence, 0.5s of C5 (523.25 Hz), 0.4s silence
  const buf = new Float32Array(Math.floor(sr * 1.5));
  for (let i = 0; i < Math.floor(sr * 0.5); i++) {
    buf[i] = 0.45 * Math.sin((2 * Math.PI * 440 * i) / sr);
  }
  const s2 = Math.floor(sr * 0.6);
  for (let i = 0; i < Math.floor(sr * 0.5); i++) {
    buf[s2 + i] = 0.45 * Math.sin((2 * Math.PI * 523.25 * i) / sr);
  }

  const res = extractMelodyFromPCM(buf, sr, 10);
  assert.ok(res.notes.length >= 2, `Expected >= 2 detected notes, got ${res.notes.length}`);
  assert.equal(res.notes[0].pitch, 69); // A4
  assert.equal(res.notes[1].pitch, 72); // C5
  assert.ok(typeof res.notes[0].confidence === 'number' && res.notes[0].confidence > 0.7);
});

test('T8: Project round-trip JSON preserves FX chain, per-note sends & flags missing audio', () => {
  const project = createDefaultProject();
  project.audioFX.reverbWet = 80;
  project.audioFX.reverbDecay = 6.0;
  project.notes[0].reverbSend = 0.92;
  project.notes[0].echoSend = 0.64;
  project.audioAsset = {
    name: 'demo-song.mp3',
    durationSec: 28.4,
    isApproximateExtraction: true,
  };

  const json = serializeProject(project);
  const { project: restored, needsAudioRepick } = deserializeProject(json);

  assert.equal(restored.audioFX.reverbWet, 80);
  assert.equal(restored.audioFX.reverbDecay, 6.0);
  assert.equal(restored.notes[0].reverbSend, 0.92);
  assert.equal(restored.notes[0].echoSend, 0.64);
  assert.equal(needsAudioRepick, true);
  assert.equal(restored.audioAsset?.missingAfterReload, true);
});

test('T9: Undo/redo across 10 mixed editor actions returns exact prior state', () => {
  const initial = instantiateLibraryMelody(LIBRARY_MELODIES[0]).slice(0, 12);
  const snapshotBefore = JSON.stringify(initial);
  let hist = createHistory(initial);
  const id0 = initial[0].id;
  const id1 = initial[1].id;

  // 10 distinct mixed editor actions
  hist = pushHistory(hist, addNote(hist.present, { id: 'u_add', pitch: 72, startSec: 5.5, durSec: 0.4, velocity: 0.8, reverbSend: 0.2, echoSend: 0.1 }));
  hist = pushHistory(hist, moveNotes(hist.present, new Set([id0]), 5, 0.25, 'off', 120));
  hist = pushHistory(hist, resizeNotesDuration(hist.present, new Set([id1]), 0.3, 'off', 120));
  hist = pushHistory(hist, updateNoteFields(hist.present, new Set([id0]), { velocity: 0.42, reverbSend: 0.85 }));
  hist = pushHistory(hist, transposeNotes(hist.present, new Set(), 2));
  hist = pushHistory(hist, invertNotesAroundPitch(hist.present, new Set([id0, id1]), 66));
  hist = pushHistory(hist, reverseNotesInTime(hist.present, new Set()));
  hist = pushHistory(hist, stretchNotesInTime(hist.present, new Set(), 1.25));
  hist = pushHistory(hist, humanizeNotes(hist.present, new Set(), 0.5, 12345));
  hist = pushHistory(hist, quantizeNotesWithStrength(hist.present, new Set(), '1/16', 120, 70));

  const snapshotAfter10 = JSON.stringify(hist.present);
  assert.notEqual(snapshotAfter10, snapshotBefore);

  // Undo 10 times
  for (let i = 0; i < 10; i++) hist = undoHistory(hist);
  assert.equal(JSON.stringify(hist.present), snapshotBefore);

  // Redo 10 times
  for (let i = 0; i < 10; i++) hist = redoHistory(hist);
  assert.equal(JSON.stringify(hist.present), snapshotAfter10);

  // Extra check: duplicate + remove
  const dup = duplicateNotes(hist.present, new Set([id0]), () => 'dup_x');
  assert.equal(dup.notes.length, hist.present.length + 1);
  const cleaned = removeNotes(dup.notes, new Set(['dup_x']));
  assert.equal(cleaned.length, hist.present.length);
});

test('Route A: Binary MIDI parser parses synthesized Type-0 .mid file accurately', () => {
  const midiBuf = buildTestMidiBuffer(
    [
      { pitch: 60, startBeat: 0, durBeat: 1, velocity: 0.8 },
      { pitch: 64, startBeat: 1, durBeat: 1, velocity: 0.85 },
      { pitch: 67, startBeat: 2, durBeat: 2, velocity: 0.9 },
    ],
    120
  );
  const parsed = parseMidiBuffer(midiBuf, 'triad.mid');
  assert.equal(parsed.bpm, 120);
  assert.equal(parsed.tracks.length, 1);
  assert.equal(parsed.tracks[0].noteCount, 3);
  assert.equal(parsed.tracks[0].notes[0].pitch, 60);
  assert.equal(parsed.tracks[0].notes[1].startSec, 0.5);
  assert.equal(parsed.tracks[0].notes[2].durSec, 1.0);
});
