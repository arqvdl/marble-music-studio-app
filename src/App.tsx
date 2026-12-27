// ============================================================================
// Marble Music Studio — Main Application Shell (Sections 1–8)
// ============================================================================

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, AlertTriangle, Square, Video } from 'lucide-react';
import {
  AudioFXSettings,
  CameraSettings,
  ComparisonSongSlot,
  EditorSettings,
  ExportSettings,
  InstrumentType,
  LibraryMelody,
  LookSettings,
  MidiTrackSummary,
  ModeSettings,
  NoteEvent,
  ParsedMidiFile,
  StudioMode,
  StudioProject,
  TextOverlayItem,
  TrackFXOverride,
  TrackSettings,
  WorkspaceTab,
} from './types/studio';
import { instantiateLibraryMelody } from './engine/library';
import {
  createHistory,
  HistoryState,
  pushHistory,
  redoHistory,
  undoHistory,
} from './engine/noteOperations';
import { MarbleAudioEngine } from './engine/audioEngine';
import { generateAndSolveTrack } from './engine/trackSolver';
import {
  compileModeTimeline,
  createDefaultProject,
  deserializeProject,
  loadProjectFromLocalStorage,
  saveProjectToLocalStorage,
} from './engine/projectStorage';
import { ExtractionResult } from './engine/pitchExtractor';
import { MusicInputBar } from './components/MusicInputBar';
import { WaveformTrimBar } from './components/WaveformTrimBar';
import { PianoRollEditor } from './components/PianoRollEditor';
import { NoteInspectorPanel } from './components/NoteInspectorPanel';
import { MarbleStage3D, MarbleStageHandle } from './components/MarbleStage3D';
import { AudioFXPanel } from './components/AudioFXPanel';
import { LookAndTrackPanel } from './components/LookAndTrackPanel';
import { ModesPanel } from './components/ModesPanel';
import { ExportPanel } from './components/ExportPanel';

const NAV_TABS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: 'compose', label: 'Compose' },
  { id: 'audio', label: 'Audio FX' },
  { id: 'look', label: '3D Look' },
  { id: 'modes', label: 'Modes' },
  { id: 'export', label: 'Export' },
];

export default function App() {
  // Load persisted project from localStorage on startup if present
  const initialLoaded = useMemo(() => {
    const stored = loadProjectFromLocalStorage();
    return stored ? stored.project : createDefaultProject();
  }, []);

  const [project, setProject] = useState<StudioProject>(initialLoaded);
  const [noteHistory, setNoteHistory] = useState<HistoryState<NoteEvent[]>>(() =>
    createHistory(initialLoaded.notes)
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() =>
    initialLoaded.notes[0] ? new Set([initialLoaded.notes[0].id]) : new Set()
  );
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('compose');
  const [waveformPeaks, setWaveformPeaks] = useState<number[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playheadSec, setPlayheadSec] = useState(0);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingMsg, setRecordingMsg] = useState<string | null>(null);
  const [flashTelemetry, setFlashTelemetry] = useState({
    totalFlashes: 0,
    within16msCount: 0,
    within16msPct: 100,
    maxDeltaMs: 0,
  });

  const stageRef = useRef<MarbleStageHandle>(null);
  const audioEngineRef = useRef<MarbleAudioEngine | null>(null);
  if (!audioEngineRef.current) {
    audioEngineRef.current = new MarbleAudioEngine();
  }
  const audioEngine = audioEngineRef.current;

  // Clean up Web Audio on unmount
  useEffect(() => {
    return () => {
      audioEngine.dispose();
    };
  }, [audioEngine]);

  // Keep project.notes synced with noteHistory.present
  const currentProject: StudioProject = useMemo(
    () => ({
      ...project,
      notes: noteHistory.present,
    }),
    [project, noteHistory.present]
  );

  // Sync Audio FX parameters live to Web Audio graph
  useEffect(() => {
    audioEngine.applyFX(currentProject.audioFX, currentProject.bpm);
  }, [audioEngine, currentProject.audioFX, currentProject.bpm]);

  // Autosave to localStorage (debounced)
  useEffect(() => {
    const t = window.setTimeout(() => {
      saveProjectToLocalStorage(currentProject);
    }, 350);
    return () => window.clearTimeout(t);
  }, [currentProject]);

  // Compile active mode timeline (Single / Comparison / Guess / Race / Countdown)
  const compiled = useMemo(
    () => compileModeTimeline(currentProject),
    [currentProject]
  );

  // Run Section 4 Track Generator & Sync Solver live on every edit!
  const solvedTrack = useMemo(
    () =>
      generateAndSolveTrack(
        compiled.trackNotes,
        currentProject.track,
        currentProject.editor.keyRoot,
        currentProject.editor.scale,
        {
          forceTwoMarbles: compiled.forceTwoMarbles,
          endHoldSec:
            currentProject.modeSettings.mode === 'comparison'
              ? currentProject.modeSettings.comparisonEndVoteSec
              : 0.85,
        }
      ),
    [
      compiled.forceTwoMarbles,
      compiled.trackNotes,
      currentProject.editor.keyRoot,
      currentProject.editor.scale,
      currentProject.modeSettings.comparisonEndVoteSec,
      currentProject.modeSettings.mode,
      currentProject.track,
    ]
  );

  // Undo / Redo & Commit helpers
  const commitNotes = useCallback((nextNotes: NoteEvent[]) => {
    setNoteHistory((prev) => pushHistory(prev, nextNotes));
  }, []);

  const handleUndo = useCallback(() => {
    setNoteHistory((prev) => undoHistory(prev));
  }, []);

  const handleRedo = useCallback(() => {
    setNoteHistory((prev) => redoHistory(prev));
  }, []);

  // Preview single note with active FX chain
  const handlePreviewNote = useCallback(
    (note: Pick<NoteEvent, 'pitch' | 'durSec' | 'velocity' | 'reverbSend' | 'echoSend'>) => {
      audioEngine.applyFX(currentProject.audioFX, currentProject.bpm);
      audioEngine.triggerNote(
        note,
        currentProject.instrument,
        undefined,
        currentProject.trackFXOverrides[0]
      );
    },
    [audioEngine, currentProject.audioFX, currentProject.bpm, currentProject.instrument, currentProject.trackFXOverrides]
  );

  // Playback Controls
  const handleStop = useCallback(() => {
    audioEngine.stopPlayback();
    setIsPlaying(false);
    setPlayheadSec(0);
    if (stageRef.current) {
      const tel = stageRef.current.getFlashTelemetry();
      if (tel.totalFlashes > 0) setFlashTelemetry(tel);
    }
  }, [audioEngine]);

  const handlePause = useCallback(() => {
    const cur = audioEngine.getCurrentSongTimeSec();
    audioEngine.stopPlayback();
    setIsPlaying(false);
    setPlayheadSec(cur);
    if (stageRef.current) {
      const tel = stageRef.current.getFlashTelemetry();
      if (tel.totalFlashes > 0) setFlashTelemetry(tel);
    }
  }, [audioEngine]);

  const startPlayFrom = useCallback(
    (startSec: number) => {
      audioEngine.applyFX(currentProject.audioFX, currentProject.bpm);
      const clampedStart =
        startSec >= compiled.totalDurationSec - 0.1 ? 0 : Math.max(0, startSec);
      setPlayheadSec(clampedStart);
      audioEngine.startPlayback(compiled.audioNotes, clampedStart, {
        includeUploadedAudio: currentProject.exportSettings.includeUploadedAudio,
        synthMixWithAudio: currentProject.exportSettings.synthMixWithAudio,
        trimStartSec: currentProject.trimStartSec,
        trackOverrides: currentProject.trackFXOverrides,
      });
      setIsPlaying(true);
    },
    [
      audioEngine,
      compiled.audioNotes,
      compiled.totalDurationSec,
      currentProject.audioFX,
      currentProject.bpm,
      currentProject.exportSettings.includeUploadedAudio,
      currentProject.exportSettings.synthMixWithAudio,
      currentProject.trackFXOverrides,
      currentProject.trimStartSec,
    ]
  );

  const handlePlay = useCallback(() => {
    startPlayFrom(playheadSec);
  }, [playheadSec, startPlayFrom]);

  const handleSeekSec = useCallback(
    (sec: number) => {
      const clamped = Math.max(0, Math.min(compiled.totalDurationSec, sec));
      setPlayheadSec(clamped);
      if (isPlaying) {
        startPlayFrom(clamped);
      }
    },
    [compiled.totalDurationSec, isPlaying, startPlayFrom]
  );

  const handleJumpToNote = useCallback(
    (note: NoteEvent) => {
      const jumpSec = Math.max(0, note.startSec - currentProject.trimStartSec - 0.45);
      startPlayFrom(jumpSec);
    },
    [currentProject.trimStartSec, startPlayFrom]
  );

  // Music Input Handlers (Section 1)
  const handleLoadLibrary = (melody: LibraryMelody) => {
    handleStop();
    const notes = instantiateLibraryMelody(melody);
    const maxEnd = notes.reduce((m, n) => Math.max(m, n.startSec + n.durSec), 10);
    audioEngine.setUploadedBuffer(null);
    setWaveformPeaks([]);
    setProject((prev) => ({
      ...prev,
      title: melody.title,
      source: 'library',
      bpm: melody.bpm,
      instrument: melody.defaultInstrument,
      trimStartSec: 0,
      trimEndSec: Math.max(10, Math.min(60, Math.ceil(maxEnd + 1))),
      editor: { ...prev.editor, keyRoot: melody.keyRoot, scale: melody.scale },
      overlays: {
        ...prev.overlays,
        songLabel: {
          ...prev.overlays.songLabel,
          text: `1 - ${melody.title.replace(/\s*\([^)]*\)/g, '')}`,
        },
      },
      audioAsset: null,
    }));
    setNoteHistory(createHistory(notes));
    setSelectedIds(notes[0] ? new Set([notes[0].id]) : new Set());
  };

  const handleLoadMidiTrack = (midi: ParsedMidiFile, track: MidiTrackSummary) => {
    handleStop();
    const maxEnd = track.notes.reduce((m, n) => Math.max(m, n.startSec + n.durSec), 10);
    const cleanTitle = midi.name.replace(/\.(mid|midi)$/i, '');
    audioEngine.setUploadedBuffer(null);
    setWaveformPeaks([]);
    setProject((prev) => ({
      ...prev,
      title: `${cleanTitle} — ${track.name}`,
      source: 'midi',
      bpm: midi.bpm,
      trimStartSec: 0,
      trimEndSec: Math.max(10, Math.min(60, Math.ceil(maxEnd + 1))),
      overlays: {
        ...prev.overlays,
        songLabel: { ...prev.overlays.songLabel, text: `1 - ${cleanTitle}` },
      },
      audioAsset: null,
    }));
    setNoteHistory(createHistory(track.notes));
    setSelectedIds(track.notes[0] ? new Set([track.notes[0].id]) : new Set());
  };

  const handleStartBlankManual = () => {
    handleStop();
    audioEngine.setUploadedBuffer(null);
    setWaveformPeaks([]);
    setProject((prev) => ({
      ...prev,
      title: 'Untitled Melody',
      source: 'manual',
      trimStartSec: 0,
      trimEndSec: 16,
      audioAsset: null,
    }));
    setNoteHistory(createHistory([]));
    setSelectedIds(new Set());
  };

  const handleAudioExtracted = (
    fileName: string,
    audioBuffer: AudioBuffer,
    extraction: ExtractionResult
  ) => {
    handleStop();
    audioEngine.setUploadedBuffer(audioBuffer);
    setWaveformPeaks(extraction.waveformPeaks);
    const cleanTitle = fileName.replace(/\.[^/.]+$/, '');
    setProject((prev) => ({
      ...prev,
      title: cleanTitle,
      source: 'audio-extract',
      bpm: extraction.estimatedBpm,
      trimStartSec: 0,
      trimEndSec: Math.max(10, Math.min(60, Math.round(extraction.durationSec * 10) / 10)),
      overlays: {
        ...prev.overlays,
        songLabel: { ...prev.overlays.songLabel, text: `1 - ${cleanTitle}` },
      },
      audioAsset: {
        name: fileName,
        durationSec: extraction.durationSec,
        isApproximateExtraction: true,
        missingAfterReload: false,
      },
    }));
    setNoteHistory(createHistory(extraction.notes));
    setSelectedIds(extraction.notes[0] ? new Set([extraction.notes[0].id]) : new Set());
  };

  const handleReattachAudioOnly = (fileName: string, audioBuffer: AudioBuffer) => {
    audioEngine.setUploadedBuffer(audioBuffer);
    setProject((prev) => ({
      ...prev,
      audioAsset: {
        name: fileName,
        durationSec: audioBuffer.duration,
        isApproximateExtraction: prev.audioAsset?.isApproximateExtraction ?? true,
        missingAfterReload: false,
      },
    }));
  };

  // Patch helpers
  const updateEditor = (patch: Partial<EditorSettings>) =>
    setProject((p) => ({ ...p, editor: { ...p.editor, ...patch } }));
  const updateFX = (patch: Partial<AudioFXSettings>) =>
    setProject((p) => ({ ...p, audioFX: { ...p.audioFX, ...patch } }));
  const updateTrack = (patch: Partial<TrackSettings>) =>
    setProject((p) => ({ ...p, track: { ...p.track, ...patch } }));
  const updateLook = (patch: Partial<LookSettings>) =>
    setProject((p) => ({ ...p, look: { ...p.look, ...patch } }));
  const updateCamera = (patch: Partial<CameraSettings>) =>
    setProject((p) => ({ ...p, camera: { ...p.camera, ...patch } }));
  const updateExport = (patch: Partial<ExportSettings>) =>
    setProject((p) => ({ ...p, exportSettings: { ...p.exportSettings, ...patch } }));
  const updateOverlay = (
    id: 'title' | 'songLabel' | 'watermark',
    patch: Partial<TextOverlayItem>
  ) =>
    setProject((p) => ({
      ...p,
      overlays: { ...p.overlays, [id]: { ...p.overlays[id], ...patch } },
    }));
  const updateModeSettings = (patch: Partial<ModeSettings>) =>
    setProject((p) => ({ ...p, modeSettings: { ...p.modeSettings, ...patch } }));

  const handleSelectMode = (mode: StudioMode) => {
    setProject((p) => {
      const nextTitle =
        mode === 'comparison' &&
        (p.overlays.title.text === 'Can you name this classic melody?' ||
          !p.overlays.title.text.trim())
          ? 'Which Hit Hits Harder?'
          : mode === 'guess' && p.overlays.title.text === 'Can you name this classic melody?'
            ? 'Guess the Song Before the End!'
            : p.overlays.title.text;

      return {
        ...p,
        modeSettings: { ...p.modeSettings, mode },
        overlays: {
          ...p.overlays,
          title: { ...p.overlays.title, text: nextTitle },
        },
      };
    });
  };

  const handleImportJson = (jsonText: string) => {
    try {
      handleStop();
      const { project: loaded } = deserializeProject(jsonText);
      audioEngine.setUploadedBuffer(null);
      setProject(loaded);
      setNoteHistory(createHistory(loaded.notes));
      setSelectedIds(loaded.notes[0] ? new Set([loaded.notes[0].id]) : new Set());
    } catch {
      // Malformed JSON ignored safely
    }
  };

  const handleResetProject = () => {
    handleStop();
    audioEngine.setUploadedBuffer(null);
    setWaveformPeaks([]);
    const fresh = createDefaultProject();
    setProject(fresh);
    setNoteHistory(createHistory(fresh.notes));
    setSelectedIds(fresh.notes[0] ? new Set([fresh.notes[0].id]) : new Set());
    saveProjectToLocalStorage(fresh);
  };

  const audioStatus = audioEngine.getAudioStatusLabel(
    currentProject.exportSettings.includeUploadedAudio,
    currentProject.exportSettings.synthMixWithAudio
  );

  const totalSourceDuration = Math.max(
    currentProject.audioAsset?.durationSec ?? 0,
    currentProject.notes.reduce((m, n) => Math.max(m, n.startSec + n.durSec), 12),
    currentProject.trimEndSec
  );

  return (
    <div className="h-screen flex flex-col bg-[#0B0D11] text-[#E6E9F0] overflow-hidden">
      {/* Top Bar — Strict 3-Zone Contract: Brand | 5 Nav Links | 1 Primary CTA */}
      <header className="flex items-center justify-between gap-8 px-5 h-14 bg-[#10131A] border-b border-white/8 shrink-0">
        {/* Zone 1: Single text element wordmark */}
        <span className="font-display font-bold text-base tracking-tight text-white whitespace-nowrap shrink-0">
          Marble Music Studio
        </span>

        {/* Zone 2: 5 Single-Line Workspace Navigation Links */}
        <nav
          aria-label="Studio workspaces"
          className="flex items-center gap-6 overflow-x-auto text-sm font-medium"
        >
          {NAV_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-current={active ? 'page' : undefined}
                className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-amber-400 text-white'
                    : 'border-transparent text-slate-400 hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 Primary CTA */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={() =>
              isRecording
                ? stageRef.current?.stopRecording()
                : stageRef.current?.startRecording()
            }
            className={`flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              isRecording
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
            }`}
          >
            {isRecording ? (
              <>
                <Square className="w-3.5 h-3.5 fill-current" />
                Stop Recording
              </>
            ) : (
              <>
                <Video className="w-3.5 h-3.5" />
                Record {currentProject.exportSettings.aspect}
              </>
            )}
          </button>
        </div>
      </header>

      {/* Clean Unboxed Workflow & Sync Summary Bar (Zero Pills, Zero Pulsing Dots) */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-1.5 bg-[#0D1017] border-b border-white/6 text-xs shrink-0">
        <div className="flex flex-wrap items-center gap-2 text-slate-400">
          <button
            type="button"
            onClick={() => setActiveTab('compose')}
            className="hover:text-white transition-colors"
          >
            1. Melody ({currentProject.notes.length} notes · {currentProject.bpm} BPM)
          </button>
          <span aria-hidden="true">→</span>
          <button
            type="button"
            onClick={() => setActiveTab('look')}
            className="hover:text-white transition-colors"
          >
            2. Track ({currentProject.track.layout})
          </button>
          <span aria-hidden="true">→</span>
          <button
            type="button"
            onClick={() => setActiveTab('look')}
            data-testid="sync-status-summary"
            className={`inline-flex items-center gap-1 font-mono ${
              solvedTrack.syncReport.passed ? 'text-emerald-400' : 'text-amber-300'
            }`}
          >
            {solvedTrack.syncReport.passed ? (
              <CheckCircle2 className="w-3.5 h-3.5" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5" />
            )}
            3. Sync {solvedTrack.syncReport.passed ? 'Green' : 'Check'}: max{' '}
            {solvedTrack.syncReport.maxErrorMs.toFixed(1)} ms ({solvedTrack.syncReport.iterations}/5)
          </button>
          <span aria-hidden="true">→</span>
          <button
            type="button"
            onClick={() => setActiveTab('export')}
            className="hover:text-white transition-colors"
          >
            4. Export ({currentProject.modeSettings.mode})
          </button>
        </div>

        <div className="font-mono text-[11px] text-slate-400 whitespace-nowrap">
          {audioStatus.label}
        </div>
      </div>

      {/* Main Responsive Studio Split: Workspace (Left) + Persistent 9:16 3D Stage (Right) */}
      <main className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3 p-3 overflow-y-auto lg:overflow-hidden">
        {/* Left / Center Primary Studio Workspace */}
        <div className="flex-1 min-w-0 min-h-[540px] lg:min-h-0 flex flex-col gap-2.5 overflow-hidden">
          {activeTab === 'compose' && (
            <>
              <MusicInputBar
                source={currentProject.source}
                projectTitle={currentProject.title}
                onTitleChange={(title) => setProject((p) => ({ ...p, title }))}
                onLoadLibrary={handleLoadLibrary}
                onLoadMidiTrack={handleLoadMidiTrack}
                onStartBlankManual={handleStartBlankManual}
                onAudioExtracted={handleAudioExtracted}
                onReattachAudioOnly={handleReattachAudioOnly}
                audioAsset={currentProject.audioAsset}
              />

              <WaveformTrimBar
                waveformPeaks={waveformPeaks}
                totalSourceSec={totalSourceDuration}
                trimStartSec={currentProject.trimStartSec}
                trimEndSec={currentProject.trimEndSec}
                onChangeTrim={(trimStartSec, trimEndSec) =>
                  setProject((p) => ({ ...p, trimStartSec, trimEndSec }))
                }
                bpm={currentProject.bpm}
                onChangeBpm={(bpm) => setProject((p) => ({ ...p, bpm }))}
                audioFileName={currentProject.audioAsset?.name ?? null}
              />

              {/* Piano-Roll Heart + Note Inspector / Note List */}
              <div className="flex-1 min-h-0 flex flex-col xl:flex-row gap-2.5 overflow-hidden">
                <div className="flex-1 min-w-0 min-h-[340px] xl:min-h-0">
                  <PianoRollEditor
                    notes={currentProject.notes}
                    selectedIds={selectedIds}
                    onSelectIds={setSelectedIds}
                    onCommitNotes={commitNotes}
                    onPreviewNote={handlePreviewNote}
                    bpm={currentProject.bpm}
                    playheadSec={playheadSec + currentProject.trimStartSec}
                    onSeekSec={(sec) =>
                      handleSeekSec(Math.max(0, sec - currentProject.trimStartSec))
                    }
                    editor={currentProject.editor}
                    onUpdateEditor={updateEditor}
                    canUndo={noteHistory.past.length > 0}
                    canRedo={noteHistory.future.length > 0}
                    onUndo={handleUndo}
                    onRedo={handleRedo}
                    isApproximateExtraction={currentProject.source === 'audio-extract'}
                    durationSec={totalSourceDuration}
                  />
                </div>

                <div className="w-full xl:w-[250px] shrink-0 h-[240px] xl:h-full min-h-0">
                  <NoteInspectorPanel
                    notes={currentProject.notes}
                    selectedIds={selectedIds}
                    onSelectIds={setSelectedIds}
                    onCommitNotes={commitNotes}
                    onJumpToNote={handleJumpToNote}
                    bpm={currentProject.bpm}
                  />
                </div>
              </div>
            </>
          )}

          {activeTab === 'audio' && (
            <AudioFXPanel
              instrument={currentProject.instrument}
              onChangeInstrument={(instrument: InstrumentType) =>
                setProject((p) => ({ ...p, instrument }))
              }
              fx={currentProject.audioFX}
              onUpdateFX={updateFX}
              userPresets={currentProject.userFXPresets}
              onSaveUserPreset={(name) =>
                setProject((p) => ({
                  ...p,
                  userFXPresets: [
                    ...p.userFXPresets,
                    {
                      id: `user_${Date.now()}`,
                      name,
                      settings: { ...p.audioFX },
                      isUser: true,
                    },
                  ],
                }))
              }
              trackOverrides={currentProject.trackFXOverrides}
              onUpdateTrackOverride={(trackIdx, patch: Partial<TrackFXOverride>) =>
                setProject((p) => ({
                  ...p,
                  trackFXOverrides: {
                    ...p.trackFXOverrides,
                    [trackIdx]: {
                      ...(p.trackFXOverrides[trackIdx] ?? {
                        instrument: p.instrument,
                        reverbWetScale: 1,
                        echoWetScale: 1,
                        brightnessOffset: 0,
                        volumeScale: 1,
                      }),
                      ...patch,
                    },
                  },
                }))
              }
              notes={currentProject.notes}
              selectedIds={selectedIds}
              onCommitNotes={commitNotes}
              onAuditionNote={() => {
                const target =
                  currentProject.notes.find((n) => selectedIds.has(n.id)) ??
                  currentProject.notes[0] ?? {
                    pitch: 64,
                    durSec: 0.45,
                    velocity: 0.85,
                    reverbSend: 0.35,
                    echoSend: 0.2,
                  };
                handlePreviewNote(target);
              }}
            />
          )}

          {activeTab === 'look' && (
            <LookAndTrackPanel
              track={currentProject.track}
              onUpdateTrack={updateTrack}
              syncReport={solvedTrack.syncReport}
              look={currentProject.look}
              onUpdateLook={updateLook}
              overlays={currentProject.overlays}
              onUpdateOverlay={updateOverlay}
              camera={currentProject.camera}
              onUpdateCamera={updateCamera}
            />
          )}

          {activeTab === 'modes' && (
            <ModesPanel
              project={currentProject}
              compiled={compiled}
              onSelectMode={handleSelectMode}
              onUpdateModeSettings={updateModeSettings}
              onUpdateComparisonSongs={(comparisonSongs: ComparisonSongSlot[]) =>
                setProject((p) => ({ ...p, comparisonSongs }))
              }
              onUpdateTitleOverlay={(text) => updateOverlay('title', { text })}
              onUpdateRaceB={(patch) => setProject((p) => ({ ...p, ...patch }))}
              onUpdateTrack={updateTrack}
            />
          )}

          {activeTab === 'export' && (
            <ExportPanel
              project={currentProject}
              compiled={compiled}
              audioStatus={audioStatus}
              onUpdateExport={updateExport}
              isRecording={isRecording}
              recordingMsg={recordingMsg}
              onStartRecord={() => stageRef.current?.startRecording()}
              onStopRecord={() => stageRef.current?.stopRecording()}
              onCapturePng={() => stageRef.current?.capturePng()}
              onSaveLocal={() => saveProjectToLocalStorage(currentProject)}
              onImportJson={handleImportJson}
              onResetProject={handleResetProject}
              flashTelemetry={flashTelemetry}
            />
          )}
        </div>

        {/* Right Persistent 9:16 3D Stage */}
        <div className="w-full lg:w-[370px] xl:w-[410px] shrink-0 h-[560px] lg:h-full min-h-0">
          <MarbleStage3D
            ref={stageRef}
            solvedTrack={solvedTrack}
            compiled={compiled}
            look={currentProject.look}
            cameraSettings={currentProject.camera}
            modeSettings={currentProject.modeSettings}
            exportSettings={currentProject.exportSettings}
            overlays={currentProject.overlays}
            onUpdateOverlay={updateOverlay}
            onUpdateCamera={updateCamera}
            onUpdateExport={updateExport}
            audioEngine={audioEngine}
            isPlaying={isPlaying}
            playheadSec={playheadSec}
            onPlay={handlePlay}
            onPause={handlePause}
            onStop={handleStop}
            onSeekSec={handleSeekSec}
            onPlayheadTick={setPlayheadSec}
            isRecording={isRecording}
            onRecordingStateChange={(rec, msg) => {
              setIsRecording(rec);
              if (msg) setRecordingMsg(msg);
            }}
            projectTitle={currentProject.title}
          />
        </div>
      </main>
    </div>
  );
}
