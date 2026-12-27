// ============================================================================
// Section 1 — Music Input Bar (Routes A: MIDI, B: Library, C: Manual, D: Audio)
// Includes Route D ⚠ approximate badge & missing-audio re-pick prompt (T7, T8).
// ============================================================================

import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  FileAudio,
  FileMusic,
  Library,
  PlusSquare,
  Upload,
} from 'lucide-react';
import {
  AudioAssetMetadata,
  InputSource,
  LibraryMelody,
  MidiTrackSummary,
  ParsedMidiFile,
} from '../types/studio';
import { LIBRARY_MELODIES } from '../engine/library';
import { parseMidiBuffer } from '../engine/midiParser';
import { decodeAndExtractAudioFile, ExtractionResult } from '../engine/pitchExtractor';
import { midiToNoteName } from '../engine/musicTheory';

interface MusicInputBarProps {
  source: InputSource;
  projectTitle: string;
  onTitleChange: (title: string) => void;
  onLoadLibrary: (melody: LibraryMelody) => void;
  onLoadMidiTrack: (midi: ParsedMidiFile, track: MidiTrackSummary) => void;
  onStartBlankManual: () => void;
  onAudioExtracted: (
    fileName: string,
    audioBuffer: AudioBuffer,
    extraction: ExtractionResult
  ) => void;
  onReattachAudioOnly: (fileName: string, audioBuffer: AudioBuffer) => void;
  audioAsset: AudioAssetMetadata | null;
}

export const MusicInputBar: React.FC<MusicInputBarProps> = ({
  source,
  projectTitle,
  onTitleChange,
  onLoadLibrary,
  onLoadMidiTrack,
  onStartBlankManual,
  onAudioExtracted,
  onReattachAudioOnly,
  audioAsset,
}) => {
  const midiInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const repickInputRef = useRef<HTMLInputElement>(null);

  const [pendingMidi, setPendingMidi] = useState<ParsedMidiFile | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleMidiUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseMidiBuffer(buf, file.name);
      if (parsed.tracks.length === 0) {
        setErrorMsg('No note tracks found in this MIDI file.');
        return;
      }
      if (parsed.tracks.length === 1) {
        onLoadMidiTrack(parsed, parsed.tracks[0]);
      } else {
        setPendingMidi(parsed);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to parse MIDI file.');
    }
  };

  const handleAudioUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    reattachOnly: boolean
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setExtracting(true);
    try {
      const { audioBuffer, extraction } = await decodeAndExtractAudioFile(file);
      if (reattachOnly) {
        onReattachAudioOnly(file.name, audioBuffer);
      } else {
        onAudioExtracted(file.name, audioBuffer, extraction);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not decode this audio file. Try a standard MP3 or WAV.'
      );
    } finally {
      setExtracting(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="bg-[#121620] border border-white/8 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        {/* Left: Project Title + Library Picker */}
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="project-title-input">
            Project title
          </label>
          <input
            id="project-title-input"
            type="text"
            value={projectTitle}
            onChange={(e) => onTitleChange(e.target.value)}
            placeholder="Melody title"
            className="bg-[#0B0D11] border border-white/10 rounded px-2.5 py-1 text-xs font-display font-semibold text-white w-44 focus:outline-none focus:border-amber-400"
          />

          {/* Route B: Built-in 12-Melody Library */}
          <div className="flex items-center gap-1.5">
            <Library className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <label className="sr-only" htmlFor="library-melody-select">
              Built-in melody library
            </label>
            <select
              id="library-melody-select"
              defaultValue=""
              onChange={(e) => {
                const mel = LIBRARY_MELODIES.find((m) => m.id === e.target.value);
                if (mel) onLoadLibrary(mel);
                e.target.value = '';
              }}
              className="bg-[#181D29] border border-white/10 rounded px-2 py-1 text-xs text-slate-200 max-w-[200px]"
            >
              <option value="" disabled>
                Load Library (12 melodies)...
              </option>
              <optgroup label="Folk & Classics">
                {LIBRARY_MELODIES.filter((m) => m.category === 'Folk & Classic').map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title} ({m.bpm} BPM)
                  </option>
                ))}
              </optgroup>
              <optgroup label="Nursery">
                {LIBRARY_MELODIES.filter((m) => m.category === 'Nursery').map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title} ({m.bpm} BPM)
                  </option>
                ))}
              </optgroup>
              <optgroup label="Original Loops">
                {LIBRARY_MELODIES.filter((m) => m.category === 'Original Loop').map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title} ({m.bpm} BPM)
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
        </div>

        {/* Right: Route A (MIDI), Route D (MP3/WAV Extract), Route C (Blank Manual) */}
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={midiInputRef}
            type="file"
            accept=".mid,.midi"
            onChange={handleMidiUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => midiInputRef.current?.click()}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#181D29] hover:bg-[#22293A] border border-white/10 text-slate-200 transition-colors whitespace-nowrap"
          >
            <FileMusic className="w-3.5 h-3.5 text-teal-400" />
            Import MIDI
          </button>

          <input
            ref={audioInputRef}
            type="file"
            accept=".mp3,.wav,.ogg,.m4a,audio/*"
            onChange={(e) => handleAudioUpload(e, false)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => audioInputRef.current?.click()}
            disabled={extracting}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#181D29] hover:bg-[#22293A] border border-amber-500/35 text-amber-200 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <FileAudio className="w-3.5 h-3.5 text-amber-400" />
            {extracting ? 'Extracting...' : 'Extract MP3/WAV ⚠'}
          </button>

          <button
            type="button"
            onClick={onStartBlankManual}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#181D29] hover:bg-[#22293A] border border-white/10 text-slate-300 transition-colors whitespace-nowrap"
          >
            <PlusSquare className="w-3.5 h-3.5" />
            Blank Roll
          </button>
        </div>
      </div>

      {/* Permanent Route D Approximate Extraction Warning Banner (T7) */}
      {(source === 'audio-extract' || audioAsset?.isApproximateExtraction) && (
        <div
          role="status"
          data-testid="route-d-approx-warning"
          className="bg-amber-500/10 border border-amber-500/35 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              <strong>⚠ Approximate audio melody extraction:</strong> Notes were estimated via
              monophonic pitch + onset detection. Colors show confidence (teal = high, amber =
              medium, red = low) — refine pitches/timings in the Piano Roll. Your uploaded audio
              is preserved as the export soundtrack.
            </span>
          </div>
        </div>
      )}

      {/* Missing Audio Re-Pick Prompt after Reload / JSON Load (T8) */}
      {audioAsset?.missingAfterReload && (
        <div
          role="alert"
          data-testid="missing-audio-repick"
          className="bg-rose-500/10 border border-rose-500/35 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-200"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>
              Audio file <strong className="font-mono">{audioAsset.name}</strong> could not be
              stored inside browser JSON. Re-pick the audio file to restore the original
              soundtrack, or continue with synthesized audio.
            </span>
          </div>
          <input
            ref={repickInputRef}
            type="file"
            accept=".mp3,.wav,.ogg,.m4a,audio/*"
            onChange={(e) => handleAudioUpload(e, true)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => repickInputRef.current?.click()}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/50 text-white font-medium whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            Re-pick Audio File
          </button>
        </div>
      )}

      {/* Multi-Track MIDI Selector Strip */}
      {pendingMidi && (
        <div className="bg-[#151A26] border border-teal-500/40 rounded-lg p-3 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <div className="font-display font-semibold text-white">
              Select Melody Track from <span className="font-mono text-teal-300">{pendingMidi.name}</span> ({pendingMidi.bpm} BPM)
            </div>
            <button
              type="button"
              onClick={() => setPendingMidi(null)}
              className="text-slate-400 hover:text-white"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {pendingMidi.tracks.map((tr) => (
              <button
                key={tr.index}
                type="button"
                onClick={() => {
                  onLoadMidiTrack(pendingMidi, tr);
                  setPendingMidi(null);
                }}
                className="text-left p-2 rounded bg-[#0D1017] hover:bg-[#1B2232] border border-white/10 transition-colors"
              >
                <div className="font-medium text-white truncate">{tr.name}</div>
                <div className="text-[11px] font-mono text-slate-400">
                  {tr.noteCount} notes · {midiToNoteName(tr.minPitch)}–{midiToNoteName(tr.maxPitch)}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="bg-rose-500/10 border border-rose-500/35 rounded-lg px-3 py-1.5 text-xs text-rose-300">
          {errorMsg}
        </div>
      )}
    </div>
  );
};
