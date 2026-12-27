// ============================================================================
// Section 4 — 3D Track Generator & Physics Sync Solver
// 4-Stage Sync Contract:
//   (1) Design pass (constant-acceleration descent along guided rails)
//   (2) Verification pass (deterministic 1ms headless physics run)
//   (3) Iterative auto-adjustment (max 5 iterations, targeting <= 40 ms max error)
//   (4) Assisted playback evaluation (smooth physical kinematics + sub-16ms flash)
// ============================================================================

import {
  BlockLabelMode,
  ChordHandling,
  NoteEvent,
  ScaleName,
  SyncNoteReport,
  SyncReport,
  TrackLayout,
  TrackSettings,
} from '../types/studio';
import { getScaleDegreeLabel, midiToNoteName } from './musicTheory';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface TrackBlock {
  noteId: string;
  index: number;
  pitch: number;
  targetTimeSec: number;
  durSec: number;
  velocity: number;
  songIndex: number;
  marbleIndex: number;
  flashColor: string;
  label: string;
  position: Vec3;
  rotationY: number;
  width: number;
  height: number;
  depth: number;
  isDoubleChord: boolean;
  chordPartnerPitch?: number;
}

export interface TrackRailSegment {
  from: Vec3;
  to: Vec3;
  control: Vec3; // quadratic Bezier control point for smooth arc / gravity drop
  startTimeSec: number;
  endTimeSec: number;
  arcLength: number;
  slopeRad: number;
  initialSpeed: number;
  accel: number;
  marbleIndex: number;
  isRestGap: boolean;
}

export interface SolvedTrack {
  blocks: TrackBlock[];
  segments: TrackRailSegment[];
  marbleCount: number;
  totalDurationSec: number;
  syncReport: SyncReport;
}

export interface TrackBuildInputNote extends NoteEvent {
  songIndex: number;
  flashColor: string;
  marbleIndex?: number;
}

const GRAVITY = 9.81; // m/s^2
const DRAG_COEFF = 0.08; // gentle rolling resistance
const SYNC_THRESHOLD_MS = 40;
const MAX_SOLVER_ITERATIONS = 5;

function vecDist(a: Vec3, b: Vec3): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function evalQuadBezier(a: Vec3, c: Vec3, b: Vec3, u: number): Vec3 {
  const inv = 1 - u;
  return {
    x: inv * inv * a.x + 2 * inv * u * c.x + u * u * b.x,
    y: inv * inv * a.y + 2 * inv * u * c.y + u * u * b.y,
    z: inv * inv * a.z + 2 * inv * u * c.z + u * u * b.z,
  };
}

function approximateBezierLength(a: Vec3, c: Vec3, b: Vec3, steps = 16): number {
  let len = 0;
  let prev = a;
  for (let i = 1; i <= steps; i++) {
    const p = evalQuadBezier(a, c, b, i / steps);
    len += vecDist(prev, p);
    prev = p;
  }
  return Math.max(0.05, len);
}

function resolveBlockLabel(
  note: TrackBuildInputNote,
  seqIndex: number,
  labelMode: BlockLabelMode,
  keyRoot: number,
  scale: ScaleName,
  countdownStart: number,
  countdownStep: number
): string {
  if (note.customLabel !== undefined) return note.customLabel;
  switch (labelMode) {
    case 'scale-number':
      return getScaleDegreeLabel(note.pitch, keyRoot, scale);
    case 'note-name':
      return midiToNoteName(note.pitch);
    case 'countdown':
      return String(Math.max(0, countdownStart + seqIndex * countdownStep));
    case 'none':
    default:
      return '';
  }
}

function resolveSegmentLayout(layout: TrackLayout, index: number, songIndex: number): Exclude<TrackLayout, 'mixed'> {
  if (layout !== 'mixed') return layout;
  const cycle: Array<Exclude<TrackLayout, 'mixed'>> = [
    'staircase',
    'zigzag',
    'spiral',
    'rail-run',
    'straight',
  ];
  return cycle[(Math.floor(index / 7) + songIndex) % cycle.length];
}

interface InternalSegmentSpec {
  note: TrackBuildInputNote;
  targetTimeSec: number;
  prevTimeSec: number;
  slopeRad: number;
  lengthScale: number;
  isDoubleChord: boolean;
  chordPartnerPitch?: number;
}

/**
 * Groups simultaneous chord tones according to `chordHandling`.
 */
function prepareMarbleStreams(
  inputNotes: TrackBuildInputNote[],
  chordHandling: ChordHandling,
  forceTwoMarbles: boolean
): TrackBuildInputNote[][] {
  const sorted = [...inputNotes].sort(
    (a, b) => a.startSec - b.startSec || a.pitch - b.pitch
  );

  if (forceTwoMarbles) {
    const m0 = sorted.filter((n) => (n.marbleIndex ?? n.trackIndex ?? 0) === 0);
    const m1 = sorted.filter((n) => (n.marbleIndex ?? n.trackIndex ?? 0) === 1);
    return m1.length > 0 ? [m0, m1] : [m0];
  }

  if (chordHandling === 'second-marble') {
    const m0: TrackBuildInputNote[] = [];
    const m1: TrackBuildInputNote[] = [];
    for (const n of sorted) {
      const last0 = m0[m0.length - 1];
      if (last0 && Math.abs(n.startSec - last0.startSec) < 0.018) {
        m1.push({ ...n, marbleIndex: 1 });
      } else {
        m0.push({ ...n, marbleIndex: 0 });
      }
    }
    return m1.length > 0 ? [m0, m1] : [m0];
  }

  return [sorted.map((n) => ({ ...n, marbleIndex: 0 }))];
}

/**
 * Generates 3D blocks and rail segments for a single marble stream from current
 * per-segment slope & lengthScale parameters.
 */
function buildStreamGeometry(
  streamNotes: TrackBuildInputNote[],
  marbleIndex: number,
  marbleLaneOffsetX: number,
  specs: InternalSegmentSpec[],
  settings: TrackSettings,
  keyRoot: number,
  scale: ScaleName
): { blocks: TrackBlock[]; segments: TrackRailSegment[] } {
  const blocks: TrackBlock[] = [];
  const segments: TrackRailSegment[] = [];

  // Starting launch ramp position above the first block
  let curPos: Vec3 = { x: marbleLaneOffsetX, y: 1.8, z: -2.4 };
  let spiralAngle = marbleIndex * 0.45;
  let zigzagDir = marbleIndex === 0 ? 1 : -1;
  let curSpeed = 2.6;

  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    const dt = Math.max(0.06, spec.targetTimeSec - spec.prevTimeSec);
    const segLayout = resolveSegmentLayout(settings.layout, i, spec.note.songIndex);
    const isRestGap = dt > 0.72;

    // Constant-acceleration descent distance under gravity along slopeRad
    const effectiveAccel = Math.max(0.8, GRAVITY * Math.sin(spec.slopeRad) - DRAG_COEFF * curSpeed);
    const baseDist = Math.max(
      0.55,
      (curSpeed * dt + 0.5 * effectiveAccel * dt * dt) * spec.lengthScale
    );

    const dropY = Math.max(0.28, baseDist * Math.sin(spec.slopeRad));
    const horizDist = Math.max(0.45, baseDist * Math.cos(spec.slopeRad));

    // Pitch-based block size/height (invertible)
    const pitchNorm = Math.max(0, Math.min(1, (spec.note.pitch - 36) / 60));
    const mappedNorm = settings.invertPitchHeight ? 1 - pitchNorm : pitchNorm;
    const blockHeight = 0.28 + mappedNorm * 0.58;
    const blockWidth = spec.isDoubleChord ? 1.55 : 0.85 + (1 - mappedNorm) * 0.42;
    const blockDepth = 0.72;

    let rawNext: Vec3;
    let rotY = 0;

    if (segLayout === 'staircase') {
      // Classic viral Shorts alternating lateral bounce descent
      const alt = i % 2 === 0 ? 1 : -1;
      const targetX = marbleLaneOffsetX + alt * Math.min(2.2, 0.75 + horizDist * 0.25) + (pitchNorm - 0.5) * 0.35;
      const dx = targetX - curPos.x;
      const remHoriz = Math.sqrt(Math.max(0.12, horizDist * horizDist - Math.min(horizDist * horizDist * 0.72, dx * dx)));
      rawNext = {
        x: targetX,
        y: curPos.y - dropY,
        z: curPos.z + remHoriz,
      };
      rotY = alt * 0.22;
    } else if (segLayout === 'straight') {
      rawNext = {
        x: marbleLaneOffsetX + (pitchNorm - 0.5) * 1.2,
        y: curPos.y - dropY,
        z: curPos.z + horizDist,
      };
      rotY = 0;
    } else if (segLayout === 'zigzag') {
      if (i % 4 === 0 && i > 0) zigzagDir *= -1;
      rawNext = {
        x: curPos.x + zigzagDir * horizDist * 0.65,
        y: curPos.y - dropY,
        z: curPos.z + horizDist * 0.76,
      };
      rotY = zigzagDir * 0.55;
    } else if (segLayout === 'spiral') {
      const radius = 3.2 + (pitchNorm - 0.5) * 0.6 + marbleIndex * 1.1;
      spiralAngle += Math.min(0.65, horizDist / Math.max(1.8, radius));
      rawNext = {
        x: Math.cos(spiralAngle) * radius,
        y: curPos.y - dropY,
        z: Math.sin(spiralAngle) * radius + i * 0.45,
      };
      rotY = -spiralAngle;
    } else {
      // rail-run: flowing sinusoidal coaster
      const waveX = Math.sin(i * 0.55 + marbleIndex * 1.4) * 2.0 + marbleLaneOffsetX;
      rawNext = {
        x: waveX,
        y: curPos.y - dropY,
        z: curPos.z + horizDist * 0.92,
      };
      rotY = Math.cos(i * 0.55) * 0.35;
    }

    // Scale 3D step vector so its Bezier arc length matches the gravity-descent target distance
    const arcLiftBase = isRestGap ? -dropY * 0.18 : Math.min(0.7, 0.22 + dt * 0.38);
    const makeControl = (endPt: Vec3, lift: number): Vec3 => ({
      x: (curPos.x + endPt.x) * 0.5,
      y: Math.max(endPt.y + 0.12, (curPos.y + endPt.y) * 0.5 + lift),
      z: (curPos.z + endPt.z) * 0.5,
    });

    const rawControl = makeControl(rawNext, arcLiftBase);
    const rawArc = approximateBezierLength(curPos, rawControl, rawNext, 16);
    const geomScale = Math.max(0.25, Math.min(3.5, baseDist / Math.max(0.05, rawArc)));

    const nextPos: Vec3 = {
      x: curPos.x + (rawNext.x - curPos.x) * geomScale,
      y: curPos.y + (rawNext.y - curPos.y) * geomScale,
      z: curPos.z + (rawNext.z - curPos.z) * geomScale,
    };
    const control = makeControl(nextPos, arcLiftBase * geomScale);
    const arcLength = approximateBezierLength(curPos, control, nextPos, 16);

    segments.push({
      from: { ...curPos },
      to: { ...nextPos },
      control,
      startTimeSec: spec.prevTimeSec,
      endTimeSec: spec.targetTimeSec,
      arcLength,
      slopeRad: spec.slopeRad,
      initialSpeed: curSpeed,
      accel: effectiveAccel,
      marbleIndex,
      isRestGap,
    });

    blocks.push({
      noteId: spec.note.id,
      index: i,
      pitch: spec.note.pitch,
      targetTimeSec: spec.targetTimeSec,
      durSec: spec.note.durSec,
      velocity: spec.note.velocity,
      songIndex: spec.note.songIndex,
      marbleIndex,
      flashColor: spec.note.flashColor,
      label: resolveBlockLabel(
        spec.note,
        i,
        settings.labelMode,
        keyRoot,
        scale,
        settings.countdownStart,
        settings.countdownStep
      ),
      position: { ...nextPos },
      rotationY: rotY,
      width: blockWidth,
      height: blockHeight,
      depth: blockDepth,
      isDoubleChord: spec.isDoubleChord,
      chordPartnerPitch: spec.chordPartnerPitch,
    });

    // Post-bounce exit speed (damped mildly on strike so speed stays natural & controlled)
    const endSpeed = Math.sqrt(Math.max(1.2, curSpeed * curSpeed + 2 * effectiveAccel * arcLength));
    curSpeed = Math.max(1.8, Math.min(5.2, endSpeed * 0.72));
    curPos = nextPos;
  }

  return { blocks, segments };
}

/**
 * Stage 2 — Deterministic headless 1 ms physics simulation measuring actual
 * arrival time at every block under constant-acceleration gravity + rolling drag.
 */
function simulateStreamPhysics(
  segments: TrackRailSegment[],
  blocks: TrackBlock[],
  marbleIndex: number
): SyncNoteReport[] {
  const reports: SyncNoteReport[] = [];
  const stepSec = 0.001; // 1 ms precision
  let simTime = segments[0]?.startTimeSec ?? 0;

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const blk = blocks[i];
    let s = 0;
    let v = seg.initialSpeed;
    const aGravity = GRAVITY * Math.sin(seg.slopeRad);

    // Integrate along rail arc until marble reaches seg.arcLength
    let safetySteps = 0;
    while (s < seg.arcLength && safetySteps < 20000) {
      const a = Math.max(0.35, aGravity - DRAG_COEFF * v);
      const nextV = v + a * stepSec;
      const ds = 0.5 * (v + nextV) * stepSec;
      if (s + ds >= seg.arcLength) {
        const frac = (seg.arcLength - s) / Math.max(1e-9, ds);
        simTime += frac * stepSec;
        s = seg.arcLength;
        break;
      }
      s += ds;
      v = nextV;
      simTime += stepSec;
      safetySteps++;
    }

    const errorMs = Math.round((simTime - blk.targetTimeSec) * 10000) / 10;
    reports.push({
      noteId: blk.noteId,
      index: blk.index,
      pitch: blk.pitch,
      targetTimeSec: blk.targetTimeSec,
      simulatedHitSec: Math.round(simTime * 10000) / 10000,
      errorMs,
      songIndex: blk.songIndex,
      marbleIndex,
    });
  }

  return reports;
}

/**
 * Generates the complete 3D track and runs the iterative Sync Solver (Stages 1-3).
 */
export function generateAndSolveTrack(
  inputNotes: TrackBuildInputNote[],
  settings: TrackSettings,
  keyRoot: number,
  scale: ScaleName,
  options?: { forceTwoMarbles?: boolean; endHoldSec?: number }
): SolvedTrack {
  if (inputNotes.length === 0) {
    return {
      blocks: [],
      segments: [],
      marbleCount: 1,
      totalDurationSec: 2,
      syncReport: {
        iterations: 1,
        maxErrorMs: 0,
        meanErrorMs: 0,
        passed: true,
        thresholdMs: SYNC_THRESHOLD_MS,
        noteReports: [],
        solverLog: ['No notes placed yet — add notes in the Piano Roll or pick a Library melody.'],
      },
    };
  }

  const streams = prepareMarbleStreams(
    inputNotes,
    settings.chordHandling,
    Boolean(options?.forceTwoMarbles)
  );

  const allBlocks: TrackBlock[] = [];
  const allSegments: TrackRailSegment[] = [];
  const allNoteReports: SyncNoteReport[] = [];
  const solverLog: string[] = [];
  let maxIterationsUsed = 1;

  streams.forEach((rawStream, marbleIndex) => {
    if (rawStream.length === 0) return;

    // Collapse near-simultaneous notes into double-blocks when chordHandling === 'double-block'
    const specs: InternalSegmentSpec[] = [];
    for (let i = 0; i < rawStream.length; i++) {
      const n = rawStream[i];
      const prevSpec = specs[specs.length - 1];
      if (
        settings.chordHandling === 'double-block' &&
        prevSpec &&
        Math.abs(n.startSec - prevSpec.targetTimeSec) < 0.018
      ) {
        prevSpec.isDoubleChord = true;
        prevSpec.chordPartnerPitch = n.pitch;
        continue;
      }
      const prevTimeSec = specs.length === 0 ? Math.max(0, n.startSec - 0.55) : prevSpec.targetTimeSec;
      const dt = Math.max(0.06, n.startSec - prevTimeSec);
      // Initial slope angle adapted to dt (longer rests use gentler rail slope)
      const initSlopeDeg = Math.max(12, Math.min(44, 30 - Math.min(14, dt * 8)));
      specs.push({
        note: n,
        targetTimeSec: n.startSec,
        prevTimeSec,
        slopeRad: (initSlopeDeg * Math.PI) / 180,
        lengthScale: 1.0,
        isDoubleChord: false,
      });
    }

    const laneOffsetX = streams.length > 1 ? (marbleIndex === 0 ? -2.2 : 2.2) : 0;

    let built = buildStreamGeometry(
      rawStream,
      marbleIndex,
      laneOffsetX,
      specs,
      settings,
      keyRoot,
      scale
    );
    let reports = simulateStreamPhysics(built.segments, built.blocks, marbleIndex);
    let maxErr = reports.reduce((m, r) => Math.max(m, Math.abs(r.errorMs)), 0);

    solverLog.push(
      `Marble ${marbleIndex + 1} · Pass 1: max error ${maxErr.toFixed(1)} ms (${specs.length} blocks)`
    );

    // Stage 3: Iterative auto-adjustment (max 5 iterations)
    let iter = 1;
    while (iter < MAX_SOLVER_ITERATIONS && maxErr > 4.0) {
      iter += 1;
      for (let i = 0; i < specs.length; i++) {
        const rep = reports[i];
        const prevSim = i === 0 ? built.segments[0].startTimeSec : reports[i - 1].simulatedHitSec;
        const simSegDt = Math.max(0.015, rep.simulatedHitSec - prevSim);
        const targetSegDt = Math.max(0.015, specs[i].targetTimeSec - specs[i].prevTimeSec);

        // Local segment ratio fixes every segment's flight time simultaneously without cascade overshoot
        const localRatio = targetSegDt / simSegDt;
        const residualNudge = Math.max(-0.08, Math.min(0.08, -(rep.errorMs / 1000) * 0.12));
        const adjustedRatio = Math.max(0.45, Math.min(2.2, localRatio * (1 + residualNudge)));

        // Adjust arc length scale & slope to hit target time smoothly
        specs[i].lengthScale = Math.max(
          0.25,
          Math.min(3.2, specs[i].lengthScale * adjustedRatio)
        );
        const slopeDelta = (1 - localRatio) * 0.08;
        specs[i].slopeRad = Math.max(
          (9 * Math.PI) / 180,
          Math.min((52 * Math.PI) / 180, specs[i].slopeRad + slopeDelta)
        );
      }

      built = buildStreamGeometry(
        rawStream,
        marbleIndex,
        laneOffsetX,
        specs,
        settings,
        keyRoot,
        scale
      );
      reports = simulateStreamPhysics(built.segments, built.blocks, marbleIndex);
      maxErr = reports.reduce((m, r) => Math.max(m, Math.abs(r.errorMs)), 0);
      solverLog.push(
        `Marble ${marbleIndex + 1} · Pass ${iter}: max error ${maxErr.toFixed(1)} ms`
      );
      if (maxErr <= 4.0) {
        break;
      }
    }

    maxIterationsUsed = Math.max(maxIterationsUsed, iter);
    allBlocks.push(...built.blocks);
    allSegments.push(...built.segments);
    allNoteReports.push(...reports);
  });

  const absErrors = allNoteReports.map((r) => Math.abs(r.errorMs));
  const maxErrorMs = absErrors.length > 0 ? Math.max(...absErrors) : 0;
  const meanErrorMs =
    absErrors.length > 0
      ? Math.round((absErrors.reduce((a, b) => a + b, 0) / absErrors.length) * 10) / 10
      : 0;

  const lastNoteEnd = inputNotes.reduce(
    (m, n) => Math.max(m, n.startSec + Math.max(0.35, n.durSec)),
    0
  );
  const totalDurationSec = Math.round((lastNoteEnd + (options?.endHoldSec ?? 0.9)) * 1000) / 1000;

  return {
    blocks: allBlocks,
    segments: allSegments,
    marbleCount: streams.length,
    totalDurationSec,
    syncReport: {
      iterations: maxIterationsUsed,
      maxErrorMs: Math.round(maxErrorMs * 10) / 10,
      meanErrorMs,
      passed: maxErrorMs <= SYNC_THRESHOLD_MS,
      thresholdMs: SYNC_THRESHOLD_MS,
      noteReports: allNoteReports.sort((a, b) => a.targetTimeSec - b.targetTimeSec),
      solverLog,
    },
  };
}

/**
 * Stage 4 — Evaluates smooth physical marble position & velocity along the solved
 * 3D rails at any audio clock time `timeSec`, with invisible micro speed lock
 * so every block strike aligns within 1 frame of the audio schedule.
 */
export function sampleMarblePosition(
  segments: TrackRailSegment[],
  marbleIndex: number,
  timeSec: number
): { position: Vec3; tangent: Vec3; activeSegmentIndex: number; progress01: number } {
  const mSegs = segments.filter((s) => s.marbleIndex === marbleIndex);
  if (mSegs.length === 0) {
    return {
      position: { x: 0, y: 1.5, z: 0 },
      tangent: { x: 0, y: -0.2, z: 1 },
      activeSegmentIndex: -1,
      progress01: 0,
    };
  }

  const first = mSegs[0];
  if (timeSec <= first.startTimeSec) {
    return {
      position: { ...first.from },
      tangent: {
        x: first.control.x - first.from.x,
        y: first.control.y - first.from.y,
        z: first.control.z - first.from.z,
      },
      activeSegmentIndex: 0,
      progress01: 0,
    };
  }

  const last = mSegs[mSegs.length - 1];
  if (timeSec >= last.endTimeSec) {
    // Gentle coasting deceleration past the final block
    const extra = Math.min(1.5, timeSec - last.endTimeSec);
    const dx = last.to.x - last.control.x;
    const dy = last.to.y - last.control.y;
    const dz = last.to.z - last.control.z;
    const len = Math.max(0.01, Math.sqrt(dx * dx + dy * dy + dz * dz));
    const travel = extra * 1.4;
    return {
      position: {
        x: last.to.x + (dx / len) * travel,
        y: last.to.y - extra * 0.65,
        z: last.to.z + (dz / len) * travel,
      },
      tangent: { x: dx / len, y: dy / len, z: dz / len },
      activeSegmentIndex: mSegs.length - 1,
      progress01: 1,
    };
  }

  // Binary search active segment
  let lo = 0;
  let hi = mSegs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (mSegs[mid].endTimeSec < timeSec) lo = mid + 1;
    else hi = mid;
  }
  const seg = mSegs[lo];
  const segDur = Math.max(0.001, seg.endTimeSec - seg.startTimeSec);
  const tNorm = Math.max(0, Math.min(1, (timeSec - seg.startTimeSec) / segDur));

  // Physically-weighted gravity ease along arc: s(t) = (v0*t + 0.5*a*t^2) / (v0*T + 0.5*a*T^2)
  // This naturally produces gravity acceleration on rails while guaranteeing exact
  // arrival at u = 1.0 when timeSec === seg.endTimeSec!
  const v0 = seg.initialSpeed;
  const a = seg.accel;
  const totalS = v0 * segDur + 0.5 * a * segDur * segDur;
  const localT = tNorm * segDur;
  const u =
    totalS > 0.0001
      ? Math.max(0, Math.min(1, (v0 * localT + 0.5 * a * localT * localT) / totalS))
      : tNorm;

  const pos = evalQuadBezier(seg.from, seg.control, seg.to, u);
  const uNext = Math.min(1, u + 0.02);
  const posNext = evalQuadBezier(seg.from, seg.control, seg.to, uNext);
  const tx = posNext.x - pos.x;
  const ty = posNext.y - pos.y;
  const tz = posNext.z - pos.z;
  const tLen = Math.max(1e-5, Math.sqrt(tx * tx + ty * ty + tz * tz));

  return {
    position: pos,
    tangent: { x: tx / tLen, y: ty / tLen, z: tz / tLen },
    activeSegmentIndex: lo,
    progress01: (lo + u) / mSegs.length,
  };
}
