// ============================================================================
// Marble Music Studio — Core Domain Types (Sections 1–8)
// ============================================================================

export type InputSource = 'library' | 'midi' | 'manual' | 'audio-extract';

export type SnapDivision = 'off' | '1/4' | '1/8' | '1/16' | '1/32';

export type ScaleName =
  | 'major'
  | 'minor'
  | 'pentatonic-major'
  | 'pentatonic-minor'
  | 'dorian'
  | 'harmonic-minor'
  | 'chromatic';

export type InstrumentType =
  | 'music-box'
  | 'piano'
  | 'marimba'
  | 'synth-pluck'
  | 'glass-bell';

export type DelaySync = 'free' | '1/4' | '1/8' | '1/8d' | '1/16';

export type TrackLayout =
  | 'staircase'
  | 'straight'
  | 'zigzag'
  | 'spiral'
  | 'rail-run'
  | 'mixed';

export type BlockLabelMode = 'scale-number' | 'note-name' | 'countdown' | 'none';

export type ChordHandling = 'double-block' | 'second-marble';

export type StudioMode = 'single' | 'comparison' | 'guess' | 'race' | 'countdown';

export type CameraMode = 'follow' | 'follow-orbit' | 'top-angle';

export type ExportAspect = '9:16' | '16:9' | '1:1';

export type WorkspaceTab = 'compose' | 'audio' | 'look' | 'modes' | 'export';

export type LookPresetId =
  | 'marvin'
  | 'shark'
  | 'obsidian-gold'
  | 'nordic-mint'
  | 'sunset-velvet'
  | 'custom';

export interface NoteEvent {
  id: string;
  pitch: number; // MIDI 36..96
  startSec: number; // seconds from excerpt start (>= 0)
  durSec: number; // seconds (>= 0.04)
  velocity: number; // 0.05..1.0
  reverbSend: number; // 0..1 per-note reverb send override
  echoSend: number; // 0..1 per-note echo send override
  confidence?: number; // 0..1 only set for Route D audio extraction
  trackIndex?: number; // 0 = main/marble A, 1 = marble B / track 2
  songIndex?: number; // populated dynamically in Comparison mode
  customLabel?: string;
}

export interface LibraryMelody {
  id: string;
  title: string;
  category: 'Folk & Classic' | 'Nursery' | 'Original Loop';
  bpm: number;
  keyRoot: number; // 0=C .. 11=B
  scale: ScaleName;
  defaultInstrument: InstrumentType;
  notes: Omit<NoteEvent, 'id' | 'reverbSend' | 'echoSend'>[];
}

export interface AudioFXSettings {
  // Reverb
  reverbWet: number; // 0..100 %
  reverbDecay: number; // 0.1..8 s
  reverbPreDelay: number; // 0..200 ms
  reverbRoomSize: number; // 0..100 %
  reverbDamping: number; // 0..100 %
  // Depth / Echo
  echoSync: DelaySync;
  echoTimeMs: number; // 20..1500 ms
  echoFeedback: number; // 0..90 %
  echoWet: number; // 0..100 %
  echoPingPong: boolean;
  // Space & Tone
  stereoWidth: number; // 0..200 %
  lowpassHz: number; // 400..20000 Hz
  highpassHz: number; // 20..2000 Hz
  eqLowDb: number; // -12..12 dB
  eqMidDb: number; // -12..12 dB
  eqHighDb: number; // -12..12 dB
  compressorEnabled: boolean;
  masterVolume: number; // 0..100 %
  noteBrightness: number; // 0..100 %
}

export interface FXPreset {
  id: string;
  name: string;
  settings: AudioFXSettings;
  isUser?: boolean;
}

export interface TrackFXOverride {
  instrument: InstrumentType;
  reverbWetScale: number; // 0..2 multiplier
  echoWetScale: number; // 0..2 multiplier
  brightnessOffset: number; // -40..40
  volumeScale: number; // 0..1.5
}

export interface EditorSettings {
  snap: SnapDivision;
  keyRoot: number;
  scale: ScaleName;
  showScaleHelper: boolean;
  zoomX: number; // pixels per second (60..420)
  zoomY: number; // pixels per pitch row (14..34)
}

export interface TrackSettings {
  layout: TrackLayout;
  invertPitchHeight: boolean;
  labelMode: BlockLabelMode;
  chordHandling: ChordHandling;
  countdownStart: number;
  countdownStep: number;
}

export interface LookSettings {
  presetId: LookPresetId;
  bgTop: string;
  bgBottom: string;
  blockColor: string;
  flashColor: string;
  flashIntensity: number; // 0.5..4.0
  flashDecayMs: number; // 80..900 ms
  marbleColor: string;
  marbleColor2: string;
  marbleGlow: number; // 0..2.0
  marbleTrail: boolean;
  showFloor: boolean;
  floorColor: string;
  railColor: string;
  seed: number;
}

export interface TextOverlayItem {
  id: 'title' | 'songLabel' | 'watermark';
  text: string;
  visible: boolean;
  xPct: number; // 0..100
  yPct: number; // 0..100
  fontSize: number; // px in 1080p ref space (22..96)
  outlineWidth: number; // 0..12
  opacity: number; // 0..1
  placement?: 'overlay' | 'floor';
}

export interface ComparisonSongSlot {
  id: string;
  title: string;
  sourceLibraryId?: string;
  bpm: number;
  instrument: InstrumentType;
  flashColor: string;
  notes: NoteEvent[];
  trimStart: number;
  trimEnd: number;
}

export interface ModeSettings {
  mode: StudioMode;
  guessRevealAtEnd: boolean;
  comparisonEqualTrim: boolean;
  comparisonEndVoteSec: number;
  raceShowProgressDots: boolean;
}

export interface CameraSettings {
  mode: CameraMode;
  distance: number; // 4..18
  height: number; // 1.5..12
  smoothing: number; // 0.05..0.95
  fov: number; // 30..75
}

export interface ExportSettings {
  aspect: ExportAspect;
  fps: number;
  showSafeZones: boolean;
  includeUploadedAudio: boolean;
  synthMixWithAudio: boolean;
}

export interface AudioAssetMetadata {
  name: string;
  durationSec: number;
  isApproximateExtraction: boolean;
  missingAfterReload?: boolean;
}

export interface SyncNoteReport {
  noteId: string;
  index: number;
  pitch: number;
  targetTimeSec: number;
  simulatedHitSec: number;
  errorMs: number;
  songIndex: number;
  marbleIndex: number;
}

export interface SyncReport {
  iterations: number;
  maxErrorMs: number;
  meanErrorMs: number;
  passed: boolean;
  thresholdMs: number;
  noteReports: SyncNoteReport[];
  solverLog: string[];
}

export interface MidiTrackSummary {
  index: number;
  name: string;
  noteCount: number;
  minPitch: number;
  maxPitch: number;
  notes: NoteEvent[];
}

export interface ParsedMidiFile {
  name: string;
  bpm: number;
  tracks: MidiTrackSummary[];
}

export interface StudioProject {
  version: number;
  title: string;
  source: InputSource;
  bpm: number;
  trimStartSec: number;
  trimEndSec: number;
  instrument: InstrumentType;
  notes: NoteEvent[];
  raceNotesB: NoteEvent[];
  raceTitleB: string;
  raceInstrumentB: InstrumentType;
  comparisonSongs: ComparisonSongSlot[];
  audioFX: AudioFXSettings;
  userFXPresets: FXPreset[];
  trackFXOverrides: Record<number, TrackFXOverride>;
  editor: EditorSettings;
  track: TrackSettings;
  look: LookSettings;
  overlays: Record<'title' | 'songLabel' | 'watermark', TextOverlayItem>;
  modeSettings: ModeSettings;
  camera: CameraSettings;
  exportSettings: ExportSettings;
  audioAsset: AudioAssetMetadata | null;
}

export interface FlashTimingRecord {
  noteId: string;
  scheduledSec: number;
  flashedSec: number;
  deltaMs: number;
}
