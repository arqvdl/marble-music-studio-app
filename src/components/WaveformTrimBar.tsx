// ============================================================================
// Section 1 — Excerpt Trim Bar (10–60 s) with Waveform Peaks & BPM Control
// ============================================================================

import React, { useRef } from 'react';
import { Scissors } from 'lucide-react';

interface WaveformTrimBarProps {
  waveformPeaks: number[];
  totalSourceSec: number;
  trimStartSec: number;
  trimEndSec: number;
  onChangeTrim: (startSec: number, endSec: number) => void;
  bpm: number;
  onChangeBpm: (bpm: number) => void;
  audioFileName?: string | null;
}

export const WaveformTrimBar: React.FC<WaveformTrimBarProps> = ({
  waveformPeaks,
  totalSourceSec,
  trimStartSec,
  trimEndSec,
  onChangeTrim,
  bpm,
  onChangeBpm,
  audioFileName,
}) => {
  const barRef = useRef<HTMLDivElement>(null);
  const safeTotal = Math.max(10, totalSourceSec, trimEndSec);
  const startPct = Math.max(0, Math.min(100, (trimStartSec / safeTotal) * 100));
  const endPct = Math.max(startPct + 2, Math.min(100, (trimEndSec / safeTotal) * 100));
  const excerptLen = Math.max(0, trimEndSec - trimStartSec);

  const handleDragHandle = (which: 'start' | 'end', e: React.PointerEvent) => {
    e.preventDefault();
    const el = barRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();

    const onMove = (ev: PointerEvent) => {
      const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
      const sec = Math.round(ratio * safeTotal * 10) / 10;
      if (which === 'start') {
        const clampedStart = Math.max(0, Math.min(trimEndSec - 2, sec));
        const clampedEnd = Math.min(clampedStart + 60, trimEndSec);
        onChangeTrim(clampedStart, clampedEnd);
      } else {
        const clampedEnd = Math.max(
          trimStartSec + 2,
          Math.min(safeTotal, trimStartSec + 60, sec)
        );
        onChangeTrim(trimStartSec, clampedEnd);
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div className="bg-[#121620] border border-white/8 rounded-lg px-3 py-2 flex flex-wrap items-center gap-3 text-xs">
      <div className="flex items-center gap-1.5 text-slate-300 shrink-0">
        <Scissors className="w-3.5 h-3.5 text-amber-400" />
        <span className="font-medium">Excerpt Trim</span>
        {audioFileName && (
          <span className="text-slate-400 font-mono truncate max-w-[140px]">
            · {audioFileName}
          </span>
        )}
      </div>

      {/* Interactive Waveform + Start/End Trim Handles */}
      <div
        ref={barRef}
        className="relative flex-1 min-w-[180px] h-7 bg-[#0B0D11] rounded border border-white/8 overflow-hidden"
      >
        {/* Waveform bars (or synthesized activity bars) */}
        <div className="absolute inset-0 flex items-center gap-[1px] px-1">
          {(waveformPeaks.length > 0
            ? waveformPeaks
            : Array.from({ length: 64 }, (_, i) => 0.25 + 0.55 * Math.abs(Math.sin(i * 0.45)))
          )
            .slice(0, 96)
            .map((p, idx) => (
              <div
                key={idx}
                className="flex-1 bg-slate-600/70 rounded-xs"
                style={{ height: `${Math.max(14, Math.round(p * 90))}%` }}
              />
            ))}
        </div>

        {/* Active Excerpt Window */}
        <div
          className="absolute top-0 bottom-0 bg-amber-500/20 border-x-2 border-amber-400"
          style={{ left: `${startPct}%`, width: `${endPct - startPct}%` }}
        />

        {/* Start Handle */}
        <button
          type="button"
          aria-label="Trim start handle"
          onPointerDown={(e) => handleDragHandle('start', e)}
          style={{ left: `calc(${startPct}% - 5px)` }}
          className="absolute top-0 bottom-0 w-2.5 bg-amber-400 hover:bg-amber-300 cursor-ew-resize"
        />

        {/* End Handle */}
        <button
          type="button"
          aria-label="Trim end handle"
          onPointerDown={(e) => handleDragHandle('end', e)}
          style={{ left: `calc(${endPct}% - 5px)` }}
          className="absolute top-0 bottom-0 w-2.5 bg-amber-400 hover:bg-amber-300 cursor-ew-resize"
        />
      </div>

      {/* Numeric Trim & BPM Inputs */}
      <div className="flex items-center gap-2 font-mono shrink-0">
        <label className="flex items-center gap-1 text-slate-400">
          <span>In</span>
          <input
            type="number"
            aria-label="Trim start seconds"
            min={0}
            max={Math.max(0, trimEndSec - 1)}
            step={0.5}
            value={trimStartSec}
            onChange={(e) =>
              onChangeTrim(
                Math.max(0, Math.min(trimEndSec - 1, Number(e.target.value))),
                trimEndSec
              )
            }
            className="w-14 bg-[#0B0D11] border border-white/10 rounded px-1.5 py-0.5 text-slate-100"
          />
        </label>
        <label className="flex items-center gap-1 text-slate-400">
          <span>Out</span>
          <input
            type="number"
            aria-label="Trim end seconds"
            min={trimStartSec + 1}
            max={Math.max(60, safeTotal)}
            step={0.5}
            value={trimEndSec}
            onChange={(e) =>
              onChangeTrim(
                trimStartSec,
                Math.max(trimStartSec + 1, Math.min(trimStartSec + 60, Number(e.target.value)))
              )
            }
            className="w-14 bg-[#0B0D11] border border-white/10 rounded px-1.5 py-0.5 text-slate-100"
          />
        </label>
        <span className="text-slate-300">{excerptLen.toFixed(1)}s</span>

        <span className="text-slate-600">|</span>

        <label className="flex items-center gap-1 text-slate-400">
          <span>BPM</span>
          <input
            type="number"
            aria-label="Project tempo BPM"
            min={40}
            max={240}
            step={1}
            value={bpm}
            onChange={(e) =>
              onChangeBpm(Math.max(40, Math.min(240, Number(e.target.value) || 120)))
            }
            className="w-14 bg-[#0B0D11] border border-white/10 rounded px-1.5 py-0.5 text-amber-300 font-semibold"
          />
        </label>
      </div>
    </div>
  );
};
