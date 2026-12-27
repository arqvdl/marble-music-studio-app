// ============================================================================
// Section 2 — Professional Interactive Piano-Roll Note Editor
// Full mouse & touch manipulation: drag pitch (live preview), drag time,
// resize duration, velocity bottom handle / Alt+drag, marquee multi-select,
// snap toggle (1/4..1/32 or OFF 1ms), scale helper, bulk tools, undo/redo.
// ============================================================================

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownUp,
  ArrowLeftRight,
  Copy,
  FlipHorizontal2,
  Magnet,
  Redo2,
  Scissors,
  Sliders,
  Sparkles,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  EditorSettings,
  NoteEvent,
  ScaleName,
  SnapDivision,
} from '../types/studio';
import {
  getScaleDegreeLabel,
  isBlackKey,
  isPitchInScale,
  MAX_MIDI,
  midiToNoteName,
  MIN_MIDI,
  NOTE_NAMES,
  SCALE_LABELS,
  snapStepSeconds,
  snapTime,
} from '../engine/musicTheory';
import {
  addNote,
  duplicateNotes,
  humanizeNotes,
  invertNotesAroundPitch,
  moveNotes,
  pasteNotesAt,
  quantizeNotesWithStrength,
  removeNotes,
  resizeNotesDuration,
  reverseNotesInTime,
  snapSelectionToScale,
  stretchNotesInTime,
  transposeNotes,
  updateNoteFields,
} from '../engine/noteOperations';
import { createNoteId } from '../engine/library';

interface PianoRollEditorProps {
  notes: NoteEvent[];
  selectedIds: Set<string>;
  onSelectIds: (ids: Set<string>) => void;
  onCommitNotes: (nextNotes: NoteEvent[]) => void;
  onPreviewNote: (note: Pick<NoteEvent, 'pitch' | 'durSec' | 'velocity' | 'reverbSend' | 'echoSend'>) => void;
  bpm: number;
  playheadSec: number;
  onSeekSec: (sec: number) => void;
  editor: EditorSettings;
  onUpdateEditor: (patch: Partial<EditorSettings>) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  isApproximateExtraction?: boolean;
  durationSec: number;
}

const KEY_LABEL_WIDTH = 76;
const RULER_HEIGHT = 28;
const PITCH_COUNT = MAX_MIDI - MIN_MIDI + 1;

type DragMode =
  | null
  | {
      kind: 'move';
      originX: number;
      originY: number;
      anchorNoteId: string;
      initialNotes: NoteEvent[];
      movedIds: Set<string>;
      lastPreviewPitch: number;
    }
  | {
      kind: 'resize';
      originX: number;
      initialNotes: NoteEvent[];
      resizedIds: Set<string>;
    }
  | {
      kind: 'velocity';
      originY: number;
      initialNotes: NoteEvent[];
      targetIds: Set<string>;
    }
  | {
      kind: 'marquee';
      startX: number;
      startY: number;
      curX: number;
      curY: number;
      additive: boolean;
    }
  | {
      kind: 'range-select';
      startSec: number;
      curSec: number;
    };

export const PianoRollEditor: React.FC<PianoRollEditorProps> = ({
  notes,
  selectedIds,
  onSelectIds,
  onCommitNotes,
  onPreviewNote,
  bpm,
  playheadSec,
  onSeekSec,
  editor,
  onUpdateEditor,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  isApproximateExtraction = false,
  durationSec,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<DragMode>(null);
  const [draftNotes, setDraftNotes] = useState<NoteEvent[] | null>(null);
  const [clipboard, setClipboard] = useState<NoteEvent[]>([]);
  const [showBulkDrawer, setShowBulkDrawer] = useState(false);

  // Bulk tool parameter states
  const [invertPivot, setInvertPivot] = useState(66);
  const [stretchFactor, setStretchFactor] = useState(1.0);
  const [humanizeAmount, setHumanizeAmount] = useState(35);
  const [quantizeDiv, setQuantizeDiv] = useState<Exclude<SnapDivision, 'off'>>('1/16');
  const [quantizeStrength, setQuantizeStrength] = useState(75);
  const [rangeStartSec, setRangeStartSec] = useState(0);
  const [rangeEndSec, setRangeEndSec] = useState(4);

  const visibleNotes = draftNotes ?? notes;
  const rowH = editor.zoomY;
  const pxPerSec = editor.zoomX;
  const totalSec = Math.max(durationSec + 4, 16);
  const gridWidth = Math.ceil(totalSec * pxPerSec);
  const gridHeight = PITCH_COUNT * rowH;

  // Scroll vertically to middle C / melody center on initial mount
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const avgPitch =
      notes.length > 0
        ? notes.reduce((s, n) => s + n.pitch, 0) / notes.length
        : 66;
    const targetRow = MAX_MIDI - avgPitch;
    el.scrollTop = Math.max(0, targetRow * rowH - el.clientHeight * 0.45);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pitchToY = useCallback(
    (pitch: number) => (MAX_MIDI - pitch) * rowH,
    [rowH]
  );

  const yToPitch = useCallback(
    (y: number) => {
      const idx = Math.floor(y / rowH);
      return Math.max(MIN_MIDI, Math.min(MAX_MIDI, MAX_MIDI - idx));
    },
    [rowH]
  );

  // Keyboard shortcuts (Ctrl+Z, Ctrl+Shift+Z, Delete, Ctrl+C/X/V/D, Ctrl+A)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        onUndo();
        return;
      }
      if (mod && ((e.key.toLowerCase() === 'z' && e.shiftKey) || e.key.toLowerCase() === 'y')) {
        e.preventDefault();
        onRedo();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedIds.size > 0) {
          e.preventDefault();
          onCommitNotes(removeNotes(notes, selectedIds));
          onSelectIds(new Set());
        }
        return;
      }
      if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        onSelectIds(new Set(notes.map((n) => n.id)));
        return;
      }
      if (mod && e.key.toLowerCase() === 'c') {
        const sel = notes.filter((n) => selectedIds.has(n.id));
        if (sel.length > 0) {
          e.preventDefault();
          setClipboard(sel.map((n) => ({ ...n })));
        }
        return;
      }
      if (mod && e.key.toLowerCase() === 'x') {
        const sel = notes.filter((n) => selectedIds.has(n.id));
        if (sel.length > 0) {
          e.preventDefault();
          setClipboard(sel.map((n) => ({ ...n })));
          onCommitNotes(removeNotes(notes, selectedIds));
          onSelectIds(new Set());
        }
        return;
      }
      if (mod && e.key.toLowerCase() === 'v') {
        if (clipboard.length > 0) {
          e.preventDefault();
          const res = pasteNotesAt(notes, clipboard, playheadSec, () => createNoteId('p'));
          onCommitNotes(res.notes);
          onSelectIds(new Set(res.newIds));
        }
        return;
      }
      if (mod && e.key.toLowerCase() === 'd') {
        if (selectedIds.size > 0) {
          e.preventDefault();
          const res = duplicateNotes(notes, selectedIds, () => createNoteId('dup'));
          onCommitNotes(res.notes);
          onSelectIds(new Set(res.newIds));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    clipboard,
    notes,
    onCommitNotes,
    onRedo,
    onSelectIds,
    onUndo,
    playheadSec,
    selectedIds,
  ]);

  const getGridCoords = (clientX: number, clientY: number) => {
    const rect = gridRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: Math.max(0, clientX - rect.left),
      y: Math.max(0, clientY - rect.top),
    };
  };

  // Pointer move / up handlers for all drag modes (mouse & touch unified)
  const handleGridPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const { x, y } = getGridCoords(e.clientX, e.clientY);

    if (drag.kind === 'move') {
      const dxPx = x - drag.originX;
      const dyPx = y - drag.originY;
      const deltaPitch = -Math.round(dyPx / rowH);
      const deltaSec = dxPx / pxPerSec;

      const updated = moveNotes(
        drag.initialNotes,
        drag.movedIds,
        deltaPitch,
        deltaSec,
        editor.snap,
        bpm
      );
      setDraftNotes(updated);

      const anchor = updated.find((n) => n.id === drag.anchorNoteId);
      if (anchor && anchor.pitch !== drag.lastPreviewPitch) {
        drag.lastPreviewPitch = anchor.pitch;
        onPreviewNote(anchor);
      }
    } else if (drag.kind === 'resize') {
      const deltaSec = (x - drag.originX) / pxPerSec;
      const updated = resizeNotesDuration(
        drag.initialNotes,
        drag.resizedIds,
        deltaSec,
        editor.snap,
        bpm
      );
      setDraftNotes(updated);
    } else if (drag.kind === 'velocity') {
      const deltaVel = (drag.originY - y) / 90;
      const next = drag.initialNotes.map((n) => {
        if (!drag.targetIds.has(n.id)) return n;
        return {
          ...n,
          velocity: Math.max(
            0.05,
            Math.min(1, Math.round((n.velocity + deltaVel) * 100) / 100)
          ),
        };
      });
      setDraftNotes(next);
    } else if (drag.kind === 'marquee') {
      setDrag({ ...drag, curX: x, curY: y });
      const minX = Math.min(drag.startX, x);
      const maxX = Math.max(drag.startX, x);
      const minY = Math.min(drag.startY, y);
      const maxY = Math.max(drag.startY, y);

      const hits = new Set<string>(drag.additive ? selectedIds : []);
      for (const n of notes) {
        const nx1 = n.startSec * pxPerSec;
        const nx2 = (n.startSec + n.durSec) * pxPerSec;
        const ny1 = pitchToY(n.pitch);
        const ny2 = ny1 + rowH;
        if (nx2 >= minX && nx1 <= maxX && ny2 >= minY && ny1 <= maxY) {
          hits.add(n.id);
        }
      }
      onSelectIds(hits);
    } else if (drag.kind === 'range-select') {
      const sec = Math.max(0, x / pxPerSec);
      setDrag({ ...drag, curSec: sec });
      const t0 = Math.min(drag.startSec, sec);
      const t1 = Math.max(drag.startSec, sec);
      const hits = new Set<string>();
      for (const n of notes) {
        if (n.startSec >= t0 && n.startSec <= t1) hits.add(n.id);
      }
      onSelectIds(hits);
    }
  };

  const handleGridPointerUp = () => {
    if (!drag) return;
    if (
      (drag.kind === 'move' || drag.kind === 'resize' || drag.kind === 'velocity') &&
      draftNotes
    ) {
      onCommitNotes(draftNotes);
    }
    setDraftNotes(null);
    setDrag(null);
  };

  const handleEmptyGridPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2) return;
    if ((e.target as HTMLElement).dataset.noteHit) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { x, y } = getGridCoords(e.clientX, e.clientY);

    // Shift+drag or Alt+drag on empty space starts marquee selection
    if (e.shiftKey || e.metaKey || e.ctrlKey) {
      setDrag({
        kind: 'marquee',
        startX: x,
        startY: y,
        curX: x,
        curY: y,
        additive: e.shiftKey,
      });
      return;
    }

    // Direct click on empty cell adds a note at snapped (or 1ms free) time!
    const rawSec = x / pxPerSec;
    const startSec = snapTime(rawSec, editor.snap, bpm);
    const pitch = yToPitch(y);
    const defaultDur =
      editor.snap === 'off'
        ? Math.round((60 / bpm) * 0.5 * 1000) / 1000
        : Math.max(0.12, Math.round(snapStepSeconds(editor.snap, bpm) * 1000) / 1000);

    const newNote: NoteEvent = {
      id: createNoteId('ed'),
      pitch,
      startSec,
      durSec: defaultDur,
      velocity: 0.85,
      reverbSend: 0.25,
      echoSend: 0.15,
      trackIndex: 0,
    };
    const nextNotes = addNote(notes, newNote);
    onCommitNotes(nextNotes);
    onSelectIds(new Set([newNote.id]));
    onPreviewNote(newNote);
  };

  const handleNotePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    note: NoteEvent,
    zone: 'body' | 'resize' | 'velocity'
  ) => {
    e.stopPropagation();
    if (e.button === 2) {
      // Right-click removes note
      e.preventDefault();
      const idsToDel = selectedIds.has(note.id) ? selectedIds : new Set([note.id]);
      onCommitNotes(removeNotes(notes, idsToDel));
      onSelectIds(new Set());
      return;
    }

    gridRef.current?.setPointerCapture(e.pointerId);
    const { x, y } = getGridCoords(e.clientX, e.clientY);

    let activeIds: Set<string>;
    if (e.shiftKey) {
      activeIds = new Set(selectedIds);
      if (activeIds.has(note.id)) activeIds.delete(note.id);
      else activeIds.add(note.id);
      onSelectIds(activeIds);
    } else if (selectedIds.has(note.id)) {
      activeIds = new Set(selectedIds);
    } else {
      activeIds = new Set([note.id]);
      onSelectIds(activeIds);
    }

    if (zone === 'velocity' || e.altKey) {
      setDrag({
        kind: 'velocity',
        originY: y,
        initialNotes: notes.map((n) => ({ ...n })),
        targetIds: activeIds,
      });
      return;
    }

    if (zone === 'resize') {
      setDrag({
        kind: 'resize',
        originX: x,
        initialNotes: notes.map((n) => ({ ...n })),
        resizedIds: activeIds,
      });
      return;
    }

    onPreviewNote(note);
    setDrag({
      kind: 'move',
      originX: x,
      originY: y,
      anchorNoteId: note.id,
      initialNotes: notes.map((n) => ({ ...n })),
      movedIds: activeIds,
      lastPreviewPitch: note.pitch,
    });
  };

  const handleSelectPitchRow = (pitch: number) => {
    const matches = notes.filter((n) => n.pitch === pitch).map((n) => n.id);
    onSelectIds(new Set(matches));
    onPreviewNote({
      pitch,
      durSec: 0.3,
      velocity: 0.85,
      reverbSend: 0.2,
      echoSend: 0.1,
    });
  };

  // Time grid lines
  const gridLines = useMemo(() => {
    const beatSec = 60 / Math.max(30, bpm);
    const subDiv =
      editor.snap === '1/32'
        ? 8
        : editor.snap === '1/16'
          ? 4
          : editor.snap === '1/8'
            ? 2
            : 1;
    const step = beatSec / subDiv;
    const lines: Array<{ x: number; isBar: boolean; isBeat: boolean; sec: number; beat: number }> = [];
    let idx = 0;
    for (let t = 0; t <= totalSec; t += step) {
      const isBeat = idx % subDiv === 0;
      const beatNum = idx / subDiv;
      const isBar = isBeat && beatNum % 4 === 0;
      lines.push({ x: t * pxPerSec, isBar, isBeat, sec: t, beat: beatNum });
      idx++;
    }
    return lines;
  }, [bpm, editor.snap, pxPerSec, totalSec]);

  // Compute note block color reflecting confidence (Route D) OR per-note FX sends
  const getNoteVisualStyle = (n: NoteEvent, isSelected: boolean) => {
    if (isApproximateExtraction && typeof n.confidence === 'number') {
      // Confidence color gradient: low (crimson) -> medium (amber) -> high (teal)
      const c = n.confidence;
      const bg =
        c >= 0.78
          ? 'rgba(20, 184, 166, 0.88)'
          : c >= 0.52
            ? 'rgba(245, 158, 11, 0.88)'
            : 'rgba(239, 68, 68, 0.88)';
      return {
        backgroundColor: bg,
        borderColor: isSelected ? '#ffffff' : 'rgba(255,255,255,0.28)',
      };
    }

    // Color intensity maps directly to per-note reverbSend & echoSend!
    const fxEnergy = Math.max(n.reverbSend, n.echoSend);
    const hue = n.reverbSend >= n.echoSend ? 174 : 38; // Teal for reverb-heavy, Amber for echo/dry
    const sat = Math.round(52 + fxEnergy * 42);
    const light = Math.round(38 + fxEnergy * 22);
    const alpha = 0.72 + n.velocity * 0.28;
    return {
      backgroundColor: `hsla(${fxEnergy > 0.4 ? hue : 38}, ${sat}%, ${light}%, ${alpha})`,
      borderColor: isSelected ? '#ffffff' : fxEnergy > 0.55 ? '#5eead4' : 'rgba(255,255,255,0.2)',
    };
  };

  return (
    <section
      aria-label="Piano Roll Note Editor"
      data-testid="piano-roll-editor"
      className="flex flex-col h-full min-h-0 bg-[#10131A] border border-white/8 rounded-lg overflow-hidden"
    >
      {/* Top Toolbar: Snap, Scale Helper, Undo/Redo, Zoom, Selection Actions */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 bg-[#141821] border-b border-white/8">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Undo / Redo */}
          <div className="flex items-center gap-1 pr-2 border-r border-white/10">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              aria-label="Undo edit"
              title="Undo (Ctrl+Z)"
              className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-white/8 disabled:opacity-35 transition-colors"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              aria-label="Redo edit"
              title="Redo (Ctrl+Shift+Z)"
              className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-white/8 disabled:opacity-35 transition-colors"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>

          {/* Snap Toggle */}
          <div className="flex items-center gap-1 pr-2 border-r border-white/10">
            <Magnet className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="text-xs text-slate-400 mr-1 whitespace-nowrap">Snap</span>
            <div className="flex items-center bg-[#0B0D11] p-0.5 rounded border border-white/8">
              {(['off', '1/4', '1/8', '1/16', '1/32'] as SnapDivision[]).map((div) => (
                <button
                  key={div}
                  type="button"
                  onClick={() => onUpdateEditor({ snap: div })}
                  aria-label={`Snap ${div === 'off' ? 'Off' : div}`}
                  className={`px-2 py-0.5 text-xs font-mono rounded transition-colors whitespace-nowrap ${
                    editor.snap === div
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {div === 'off' ? 'OFF' : div}
                </button>
              ))}
            </div>
          </div>

          {/* Key & Scale Helper (non-blocking) */}
          <div className="flex items-center gap-1.5 pr-2 border-r border-white/10">
            <label className="sr-only" htmlFor="pr-key-root">Key root</label>
            <select
              id="pr-key-root"
              value={editor.keyRoot}
              onChange={(e) => onUpdateEditor({ keyRoot: Number(e.target.value) })}
              className="bg-[#0B0D11] border border-white/10 rounded px-1.5 py-1 text-xs text-slate-200 font-mono"
            >
              {NOTE_NAMES.map((name, i) => (
                <option key={name} value={i}>
                  {name}
                </option>
              ))}
            </select>
            <label className="sr-only" htmlFor="pr-scale-select">Scale</label>
            <select
              id="pr-scale-select"
              value={editor.scale}
              onChange={(e) => onUpdateEditor({ scale: e.target.value as ScaleName })}
              className="bg-[#0B0D11] border border-white/10 rounded px-1.5 py-1 text-xs text-slate-200"
            >
              {(Object.keys(SCALE_LABELS) as ScaleName[]).map((sc) => (
                <option key={sc} value={sc}>
                  {SCALE_LABELS[sc]}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => onUpdateEditor({ showScaleHelper: !editor.showScaleHelper })}
              className={`px-2 py-1 text-xs rounded border transition-colors whitespace-nowrap ${
                editor.showScaleHelper
                  ? 'bg-teal-500/15 border-teal-500/40 text-teal-300'
                  : 'bg-[#0B0D11] border-white/10 text-slate-400 hover:text-white'
              }`}
            >
              Scale Guide
            </button>
            <button
              type="button"
              onClick={() =>
                onCommitNotes(
                  snapSelectionToScale(notes, selectedIds, editor.keyRoot, editor.scale)
                )
              }
              title="Snap selected notes (or all if none selected) to active scale"
              className="px-2 py-1 text-xs rounded bg-[#1A202D] hover:bg-[#232B3D] border border-white/10 text-slate-200 transition-colors whitespace-nowrap"
            >
              Snap to Scale
            </button>
          </div>

          {/* Bulk Tools Drawer Toggle */}
          <button
            type="button"
            onClick={() => setShowBulkDrawer((v) => !v)}
            aria-expanded={showBulkDrawer}
            className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap ${
              showBulkDrawer
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                : 'bg-[#1A202D] border-white/10 text-slate-200 hover:bg-[#232B3D]'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            Bulk Tools
          </button>
        </div>

        {/* Right Toolbar: Clipboard, Delete, Zoom */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              const res = duplicateNotes(notes, selectedIds, () => createNoteId('dup'));
              if (res.newIds.length > 0) {
                onCommitNotes(res.notes);
                onSelectIds(new Set(res.newIds));
              }
            }}
            disabled={selectedIds.size === 0}
            aria-label="Duplicate selected notes"
            title="Duplicate (Ctrl+D)"
            className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-white/8 disabled:opacity-35"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              const sel = notes.filter((n) => selectedIds.has(n.id));
              if (sel.length > 0) {
                setClipboard(sel.map((n) => ({ ...n })));
                onCommitNotes(removeNotes(notes, selectedIds));
                onSelectIds(new Set());
              }
            }}
            disabled={selectedIds.size === 0}
            aria-label="Cut selected notes"
            title="Cut (Ctrl+X)"
            className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-white/8 disabled:opacity-35"
          >
            <Scissors className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              onCommitNotes(removeNotes(notes, selectedIds));
              onSelectIds(new Set());
            }}
            disabled={selectedIds.size === 0}
            aria-label="Delete selected notes"
            title="Delete (Del)"
            className="p-1.5 rounded text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 disabled:opacity-35"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <div className="flex items-center gap-1 pl-2 ml-1 border-l border-white/10">
            <button
              type="button"
              onClick={() => onUpdateEditor({ zoomX: Math.max(60, editor.zoomX - 30) })}
              aria-label="Zoom out horizontally"
              className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/8"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-mono text-slate-400 w-9 text-center">
              {Math.round(editor.zoomX)}px
            </span>
            <button
              type="button"
              onClick={() => onUpdateEditor({ zoomX: Math.min(420, editor.zoomX + 30) })}
              aria-label="Zoom in horizontally"
              className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/8"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>

            <span className="text-slate-600 text-xs mx-0.5">|</span>
            <button
              type="button"
              onClick={() => onUpdateEditor({ zoomY: Math.max(14, editor.zoomY - 3) })}
              aria-label="Zoom out vertically"
              className="px-1.5 py-0.5 text-[11px] font-mono rounded text-slate-400 hover:text-white hover:bg-white/8"
            >
              H-
            </button>
            <button
              type="button"
              onClick={() => onUpdateEditor({ zoomY: Math.min(34, editor.zoomY + 3) })}
              aria-label="Zoom in vertically"
              className="px-1.5 py-0.5 text-[11px] font-mono rounded text-slate-400 hover:text-white hover:bg-white/8"
            >
              H+
            </button>
          </div>
        </div>
      </div>

      {/* Collapsible Bulk Tools Bar */}
      {showBulkDrawer && (
        <div className="px-3 py-2.5 bg-[#0D1017] border-b border-white/8 grid grid-cols-1 xl:grid-cols-3 gap-3 text-xs">
          {/* Transpose, Invert, Reverse */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-slate-400 font-medium mr-1">Pitch:</span>
            {[-12, -1, 1, 12].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => onCommitNotes(transposeNotes(notes, selectedIds, st))}
                className="px-2 py-1 rounded bg-[#181D29] hover:bg-[#22293A] border border-white/10 font-mono text-slate-200"
              >
                {st > 0 ? `+${st}` : st} st
              </button>
            ))}
            <div className="flex items-center gap-1 ml-1">
              <button
                type="button"
                onClick={() =>
                  onCommitNotes(invertNotesAroundPitch(notes, selectedIds, invertPivot))
                }
                className="flex items-center gap-1 px-2 py-1 rounded bg-[#181D29] hover:bg-[#22293A] border border-white/10 text-slate-200"
              >
                <ArrowDownUp className="w-3 h-3" />
                Invert @
              </button>
              <input
                type="number"
                aria-label="Invert pivot MIDI pitch"
                min={MIN_MIDI}
                max={MAX_MIDI}
                value={invertPivot}
                onChange={(e) => setInvertPivot(Number(e.target.value))}
                className="w-12 bg-[#0B0D11] border border-white/10 rounded px-1.5 py-1 font-mono text-slate-200"
              />
            </div>
            <button
              type="button"
              onClick={() => onCommitNotes(reverseNotesInTime(notes, selectedIds))}
              className="flex items-center gap-1 px-2 py-1 rounded bg-[#181D29] hover:bg-[#22293A] border border-white/10 text-slate-200"
            >
              <FlipHorizontal2 className="w-3 h-3" />
              Reverse
            </button>
          </div>

          {/* Time Stretch & Humanize */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Stretch:</span>
              <input
                type="range"
                aria-label="Time stretch factor"
                min={0.5}
                max={2}
                step={0.05}
                value={stretchFactor}
                onChange={(e) => setStretchFactor(Number(e.target.value))}
                className="studio-slider w-20"
              />
              <span className="font-mono text-slate-200 w-9">{stretchFactor.toFixed(2)}×</span>
              <button
                type="button"
                onClick={() => {
                  onCommitNotes(stretchNotesInTime(notes, selectedIds, stretchFactor));
                  setStretchFactor(1.0);
                }}
                className="px-2 py-1 rounded bg-[#181D29] hover:bg-[#22293A] border border-white/10 text-slate-200"
              >
                <ArrowLeftRight className="w-3 h-3 inline mr-1" />
                Apply
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Humanize:</span>
              <input
                type="range"
                aria-label="Humanize amount"
                min={5}
                max={100}
                value={humanizeAmount}
                onChange={(e) => setHumanizeAmount(Number(e.target.value))}
                className="studio-slider w-16"
              />
              <span className="font-mono text-slate-200 w-8">{humanizeAmount}%</span>
              <button
                type="button"
                onClick={() =>
                  onCommitNotes(humanizeNotes(notes, selectedIds, humanizeAmount / 100))
                }
                className="px-2 py-1 rounded bg-[#181D29] hover:bg-[#22293A] border border-white/10 text-slate-200"
              >
                <Sparkles className="w-3 h-3 inline mr-1" />
                Apply
              </button>
            </div>
          </div>

          {/* Quantize Strength + Select Time Range */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Quantize:</span>
              <select
                aria-label="Quantize grid division"
                value={quantizeDiv}
                onChange={(e) =>
                  setQuantizeDiv(e.target.value as Exclude<SnapDivision, 'off'>)
                }
                className="bg-[#0B0D11] border border-white/10 rounded px-1.5 py-1 font-mono text-slate-200"
              >
                <option value="1/4">1/4</option>
                <option value="1/8">1/8</option>
                <option value="1/16">1/16</option>
                <option value="1/32">1/32</option>
              </select>
              <input
                type="range"
                aria-label="Quantize strength percentage"
                min={0}
                max={100}
                value={quantizeStrength}
                onChange={(e) => setQuantizeStrength(Number(e.target.value))}
                className="studio-slider w-16"
              />
              <span className="font-mono text-slate-200 w-8">{quantizeStrength}%</span>
              <button
                type="button"
                onClick={() =>
                  onCommitNotes(
                    quantizeNotesWithStrength(
                      notes,
                      selectedIds,
                      quantizeDiv,
                      bpm,
                      quantizeStrength
                    )
                  )
                }
                className="px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200"
              >
                Quantize
              </button>
            </div>

            <div className="flex items-center gap-1">
              <span className="text-slate-400">Range(s):</span>
              <input
                type="number"
                aria-label="Range select start seconds"
                step={0.5}
                min={0}
                value={rangeStartSec}
                onChange={(e) => setRangeStartSec(Number(e.target.value))}
                className="w-12 bg-[#0B0D11] border border-white/10 rounded px-1 py-0.5 font-mono text-slate-200"
              />
              <span className="text-slate-500">–</span>
              <input
                type="number"
                aria-label="Range select end seconds"
                step={0.5}
                min={0}
                value={rangeEndSec}
                onChange={(e) => setRangeEndSec(Number(e.target.value))}
                className="w-12 bg-[#0B0D11] border border-white/10 rounded px-1 py-0.5 font-mono text-slate-200"
              />
              <button
                type="button"
                onClick={() => {
                  const hits = new Set(
                    notes
                      .filter(
                        (n) => n.startSec >= rangeStartSec && n.startSec <= rangeEndSec
                      )
                      .map((n) => n.id)
                  );
                  onSelectIds(hits);
                }}
                className="px-2 py-1 rounded bg-[#181D29] hover:bg-[#22293A] border border-white/10 text-slate-200"
              >
                Select Range
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtle Interaction Legend Strip */}
      <div className="flex items-center justify-between px-3 py-1 bg-[#0C0F15] border-b border-white/6 text-[11px] text-slate-400">
        <div className="flex items-center gap-3 overflow-x-auto whitespace-nowrap">
          <span>Click cell: add note</span>
          <span aria-hidden="true">·</span>
          <span>Drag: pitch & time</span>
          <span aria-hidden="true">·</span>
          <span>Right edge: duration</span>
          <span aria-hidden="true">·</span>
          <span>Bottom strip / Alt+drag: velocity</span>
          <span aria-hidden="true">·</span>
          <span>Shift+drag: marquee select</span>
          <span aria-hidden="true">·</span>
          <span>Right-click: delete</span>
        </div>
        <div className="font-mono text-slate-300 shrink-0 pl-2">
          {notes.length} notes · {selectedIds.size} selected
        </div>
      </div>

      {/* Main Scrollable Piano Roll Canvas */}
      <div
        ref={scrollRef}
        className="relative flex-1 min-h-0 overflow-auto select-none touch-none"
      >
        <div
          className="relative"
          style={{
            width: KEY_LABEL_WIDTH + gridWidth,
            height: RULER_HEIGHT + gridHeight,
          }}
        >
          {/* Sticky Top-Left Corner */}
          <div
            className="sticky top-0 left-0 z-30 flex items-center justify-center bg-[#141821] border-r border-b border-white/10 text-[10px] font-mono text-slate-400"
            style={{ width: KEY_LABEL_WIDTH, height: RULER_HEIGHT }}
          >
            Pitch / Deg
          </div>

          {/* Sticky Time Ruler (click to seek, Shift+drag to range-select) */}
          <div
            className="sticky top-0 z-20 bg-[#141821] border-b border-white/10 cursor-pointer"
            style={{
              marginLeft: KEY_LABEL_WIDTH,
              marginTop: -RULER_HEIGHT,
              width: gridWidth,
              height: RULER_HEIGHT,
            }}
            onPointerDown={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const sec = Math.max(0, (e.clientX - rect.left) / pxPerSec);
              if (e.shiftKey) {
                setDrag({ kind: 'range-select', startSec: sec, curSec: sec });
              } else {
                onSeekSec(sec);
              }
            }}
          >
            {gridLines
              .filter((l) => l.isBeat)
              .map((l, idx) => (
                <div
                  key={idx}
                  className="absolute top-0 bottom-0 border-l border-white/12 pl-1 pt-1 text-[10px] font-mono text-slate-400 pointer-events-none"
                  style={{ left: l.x }}
                >
                  {l.isBar ? (
                    <span className="text-slate-200 font-medium">
                      {Math.floor(l.beat / 4) + 1} · {l.sec.toFixed(1)}s
                    </span>
                  ) : (
                    <span className="opacity-60">{l.sec.toFixed(1)}s</span>
                  )}
                </div>
              ))}
            {/* Playhead Triangle on Ruler */}
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-amber-400 pointer-events-none"
              style={{ left: playheadSec * pxPerSec }}
            >
              <div className="w-2.5 h-2.5 -ml-[4px] bg-amber-400 rotate-45 -mt-1" />
            </div>
          </div>

          {/* Sticky Left Piano Keys Column */}
          <div
            className="sticky left-0 z-20 bg-[#11151D] border-r border-white/10"
            style={{ width: KEY_LABEL_WIDTH, height: gridHeight }}
          >
            {Array.from({ length: PITCH_COUNT }, (_, idx) => {
              const pitch = MAX_MIDI - idx;
              const black = isBlackKey(pitch);
              const inScale = isPitchInScale(pitch, editor.keyRoot, editor.scale);
              const deg = getScaleDegreeLabel(pitch, editor.keyRoot, editor.scale);
              const isRoot = (pitch - editor.keyRoot) % 12 === 0;
              return (
                <button
                  key={pitch}
                  type="button"
                  onClick={() => handleSelectPitchRow(pitch)}
                  title={`Select all ${midiToNoteName(pitch)} notes`}
                  className={`flex items-center justify-between w-full px-1.5 border-b border-white/6 text-[10px] font-mono transition-colors ${
                    black
                      ? 'bg-[#0C0F15] text-slate-400 hover:bg-[#1A202D]'
                      : 'bg-[#171C26] text-slate-200 hover:bg-[#22293A]'
                  } ${isRoot && editor.showScaleHelper ? 'text-amber-300 font-semibold' : ''}`}
                  style={{ height: rowH }}
                >
                  <span>{midiToNoteName(pitch)}</span>
                  <span
                    className={`text-[9px] ${
                      inScale && editor.showScaleHelper
                        ? isRoot
                          ? 'text-amber-400'
                          : 'text-teal-400'
                        : 'text-slate-600'
                    }`}
                  >
                    {deg}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Interactive Note Grid Surface */}
          <div
            ref={gridRef}
            data-testid="piano-roll-grid"
            onPointerDown={handleEmptyGridPointerDown}
            onPointerMove={handleGridPointerMove}
            onPointerUp={handleGridPointerUp}
            onContextMenu={(e) => e.preventDefault()}
            className="relative"
            style={{
              marginLeft: KEY_LABEL_WIDTH,
              marginTop: -gridHeight,
              width: gridWidth,
              height: gridHeight,
            }}
          >
            {/* Horizontal Pitch Row Lanes */}
            {Array.from({ length: PITCH_COUNT }, (_, idx) => {
              const pitch = MAX_MIDI - idx;
              const black = isBlackKey(pitch);
              const inScale = isPitchInScale(pitch, editor.keyRoot, editor.scale);
              const isC = pitch % 12 === 0;
              return (
                <div
                  key={pitch}
                  className="absolute left-0 right-0 pointer-events-none"
                  style={{
                    top: idx * rowH,
                    height: rowH,
                    backgroundColor:
                      editor.showScaleHelper && inScale
                        ? black
                          ? 'rgba(20, 184, 166, 0.055)'
                          : 'rgba(20, 184, 166, 0.085)'
                        : black
                          ? 'rgba(0, 0, 0, 0.28)'
                          : 'transparent',
                    borderBottom: isC
                      ? '1px solid rgba(255,255,255,0.13)'
                      : '1px solid rgba(255,255,255,0.04)',
                  }}
                />
              );
            })}

            {/* Vertical Beat / Grid Lines */}
            {gridLines.map((l, idx) => (
              <div
                key={idx}
                className="absolute top-0 bottom-0 pointer-events-none"
                style={{
                  left: l.x,
                  borderLeft: l.isBar
                    ? '1px solid rgba(255,255,255,0.16)'
                    : l.isBeat
                      ? '1px solid rgba(255,255,255,0.08)'
                      : '1px solid rgba(255,255,255,0.03)',
                }}
              />
            ))}

            {/* Note Blocks */}
            {visibleNotes.map((n) => {
              const isSel = selectedIds.has(n.id);
              const left = n.startSec * pxPerSec;
              const width = Math.max(14, n.durSec * pxPerSec);
              const top = pitchToY(n.pitch) + 1;
              const height = Math.max(10, rowH - 2);
              const styleColors = getNoteVisualStyle(n, isSel);
              const deg = getScaleDegreeLabel(n.pitch, editor.keyRoot, editor.scale);

              return (
                <div
                  key={n.id}
                  data-note-hit="true"
                  data-note-id={n.id}
                  onPointerDown={(e) => handleNotePointerDown(e, n, 'body')}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const idsToDel = selectedIds.has(n.id) ? selectedIds : new Set([n.id]);
                    onCommitNotes(removeNotes(notes, idsToDel));
                    onSelectIds(new Set());
                  }}
                  style={{
                    left,
                    top,
                    width,
                    height,
                    backgroundColor: styleColors.backgroundColor,
                    borderColor: styleColors.borderColor,
                  }}
                  className={`absolute rounded-[3px] border cursor-grab active:cursor-grabbing flex items-center justify-between overflow-hidden group ${
                    isSel ? 'ring-1 ring-white shadow-md z-10' : 'z-[5]'
                  }`}
                >
                  {/* Velocity bar indicator along left edge */}
                  <div
                    className="absolute left-0 bottom-0 w-1 bg-white/75 pointer-events-none"
                    style={{ height: `${Math.round(n.velocity * 100)}%` }}
                  />

                  {/* Note label (Name + scale degree) */}
                  <span className="pl-2 pr-2 text-[10px] font-mono font-semibold text-slate-950 truncate pointer-events-none">
                    {midiToNoteName(n.pitch)} ({deg})
                    {n.reverbSend >= 0.55 ? ' · REV' : ''}
                  </span>

                  {/* Bottom Velocity Drag Handle */}
                  <div
                    data-note-hit="true"
                    title="Drag vertically to adjust velocity (or Alt+drag)"
                    onPointerDown={(e) => handleNotePointerDown(e, n, 'velocity')}
                    className="absolute left-1 right-2 bottom-0 h-1.5 cursor-ns-resize bg-black/25 hover:bg-white/60 transition-colors"
                  />

                  {/* Right Duration Resize Handle */}
                  <div
                    data-note-hit="true"
                    title="Drag horizontally to resize duration"
                    onPointerDown={(e) => handleNotePointerDown(e, n, 'resize')}
                    className="absolute top-0 right-0 bottom-0 w-2 cursor-ew-resize hover:bg-white/50 transition-colors"
                  />
                </div>
              );
            })}

            {/* Marquee Selection Box */}
            {drag?.kind === 'marquee' && (
              <div
                className="absolute border border-amber-400 bg-amber-400/15 pointer-events-none z-20"
                style={{
                  left: Math.min(drag.startX, drag.curX),
                  top: Math.min(drag.startY, drag.curY),
                  width: Math.abs(drag.curX - drag.startX),
                  height: Math.abs(drag.curY - drag.startY),
                }}
              />
            )}

            {/* Time Range Select Highlight */}
            {drag?.kind === 'range-select' && (
              <div
                className="absolute top-0 bottom-0 bg-teal-400/15 border-x border-teal-400 pointer-events-none z-20"
                style={{
                  left: Math.min(drag.startSec, drag.curSec) * pxPerSec,
                  width: Math.abs(drag.curSec - drag.startSec) * pxPerSec,
                }}
              />
            )}

            {/* Playhead Line */}
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-amber-400 pointer-events-none z-20"
              style={{ left: playheadSec * pxPerSec }}
            />
          </div>
        </div>
      </div>

      {/* Quick Selected Note Velocity/FX Footer Strip when selection active */}
      {selectedIds.size > 0 && (
        <div className="px-3 py-1.5 bg-[#141821] border-t border-white/8 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-300 font-medium">
            {selectedIds.size === 1 ? '1 note selected' : `${selectedIds.size} notes selected`}
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                // Convenient helper: zero reverb on all other notes so selection rings solo!
                const next = notes.map((n) =>
                  selectedIds.has(n.id)
                    ? { ...n, reverbSend: Math.max(0.8, n.reverbSend) }
                    : { ...n, reverbSend: 0 }
                );
                onCommitNotes(next);
              }}
              className="px-2 py-0.5 rounded bg-teal-500/15 hover:bg-teal-500/25 border border-teal-500/40 text-teal-200 transition-colors"
            >
              Solo Reverb on Selection (80% / dry others)
            </button>
            <button
              type="button"
              onClick={() =>
                onCommitNotes(
                  updateNoteFields(notes, selectedIds, { reverbSend: 0, echoSend: 0 })
                )
              }
              className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-slate-300"
            >
              Reset FX Sends
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
