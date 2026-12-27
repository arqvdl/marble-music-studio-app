// ============================================================================
// Sections 4, 5 & 7 — Track Layout, Sync Solver Report, Look Presets,
// Text Overlay Controls & Camera Choreography Panel
// ============================================================================

import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Dices,
  Palette,
  Route,
  Type,
  Video,
  AlertTriangle,
} from 'lucide-react';
import {
  BlockLabelMode,
  CameraMode,
  CameraSettings,
  ChordHandling,
  LookSettings,
  SyncReport,
  TextOverlayItem,
  TrackLayout,
  TrackSettings,
} from '../types/studio';
import { LOOK_PRESETS, randomizeLookWithSeed } from '../engine/lookPresets';
import { midiToNoteName } from '../engine/musicTheory';

interface LookAndTrackPanelProps {
  track: TrackSettings;
  onUpdateTrack: (patch: Partial<TrackSettings>) => void;
  syncReport: SyncReport;
  look: LookSettings;
  onUpdateLook: (patch: Partial<LookSettings>) => void;
  overlays: Record<'title' | 'songLabel' | 'watermark', TextOverlayItem>;
  onUpdateOverlay: (
    id: 'title' | 'songLabel' | 'watermark',
    patch: Partial<TextOverlayItem>
  ) => void;
  camera: CameraSettings;
  onUpdateCamera: (patch: Partial<CameraSettings>) => void;
}

const LAYOUT_OPTIONS: Array<{ id: TrackLayout; label: string }> = [
  { id: 'staircase', label: 'Staircase' },
  { id: 'straight', label: 'Straight Slope' },
  { id: 'zigzag', label: 'Zigzag' },
  { id: 'spiral', label: 'Spiral Down' },
  { id: 'rail-run', label: 'Rail Run' },
  { id: 'mixed', label: 'Mixed' },
];

export const LookAndTrackPanel: React.FC<LookAndTrackPanelProps> = ({
  track,
  onUpdateTrack,
  syncReport,
  look,
  onUpdateLook,
  overlays,
  onUpdateOverlay,
  camera,
  onUpdateCamera,
}) => {
  const [showSyncDetails, setShowSyncDetails] = useState(false);

  return (
    <div className="h-full overflow-y-auto pr-1 space-y-4 text-xs">
      {/* SECTION 4: Track Generator & Sync Solver */}
      <div className="bg-[#10131A] border border-white/8 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/8">
          <h2 className="text-sm font-display font-semibold text-white flex items-center gap-1.5">
            <Route className="w-4 h-4 text-amber-400" />
            3D Track Generator & Physics Sync Solver
          </h2>
          <div className="flex items-center gap-2 font-mono text-xs">
            {syncReport.passed ? (
              <span className="flex items-center gap-1 text-emerald-400 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Sync OK · max {syncReport.maxErrorMs.toFixed(1)} ms · mean{' '}
                {syncReport.meanErrorMs.toFixed(1)} ms ({syncReport.iterations}/5 passes)
              </span>
            ) : (
              <span className="flex items-center gap-1 text-amber-300 font-medium">
                <AlertTriangle className="w-3.5 h-3.5" />
                Max {syncReport.maxErrorMs.toFixed(1)} ms ({syncReport.iterations}/5 passes)
              </span>
            )}
          </div>
        </div>

        {/* Layout Selector */}
        <div className="space-y-1.5">
          <div className="text-slate-400">Track Geometry Layout</div>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
            {LAYOUT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdateTrack({ layout: opt.id })}
                className={`px-2 py-1.5 rounded border text-center transition-colors whitespace-nowrap ${
                  track.layout === opt.id
                    ? 'bg-amber-500/15 border-amber-400 text-amber-200 font-medium'
                    : 'bg-[#0C0F15] border-white/8 text-slate-300 hover:border-white/20'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Block Label, Chords, Pitch Mapping */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <label className="space-y-1 block">
            <span className="text-slate-400">Block Face Label</span>
            <select
              value={track.labelMode}
              onChange={(e) =>
                onUpdateTrack({ labelMode: e.target.value as BlockLabelMode })
              }
              className="w-full bg-[#0B0D11] border border-white/10 rounded px-2 py-1.5 text-slate-100"
            >
              <option value="scale-number">Scale Degree (1–7)</option>
              <option value="note-name">Note Name (C4, G4)</option>
              <option value="countdown">Countdown Sequence</option>
              <option value="none">None (Clean Matte)</option>
            </select>
          </label>

          <label className="space-y-1 block">
            <span className="text-slate-400">Simultaneous Chords</span>
            <select
              value={track.chordHandling}
              onChange={(e) =>
                onUpdateTrack({ chordHandling: e.target.value as ChordHandling })
              }
              className="w-full bg-[#0B0D11] border border-white/10 rounded px-2 py-1.5 text-slate-100"
            >
              <option value="double-block">Side-by-Side Double Block</option>
              <option value="second-marble">Second Marble Track</option>
            </select>
          </label>

          <div className="flex items-end pb-1">
            <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={track.invertPitchHeight}
                onChange={(e) =>
                  onUpdateTrack({ invertPitchHeight: e.target.checked })
                }
                className="accent-amber-500"
              />
              <span>Invert Pitch → Block Height</span>
            </label>
          </div>
        </div>

        {/* Expandable Per-Note Sync Report */}
        <div className="pt-2 border-t border-white/8">
          <button
            type="button"
            onClick={() => setShowSyncDetails((v) => !v)}
            className="flex items-center gap-1.5 text-slate-300 hover:text-white font-medium"
          >
            {showSyncDetails ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
            Inspect Sync Solver Report ({syncReport.noteReports.length} hits)
          </button>

          {showSyncDetails && (
            <div className="mt-2 space-y-2">
              <div className="bg-[#0B0D11] border border-white/8 rounded p-2 font-mono text-[11px] text-slate-300 space-y-0.5">
                {syncReport.solverLog.map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
              </div>
              <div className="max-h-40 overflow-y-auto border border-white/8 rounded bg-[#0B0D11]">
                <table className="w-full text-left font-mono text-[11px]">
                  <thead className="bg-[#141821] text-slate-400 sticky top-0">
                    <tr>
                      <th className="px-2 py-1">#</th>
                      <th className="px-2 py-1">Pitch</th>
                      <th className="px-2 py-1 text-right">Target (s)</th>
                      <th className="px-2 py-1 text-right">Sim Hit (s)</th>
                      <th className="px-2 py-1 text-right">Error (ms)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 text-slate-300">
                    {syncReport.noteReports.map((nr, i) => (
                      <tr key={nr.noteId + i}>
                        <td className="px-2 py-1 text-slate-500">{i + 1}</td>
                        <td className="px-2 py-1">{midiToNoteName(nr.pitch)}</td>
                        <td className="px-2 py-1 text-right">{nr.targetTimeSec.toFixed(3)}</td>
                        <td className="px-2 py-1 text-right">{nr.simulatedHitSec.toFixed(3)}</td>
                        <td
                          className={`px-2 py-1 text-right ${
                            Math.abs(nr.errorMs) <= 40 ? 'text-emerald-400' : 'text-amber-300'
                          }`}
                        >
                          {nr.errorMs > 0 ? `+${nr.errorMs.toFixed(1)}` : nr.errorMs.toFixed(1)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* SECTION 5: Look Presets & Visual Materials */}
      <div className="bg-[#10131A] border border-white/8 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/8">
          <h2 className="text-sm font-display font-semibold text-white flex items-center gap-1.5">
            <Palette className="w-4 h-4 text-teal-400" />
            3D Look & Material Palette
          </h2>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1 font-mono text-slate-400">
              <span>Seed</span>
              <input
                type="number"
                aria-label="Randomize look seed"
                value={look.seed}
                onChange={(e) => onUpdateLook({ seed: Number(e.target.value) || 1 })}
                className="w-16 bg-[#0B0D11] border border-white/10 rounded px-1.5 py-0.5 text-slate-200"
              />
            </label>
            <button
              type="button"
              onClick={() => {
                const nextSeed = (look.seed * 1664525 + 1013904223) % 99999;
                onUpdateLook(randomizeLookWithSeed(Math.abs(nextSeed) || 42));
              }}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#181D29] hover:bg-[#232B3D] border border-white/10 text-slate-200 whitespace-nowrap"
            >
              <Dices className="w-3.5 h-3.5 text-amber-400" />
              Randomize Look
            </button>
          </div>
        </div>

        {/* Look Preset Buttons */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {LOOK_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onUpdateLook({ ...preset.settings })}
              className={`p-2 rounded border text-left transition-colors ${
                look.presetId === preset.id
                  ? 'bg-amber-500/15 border-amber-400 text-white'
                  : 'bg-[#0C0F15] border-white/8 text-slate-300 hover:border-white/20'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <span
                  className="w-3 h-3 rounded-full border border-white/30 shrink-0"
                  style={{ backgroundColor: preset.settings.marbleColor }}
                />
                <span
                  className="w-3 h-3 rounded-sm border border-white/30 shrink-0"
                  style={{ backgroundColor: preset.settings.flashColor }}
                />
                <span className="font-medium truncate">{preset.name}</span>
              </div>
              <div className="text-[10px] text-slate-400 mt-1 line-clamp-1">
                {preset.subtitle}
              </div>
            </button>
          ))}
        </div>

        {/* Color Swatches & Sliders */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          {[
            { label: 'BG Top', key: 'bgTop' as const },
            { label: 'BG Bottom', key: 'bgBottom' as const },
            { label: 'Flash Emissive', key: 'flashColor' as const },
            { label: 'Marble 1', key: 'marbleColor' as const },
            { label: 'Marble 2', key: 'marbleColor2' as const },
            { label: 'Block Matte', key: 'blockColor' as const },
            { label: 'Floor Tone', key: 'floorColor' as const },
            { label: 'Wire Rails', key: 'railColor' as const },
          ].map((c) => (
            <label
              key={c.key}
              className="flex items-center justify-between gap-2 bg-[#0C0F15] border border-white/8 rounded px-2 py-1.5"
            >
              <span className="text-slate-300">{c.label}</span>
              <input
                type="color"
                aria-label={c.label}
                value={look[c.key]}
                onChange={(e) =>
                  onUpdateLook({ [c.key]: e.target.value, presetId: 'custom' })
                }
                className="w-6 h-5 bg-transparent cursor-pointer border-0"
              />
            </label>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <label className="space-y-1 block">
            <div className="flex justify-between">
              <span className="text-slate-300">Flash Intensity</span>
              <span className="font-mono text-slate-200">{look.flashIntensity.toFixed(1)}×</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={4}
              step={0.1}
              value={look.flashIntensity}
              onChange={(e) => onUpdateLook({ flashIntensity: Number(e.target.value) })}
              className="studio-slider w-full"
            />
          </label>
          <label className="space-y-1 block">
            <div className="flex justify-between">
              <span className="text-slate-300">Flash Decay</span>
              <span className="font-mono text-slate-200">{look.flashDecayMs} ms</span>
            </div>
            <input
              type="range"
              min={80}
              max={900}
              step={10}
              value={look.flashDecayMs}
              onChange={(e) => onUpdateLook({ flashDecayMs: Number(e.target.value) })}
              className="studio-slider w-full"
            />
          </label>
          <label className="space-y-1 block">
            <div className="flex justify-between">
              <span className="text-slate-300">Marble Glow</span>
              <span className="font-mono text-slate-200">{Math.round(look.marbleGlow * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={2}
              step={0.05}
              value={look.marbleGlow}
              onChange={(e) => onUpdateLook({ marbleGlow: Number(e.target.value) })}
              className="studio-slider w-full"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-5 pt-1">
          <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={look.marbleTrail}
              onChange={(e) => onUpdateLook({ marbleTrail: e.target.checked })}
              className="accent-amber-500"
            />
            <span>Marble Motion Trail</span>
          </label>
          <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={look.showFloor}
              onChange={(e) => onUpdateLook({ showFloor: e.target.checked })}
              className="accent-amber-500"
            />
            <span>Show Soft-Shadow Floor</span>
          </label>
        </div>
      </div>

      {/* Text Overlays & Camera Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Text Overlays */}
        <div className="bg-[#10131A] border border-white/8 rounded-lg p-4 space-y-3">
          <h3 className="font-display font-semibold text-white flex items-center gap-1.5 pb-2 border-b border-white/8">
            <Type className="w-4 h-4 text-amber-400" />
            Text Overlays (Drag on 3D Stage to Move)
          </h3>

          {(['title', 'songLabel', 'watermark'] as const).map((key) => {
            const ov = overlays[key];
            const labelMap = {
              title: 'Main Title',
              songLabel: 'Song Label',
              watermark: 'Watermark',
            };
            return (
              <div
                key={key}
                className="bg-[#0C0F15] border border-white/8 rounded p-2.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 font-medium text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ov.visible}
                      onChange={(e) => onUpdateOverlay(key, { visible: e.target.checked })}
                      className="accent-amber-500"
                    />
                    <span>{labelMap[key]}</span>
                  </label>
                  {key === 'watermark' && (
                    <select
                      aria-label="Watermark placement"
                      value={ov.placement ?? 'overlay'}
                      onChange={(e) =>
                        onUpdateOverlay(key, {
                          placement: e.target.value as 'overlay' | 'floor',
                        })
                      }
                      className="bg-[#141821] border border-white/10 rounded px-1.5 py-0.5 text-[11px] text-slate-200"
                    >
                      <option value="overlay">Corner Overlay</option>
                      <option value="floor">In-Scene Floor Print</option>
                    </select>
                  )}
                </div>
                <input
                  type="text"
                  aria-label={`${labelMap[key]} text`}
                  value={ov.text}
                  onChange={(e) => onUpdateOverlay(key, { text: e.target.value })}
                  className="w-full bg-[#141821] border border-white/10 rounded px-2 py-1 text-slate-100"
                />
                <div className="grid grid-cols-3 gap-2 text-[11px] text-slate-400">
                  <label className="space-y-0.5">
                    <span>Size ({ov.fontSize})</span>
                    <input
                      type="range"
                      min={20}
                      max={92}
                      value={ov.fontSize}
                      onChange={(e) =>
                        onUpdateOverlay(key, { fontSize: Number(e.target.value) })
                      }
                      className="studio-slider w-full"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span>Outline ({ov.outlineWidth})</span>
                    <input
                      type="range"
                      min={0}
                      max={12}
                      value={ov.outlineWidth}
                      onChange={(e) =>
                        onUpdateOverlay(key, { outlineWidth: Number(e.target.value) })
                      }
                      className="studio-slider w-full"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span>Opacity ({Math.round(ov.opacity * 100)}%)</span>
                    <input
                      type="range"
                      min={0.15}
                      max={1}
                      step={0.05}
                      value={ov.opacity}
                      onChange={(e) =>
                        onUpdateOverlay(key, { opacity: Number(e.target.value) })
                      }
                      className="studio-slider w-full"
                    />
                  </label>
                </div>
              </div>
            );
          })}
        </div>

        {/* Camera Controls */}
        <div className="bg-[#10131A] border border-white/8 rounded-lg p-4 space-y-3">
          <h3 className="font-display font-semibold text-white flex items-center gap-1.5 pb-2 border-b border-white/8">
            <Video className="w-4 h-4 text-teal-400" />
            Camera Choreography
          </h3>

          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'follow', label: 'Follow' },
                { id: 'follow-orbit', label: 'Follow + Orbit' },
                { id: 'top-angle', label: 'Top-Angle' },
              ] as Array<{ id: CameraMode; label: string }>
            ).map((cm) => (
              <button
                key={cm.id}
                type="button"
                onClick={() => onUpdateCamera({ mode: cm.id })}
                className={`py-1.5 rounded border text-center transition-colors ${
                  camera.mode === cm.id
                    ? 'bg-amber-500/15 border-amber-400 text-amber-200 font-medium'
                    : 'bg-[#0C0F15] border-white/8 text-slate-300 hover:border-white/20'
                }`}
              >
                {cm.label}
              </button>
            ))}
          </div>

          <div className="space-y-3 pt-1">
            <label className="space-y-1 block">
              <div className="flex justify-between">
                <span className="text-slate-300">Camera Distance</span>
                <span className="font-mono text-slate-200">{camera.distance.toFixed(1)} m</span>
              </div>
              <input
                type="range"
                min={4}
                max={18}
                step={0.2}
                value={camera.distance}
                onChange={(e) => onUpdateCamera({ distance: Number(e.target.value) })}
                className="studio-slider w-full"
              />
            </label>
            <label className="space-y-1 block">
              <div className="flex justify-between">
                <span className="text-slate-300">Camera Height</span>
                <span className="font-mono text-slate-200">{camera.height.toFixed(1)} m</span>
              </div>
              <input
                type="range"
                min={1.5}
                max={12}
                step={0.2}
                value={camera.height}
                onChange={(e) => onUpdateCamera({ height: Number(e.target.value) })}
                className="studio-slider w-full"
              />
            </label>
            <label className="space-y-1 block">
              <div className="flex justify-between">
                <span className="text-slate-300">Chase Smoothing</span>
                <span className="font-mono text-slate-200">{Math.round(camera.smoothing * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.05}
                max={0.92}
                step={0.02}
                value={camera.smoothing}
                onChange={(e) => onUpdateCamera({ smoothing: Number(e.target.value) })}
                className="studio-slider w-full"
              />
            </label>
            <label className="space-y-1 block">
              <div className="flex justify-between">
                <span className="text-slate-300">Field of View (FOV)</span>
                <span className="font-mono text-slate-200">{camera.fov}°</span>
              </div>
              <input
                type="range"
                min={32}
                max={74}
                step={1}
                value={camera.fov}
                onChange={(e) => onUpdateCamera({ fov: Number(e.target.value) })}
                className="studio-slider w-full"
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};
