// ============================================================================
// Section 6 — Gamification Modes Panel
// 1) Single Song  2) Comparison (2-4 songs)  3) Guess the Song
// 4) Race (2 marbles)  5) Countdown
// Switching modes NEVER deletes notes, look, or audio settings.
// ============================================================================

import React from 'react';
import {
  Flag,
  HelpCircle,
  Layers,
  Music,
  Plus,
  Timer,
  Trash2,
} from 'lucide-react';
import {
  ComparisonSongSlot,
  InstrumentType,
  ModeSettings,
  StudioMode,
  StudioProject,
  TrackSettings,
} from '../types/studio';
import { instantiateLibraryMelody, LIBRARY_MELODIES } from '../engine/library';
import { INSTRUMENT_OPTIONS } from '../engine/audioPresets';
import { COMPARISON_FLASH_PALETTE } from '../engine/lookPresets';
import { CompiledModeTimeline } from '../engine/projectStorage';

interface ModesPanelProps {
  project: StudioProject;
  compiled: CompiledModeTimeline;
  onSelectMode: (mode: StudioMode) => void;
  onUpdateModeSettings: (patch: Partial<ModeSettings>) => void;
  onUpdateComparisonSongs: (songs: ComparisonSongSlot[]) => void;
  onUpdateTitleOverlay: (text: string) => void;
  onUpdateRaceB: (patch: {
    raceNotesB?: StudioProject['raceNotesB'];
    raceTitleB?: string;
    raceInstrumentB?: InstrumentType;
  }) => void;
  onUpdateTrack: (patch: Partial<TrackSettings>) => void;
}

const MODE_CARDS: Array<{
  id: StudioMode;
  label: string;
  desc: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'single',
    label: 'Single Song',
    desc: 'Classic hook title + optional scale numbers',
    icon: <Music className="w-4 h-4" />,
  },
  {
    id: 'comparison',
    label: 'Comparison',
    desc: '2–4 songs back-to-back with vote end-frame',
    icon: <Layers className="w-4 h-4" />,
  },
  {
    id: 'guess',
    label: 'Guess the Song',
    desc: 'Blurred/hidden label + pinned answer draft',
    icon: <HelpCircle className="w-4 h-4" />,
  },
  {
    id: 'race',
    label: 'Marble Race',
    desc: 'Two marbles, two melodies, progress dots',
    icon: <Flag className="w-4 h-4" />,
  },
  {
    id: 'countdown',
    label: 'Countdown',
    desc: 'Custom number sequence independent of pitch',
    icon: <Timer className="w-4 h-4" />,
  },
];

export const ModesPanel: React.FC<ModesPanelProps> = ({
  project,
  compiled,
  onSelectMode,
  onUpdateModeSettings,
  onUpdateComparisonSongs,
  onUpdateTitleOverlay,
  onUpdateRaceB,
  onUpdateTrack,
}) => {
  const mode = project.modeSettings.mode;

  const updateSlot = (idx: number, patch: Partial<ComparisonSongSlot>) => {
    const next = project.comparisonSongs.map((s, i) =>
      i === idx ? { ...s, ...patch } : s
    );
    onUpdateComparisonSongs(next);
  };

  const addComparisonSlot = () => {
    if (project.comparisonSongs.length >= 4) return;
    const nextIdx = project.comparisonSongs.length;
    const mel = LIBRARY_MELODIES[(nextIdx + 3) % LIBRARY_MELODIES.length];
    const notes = instantiateLibraryMelody(mel);
    const maxEnd = notes.reduce((m, n) => Math.max(m, n.startSec + n.durSec), 4);
    onUpdateComparisonSongs([
      ...project.comparisonSongs,
      {
        id: `slot_${Date.now()}`,
        title: mel.title.replace(/\s*\([^)]*\)/g, ''),
        sourceLibraryId: mel.id,
        bpm: mel.bpm,
        instrument: mel.defaultInstrument,
        flashColor: COMPARISON_FLASH_PALETTE[nextIdx % COMPARISON_FLASH_PALETTE.length],
        notes,
        trimStart: 0,
        trimEnd: Math.min(10, Math.round((maxEnd + 0.4) * 10) / 10),
      },
    ]);
  };

  return (
    <div className="h-full overflow-y-auto pr-1 space-y-4 text-xs">
      {/* Mode Selector Grid */}
      <div className="bg-[#10131A] border border-white/8 rounded-lg p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-display font-semibold text-white">
              Video Format & Gamification Mode
            </h2>
            <p className="text-[11px] text-slate-400">
              Switch freely at any time — your piano-roll melody, 3D look, and audio FX chain are always preserved.
            </p>
          </div>
          <span className="font-mono text-slate-300">
            Total runtime: {compiled.totalDurationSec.toFixed(1)}s
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {MODE_CARDS.map((card) => (
            <button
              key={card.id}
              type="button"
              onClick={() => onSelectMode(card.id)}
              className={`p-2.5 rounded-md border text-left transition-colors ${
                mode === card.id
                  ? 'bg-amber-500/15 border-amber-400 text-white'
                  : 'bg-[#0C0F15] border-white/8 text-slate-300 hover:border-white/20'
              }`}
            >
              <div className="flex items-center gap-1.5 font-display font-semibold">
                <span className={mode === card.id ? 'text-amber-400' : 'text-slate-400'}>
                  {card.icon}
                </span>
                <span className="whitespace-nowrap">{card.label}</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1 leading-snug">{card.desc}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Mode-Specific Configuration */}
      {mode === 'single' && (
        <div className="bg-[#10131A] border border-white/8 rounded-lg p-4 space-y-3">
          <h3 className="font-display font-semibold text-white">Single Song Hook Setup</h3>
          <label className="space-y-1 block">
            <span className="text-slate-300">Main Hook Title / Bait Question</span>
            <input
              type="text"
              value={project.overlays.title.text}
              onChange={(e) => onUpdateTitleOverlay(e.target.value)}
              className="w-full bg-[#0B0D11] border border-white/10 rounded px-2.5 py-1.5 text-slate-100"
            />
          </label>
          <div className="flex flex-wrap gap-1.5">
            {[
              'Can you name this classic melody?',
              'Wait for the high note at the end...',
              'Only musicians recognize this in 3 seconds',
              'Satisfying marble music box',
            ].map((hook) => (
              <button
                key={hook}
                type="button"
                onClick={() => onUpdateTitleOverlay(hook)}
                className="px-2 py-1 rounded bg-[#161B26] hover:bg-[#202838] border border-white/8 text-slate-300"
              >
                {hook}
              </button>
            ))}
          </div>
        </div>
      )}

      {mode === 'comparison' && (
        <div className="bg-[#10131A] border border-white/8 rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/8">
            <div>
              <h3 className="font-display font-semibold text-white">
                Comparison Track ({project.comparisonSongs.length} / 4 Songs)
              </h3>
              <p className="text-[11px] text-slate-400">
                Songs play back-to-back on one continuous track with numbered labels, unique flash colours, and a voting end-frame.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onUpdateTitleOverlay('Which Hit Hits Harder?')}
                className="px-2.5 py-1 rounded bg-[#181D29] hover:bg-[#232B3D] border border-white/10 text-slate-200 whitespace-nowrap"
              >
                Auto Question Title
              </button>
              <button
                type="button"
                onClick={addComparisonSlot}
                disabled={project.comparisonSongs.length >= 4}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold disabled:opacity-40 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Song
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={project.modeSettings.comparisonEqualTrim}
                onChange={(e) =>
                  onUpdateModeSettings({ comparisonEqualTrim: e.target.checked })
                }
                className="accent-amber-500"
              />
              <span>Equal-Length Auto-Trim</span>
            </label>

            <label className="flex items-center gap-2 text-slate-300">
              <span>End Vote Frame (sec):</span>
              <input
                type="number"
                min={0.5}
                max={3}
                step={0.1}
                value={project.modeSettings.comparisonEndVoteSec}
                onChange={(e) =>
                  onUpdateModeSettings({
                    comparisonEndVoteSec: Math.max(0.5, Number(e.target.value) || 0.5),
                  })
                }
                className="w-16 bg-[#0B0D11] border border-white/10 rounded px-1.5 py-0.5 font-mono text-slate-100"
              />
            </label>
          </div>

          <div className="space-y-2">
            {project.comparisonSongs.map((slot, idx) => (
              <div
                key={slot.id}
                className="bg-[#0C0F15] border border-white/8 rounded-md p-2.5 flex flex-wrap items-center gap-2"
              >
                <span
                  className="w-6 h-6 rounded font-mono font-bold text-slate-950 flex items-center justify-center shrink-0"
                  style={{ backgroundColor: slot.flashColor }}
                >
                  {idx + 1}
                </span>

                <input
                  type="text"
                  aria-label={`Song ${idx + 1} label`}
                  value={slot.title}
                  onChange={(e) => updateSlot(idx, { title: e.target.value })}
                  className="bg-[#141821] border border-white/10 rounded px-2 py-1 text-slate-100 w-36"
                />

                <select
                  aria-label={`Song ${idx + 1} library preset`}
                  value={slot.sourceLibraryId ?? ''}
                  onChange={(e) => {
                    if (e.target.value === '__current__') {
                      const maxE = project.notes.reduce(
                        (m, n) => Math.max(m, n.startSec + n.durSec),
                        4
                      );
                      updateSlot(idx, {
                        title: project.title,
                        sourceLibraryId: undefined,
                        notes: project.notes.map((n) => ({ ...n })),
                        bpm: project.bpm,
                        trimStart: project.trimStartSec,
                        trimEnd: Math.min(project.trimEndSec, maxE + 0.4),
                      });
                      return;
                    }
                    const mel = LIBRARY_MELODIES.find((m) => m.id === e.target.value);
                    if (mel) {
                      const notes = instantiateLibraryMelody(mel);
                      const maxE = notes.reduce(
                        (m, n) => Math.max(m, n.startSec + n.durSec),
                        4
                      );
                      updateSlot(idx, {
                        title: mel.title.replace(/\s*\([^)]*\)/g, ''),
                        sourceLibraryId: mel.id,
                        notes,
                        bpm: mel.bpm,
                        instrument: mel.defaultInstrument,
                        trimStart: 0,
                        trimEnd: Math.min(10, Math.round((maxE + 0.4) * 10) / 10),
                      });
                    }
                  }}
                  className="bg-[#141821] border border-white/10 rounded px-2 py-1 text-slate-200 max-w-[165px]"
                >
                  <option value="__current__">Use Current Editor Melody</option>
                  {LIBRARY_MELODIES.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title}
                    </option>
                  ))}
                </select>

                <select
                  aria-label={`Song ${idx + 1} instrument`}
                  value={slot.instrument}
                  onChange={(e) =>
                    updateSlot(idx, { instrument: e.target.value as InstrumentType })
                  }
                  className="bg-[#141821] border border-white/10 rounded px-1.5 py-1 text-slate-200"
                >
                  {INSTRUMENT_OPTIONS.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>

                <input
                  type="color"
                  aria-label={`Song ${idx + 1} flash color`}
                  value={slot.flashColor}
                  onChange={(e) => updateSlot(idx, { flashColor: e.target.value })}
                  className="w-7 h-6 bg-transparent border-0 cursor-pointer"
                />

                <div className="flex items-center gap-1 font-mono text-[11px] text-slate-400">
                  <input
                    type="number"
                    aria-label={`Song ${idx + 1} trim start`}
                    min={0}
                    step={0.5}
                    value={slot.trimStart}
                    onChange={(e) =>
                      updateSlot(idx, { trimStart: Math.max(0, Number(e.target.value)) })
                    }
                    className="w-12 bg-[#141821] border border-white/10 rounded px-1 py-0.5 text-slate-200"
                  />
                  <span>–</span>
                  <input
                    type="number"
                    aria-label={`Song ${idx + 1} trim end`}
                    min={slot.trimStart + 1}
                    step={0.5}
                    value={slot.trimEnd}
                    onChange={(e) =>
                      updateSlot(idx, {
                        trimEnd: Math.max(slot.trimStart + 1, Number(e.target.value)),
                      })
                    }
                    className="w-12 bg-[#141821] border border-white/10 rounded px-1 py-0.5 text-slate-200"
                  />
                  <span>s</span>
                </div>

                {project.comparisonSongs.length > 2 && (
                  <button
                    type="button"
                    aria-label={`Remove song ${idx + 1}`}
                    onClick={() =>
                      onUpdateComparisonSongs(
                        project.comparisonSongs.filter((_, i) => i !== idx)
                      )
                    }
                    className="ml-auto p-1 text-rose-400 hover:bg-rose-500/10 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {mode === 'guess' && (
        <div className="bg-[#10131A] border border-white/8 rounded-lg p-4 space-y-3">
          <h3 className="font-display font-semibold text-white">Guess the Song Settings</h3>
          <p className="text-slate-400">
            The song title label is blurred during playback so viewers guess in the comments. A pinned-comment answer draft is automatically generated in the Export tab.
          </p>
          <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={project.modeSettings.guessRevealAtEnd}
              onChange={(e) =>
                onUpdateModeSettings({ guessRevealAtEnd: e.target.checked })
              }
              className="accent-amber-500"
            />
            <span>Reveal answer during final 1.4 seconds (uncheck to keep hidden forever)</span>
          </label>
        </div>
      )}

      {mode === 'race' && (
        <div className="bg-[#10131A] border border-white/8 rounded-lg p-4 space-y-3">
          <h3 className="font-display font-semibold text-white">
            Two-Marble Race Setup
          </h3>
          <p className="text-slate-400">
            Marble 1 plays your main Piano Roll melody ({project.title}). Choose Marble 2’s melody and instrument below.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 block">
              <span className="text-slate-300">Marble 2 Melody</span>
              <select
                onChange={(e) => {
                  const mel = LIBRARY_MELODIES.find((m) => m.id === e.target.value);
                  if (mel) {
                    onUpdateRaceB({
                      raceTitleB: mel.title,
                      raceNotesB: instantiateLibraryMelody(mel).map((n) => ({
                        ...n,
                        trackIndex: 1,
                      })),
                      raceInstrumentB: mel.defaultInstrument,
                    });
                  }
                }}
                defaultValue=""
                className="w-full bg-[#0B0D11] border border-white/10 rounded px-2 py-1.5 text-slate-100"
              >
                <option value="" disabled>
                  Current: {project.raceTitleB}
                </option>
                {LIBRARY_MELODIES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title} ({m.bpm} BPM)
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 block">
              <span className="text-slate-300">Marble 2 Instrument</span>
              <select
                value={project.raceInstrumentB}
                onChange={(e) =>
                  onUpdateRaceB({ raceInstrumentB: e.target.value as InstrumentType })
                }
                className="w-full bg-[#0B0D11] border border-white/10 rounded px-2 py-1.5 text-slate-100"
              >
                {INSTRUMENT_OPTIONS.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={project.modeSettings.raceShowProgressDots}
              onChange={(e) =>
                onUpdateModeSettings({ raceShowProgressDots: e.target.checked })
              }
              className="accent-amber-500"
            />
            <span>Show live race progress dots overlay</span>
          </label>
        </div>
      )}

      {mode === 'countdown' && (
        <div className="bg-[#10131A] border border-white/8 rounded-lg p-4 space-y-3">
          <h3 className="font-display font-semibold text-white">Countdown Sequence Labels</h3>
          <p className="text-slate-400">
            Blocks display a custom numerical sequence independent of musical pitch.
          </p>
          <div className="grid grid-cols-2 gap-3 max-w-sm">
            <label className="space-y-1 block">
              <span className="text-slate-300">Starting Number</span>
              <input
                type="number"
                value={project.track.countdownStart}
                onChange={(e) =>
                  onUpdateTrack({ countdownStart: Number(e.target.value) || 0 })
                }
                className="w-full bg-[#0B0D11] border border-white/10 rounded px-2 py-1.5 font-mono text-slate-100"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-slate-300">Step per Block</span>
              <input
                type="number"
                value={project.track.countdownStep}
                onChange={(e) =>
                  onUpdateTrack({ countdownStep: Number(e.target.value) || -1 })
                }
                className="w-full bg-[#0B0D11] border border-white/10 rounded px-2 py-1.5 font-mono text-slate-100"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
};
