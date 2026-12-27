// ============================================================================
// Section 3 — Audio Engine & Effects Studio Panel
// Synthesized instruments, Convolver Reverb, Synced/Ping-Pong Echo,
// Stereo Width, Filters, 3-Band EQ, Compressor, Presets & Per-Note/Track Sends.
// ============================================================================

import React, { useState } from 'react';
import { Play, Save, Sliders, Volume2 } from 'lucide-react';
import {
  AudioFXSettings,
  DelaySync,
  FXPreset,
  InstrumentType,
  NoteEvent,
  TrackFXOverride,
} from '../types/studio';
import { BUILTIN_FX_PRESETS, INSTRUMENT_OPTIONS } from '../engine/audioPresets';
import { updateNoteFields } from '../engine/noteOperations';

interface AudioFXPanelProps {
  instrument: InstrumentType;
  onChangeInstrument: (inst: InstrumentType) => void;
  fx: AudioFXSettings;
  onUpdateFX: (patch: Partial<AudioFXSettings>) => void;
  userPresets: FXPreset[];
  onSaveUserPreset: (name: string) => void;
  trackOverrides: Record<number, TrackFXOverride>;
  onUpdateTrackOverride: (trackIdx: number, patch: Partial<TrackFXOverride>) => void;
  notes: NoteEvent[];
  selectedIds: Set<string>;
  onCommitNotes: (next: NoteEvent[]) => void;
  onAuditionNote: () => void;
}

interface ParamControlProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (val: number) => void;
}

const ParamControl: React.FC<ParamControlProps> = ({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  onChange,
}) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between gap-2 text-xs">
      <label htmlFor={id} className="text-slate-300">
        {label}
      </label>
      <div className="flex items-center gap-1">
        <input
          id={`${id}-num`}
          type="number"
          aria-label={`${label} value`}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            if (!Number.isNaN(parsed)) {
              onChange(Math.max(min, Math.min(max, parsed)));
            }
          }}
          className="w-16 bg-[#0B0D11] border border-white/12 rounded px-1.5 py-0.5 font-mono text-right text-slate-100 text-xs"
        />
        {unit && <span className="text-[11px] font-mono text-slate-500 w-7">{unit}</span>}
      </div>
    </div>
    <input
      id={id}
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="studio-slider w-full"
    />
  </div>
);

export const AudioFXPanel: React.FC<AudioFXPanelProps> = ({
  instrument,
  onChangeInstrument,
  fx,
  onUpdateFX,
  userPresets,
  onSaveUserPreset,
  trackOverrides,
  onUpdateTrackOverride,
  notes,
  selectedIds,
  onCommitNotes,
  onAuditionNote,
}) => {
  const [presetName, setPresetName] = useState('');
  const [activeTrackIdx, setActiveTrackIdx] = useState(0);

  const allPresets = [...BUILTIN_FX_PRESETS, ...userPresets];
  const selectedPrimary = notes.find((n) => selectedIds.has(n.id)) ?? null;
  const activeTrackOv = trackOverrides[activeTrackIdx] ?? {
    instrument,
    reverbWetScale: 1,
    echoWetScale: 1,
    brightnessOffset: 0,
    volumeScale: 1,
  };

  return (
    <div className="h-full overflow-y-auto pr-1 space-y-4 text-xs">
      {/* Header + Presets + Audition */}
      <div className="bg-[#10131A] border border-white/8 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-display font-semibold text-white">
              Synthesizer & Master Effects Chain
            </h2>
            <p className="text-slate-400 text-[11px]">
              100% Web Audio synthesis. Preview and 1080×1920 WebM export share the identical master chain.
            </p>
          </div>
          <button
            type="button"
            onClick={onAuditionNote}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold transition-colors whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            Audition Note
          </button>
        </div>

        {/* Instrument Selector */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-slate-400">Global Instrument</div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {INSTRUMENT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  onChangeInstrument(opt.id);
                  onUpdateTrackOverride(0, { instrument: opt.id });
                }}
                className={`p-2 rounded border text-left transition-colors ${
                  instrument === opt.id
                    ? 'bg-amber-500/15 border-amber-400 text-white'
                    : 'bg-[#0C0F15] border-white/8 text-slate-300 hover:border-white/20'
                }`}
              >
                <div className="font-medium text-xs whitespace-nowrap">{opt.label}</div>
                <div className="text-[10px] text-slate-400 truncate mt-0.5">
                  {opt.character}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Chain Presets */}
        <div className="pt-2 border-t border-white/8 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-400">FX Chain Presets</span>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                aria-label="New preset name"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="Save custom preset..."
                className="bg-[#0B0D11] border border-white/10 rounded px-2 py-1 text-xs text-slate-100 w-40"
              />
              <button
                type="button"
                disabled={!presetName.trim()}
                onClick={() => {
                  if (presetName.trim()) {
                    onSaveUserPreset(presetName.trim());
                    setPresetName('');
                  }
                }}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#181D29] hover:bg-[#232B3D] border border-white/10 text-slate-200 disabled:opacity-40 whitespace-nowrap"
              >
                <Save className="w-3 h-3" />
                Save Chain
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {allPresets.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onUpdateFX(p.settings)}
                className="px-2.5 py-1 rounded bg-[#161B26] hover:bg-[#202838] border border-white/10 text-slate-200 transition-colors whitespace-nowrap"
              >
                {p.name}
                {p.isUser ? ' (Saved)' : ''}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 3-Column FX Controls: Reverb | Depth / Echo | Space & Tone */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* REVERB */}
        <div className="bg-[#10131A] border border-white/8 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-white/8">
            <h3 className="font-display font-semibold text-white">Reverb (Convolver IR)</h3>
            <span className="font-mono text-[11px] text-teal-300">
              {fx.reverbDecay.toFixed(1)}s · {fx.reverbWet}%
            </span>
          </div>
          <ParamControl
            id="fx-reverb-wet"
            label="Wet / Dry Mix"
            value={fx.reverbWet}
            min={0}
            max={100}
            unit="%"
            onChange={(v) => onUpdateFX({ reverbWet: v })}
          />
          <ParamControl
            id="fx-reverb-decay"
            label="Decay Time"
            value={fx.reverbDecay}
            min={0.1}
            max={8}
            step={0.1}
            unit="s"
            onChange={(v) => onUpdateFX({ reverbDecay: v })}
          />
          <ParamControl
            id="fx-reverb-predelay"
            label="Pre-Delay"
            value={fx.reverbPreDelay}
            min={0}
            max={200}
            unit="ms"
            onChange={(v) => onUpdateFX({ reverbPreDelay: v })}
          />
          <ParamControl
            id="fx-reverb-room"
            label="Room Size"
            value={fx.reverbRoomSize}
            min={0}
            max={100}
            unit="%"
            onChange={(v) => onUpdateFX({ reverbRoomSize: v })}
          />
          <ParamControl
            id="fx-reverb-damp"
            label="Damping"
            value={fx.reverbDamping}
            min={0}
            max={100}
            unit="%"
            onChange={(v) => onUpdateFX({ reverbDamping: v })}
          />
        </div>

        {/* DEPTH / ECHO */}
        <div className="bg-[#10131A] border border-white/8 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-white/8">
            <h3 className="font-display font-semibold text-white">Depth / Echo</h3>
            <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={fx.echoPingPong}
                onChange={(e) => onUpdateFX({ echoPingPong: e.target.checked })}
                className="accent-amber-500"
              />
              <span>Ping-Pong</span>
            </label>
          </div>

          <div className="space-y-1">
            <span className="text-slate-300">Delay Sync</span>
            <div className="grid grid-cols-5 gap-1 bg-[#0B0D11] p-1 rounded border border-white/8">
              {(['free', '1/4', '1/8', '1/8d', '1/16'] as DelaySync[]).map((sync) => (
                <button
                  key={sync}
                  type="button"
                  onClick={() => onUpdateFX({ echoSync: sync })}
                  className={`py-1 rounded font-mono text-[11px] transition-colors ${
                    fx.echoSync === sync
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {sync}
                </button>
              ))}
            </div>
          </div>

          <ParamControl
            id="fx-echo-time"
            label="Free Delay Time"
            value={fx.echoTimeMs}
            min={20}
            max={1500}
            step={5}
            unit="ms"
            onChange={(v) => onUpdateFX({ echoTimeMs: v, echoSync: 'free' })}
          />
          <ParamControl
            id="fx-echo-feedback"
            label="Feedback"
            value={fx.echoFeedback}
            min={0}
            max={90}
            unit="%"
            onChange={(v) => onUpdateFX({ echoFeedback: v })}
          />
          <ParamControl
            id="fx-echo-wet"
            label="Echo Wet Mix"
            value={fx.echoWet}
            min={0}
            max={100}
            unit="%"
            onChange={(v) => onUpdateFX({ echoWet: v })}
          />
        </div>

        {/* SPACE & TONE */}
        <div className="bg-[#10131A] border border-white/8 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-white/8">
            <h3 className="font-display font-semibold text-white">Space & Tone</h3>
            <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={fx.compressorEnabled}
                onChange={(e) => onUpdateFX({ compressorEnabled: e.target.checked })}
                className="accent-amber-500"
              />
              <span>Compressor</span>
            </label>
          </div>
          <ParamControl
            id="fx-width"
            label="Stereo Width"
            value={fx.stereoWidth}
            min={0}
            max={200}
            unit="%"
            onChange={(v) => onUpdateFX({ stereoWidth: v })}
          />
          <ParamControl
            id="fx-lowpass"
            label="Lowpass Cutoff"
            value={fx.lowpassHz}
            min={400}
            max={20000}
            step={100}
            unit="Hz"
            onChange={(v) => onUpdateFX({ lowpassHz: v })}
          />
          <ParamControl
            id="fx-highpass"
            label="Highpass Cutoff"
            value={fx.highpassHz}
            min={20}
            max={2000}
            step={10}
            unit="Hz"
            onChange={(v) => onUpdateFX({ highpassHz: v })}
          />
          <div className="space-y-3 pt-2 border-t border-white/6">
            <ParamControl
              id="fx-eq-low"
              label="EQ Low (180 Hz)"
              value={fx.eqLowDb}
              min={-12}
              max={12}
              step={0.5}
              unit="dB"
              onChange={(v) => onUpdateFX({ eqLowDb: v })}
            />
            <ParamControl
              id="fx-eq-mid"
              label="EQ Mid (1.2 kHz)"
              value={fx.eqMidDb}
              min={-12}
              max={12}
              step={0.5}
              unit="dB"
              onChange={(v) => onUpdateFX({ eqMidDb: v })}
            />
            <ParamControl
              id="fx-eq-high"
              label="EQ High (5.5 kHz)"
              value={fx.eqHighDb}
              min={-12}
              max={12}
              step={0.5}
              unit="dB"
              onChange={(v) => onUpdateFX({ eqHighDb: v })}
            />
          </div>
          <ParamControl
            id="fx-brightness"
            label="Note Brightness"
            value={fx.noteBrightness}
            min={0}
            max={100}
            unit="%"
            onChange={(v) => onUpdateFX({ noteBrightness: v })}
          />
          <ParamControl
            id="fx-master-vol"
            label="Master Volume"
            value={fx.masterVolume}
            min={0}
            max={100}
            unit="%"
            onChange={(v) => onUpdateFX({ masterVolume: v })}
          />
        </div>
      </div>

      {/* Bottom Row: Per-Note Send Spotlight + Per-Track FX Override */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Per-Note Sends */}
        <div className="bg-[#10131A] border border-white/8 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-semibold text-white flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-teal-400" />
              Per-Note FX Sends ({selectedIds.size} selected)
            </h3>
            {selectedIds.size > 0 && (
              <button
                type="button"
                onClick={() => {
                  onUpdateFX({ reverbWet: 80, reverbDecay: 6.0 });
                  const next = notes.map((n) =>
                    selectedIds.has(n.id)
                      ? { ...n, reverbSend: 0.8 }
                      : { ...n, reverbSend: 0 }
                  );
                  onCommitNotes(next);
                }}
                className="px-2.5 py-1 rounded bg-teal-500/15 hover:bg-teal-500/25 border border-teal-500/40 text-teal-200 whitespace-nowrap"
              >
                Solo 80% / 6s Reverb on Selection
              </button>
            )}
          </div>
          {selectedPrimary ? (
            <div className="space-y-3">
              <ParamControl
                id="fx-pernote-rev"
                label="Selected Note(s) Reverb Send"
                value={Math.round(selectedPrimary.reverbSend * 100)}
                min={0}
                max={100}
                unit="%"
                onChange={(v) =>
                  onCommitNotes(
                    updateNoteFields(notes, selectedIds, { reverbSend: v / 100 })
                  )
                }
              />
              <ParamControl
                id="fx-pernote-echo"
                label="Selected Note(s) Echo Send"
                value={Math.round(selectedPrimary.echoSend * 100)}
                min={0}
                max={100}
                unit="%"
                onChange={(v) =>
                  onCommitNotes(
                    updateNoteFields(notes, selectedIds, { echoSend: v / 100 })
                  )
                }
              />
            </div>
          ) : (
            <p className="text-slate-400">
              Select one or more notes in the Compose Piano Roll to sculpt individual note reverb and echo sends (so a single climax note can ring out for 6 s while all other notes stay dry).
            </p>
          )}
        </div>

        {/* Per-Track FX Scaling */}
        <div className="bg-[#10131A] border border-white/8 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-semibold text-white flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5 text-amber-400" />
              Per-Track Audio Override
            </h3>
            <div className="flex items-center bg-[#0B0D11] p-0.5 rounded border border-white/8">
              {[0, 1].map((idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setActiveTrackIdx(idx)}
                  className={`px-2 py-0.5 rounded text-[11px] ${
                    activeTrackIdx === idx
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Track {idx + 1}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 block col-span-2">
              <span className="text-slate-300">Track {activeTrackIdx + 1} Instrument</span>
              <select
                value={activeTrackOv.instrument}
                onChange={(e) =>
                  onUpdateTrackOverride(activeTrackIdx, {
                    instrument: e.target.value as InstrumentType,
                  })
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
            <ParamControl
              id="tr-rev-scale"
              label="Reverb Send Scale"
              value={Math.round(activeTrackOv.reverbWetScale * 100)}
              min={0}
              max={200}
              unit="%"
              onChange={(v) =>
                onUpdateTrackOverride(activeTrackIdx, { reverbWetScale: v / 100 })
              }
            />
            <ParamControl
              id="tr-echo-scale"
              label="Echo Send Scale"
              value={Math.round(activeTrackOv.echoWetScale * 100)}
              min={0}
              max={200}
              unit="%"
              onChange={(v) =>
                onUpdateTrackOverride(activeTrackIdx, { echoWetScale: v / 100 })
              }
            />
          </div>
        </div>
      </div>
    </div>
  );
};
