// ============================================================================
// Section 2 & 7 — Per-Note Exact Properties Panel + Click-to-Jump Note List
// ============================================================================

import React, { useState } from 'react';
import { ListMusic, Play, SlidersHorizontal } from 'lucide-react';
import { NoteEvent } from '../types/studio';
import {
  beatToSec,
  MAX_MIDI,
  midiToNoteName,
  MIN_MIDI,
  secToBeat,
} from '../engine/musicTheory';
import { updateNoteFields } from '../engine/noteOperations';

interface NoteInspectorPanelProps {
  notes: NoteEvent[];
  selectedIds: Set<string>;
  onSelectIds: (ids: Set<string>) => void;
  onCommitNotes: (nextNotes: NoteEvent[]) => void;
  onJumpToNote: (note: NoteEvent) => void;
  bpm: number;
}

export const NoteInspectorPanel: React.FC<NoteInspectorPanelProps> = ({
  notes,
  selectedIds,
  onSelectIds,
  onCommitNotes,
  onJumpToNote,
  bpm,
}) => {
  const [tab, setTab] = useState<'inspector' | 'list'>('inspector');
  const selectedNotes = notes.filter((n) => selectedIds.has(n.id));
  const primary = selectedNotes[0] ?? null;

  const patchSelection = (patch: Partial<Omit<NoteEvent, 'id'>>) => {
    if (selectedIds.size === 0) return;
    onCommitNotes(updateNoteFields(notes, selectedIds, patch));
  };

  return (
    <div className="flex flex-col bg-[#10131A] border border-white/8 rounded-lg overflow-hidden h-full min-h-0">
      {/* Tabs */}
      <div className="flex items-center border-b border-white/8 bg-[#141821]">
        <button
          type="button"
          onClick={() => setTab('inspector')}
          className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
            tab === 'inspector'
              ? 'text-amber-300 border-b-2 border-amber-400 bg-white/[0.03]'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          Note Properties
        </button>
        <button
          type="button"
          onClick={() => setTab('list')}
          className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
            tab === 'list'
              ? 'text-amber-300 border-b-2 border-amber-400 bg-white/[0.03]'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <ListMusic className="w-3.5 h-3.5" />
          Note List ({notes.length})
        </button>
      </div>

      {tab === 'inspector' ? (
        <div className="p-3 overflow-y-auto flex-1 space-y-3 text-xs">
          {!primary ? (
            <div className="text-slate-400 py-6 text-center space-y-1">
              <p className="text-slate-300 font-medium">No note selected</p>
              <p className="text-[11px] leading-relaxed">
                Click any note in the Piano Roll to inspect and edit exact pitch, start time, duration, velocity, and per-note reverb/echo sends.
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between pb-2 border-b border-white/8">
                <div>
                  <div className="text-sm font-display font-semibold text-white">
                    {selectedNotes.length === 1
                      ? `${midiToNoteName(primary.pitch)} (MIDI ${primary.pitch})`
                      : `${selectedNotes.length} Notes Selected`}
                  </div>
                  <div className="text-[11px] font-mono text-slate-400">
                    {primary.startSec.toFixed(3)}s · Beat {secToBeat(primary.startSec, bpm).toFixed(2)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onJumpToNote(primary)}
                  className="flex items-center gap-1 px-2.5 py-1 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 font-medium"
                >
                  <Play className="w-3 h-3" />
                  Jump
                </button>
              </div>

              {/* Exact Numeric Fields */}
              <div className="grid grid-cols-2 gap-2.5">
                <label className="space-y-1 block">
                  <span className="text-slate-400">Pitch (MIDI 36–96)</span>
                  <input
                    type="number"
                    aria-label="Selected note pitch MIDI"
                    min={MIN_MIDI}
                    max={MAX_MIDI}
                    value={primary.pitch}
                    onChange={(e) => patchSelection({ pitch: Number(e.target.value) })}
                    className="w-full bg-[#0B0D11] border border-white/12 rounded px-2 py-1.5 font-mono text-slate-100"
                  />
                </label>

                <label className="space-y-1 block">
                  <span className="text-slate-400">Velocity (0.05–1.0)</span>
                  <input
                    type="number"
                    aria-label="Selected note velocity"
                    min={0.05}
                    max={1}
                    step={0.05}
                    value={primary.velocity}
                    onChange={(e) => patchSelection({ velocity: Number(e.target.value) })}
                    className="w-full bg-[#0B0D11] border border-white/12 rounded px-2 py-1.5 font-mono text-slate-100"
                  />
                </label>

                <label className="space-y-1 block">
                  <span className="text-slate-400">Start (sec)</span>
                  <input
                    type="number"
                    aria-label="Selected note start seconds"
                    min={0}
                    step={0.01}
                    value={primary.startSec}
                    onChange={(e) => patchSelection({ startSec: Number(e.target.value) })}
                    className="w-full bg-[#0B0D11] border border-white/12 rounded px-2 py-1.5 font-mono text-slate-100"
                  />
                </label>

                <label className="space-y-1 block">
                  <span className="text-slate-400">Start (beat)</span>
                  <input
                    type="number"
                    aria-label="Selected note start beat"
                    min={0}
                    step={0.125}
                    value={Math.round(secToBeat(primary.startSec, bpm) * 1000) / 1000}
                    onChange={(e) =>
                      patchSelection({ startSec: beatToSec(Number(e.target.value), bpm) })
                    }
                    className="w-full bg-[#0B0D11] border border-white/12 rounded px-2 py-1.5 font-mono text-slate-100"
                  />
                </label>

                <label className="space-y-1 block col-span-2">
                  <span className="text-slate-400">Duration (sec)</span>
                  <input
                    type="number"
                    aria-label="Selected note duration seconds"
                    min={0.04}
                    max={8}
                    step={0.02}
                    value={primary.durSec}
                    onChange={(e) => patchSelection({ durSec: Number(e.target.value) })}
                    className="w-full bg-[#0B0D11] border border-white/12 rounded px-2 py-1.5 font-mono text-slate-100"
                  />
                </label>
              </div>

              {/* Per-Note FX Sends (Reverb & Echo) */}
              <div className="pt-2 border-t border-white/8 space-y-2.5">
                <div className="text-[11px] font-medium text-teal-300">
                  Per-Note FX Sends (reflected on note color)
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label htmlFor="note-reverb-send" className="text-slate-300">
                      Reverb Send
                    </label>
                    <div className="flex items-center gap-1">
                      <input
                        id="note-reverb-send-num"
                        type="number"
                        aria-label="Per-note reverb send percent"
                        min={0}
                        max={100}
                        value={Math.round(primary.reverbSend * 100)}
                        onChange={(e) =>
                          patchSelection({ reverbSend: Number(e.target.value) / 100 })
                        }
                        className="w-14 bg-[#0B0D11] border border-white/12 rounded px-1.5 py-0.5 font-mono text-right text-slate-100"
                      />
                      <span className="text-slate-500">%</span>
                    </div>
                  </div>
                  <input
                    id="note-reverb-send"
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(primary.reverbSend * 100)}
                    onChange={(e) =>
                      patchSelection({ reverbSend: Number(e.target.value) / 100 })
                    }
                    className="studio-slider w-full"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label htmlFor="note-echo-send" className="text-slate-300">
                      Echo / Depth Send
                    </label>
                    <div className="flex items-center gap-1">
                      <input
                        id="note-echo-send-num"
                        type="number"
                        aria-label="Per-note echo send percent"
                        min={0}
                        max={100}
                        value={Math.round(primary.echoSend * 100)}
                        onChange={(e) =>
                          patchSelection({ echoSend: Number(e.target.value) / 100 })
                        }
                        className="w-14 bg-[#0B0D11] border border-white/12 rounded px-1.5 py-0.5 font-mono text-right text-slate-100"
                      />
                      <span className="text-slate-500">%</span>
                    </div>
                  </div>
                  <input
                    id="note-echo-send"
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(primary.echoSend * 100)}
                    onChange={(e) =>
                      patchSelection({ echoSend: Number(e.target.value) / 100 })
                    }
                    className="studio-slider w-full"
                  />
                </div>

                {typeof primary.confidence === 'number' && (
                  <div className="pt-2 border-t border-white/8 text-[11px] text-amber-300 font-mono">
                    ⚠ Approx. extraction confidence: {Math.round(primary.confidence * 100)}%
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto divide-y divide-white/6 text-xs">
          {notes.length === 0 ? (
            <div className="p-4 text-center text-slate-500">No notes yet.</div>
          ) : (
            notes.map((n, idx) => {
              const isSel = selectedIds.has(n.id);
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    onSelectIds(new Set([n.id]));
                    onJumpToNote(n);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-1.5 text-left transition-colors ${
                    isSel
                      ? 'bg-amber-500/15 text-amber-100'
                      : 'hover:bg-white/[0.04] text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2 font-mono">
                    <span className="text-slate-500 w-6">#{idx + 1}</span>
                    <span className="font-semibold text-white w-9">
                      {midiToNoteName(n.pitch)}
                    </span>
                    <span className="text-slate-400">{n.startSec.toFixed(2)}s</span>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[11px] text-slate-400">
                    <span>v{Math.round(n.velocity * 100)}</span>
                    {n.reverbSend >= 0.5 && (
                      <span className="text-teal-300">R{Math.round(n.reverbSend * 100)}</span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
