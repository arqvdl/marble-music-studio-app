// ============================================================================
// Sections 7 & 8 — Export Studio, Publishing Helper, Project JSON Save/Load
// & Honest Limitations / Flash Telemetry Panel
// ============================================================================

import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Copy,
  Download,
  FolderOpen,
  RotateCcw,
  Save,
  Square,
  Video,
} from 'lucide-react';
import { ExportAspect, ExportSettings, StudioProject } from '../types/studio';
import {
  buildPublishingHelper,
  CompiledModeTimeline,
  serializeProject,
} from '../engine/projectStorage';

interface ExportPanelProps {
  project: StudioProject;
  compiled: CompiledModeTimeline;
  audioStatus: { label: string; healthy: boolean };
  onUpdateExport: (patch: Partial<ExportSettings>) => void;
  isRecording: boolean;
  recordingMsg: string | null;
  onStartRecord: () => void;
  onStopRecord: () => void;
  onCapturePng: () => void;
  onSaveLocal: () => void;
  onImportJson: (jsonText: string) => void;
  onResetProject: () => void;
  flashTelemetry: {
    totalFlashes: number;
    within16msCount: number;
    within16msPct: number;
    maxDeltaMs: number;
  };
}

export const ExportPanel: React.FC<ExportPanelProps> = ({
  project,
  compiled,
  audioStatus,
  onUpdateExport,
  isRecording,
  recordingMsg,
  onStartRecord,
  onStopRecord,
  onCapturePng,
  onSaveLocal,
  onImportJson,
  onResetProject,
  flashTelemetry,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [saveToast, setSaveToast] = useState<string | null>(null);

  const pub = buildPublishingHelper(project, compiled);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Fallback
    }
  };

  const handleDownloadJson = () => {
    const json = serializeProject(project);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28) || 'project';
    a.download = `marble-studio-${slug}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2500);
  };

  const handleLoadJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    onImportJson(text);
  };

  return (
    <div className="h-full overflow-y-auto pr-1 space-y-4 text-xs">
      {/* Video Recording & Resolution */}
      <div className="bg-[#10131A] border border-white/8 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/8">
          <div>
            <h2 className="text-sm font-display font-semibold text-white">
              Video Export (WebM 60 fps + PNG Frame)
            </h2>
            <p className="text-[11px] text-slate-400">
              Auto-stops at excerpt end ({compiled.totalDurationSec.toFixed(1)}s) and downloads{' '}
              <span className="font-mono text-slate-200">
                marble-{project.modeSettings.mode}-*.webm
              </span>
              .
            </p>
          </div>
          <div
            data-testid="audio-self-check"
            className={`font-mono text-xs ${
              audioStatus.healthy ? 'text-emerald-400' : 'text-amber-300'
            }`}
          >
            {audioStatus.label}
          </div>
        </div>

        {/* Aspect Selector */}
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: '9:16', label: '9:16 Shorts', dim: '1080 × 1920' },
              { id: '16:9', label: '16:9 Landscape', dim: '1920 × 1080' },
              { id: '1:1', label: '1:1 Square', dim: '1080 × 1080' },
            ] as Array<{ id: ExportAspect; label: string; dim: string }>
          ).map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => onUpdateExport({ aspect: a.id })}
              className={`p-2 rounded border text-left transition-colors ${
                project.exportSettings.aspect === a.id
                  ? 'bg-amber-500/15 border-amber-400 text-white'
                  : 'bg-[#0C0F15] border-white/8 text-slate-300 hover:border-white/20'
              }`}
            >
              <div className="font-medium">{a.label}</div>
              <div className="font-mono text-[11px] text-slate-400">{a.dim}</div>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-4 pt-1">
          <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={project.exportSettings.includeUploadedAudio}
              onChange={(e) =>
                onUpdateExport({ includeUploadedAudio: e.target.checked })
              }
              className="accent-amber-500"
            />
            <span>Include Uploaded Audio Soundtrack</span>
          </label>
          <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={project.exportSettings.synthMixWithAudio}
              onChange={(e) =>
                onUpdateExport({ synthMixWithAudio: e.target.checked })
              }
              className="accent-amber-500"
            />
            <span>Layer Synth Notes over Uploaded Audio</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={isRecording ? onStopRecord : onStartRecord}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-md font-semibold transition-colors whitespace-nowrap ${
              isRecording
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
            }`}
          >
            {isRecording ? (
              <>
                <Square className="w-3.5 h-3.5 fill-current" />
                Stop & Download WebM
              </>
            ) : (
              <>
                <Video className="w-4 h-4" />
                Record {project.exportSettings.aspect} WebM (60 fps)
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onCapturePng}
            className="flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#181D29] hover:bg-[#232B3D] border border-white/10 text-slate-200 transition-colors whitespace-nowrap"
          >
            <Camera className="w-3.5 h-3.5" />
            Capture PNG Frame
          </button>

          {recordingMsg && (
            <span className="font-mono text-teal-300 text-xs">{recordingMsg}</span>
          )}
        </div>
      </div>

      {/* Mode-Aware Publishing Helper */}
      <div className="bg-[#10131A] border border-white/8 rounded-lg p-4 space-y-3">
        <h3 className="text-sm font-display font-semibold text-white pb-2 border-b border-white/8">
          Publishing Helper ({project.modeSettings.mode} mode)
        </h3>

        {[
          { key: 'title', label: 'Suggested Title', value: pub.suggestedTitle },
          { key: 'desc', label: 'Description', value: pub.description },
          { key: 'tags', label: 'Hashtags', value: pub.hashtags },
          { key: 'comment', label: 'Pinned Comment Draft', value: pub.pinnedComment },
        ].map((item) => (
          <div
            key={item.key}
            className="bg-[#0C0F15] border border-white/8 rounded p-2.5 space-y-1"
          >
            <div className="flex items-center justify-between">
              <span className="text-slate-400 font-medium">{item.label}</span>
              <button
                type="button"
                onClick={() => copyText(item.key, item.value)}
                className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#181D29] hover:bg-[#232B3D] border border-white/10 text-slate-200"
              >
                {copiedKey === item.key ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    Copy
                  </>
                )}
              </button>
            </div>
            <div className="text-slate-200 whitespace-pre-wrap font-mono text-[11px]">
              {item.value}
            </div>
          </div>
        ))}
      </div>

      {/* Project Persistence (localStorage + JSON) */}
      <div className="bg-[#10131A] border border-white/8 rounded-lg p-4 space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-white/8">
          <h3 className="text-sm font-display font-semibold text-white">
            Project Save & JSON Round-Trip
          </h3>
          {saveToast && <span className="font-mono text-emerald-400">{saveToast}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onSaveLocal();
              setSaveToast('Saved to localStorage');
              window.setTimeout(() => setSaveToast(null), 2000);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#181D29] hover:bg-[#232B3D] border border-white/10 text-slate-200"
          >
            <Save className="w-3.5 h-3.5 text-amber-400" />
            Save Now
          </button>
          <button
            type="button"
            onClick={handleDownloadJson}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#181D29] hover:bg-[#232B3D] border border-white/10 text-slate-200"
          >
            <Download className="w-3.5 h-3.5 text-teal-400" />
            Export Project JSON
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            onChange={handleLoadJsonFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#181D29] hover:bg-[#232B3D] border border-white/10 text-slate-200"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Import Project JSON
          </button>
          <button
            type="button"
            onClick={onResetProject}
            className="ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-200"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Project
          </button>
        </div>
      </div>

      {/* Flash Timing Telemetry + Honest Limitations Box */}
      <div className="bg-[#10131A] border border-white/8 rounded-lg p-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display font-semibold text-white flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
            Honest Notes & Measured Flash Telemetry
          </h3>
          {flashTelemetry.totalFlashes > 0 && (
            <span className="font-mono text-emerald-400">
              Last run: {flashTelemetry.within16msCount}/{flashTelemetry.totalFlashes} flashes ≤ 16 ms (
              {flashTelemetry.within16msPct}%, max {flashTelemetry.maxDeltaMs} ms)
            </span>
          )}
        </div>
        <ul className="space-y-1 text-[11px] text-slate-400 list-disc pl-4">
          <li>
            ⚠ MP3/WAV melody extraction (Route D) is approximate monophonic YIN pitch estimation — polyphonic songs require manual cleanup in the Piano Roll.
          </li>
          <li>
            ⚠ Export runs in real-time via browser MediaRecorder (WebM vp9/vp8 + Opus); browsers cannot write MP4 natively without external encoders, and uploaded audio files must be re-picked after a page reload.
          </li>
          <li>
            ⚠ Guided marble physics uses a constant-acceleration rail solver with invisible micro speed lock during playback rather than unconstrained rigid-body tumbling.
          </li>
        </ul>
      </div>
    </div>
  );
};
