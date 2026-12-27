// ============================================================================
// Sections 6, 7, 8 — Project Factory, Mode Timeline Compiler, Publishing Helper
// & LocalStorage / JSON Round-Trip Persistence
// ============================================================================

import {
  ComparisonSongSlot,
  InstrumentType,
  NoteEvent,
  StudioProject,
} from '../types/studio';
import { DEFAULT_AUDIO_FX } from './audioPresets';
import { instantiateLibraryMelody, LIBRARY_MELODIES } from './library';
import { COMPARISON_FLASH_PALETTE, LOOK_PRESETS } from './lookPresets';
import { shiftNotesForTrim } from './noteOperations';
import { TrackBuildInputNote } from './trackSolver';
import { PlaybackTimelineNote } from './audioEngine';

export const PROJECT_STORAGE_KEY = 'marble_music_studio_project_v1';
export const PROJECT_SCHEMA_VERSION = 1;

export interface ActiveModeSongSpan {
  songIndex: number;
  numberLabel: number;
  title: string;
  startSec: number;
  endSec: number;
  flashColor: string;
  instrument: InstrumentType;
}

export interface CompiledModeTimeline {
  trackNotes: TrackBuildInputNote[];
  audioNotes: PlaybackTimelineNote[];
  songSpans: ActiveModeSongSpan[];
  totalDurationSec: number;
  endVoteStartSec: number | null;
  forceTwoMarbles: boolean;
  effectiveTitle: string;
}

export function createDefaultComparisonSlots(): ComparisonSongSlot[] {
  const picks = [
    LIBRARY_MELODIES[0], // Ode to Joy
    LIBRARY_MELODIES[1], // Fur Elise
    LIBRARY_MELODIES[8], // Crystal Cascade
  ];
  return picks.map((mel, idx) => {
    const notes = instantiateLibraryMelody(mel);
    const maxEnd = notes.reduce((m, n) => Math.max(m, n.startSec + n.durSec), 4);
    return {
      id: `slot_${idx + 1}_${mel.id}`,
      title: mel.title.replace(/\s*\([^)]*\)/g, ''),
      sourceLibraryId: mel.id,
      bpm: mel.bpm,
      instrument: mel.defaultInstrument,
      flashColor: COMPARISON_FLASH_PALETTE[idx % COMPARISON_FLASH_PALETTE.length],
      notes,
      trimStart: 0,
      trimEnd: Math.min(10, Math.round((maxEnd + 0.4) * 10) / 10),
    };
  });
}

export function createDefaultProject(): StudioProject {
  const defaultMel = LIBRARY_MELODIES[0]; // Ode to Joy (30 notes at 120 BPM)
  const raceMelB = LIBRARY_MELODIES[8]; // Crystal Cascade
  const notes = instantiateLibraryMelody(defaultMel);
  const raceNotesB = instantiateLibraryMelody(raceMelB).map((n) => ({
    ...n,
    trackIndex: 1,
  }));
  const maxEnd = notes.reduce((m, n) => Math.max(m, n.startSec + n.durSec), 12);

  return {
    version: PROJECT_SCHEMA_VERSION,
    title: defaultMel.title,
    source: 'library',
    bpm: defaultMel.bpm,
    trimStartSec: 0,
    trimEndSec: Math.max(10, Math.min(60, Math.ceil(maxEnd + 1))),
    instrument: defaultMel.defaultInstrument,
    notes,
    raceNotesB,
    raceTitleB: raceMelB.title,
    raceInstrumentB: raceMelB.defaultInstrument,
    comparisonSongs: createDefaultComparisonSlots(),
    audioFX: { ...DEFAULT_AUDIO_FX },
    userFXPresets: [],
    trackFXOverrides: {
      0: {
        instrument: defaultMel.defaultInstrument,
        reverbWetScale: 1,
        echoWetScale: 1,
        brightnessOffset: 0,
        volumeScale: 1,
      },
      1: {
        instrument: raceMelB.defaultInstrument,
        reverbWetScale: 1,
        echoWetScale: 1,
        brightnessOffset: 0,
        volumeScale: 1,
      },
    },
    editor: {
      snap: '1/8',
      keyRoot: defaultMel.keyRoot,
      scale: defaultMel.scale,
      showScaleHelper: true,
      zoomX: 140,
      zoomY: 20,
    },
    track: {
      layout: 'staircase',
      invertPitchHeight: false,
      labelMode: 'scale-number',
      chordHandling: 'double-block',
      countdownStart: 100,
      countdownStep: -1,
    },
    look: {
      ...LOOK_PRESETS[0].settings,
      seed: 1042,
    },
    overlays: {
      title: {
        id: 'title',
        text: 'Can you name this classic melody?',
        visible: true,
        xPct: 50,
        yPct: 16,
        fontSize: 54,
        outlineWidth: 7,
        opacity: 1,
      },
      songLabel: {
        id: 'songLabel',
        text: '1 - Ode to Joy',
        visible: true,
        xPct: 50,
        yPct: 27,
        fontSize: 38,
        outlineWidth: 5,
        opacity: 0.96,
      },
      watermark: {
        id: 'watermark',
        text: '@marblemusicstudio',
        visible: true,
        xPct: 82,
        yPct: 92,
        fontSize: 26,
        outlineWidth: 4,
        opacity: 0.65,
        placement: 'overlay',
      },
    },
    modeSettings: {
      mode: 'single',
      guessRevealAtEnd: true,
      comparisonEqualTrim: false,
      comparisonEndVoteSec: 0.5,
      raceShowProgressDots: true,
    },
    camera: {
      mode: 'follow',
      distance: 8.6,
      height: 4.8,
      smoothing: 0.28,
      fov: 48,
    },
    exportSettings: {
      aspect: '9:16',
      fps: 60,
      showSafeZones: false,
      includeUploadedAudio: true,
      synthMixWithAudio: true,
    },
    audioAsset: null,
  };
}

/**
 * Compiles the active timeline for Single, Comparison, Guess, Race, or Countdown
 * without ever mutating or deleting the project's stored notes, look, or audio settings.
 */
export function compileModeTimeline(project: StudioProject): CompiledModeTimeline {
  const mode = project.modeSettings.mode;

  if (mode === 'comparison') {
    const slots = project.comparisonSongs.slice(0, 4);
    const equalLen = project.modeSettings.comparisonEqualTrim
      ? Math.max(
          2.5,
          Math.min(
            ...slots.map((s) => Math.max(2.5, s.trimEnd - s.trimStart))
          )
        )
      : null;

    let cursor = 0;
    const trackNotes: TrackBuildInputNote[] = [];
    const audioNotes: PlaybackTimelineNote[] = [];
    const songSpans: ActiveModeSongSpan[] = [];

    slots.forEach((slot, idx) => {
      const slotEnd = equalLen !== null ? slot.trimStart + equalLen : slot.trimEnd;
      const trimmed = shiftNotesForTrim(slot.notes, slot.trimStart, slotEnd);
      const rawDur =
        equalLen !== null
          ? equalLen
          : Math.max(
              1.5,
              Math.min(
                slot.trimEnd - slot.trimStart,
                trimmed.reduce((m, n) => Math.max(m, n.startSec + n.durSec), 1.5) + 0.35
              )
            );

      const startOffset = cursor;
      for (const n of trimmed) {
        const shiftedStart = Math.round((startOffset + n.startSec) * 1000) / 1000;
        trackNotes.push({
          ...n,
          id: `cmp_${idx}_${n.id}`,
          startSec: shiftedStart,
          songIndex: idx,
          flashColor: slot.flashColor,
          marbleIndex: 0,
        });
        audioNotes.push({
          ...n,
          id: `cmp_${idx}_${n.id}`,
          startSec: shiftedStart,
          instrument: slot.instrument,
          songIndex: idx,
        });
      }

      const endSec = Math.round((startOffset + rawDur) * 1000) / 1000;
      songSpans.push({
        songIndex: idx,
        numberLabel: idx + 1,
        title: slot.title,
        startSec: startOffset,
        endSec,
        flashColor: slot.flashColor,
        instrument: slot.instrument,
      });
      cursor = endSec;
    });

    const voteSec = Math.max(0.5, project.modeSettings.comparisonEndVoteSec);
    const totalDurationSec = Math.round((cursor + voteSec) * 1000) / 1000;

    return {
      trackNotes,
      audioNotes,
      songSpans,
      totalDurationSec,
      endVoteStartSec: cursor,
      forceTwoMarbles: false,
      effectiveTitle:
        project.overlays.title.text.trim() || 'Which Melody Hits Harder?',
    };
  }

  if (mode === 'race') {
    const notesA = shiftNotesForTrim(project.notes, project.trimStartSec, project.trimEndSec);
    const notesB = shiftNotesForTrim(project.raceNotesB, 0, Math.max(10, project.trimEndSec - project.trimStartSec));
    const colorA = project.look.flashColor;
    const colorB = project.look.marbleColor2;

    const trackNotes: TrackBuildInputNote[] = [
      ...notesA.map((n) => ({
        ...n,
        id: `raceA_${n.id}`,
        songIndex: 0,
        flashColor: colorA,
        marbleIndex: 0,
        trackIndex: 0,
      })),
      ...notesB.map((n) => ({
        ...n,
        id: `raceB_${n.id}`,
        songIndex: 1,
        flashColor: colorB,
        marbleIndex: 1,
        trackIndex: 1,
      })),
    ];

    const audioNotes: PlaybackTimelineNote[] = [
      ...notesA.map((n) => ({
        ...n,
        id: `raceA_${n.id}`,
        instrument: project.instrument,
        songIndex: 0,
        trackIndex: 0,
      })),
      ...notesB.map((n) => ({
        ...n,
        id: `raceB_${n.id}`,
        instrument: project.raceInstrumentB,
        songIndex: 1,
        trackIndex: 1,
      })),
    ];

    const endSec = Math.max(
      2,
      trackNotes.reduce((m, n) => Math.max(m, n.startSec + n.durSec), 2) + 0.9
    );

    return {
      trackNotes,
      audioNotes,
      songSpans: [
        {
          songIndex: 0,
          numberLabel: 1,
          title: `${project.title} vs ${project.raceTitleB}`,
          startSec: 0,
          endSec,
          flashColor: colorA,
          instrument: project.instrument,
        },
      ],
      totalDurationSec: Math.round(endSec * 1000) / 1000,
      endVoteStartSec: null,
      forceTwoMarbles: true,
      effectiveTitle: project.overlays.title.text,
    };
  }

  // Single, Guess, Countdown
  const trimmed = shiftNotesForTrim(project.notes, project.trimStartSec, project.trimEndSec);
  const trackNotes: TrackBuildInputNote[] = trimmed.map((n, idx) => ({
    ...n,
    songIndex: 0,
    flashColor: project.look.flashColor,
    marbleIndex: 0,
    customLabel:
      mode === 'countdown'
        ? String(
            Math.max(
              0,
              project.track.countdownStart + idx * project.track.countdownStep
            )
          )
        : n.customLabel,
  }));

  const audioNotes: PlaybackTimelineNote[] = trimmed.map((n) => ({
    ...n,
    instrument: project.instrument,
    songIndex: 0,
  }));

  const maxNoteEnd = trimmed.reduce(
    (m, n) => Math.max(m, n.startSec + Math.max(0.3, n.durSec)),
    0
  );
  const excerptLimit = Math.max(2, project.trimEndSec - project.trimStartSec);
  const totalDurationSec = Math.round(
    Math.min(excerptLimit + 0.8, Math.max(2, maxNoteEnd + 0.85)) * 1000
  ) / 1000;

  return {
    trackNotes,
    audioNotes,
    songSpans: [
      {
        songIndex: 0,
        numberLabel: 1,
        title: project.title,
        startSec: 0,
        endSec: totalDurationSec,
        flashColor: project.look.flashColor,
        instrument: project.instrument,
      },
    ],
    totalDurationSec,
    endVoteStartSec: null,
    forceTwoMarbles: false,
    effectiveTitle: project.overlays.title.text,
  };
}

export interface PublishingPack {
  suggestedTitle: string;
  description: string;
  hashtags: string;
  pinnedComment: string;
}

export function buildPublishingHelper(
  project: StudioProject,
  compiled: CompiledModeTimeline
): PublishingPack {
  const mode = project.modeSettings.mode;
  if (mode === 'comparison') {
    const listLines = compiled.songSpans
      .map((s) => `${s.numberLabel}. ${s.title} (${s.instrument})`)
      .join('\n');
    return {
      suggestedTitle: `${project.overlays.title.text || 'Which Melody Hits Harder?'} 🎵 #shorts`,
      description: `Comparing ${compiled.songSpans.length} iconic melodies on a synchronized 3D marble track:\n\n${listLines}\n\nCreated with Marble Music Studio.`,
      hashtags: '#marblemusic #musiccomparison #3dmusic #satisfying #shorts #melody',
      pinnedComment: `Vote below! Which marble melody won — ${compiled.songSpans
        .map((s) => `${s.numberLabel} (${s.title})`)
        .join(' or ')}? Drop the number in the comments!`,
    };
  }
  if (mode === 'guess') {
    return {
      suggestedTitle: `${project.overlays.title.text || 'Guess the Song from the Marble Track!'} 👀 #shorts`,
      description: `Can you recognize this melody before the marble reaches the bottom? Listen closely to the notes!\n\nAnswer is in the pinned comment.`,
      hashtags: '#guessthesong #marblemusic #musicquiz #satisfying #shorts',
      pinnedComment: `Answer reveal: "${project.title}"! How many seconds did it take you to guess it?`,
    };
  }
  if (mode === 'race') {
    return {
      suggestedTitle: `Marble Race: ${project.title} vs ${project.raceTitleB}! 🏁 #shorts`,
      description: `Two marbles, two melodies, side-by-side 3D tracks:\n1. ${project.title}\n2. ${project.raceTitleB}\n\nWhich marble sounded better?`,
      hashtags: '#marblerace #marblemusic #satisfying #3danimation #shorts',
      pinnedComment: `Team Marble 1 (${project.title}) or Team Marble 2 (${project.raceTitleB})? Comment your pick!`,
    };
  }
  if (mode === 'countdown') {
    return {
      suggestedTitle: `${project.overlays.title.text || 'Satisfying Marble Countdown'} (${project.title}) #shorts`,
      description: `Wait for the countdown block to hit zero on "${project.title}"! Built in Marble Music Studio.`,
      hashtags: '#countdown #marblemusic #satisfying #musicbox #shorts',
      pinnedComment: `Did you watch all the way to the final block? Request the next song below!`,
    };
  }
  return {
    suggestedTitle: `${project.overlays.title.text || project.title} 🎵 #shorts`,
    description: `Synchronized 3D marble music performance of "${project.title}" at ${project.bpm} BPM (${project.instrument}).`,
    hashtags: '#marblemusic #satisfying #3dmusic #piano #shorts',
    pinnedComment: `What melody should the marble play next? Drop your request below!`,
  };
}

// --- Round-Trip Persistence (localStorage + JSON Export/Import) ---
export function serializeProject(project: StudioProject): string {
  return JSON.stringify(project, null, 2);
}

export function deserializeProject(jsonText: string): {
  project: StudioProject;
  needsAudioRepick: boolean;
} {
  const parsed = JSON.parse(jsonText) as Partial<StudioProject>;
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.notes)) {
    throw new Error('Invalid Marble Music Studio project file (missing notes array).');
  }
  const base = createDefaultProject();
  const merged: StudioProject = {
    ...base,
    ...parsed,
    audioFX: { ...base.audioFX, ...(parsed.audioFX ?? {}) },
    editor: { ...base.editor, ...(parsed.editor ?? {}) },
    track: { ...base.track, ...(parsed.track ?? {}) },
    look: { ...base.look, ...(parsed.look ?? {}) },
    overlays: {
      title: { ...base.overlays.title, ...(parsed.overlays?.title ?? {}) },
      songLabel: { ...base.overlays.songLabel, ...(parsed.overlays?.songLabel ?? {}) },
      watermark: { ...base.overlays.watermark, ...(parsed.overlays?.watermark ?? {}) },
    },
    modeSettings: { ...base.modeSettings, ...(parsed.modeSettings ?? {}) },
    camera: { ...base.camera, ...(parsed.camera ?? {}) },
    exportSettings: { ...base.exportSettings, ...(parsed.exportSettings ?? {}) },
    notes: parsed.notes.map((n: NoteEvent) => ({
      ...n,
      reverbSend: typeof n.reverbSend === 'number' ? n.reverbSend : 0.25,
      echoSend: typeof n.echoSend === 'number' ? n.echoSend : 0.15,
    })),
    userFXPresets: Array.isArray(parsed.userFXPresets) ? parsed.userFXPresets : [],
    trackFXOverrides: {
      ...base.trackFXOverrides,
      ...(parsed.trackFXOverrides ?? {}),
    },
    comparisonSongs:
      Array.isArray(parsed.comparisonSongs) && parsed.comparisonSongs.length >= 2
        ? parsed.comparisonSongs
        : base.comparisonSongs,
    raceNotesB: Array.isArray(parsed.raceNotesB) ? parsed.raceNotesB : base.raceNotesB,
  };

  const needsAudioRepick = Boolean(merged.audioAsset);
  if (needsAudioRepick && merged.audioAsset) {
    merged.audioAsset = {
      ...merged.audioAsset,
      missingAfterReload: true,
    };
  }

  return { project: merged, needsAudioRepick };
}

export function saveProjectToLocalStorage(project: StudioProject): void {
  try {
    localStorage.setItem(PROJECT_STORAGE_KEY, serializeProject(project));
  } catch {
    // Ignore quota errors cleanly
  }
}

export function loadProjectFromLocalStorage(): {
  project: StudioProject;
  needsAudioRepick: boolean;
} | null {
  try {
    const raw = localStorage.getItem(PROJECT_STORAGE_KEY);
    if (!raw) return null;
    return deserializeProject(raw);
  } catch {
    return null;
  }
}
