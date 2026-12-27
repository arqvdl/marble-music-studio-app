// ============================================================================
// Sections 5, 6, 7 — Three.js 9:16 3D Marble Stage, Draggable Text Overlays,
// Shorts Safe-Zone Guides & 1080×1920 60fps WebM + PNG Exporter
// ============================================================================

import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Camera,
  Eye,
  Pause,
  Play,
  RotateCcw,
  Square,
  Video,
} from 'lucide-react';
import {
  CameraSettings,
  ExportSettings,
  FlashTimingRecord,
  LookSettings,
  ModeSettings,
  TextOverlayItem,
} from '../types/studio';
import { sampleMarblePosition, SolvedTrack, TrackBlock } from '../engine/trackSolver';
import { CompiledModeTimeline } from '../engine/projectStorage';
import { MarbleAudioEngine } from '../engine/audioEngine';

export interface MarbleStageHandle {
  startRecording: () => void;
  stopRecording: () => void;
  capturePng: () => void;
  getFlashTelemetry: () => {
    totalFlashes: number;
    within16msCount: number;
    within16msPct: number;
    maxDeltaMs: number;
    records: FlashTimingRecord[];
  };
}

interface MarbleStage3DProps {
  solvedTrack: SolvedTrack;
  compiled: CompiledModeTimeline;
  look: LookSettings;
  cameraSettings: CameraSettings;
  modeSettings: ModeSettings;
  exportSettings: ExportSettings;
  overlays: Record<'title' | 'songLabel' | 'watermark', TextOverlayItem>;
  onUpdateOverlay: (
    id: 'title' | 'songLabel' | 'watermark',
    patch: Partial<TextOverlayItem>
  ) => void;
  onUpdateCamera: (patch: Partial<CameraSettings>) => void;
  onUpdateExport: (patch: Partial<ExportSettings>) => void;
  audioEngine: MarbleAudioEngine;
  isPlaying: boolean;
  playheadSec: number;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onSeekSec: (sec: number) => void;
  onPlayheadTick: (sec: number) => void;
  isRecording: boolean;
  onRecordingStateChange: (recording: boolean, statusMsg?: string) => void;
  projectTitle: string;
}

const isSoftwareGl = (() => {
  if (typeof document === 'undefined') return false;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
})();

function getExportDimensions(aspect: ExportSettings['aspect']): { w: number; h: number } {
  switch (aspect) {
    case '16:9':
      return { w: 1920, h: 1080 };
    case '1:1':
      return { w: 1080, h: 1080 };
    case '9:16':
    default:
      return { w: 1080, h: 1920 };
  }
}

function createGradientTexture(topHex: string, bottomHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, topHex);
  grad.addColorStop(1, bottomHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 16, 512);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createLabelTexture(
  label: string,
  maxAniso: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 128);
  if (label) {
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 62px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.strokeText(label, 128, 66);
    ctx.fillText(label, 128, 66);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

function createFloorTexture(
  floorHex: string,
  floorWatermarkText: string | null,
  maxAniso: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = floorHex;
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }
  if (floorWatermarkText) {
    ctx.save();
    ctx.translate(256, 256);
    ctx.rotate(-0.22);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.font = '700 34px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(floorWatermarkText, 0, 0);
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(44, 44);
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

// Pre-allocated scratch vectors for zero-GC animation loop
const _camTargetPos = new THREE.Vector3();
const _camLookAt = new THREE.Vector3();
const _tmpVec = new THREE.Vector3();
const _spinAxis = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);

interface BlockVisualRef {
  block: TrackBlock;
  group: THREE.Group;
  topPlateMat: THREE.MeshStandardMaterial;
  flashColorObj: THREE.Color;
  baseY: number;
  flashedAtSec: number | null;
}

interface MarbleVisualRef {
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  shellMesh: THREE.Mesh;
  haloMesh: THREE.Mesh;
  trailMeshes: THREE.Mesh[];
  trailHistory: THREE.Vector3[];
  prevPos: THREE.Vector3;
}

export const MarbleStage3D = React.forwardRef<MarbleStageHandle, MarbleStage3DProps>(
  (props, ref) => {
    const {
      solvedTrack,
      compiled,
      look,
      cameraSettings,
      modeSettings,
      exportSettings,
      overlays,
      onUpdateOverlay,
      onUpdateCamera,
      onUpdateExport,
      audioEngine,
      isPlaying,
      playheadSec,
      onPlay,
      onPause,
      onStop,
      onSeekSec,
      onPlayheadTick,
      isRecording,
      onRecordingStateChange,
      projectTitle,
    } = props;

    const mountRef = useRef<HTMLDivElement>(null);
    const frameBoxRef = useRef<HTMLDivElement>(null);
    const [webglLost, setWebglLost] = useState(false);
    const [activeSongText, setActiveSongText] = useState(overlays.songLabel.text);
    const [showEndVoteOverlay, setShowEndVoteOverlay] = useState(false);
    const [raceProgress, setRaceProgress] = useState<[number, number]>([0, 0]);
    const [guessRevealed, setGuessRevealed] = useState(false);

    // Keep latest props in refs so WebGLRenderer mounts ONCE and never tears down
    const propsRef = useRef(props);
    propsRef.current = props;

    // Three.js persistent refs
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const trackGroupRef = useRef<THREE.Group | null>(null);
    const floorMeshRef = useRef<THREE.Mesh | null>(null);
    const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
    const blockVisualsRef = useRef<BlockVisualRef[]>([]);
    const marbleVisualsRef = useRef<MarbleVisualRef[]>([]);
    const camPosRef = useRef(new THREE.Vector3(0, 6, -9));
    const camLookRef = useRef(new THREE.Vector3(0, 0, 2));
    const lastSongTimeRef = useRef(0);
    const lastHudEmitRef = useRef(0);
    const requestRenderRef = useRef<() => void>(() => undefined);

    // Flash instrumentation telemetry (T3)
    const flashRecordsRef = useRef<FlashTimingRecord[]>([]);
    const triggeredFlashIdsRef = useRef<Set<string>>(new Set());

    // Recording refs
    const exportCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const recorderRef = useRef<MediaRecorder | null>(null);
    const recordedChunksRef = useRef<Blob[]>([]);
    const isRecordingRef = useRef(false);

    // Helper: draw current overlays onto export 2D canvas
    const drawOverlaysTo2D = useCallback(
      (ctx: CanvasRenderingContext2D, w: number, h: number, songTimeSec: number) => {
        const p = propsRef.current;
        const scale = w / 1080;

        const drawStrokeText = (
          item: TextOverlayItem,
          textOverride?: string,
          blurPx = 0
        ) => {
          if (!item.visible) return;
          const content = textOverride ?? item.text;
          if (!content) return;
          ctx.save();
          ctx.globalAlpha = item.opacity;
          if (blurPx > 0) {
            ctx.filter = `blur(${blurPx}px)`;
          }
          const px = (item.xPct / 100) * w;
          const py = (item.yPct / 100) * h;
          const fSize = Math.round(item.fontSize * scale);
          ctx.font = `800 ${fSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineJoin = 'round';
          if (item.outlineWidth > 0) {
            ctx.lineWidth = Math.max(2, item.outlineWidth * scale * 2);
            ctx.strokeStyle = '#000000';
            ctx.strokeText(content, px, py);
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillText(content, px, py);
          ctx.restore();
        };

        // Main Title
        drawStrokeText(p.overlays.title, p.compiled.effectiveTitle || p.overlays.title.text);

        // Song Label (mode aware: Comparison / Guess / Single)
        const mode = p.modeSettings.mode;
        if (mode === 'comparison') {
          const activeSpan =
            p.compiled.songSpans.find(
              (s) => songTimeSec >= s.startSec && songTimeSec < s.endSec
            ) ?? p.compiled.songSpans[p.compiled.songSpans.length - 1];
          if (activeSpan) {
            drawStrokeText(
              p.overlays.songLabel,
              `${activeSpan.numberLabel} - ${activeSpan.title}`
            );
          }
        } else if (mode === 'guess') {
          const reveal =
            p.modeSettings.guessRevealAtEnd &&
            songTimeSec >= Math.max(0, p.compiled.totalDurationSec - 1.4);
          drawStrokeText(
            p.overlays.songLabel,
            reveal ? p.projectTitle : '??? - Guess the Song',
            reveal ? 0 : Math.round(14 * scale)
          );
        } else {
          drawStrokeText(p.overlays.songLabel);
        }

        // Watermark (only if placement is overlay; floor watermark is baked in 3D)
        if (p.overlays.watermark.placement !== 'floor') {
          drawStrokeText(p.overlays.watermark);
        }

        // Comparison end-frame 0.5s voting summary overlay
        if (
          mode === 'comparison' &&
          p.compiled.endVoteStartSec !== null &&
          songTimeSec >= p.compiled.endVoteStartSec
        ) {
          ctx.save();
          ctx.fillStyle = 'rgba(11, 13, 17, 0.78)';
          const boxW = w * 0.84;
          const boxH = Math.round((130 + p.compiled.songSpans.length * 64) * scale);
          const bx = (w - boxW) / 2;
          const by = (h - boxH) / 2;
          ctx.fillRect(bx, by, boxW, boxH);
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = Math.max(2, 4 * scale);
          ctx.strokeRect(bx, by, boxW, boxH);

          ctx.fillStyle = '#ffffff';
          ctx.font = `800 ${Math.round(44 * scale)}px "Plus Jakarta Sans", sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText('VOTE IN COMMENTS!', w / 2, by + 56 * scale);

          p.compiled.songSpans.forEach((s, idx) => {
            const ry = by + (122 + idx * 60) * scale;
            ctx.fillStyle = s.flashColor;
            ctx.font = `700 ${Math.round(34 * scale)}px "Plus Jakarta Sans", sans-serif`;
            ctx.fillText(`${s.numberLabel} - ${s.title}`, w / 2, ry);
          });
          ctx.restore();
        }

        // Race Mode Progress Dots
        if (mode === 'race' && p.modeSettings.raceShowProgressDots) {
          const progA = sampleMarblePosition(p.solvedTrack.segments, 0, songTimeSec).progress01;
          const progB = sampleMarblePosition(p.solvedTrack.segments, 1, songTimeSec).progress01;
          ctx.save();
          const barW = w * 0.68;
          const bx = (w - barW) / 2;
          const by = h * 0.88;
          ctx.fillStyle = 'rgba(11,13,17,0.72)';
          ctx.fillRect(bx - 16 * scale, by - 22 * scale, barW + 32 * scale, 44 * scale);
          ctx.strokeStyle = 'rgba(255,255,255,0.28)';
          ctx.lineWidth = 3 * scale;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx + barW, by);
          ctx.stroke();

          ctx.fillStyle = p.look.marbleColor;
          ctx.beginPath();
          ctx.arc(bx + barW * progA, by - 7 * scale, 11 * scale, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = p.look.marbleColor2;
          ctx.beginPath();
          ctx.arc(bx + barW * progB, by + 7 * scale, 11 * scale, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      },
      []
    );

    // Mount WebGLRenderer & Scene ONCE
    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const scene = new THREE.Scene();
      sceneRef.current = scene;

      const camera = new THREE.PerspectiveCamera(48, 9 / 16, 0.1, 220);
      camera.position.set(0, 6, -9);
      cameraRef.current = camera;

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
      );
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      rendererRef.current = renderer;

      const canvas = renderer.domElement;
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.display = 'block';
      container.innerHTML = '';
      container.appendChild(canvas);

      const handleLost = (e: Event) => {
        e.preventDefault();
        setWebglLost(true);
      };
      const handleRestored = () => setWebglLost(false);
      canvas.addEventListener('webglcontextlost', handleLost);
      canvas.addEventListener('webglcontextrestored', handleRestored);

      // Studio PBR Environment Reflections (RoomEnvironment)
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envRT.texture;
      pmrem.dispose();

      // 3-Point Warm/Cool Studio Lighting Rig
      const hemi = new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.85);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight(0xfff6e5, 1.55);
      keyLight.position.set(8, 16, -6);
      keyLight.castShadow = !isSoftwareGl;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 60;
      const d = 14;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      scene.add(keyLight);
      scene.add(keyLight.target);
      keyLightRef.current = keyLight;

      const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.65);
      rimLight.position.set(-9, 10, 12);
      scene.add(rimLight);

      const trackGroup = new THREE.Group();
      scene.add(trackGroup);
      trackGroupRef.current = trackGroup;

      // Ground Floor Plane (wide enough to fade seamlessly into fog horizon)
      const floorGeo = new THREE.PlaneGeometry(360, 360);
      const floorMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.86,
        metalness: 0.05,
      });
      const floorMesh = new THREE.Mesh(floorGeo, floorMat);
      floorMesh.rotation.x = -Math.PI / 2;
      floorMesh.position.y = -24;
      floorMesh.receiveShadow = true;
      scene.add(floorMesh);
      floorMeshRef.current = floorMesh;

      const resizeToContainer = () => {
        if (!container || !rendererRef.current || !cameraRef.current) return;
        const w = Math.max(120, container.clientWidth);
        const h = Math.max(120, container.clientHeight);
        rendererRef.current.setSize(w, h, false);
        cameraRef.current.aspect = w / h;
        cameraRef.current.updateProjectionMatrix();
      };
      resizeToContainer();

      const ro = new ResizeObserver(() => {
        resizeToContainer();
        requestRenderRef.current();
      });
      ro.observe(container);

      // Update scene state for a given song time
      const updateSimulationFrame = (songSec: number, dtSec: number) => {
        const p = propsRef.current;
        const blocks = blockVisualsRef.current;
        const marbles = marbleVisualsRef.current;
        const decaySec = Math.max(0.06, p.look.flashDecayMs / 1000);

        // Reset triggered flashes if scrubbed backward
        if (songSec < lastSongTimeRef.current - 0.05) {
          triggeredFlashIdsRef.current.clear();
          flashRecordsRef.current = [];
          blocks.forEach((b) => {
            b.flashedAtSec = null;
          });
        }
        lastSongTimeRef.current = songSec;

        // Position each marble along solved rails
        let focusPos = _tmpVec.set(0, 0, 0);
        let focusTanX = 0;
        let focusTanZ = 1;
        const progPair: [number, number] = [0, 0];

        marbles.forEach((mv, mIdx) => {
          const sample = sampleMarblePosition(p.solvedTrack.segments, mIdx, songSec);
          progPair[mIdx] = sample.progress01;
          const targetY = sample.position.y + 0.36; // marble radius offset above block strike plane
          const dx = sample.position.x - mv.prevPos.x;
          const dy = targetY - mv.prevPos.y;
          const dz = sample.position.z - mv.prevPos.z;
          const stepDist = Math.sqrt(dx * dx + dy * dy + dz * dz);

          mv.group.position.set(sample.position.x, targetY, sample.position.z);

          // Physically roll marble around perpendicular axis
          if (stepDist > 0.0005 && stepDist < 5) {
            _spinAxis.set(dz, 0, -dx).normalize();
            if (_spinAxis.lengthSq() > 0.1) {
              mv.shellMesh.rotateOnWorldAxis(_spinAxis, stepDist / 0.34);
            }
          }
          mv.prevPos.set(sample.position.x, targetY, sample.position.z);

          // Update trail spheres
          if (p.look.marbleTrail) {
            mv.trailHistory.unshift(mv.group.position.clone());
            if (mv.trailHistory.length > mv.trailMeshes.length) {
              mv.trailHistory.pop();
            }
            mv.trailMeshes.forEach((tm, ti) => {
              const hist = mv.trailHistory[ti];
              if (hist) {
                tm.visible = true;
                tm.position.copy(hist);
                const frac = 1 - ti / mv.trailMeshes.length;
                tm.scale.setScalar(0.28 + frac * 0.65);
              } else {
                tm.visible = false;
              }
            });
          } else {
            mv.trailMeshes.forEach((tm) => {
              tm.visible = false;
            });
          }

          if (mIdx === 0) {
            focusPos.copy(mv.group.position);
            focusTanX = sample.tangent.x;
            focusTanZ = sample.tangent.z;
          }
        });

        // Trigger block flashes precisely on audio schedule (within <= 1 frame)
        for (let i = 0; i < blocks.length; i++) {
          const bv = blocks[i];
          const dtFromHit = songSec - bv.block.targetTimeSec;
          if (dtFromHit >= -0.004 && !triggeredFlashIdsRef.current.has(bv.block.noteId)) {
            triggeredFlashIdsRef.current.add(bv.block.noteId);
            bv.flashedAtSec = songSec;
            if (p.isPlaying) {
              const deltaMs = Math.round((songSec - bv.block.targetTimeSec) * 10000) / 10;
              flashRecordsRef.current.push({
                noteId: bv.block.noteId,
                scheduledSec: bv.block.targetTimeSec,
                flashedSec: songSec,
                deltaMs,
              });
            }
          }

          if (dtFromHit >= -0.004 && dtFromHit < decaySec * 2.5) {
            const age = Math.max(0, dtFromHit);
            const env = Math.exp((-age / decaySec) * 3.2);
            bv.topPlateMat.emissive.copy(bv.flashColorObj);
            bv.topPlateMat.emissiveIntensity = p.look.flashIntensity * env;
            // Subtle tactile bounce depression on strike
            const press = Math.exp(-age * 24) * 0.085;
            bv.group.position.y = bv.baseY - press;
          } else {
            bv.topPlateMat.emissiveIntensity = 0.04;
            bv.group.position.y = bv.baseY;
          }
        }

        // Camera choreography with exponential damping
        const cam = cameraRef.current;
        if (cam) {
          const cs = p.cameraSettings;
          if (Math.abs(cam.fov - cs.fov) > 0.1) {
            cam.fov = cs.fov;
            cam.updateProjectionMatrix();
          }
          if (cs.mode === 'top-angle') {
            _camTargetPos.set(
              focusPos.x * 0.5,
              focusPos.y + cs.height * 1.55,
              focusPos.z - cs.distance * 0.55
            );
            _camLookAt.set(focusPos.x * 0.7, focusPos.y - 1.2, focusPos.z + 2.2);
          } else if (cs.mode === 'follow-orbit') {
            const orbitAngle = songSec * 0.35;
            _camTargetPos.set(
              focusPos.x + Math.sin(orbitAngle) * cs.distance,
              focusPos.y + cs.height,
              focusPos.z - Math.cos(orbitAngle) * cs.distance
            );
            _camLookAt.set(
              focusPos.x + focusTanX * 1.6,
              focusPos.y - 1.0,
              focusPos.z + focusTanZ * 2.2
            );
          } else {
            // Smooth follow + look-ahead
            _camTargetPos.set(
              focusPos.x * 0.65,
              focusPos.y + cs.height,
              focusPos.z - cs.distance
            );
            _camLookAt.set(
              focusPos.x * 0.8 + focusTanX * 1.4,
              focusPos.y - 1.25,
              focusPos.z + 2.6 + focusTanZ * 1.4
            );
          }

          const lambda = Math.max(1.2, (1 - cs.smoothing) * 14);
          const alpha = dtSec > 0.25 ? 1 : 1 - Math.exp(-lambda * dtSec);
          camPosRef.current.lerp(_camTargetPos, alpha);
          camLookRef.current.lerp(_camLookAt, alpha);
          cam.position.copy(camPosRef.current);
          cam.lookAt(camLookRef.current);

          // Keep shadow frustum & floor centered around active marble
          if (keyLightRef.current) {
            keyLightRef.current.position.set(
              focusPos.x + 8,
              focusPos.y + 15,
              focusPos.z - 6
            );
            keyLightRef.current.target.position.copy(focusPos);
          }
          if (floorMeshRef.current) {
            floorMeshRef.current.position.set(
              focusPos.x,
              Math.min(-18, focusPos.y - 7.5),
              focusPos.z
            );
          }
        }

        // Throttled HUD overlay updates (<= 10Hz) so React never runs at 60Hz
        const nowPerf = performance.now();
        if (nowPerf - lastHudEmitRef.current > 95) {
          lastHudEmitRef.current = nowPerf;
          p.onPlayheadTick(songSec);

          if (p.modeSettings.mode === 'comparison') {
            const activeSpan =
              p.compiled.songSpans.find(
                (s) => songSec >= s.startSec && songSec < s.endSec
              ) ?? p.compiled.songSpans[p.compiled.songSpans.length - 1];
            if (activeSpan) {
              setActiveSongText(`${activeSpan.numberLabel} - ${activeSpan.title}`);
            }
            setShowEndVoteOverlay(
              p.compiled.endVoteStartSec !== null &&
                songSec >= p.compiled.endVoteStartSec
            );
          } else {
            setShowEndVoteOverlay(false);
            setActiveSongText(p.overlays.songLabel.text);
          }

          if (p.modeSettings.mode === 'guess') {
            setGuessRevealed(
              p.modeSettings.guessRevealAtEnd &&
                songSec >= Math.max(0, p.compiled.totalDurationSec - 1.4)
            );
          }
          if (p.modeSettings.mode === 'race') {
            setRaceProgress([progPair[0], progPair[1]]);
          }
        }
      };

      // Software-WebGL-safe render pacing (`afterDraw` + on-demand when paused)
      let frameId = 0;
      let disposed = false;
      let renderBusy = false;
      let renderDirty = false;
      let lastTickPerf = performance.now();

      const afterDraw = (cb: () => void) => {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (typeof gl.fenceSync === 'function') {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          const poll = () => {
            if (disposed) {
              if (sync) gl.deleteSync(sync);
              return;
            }
            const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (state === gl.UNSIGNALED) {
              frameId = window.setTimeout(poll, 5);
            } else {
              if (sync) gl.deleteSync(sync);
              frameId = window.setTimeout(cb, 75);
            }
          };
          frameId = window.setTimeout(poll, 5);
        } else {
          frameId = window.setTimeout(cb, 80);
        }
      };

      const renderCompositeIfRecording = (songSec: number) => {
        if (!isRecordingRef.current || !exportCanvasRef.current || !cameraRef.current) return;
        const ec = exportCanvasRef.current;
        const ctx2d = ec.getContext('2d');
        if (!ctx2d) return;

        // Render WebGL scene directly into preview canvas, then scale crisp into export canvas
        ctx2d.clearRect(0, 0, ec.width, ec.height);
        ctx2d.drawImage(renderer.domElement, 0, 0, ec.width, ec.height);
        drawOverlaysTo2D(ctx2d, ec.width, ec.height, songSec);
      };

      const drawOnce = () => {
        if (disposed) return;
        const p = propsRef.current;
        const nowPerf = performance.now();
        const dtSec = Math.min(0.1, (nowPerf - lastTickPerf) / 1000);
        lastTickPerf = nowPerf;

        let songSec = p.isPlaying ? p.audioEngine.getCurrentSongTimeSec() : p.playheadSec;
        if (p.isPlaying && songSec >= p.compiled.totalDurationSec) {
          songSec = p.compiled.totalDurationSec;
          updateSimulationFrame(songSec, dtSec);
          renderer.render(scene, camera);
          renderCompositeIfRecording(songSec);
          if (isRecordingRef.current) {
            stopRecordingInternal();
          }
          p.onStop();
          return;
        }

        updateSimulationFrame(songSec, dtSec);
        renderer.render(scene, camera);
        renderCompositeIfRecording(songSec);
      };

      const loop = () => {
        if (disposed) return;
        const p = propsRef.current;
        drawOnce();
        if (p.isPlaying || isRecordingRef.current) {
          if (isSoftwareGl && !isRecordingRef.current) {
            afterDraw(loop);
          } else {
            frameId = requestAnimationFrame(loop);
          }
        } else {
          renderBusy = false;
          if (renderDirty) {
            renderDirty = false;
            requestRender();
          }
        }
      };

      const requestRender = () => {
        if (disposed) return;
        if (renderBusy) {
          renderDirty = true;
          return;
        }
        renderBusy = true;
        frameId = requestAnimationFrame(() => {
          renderDirty = false;
          loop();
        });
      };

      requestRenderRef.current = requestRender;
      requestRender();

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        ro.disconnect();
        canvas.removeEventListener('webglcontextlost', handleLost);
        canvas.removeEventListener('webglcontextrestored', handleRestored);
        envRT.dispose();
        floorGeo.dispose();
        floorMat.dispose();
        renderer.dispose();
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Kick off render loop whenever play state or playhead changes
    useEffect(() => {
      requestRenderRef.current();
    }, [isPlaying, playheadSec, cameraSettings, modeSettings]);

    // High-precision audio-clock flash scheduler (<= 8ms resolution, independent of GPU/software-WebGL frame pacing)
    useEffect(() => {
      if (!isPlaying) return;
      const pollFlashes = () => {
        const songSec = audioEngine.getCurrentSongTimeSec();
        const blocks = blockVisualsRef.current;
        for (let i = 0; i < blocks.length; i++) {
          const bv = blocks[i];
          const dtFromHit = songSec - bv.block.targetTimeSec;
          if (dtFromHit >= -0.004 && !triggeredFlashIdsRef.current.has(bv.block.noteId)) {
            triggeredFlashIdsRef.current.add(bv.block.noteId);
            bv.flashedAtSec = songSec;
            const deltaMs = Math.round((songSec - bv.block.targetTimeSec) * 10000) / 10;
            flashRecordsRef.current.push({
              noteId: bv.block.noteId,
              scheduledSec: bv.block.targetTimeSec,
              flashedSec: songSec,
              deltaMs,
            });
          }
        }
      };
      pollFlashes();
      const timerId = window.setInterval(pollFlashes, 6);
      return () => window.clearInterval(timerId);
    }, [isPlaying, audioEngine]);

    // Rebuild 3D track geometry, blocks, rails, marbles & look materials when track or look changes
    useEffect(() => {
      const scene = sceneRef.current;
      const trackGroup = trackGroupRef.current;
      const renderer = rendererRef.current;
      if (!scene || !trackGroup || !renderer) return;

      // Dispose previous track children cleanly
      while (trackGroup.children.length > 0) {
        const child = trackGroup.children[0];
        trackGroup.remove(child);
        child.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry.dispose();
            if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
            else obj.material.dispose();
          }
        });
      }

      // Update gradient backdrop & matching fog
      const bgTex = createGradientTexture(look.bgTop, look.bgBottom);
      if (scene.background instanceof THREE.Texture) scene.background.dispose();
      scene.background = bgTex;
      scene.fog = new THREE.FogExp2(new THREE.Color(look.bgBottom), 0.0155);

      const maxAniso = renderer.capabilities.getMaxAnisotropy();

      // Update Floor visibility & optional floor watermark print
      if (floorMeshRef.current) {
        floorMeshRef.current.visible = look.showFloor;
        const mat = floorMeshRef.current.material as THREE.MeshStandardMaterial;
        if (mat.map) mat.map.dispose();
        mat.map = createFloorTexture(
          look.floorColor,
          overlays.watermark.visible && overlays.watermark.placement === 'floor'
            ? overlays.watermark.text
            : null,
          maxAniso
        );
        mat.needsUpdate = true;
      }

      // Shared geometries & materials for crisp draw-call efficiency
      const railMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(look.railColor),
        metalness: 0.88,
        roughness: 0.22,
      });

      // Build Twin Metallic Wire Rails per segment
      for (const seg of solvedTrack.segments) {
        const startV = new THREE.Vector3(seg.from.x, seg.from.y, seg.from.z);
        const ctrlV = new THREE.Vector3(seg.control.x, seg.control.y, seg.control.z);
        const endV = new THREE.Vector3(seg.to.x, seg.to.y, seg.to.z);

        const dir = new THREE.Vector3().subVectors(endV, startV).normalize();
        const side = new THREE.Vector3().crossVectors(_upVec, dir).normalize();
        if (side.lengthSq() < 0.01) side.set(1, 0, 0);

        for (const offsetSign of [-1, 1]) {
          const offset = side.clone().multiplyScalar(offsetSign * 0.22);
          const curve = new THREE.QuadraticBezierCurve3(
            startV.clone().add(offset),
            ctrlV.clone().add(offset),
            endV.clone().add(offset)
          );
          const tubeGeo = new THREE.TubeGeometry(curve, seg.isRestGap ? 22 : 12, 0.028, 6, false);
          const railMesh = new THREE.Mesh(tubeGeo, railMat);
          railMesh.castShadow = !isSoftwareGl;
          trackGroup.add(railMesh);
        }
      }

      // Build Composite 4-Part Note Blocks (matte housing + emissive strike plate + metallic collar/post + label decal)
      const blockRefs: BlockVisualRef[] = [];
      const baseBlockColor = new THREE.Color(look.blockColor);
      const collarMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(look.railColor),
        metalness: 0.82,
        roughness: 0.28,
      });

      for (const blk of solvedTrack.blocks) {
        const grp = new THREE.Group();
        const topY = blk.position.y - 0.02;
        grp.position.set(blk.position.x, topY, blk.position.z);
        grp.rotation.y = blk.rotationY;

        // Part 1: Matte near-black primary block body
        const bodyGeo = new THREE.BoxGeometry(blk.width, blk.height, blk.depth);
        const bodyMat = new THREE.MeshStandardMaterial({
          color: baseBlockColor,
          roughness: 0.78,
          metalness: 0.14,
        });
        const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
        bodyMesh.position.y = -blk.height * 0.5 - 0.05;
        bodyMesh.castShadow = !isSoftwareGl;
        bodyMesh.receiveShadow = !isSoftwareGl;
        grp.add(bodyMesh);

        // Part 2: Emissive top strike plate (flashes vividly on hit)
        const plateGeo = new THREE.BoxGeometry(blk.width * 0.96, 0.09, blk.depth * 0.94);
        const flashCol = new THREE.Color(blk.flashColor);
        const plateMat = new THREE.MeshStandardMaterial({
          color: baseBlockColor.clone().lerp(flashCol, 0.14),
          emissive: flashCol,
          emissiveIntensity: 0.04,
          roughness: 0.25,
          metalness: 0.25,
        });
        const plateMesh = new THREE.Mesh(plateGeo, plateMat);
        plateMesh.position.y = -0.045;
        grp.add(plateMesh);

        // Double-block chord visual separator accent
        if (blk.isDoubleChord) {
          const sepGeo = new THREE.BoxGeometry(0.06, blk.height + 0.02, blk.depth * 0.98);
          const sepMesh = new THREE.Mesh(sepGeo, collarMat);
          sepMesh.position.y = -blk.height * 0.5;
          grp.add(sepMesh);
        }

        // Part 3: Brushed metal support stem under block
        const stemGeo = new THREE.CylinderGeometry(0.065, 0.085, 0.9, 10);
        const stemMesh = new THREE.Mesh(stemGeo, collarMat);
        stemMesh.position.y = -blk.height - 0.5;
        grp.add(stemMesh);

        // Part 4: Crisp front-facing label plate (scale number / note name / countdown)
        if (blk.label) {
          const labelTex = createLabelTexture(blk.label, maxAniso);
          const labelGeo = new THREE.PlaneGeometry(blk.width * 0.8, Math.min(0.45, blk.height * 0.8));
          const labelMat = new THREE.MeshBasicMaterial({
            map: labelTex,
            transparent: true,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -1,
          });
          const labelMesh = new THREE.Mesh(labelGeo, labelMat);
          labelMesh.position.set(0, -blk.height * 0.5 - 0.05, -blk.depth * 0.5 - 0.01);
          labelMesh.rotation.y = Math.PI;
          grp.add(labelMesh);
        }

        trackGroup.add(grp);
        blockRefs.push({
          block: blk,
          group: grp,
          topPlateMat: plateMat,
          flashColorObj: flashCol,
          baseY: topY,
          flashedAtSec: null,
        });
      }
      blockVisualsRef.current = blockRefs;

      // Build Composite Glossy Marbles (1 or 2 for Race / Second-Marble Chords)
      const marbleRefs: MarbleVisualRef[] = [];
      for (let mIdx = 0; mIdx < solvedTrack.marbleCount; mIdx++) {
        const mColorHex = mIdx === 0 ? look.marbleColor : look.marbleColor2;
        const mColor = new THREE.Color(mColorHex);
        const mGrp = new THREE.Group();

        // Part 1: Luminous inner core
        const coreGeo = new THREE.SphereGeometry(0.22, 18, 18);
        const coreMat = new THREE.MeshStandardMaterial({
          color: mColor,
          emissive: mColor,
          emissiveIntensity: 0.4 + look.marbleGlow * 0.8,
          roughness: 0.2,
          metalness: 0.5,
        });
        const coreMesh = new THREE.Mesh(coreGeo, coreMat);
        mGrp.add(coreMesh);

        // Part 2: Glossy Clearcoat Outer Shell
        const shellGeo = new THREE.SphereGeometry(0.34, 24, 24);
        const shellMat = new THREE.MeshPhysicalMaterial({
          color: mColor,
          roughness: 0.08,
          metalness: 0.28,
          clearcoat: 1.0,
          clearcoatRoughness: 0.05,
          envMapIntensity: 1.4,
        });
        const shellMesh = new THREE.Mesh(shellGeo, shellMat);
        shellMesh.castShadow = !isSoftwareGl;
        mGrp.add(shellMesh);

        // Part 3: Specular equatorial rolling band (makes physical spin visible)
        const bandGeo = new THREE.TorusGeometry(0.345, 0.018, 8, 28);
        const bandMat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          metalness: 0.9,
          roughness: 0.15,
        });
        const bandMesh = new THREE.Mesh(bandGeo, bandMat);
        shellMesh.add(bandMesh);

        // Part 4: Subtle outer glow halo
        const haloGeo = new THREE.SphereGeometry(0.45, 16, 16);
        const haloMat = new THREE.MeshBasicMaterial({
          color: mColor,
          transparent: true,
          opacity: Math.min(0.45, look.marbleGlow * 0.22),
          depthWrite: false,
        });
        const haloMesh = new THREE.Mesh(haloGeo, haloMat);
        haloMesh.visible = look.marbleGlow > 0.05;
        mGrp.add(haloMesh);

        trackGroup.add(mGrp);

        // Trail spheres
        const trailMeshes: THREE.Mesh[] = [];
        for (let t = 0; t < 10; t++) {
          const tGeo = new THREE.SphereGeometry(0.2, 10, 10);
          const tMat = new THREE.MeshBasicMaterial({
            color: mColor,
            transparent: true,
            opacity: Math.max(0.05, 0.35 * (1 - t / 10)),
            depthWrite: false,
          });
          const tm = new THREE.Mesh(tGeo, tMat);
          tm.visible = false;
          trackGroup.add(tm);
          trailMeshes.push(tm);
        }

        const initSample = sampleMarblePosition(solvedTrack.segments, mIdx, playheadSec);
        mGrp.position.set(
          initSample.position.x,
          initSample.position.y + 0.36,
          initSample.position.z
        );
        if (mIdx === 0) {
          camPosRef.current.set(
            mGrp.position.x,
            mGrp.position.y + cameraSettings.height,
            mGrp.position.z - cameraSettings.distance
          );
          camLookRef.current.set(mGrp.position.x, mGrp.position.y - 1.2, mGrp.position.z + 2.5);
        }

        marbleRefs.push({
          group: mGrp,
          coreMesh,
          shellMesh,
          haloMesh,
          trailMeshes,
          trailHistory: [],
          prevPos: mGrp.position.clone(),
        });
      }
      marbleVisualsRef.current = marbleRefs;
      triggeredFlashIdsRef.current.clear();

      requestRenderRef.current();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [solvedTrack, look, overlays.watermark.placement, overlays.watermark.text, overlays.watermark.visible]);

    // Recording & PNG Capture Logic (Section 7)
    const stopRecordingInternal = useCallback(() => {
      isRecordingRef.current = false;
      const rec = recorderRef.current;
      if (rec && rec.state !== 'inactive') {
        rec.stop();
      }
      // Restore preview renderer aspect
      const container = mountRef.current;
      if (container && rendererRef.current && cameraRef.current) {
        const w = Math.max(120, container.clientWidth);
        const h = Math.max(120, container.clientHeight);
        rendererRef.current.setSize(w, h, false);
        cameraRef.current.aspect = w / h;
        cameraRef.current.updateProjectionMatrix();
      }
      onRecordingStateChange(false);
    }, [onRecordingStateChange]);

    const startRecordingInternal = useCallback(() => {
      const renderer = rendererRef.current;
      const camera = cameraRef.current;
      if (!renderer || !camera) return;

      const { w, h } = getExportDimensions(exportSettings.aspect);
      const ec = document.createElement('canvas');
      ec.width = w;
      ec.height = h;
      exportCanvasRef.current = ec;

      // Resize renderer drawing buffer to exact export resolution (e.g. 1080x1920)
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();

      const videoStream = ec.captureStream(exportSettings.fps || 60);
      const audioStream = audioEngine.getRecordingStream();
      const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
      if (audioStream) {
        tracks.push(...audioStream.getAudioTracks());
      }
      const combined = new MediaStream(tracks);

      const mimeCandidates = [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8',
        'video/webm',
      ];
      const mimeType =
        mimeCandidates.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) ??
        'video/webm';

      recordedChunksRef.current = [];
      const recorder = new MediaRecorder(combined, {
        mimeType,
        videoBitsPerSecond: 10_000_000,
      });

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(recordedChunksRef.current, { type: mimeType });
        const safeTitle = (projectTitle || 'melody')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 32);
        const filename = `marble-${modeSettings.mode}-${safeTitle || 'track'}.webm`;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 4000);
        onRecordingStateChange(
          false,
          `Downloaded ${filename} (${w}×${h}, ${(blob.size / (1024 * 1024)).toFixed(2)} MB)`
        );
      };

      recorderRef.current = recorder;
      isRecordingRef.current = true;
      onRecordingStateChange(true, `Recording ${w}×${h} @ ${exportSettings.fps}fps...`);
      onSeekSec(0);
      // Paint initial frame onto export canvas so MediaRecorder immediately has frame 0
      const scene = sceneRef.current;
      if (scene) {
        renderer.render(scene, camera);
        const ctx2d = ec.getContext('2d');
        if (ctx2d) {
          ctx2d.clearRect(0, 0, w, h);
          ctx2d.drawImage(renderer.domElement, 0, 0, w, h);
          drawOverlaysTo2D(ctx2d, w, h, 0);
        }
      }
      recorder.start(100);
      onPlay();
      requestRenderRef.current();
    }, [
      audioEngine,
      drawOverlaysTo2D,
      exportSettings.aspect,
      exportSettings.fps,
      modeSettings.mode,
      onPlay,
      onRecordingStateChange,
      onSeekSec,
      projectTitle,
    ]);

    const capturePngInternal = useCallback(() => {
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const camera = cameraRef.current;
      if (!renderer || !scene || !camera) return;

      const { w, h } = getExportDimensions(exportSettings.aspect);
      const prevW = renderer.domElement.width;
      const prevH = renderer.domElement.height;
      const prevAspect = camera.aspect;

      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);

      const ec = document.createElement('canvas');
      ec.width = w;
      ec.height = h;
      const ctx2d = ec.getContext('2d')!;
      ctx2d.drawImage(renderer.domElement, 0, 0, w, h);
      drawOverlaysTo2D(ctx2d, w, h, playheadSec);

      const dataUrl = ec.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `marble-${modeSettings.mode}-frame-${w}x${h}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();

      // Restore live viewport
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(prevW, prevH, false);
      camera.aspect = prevAspect;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    }, [drawOverlaysTo2D, exportSettings.aspect, modeSettings.mode, playheadSec]);

    useImperativeHandle(
      ref,
      () => ({
        startRecording: startRecordingInternal,
        stopRecording: stopRecordingInternal,
        capturePng: capturePngInternal,
        getFlashTelemetry: () => {
          const recs = flashRecordsRef.current;
          const within16 = recs.filter((r) => Math.abs(r.deltaMs) <= 16).length;
          const maxD = recs.reduce((m, r) => Math.max(m, Math.abs(r.deltaMs)), 0);
          return {
            totalFlashes: recs.length,
            within16msCount: within16,
            within16msPct: recs.length > 0 ? Math.round((within16 / recs.length) * 1000) / 10 : 100,
            maxDeltaMs: Math.round(maxD * 10) / 10,
            records: [...recs],
          };
        },
      }),
      [capturePngInternal, startRecordingInternal, stopRecordingInternal]
    );

    // Drag-to-reposition semantic text overlays directly on the 9:16 stage
    const handleDragOverlay = (
      id: 'title' | 'songLabel' | 'watermark',
      e: React.PointerEvent<HTMLDivElement>
    ) => {
      e.preventDefault();
      const box = frameBoxRef.current;
      if (!box) return;
      const rect = box.getBoundingClientRect();

      const onMove = (ev: PointerEvent) => {
        const xPct = Math.max(8, Math.min(92, ((ev.clientX - rect.left) / rect.width) * 100));
        const yPct = Math.max(6, Math.min(94, ((ev.clientY - rect.top) / rect.height) * 100));
        onUpdateOverlay(id, {
          xPct: Math.round(xPct * 10) / 10,
          yPct: Math.round(yPct * 10) / 10,
        });
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    };

    const aspectClass =
      exportSettings.aspect === '16:9'
        ? 'aspect-video w-full'
        : exportSettings.aspect === '1:1'
          ? 'aspect-square h-full max-h-[540px] max-w-full'
          : 'aspect-[9/16] h-full max-h-full';

    const displaySongLabel =
      modeSettings.mode === 'guess'
        ? guessRevealed
          ? projectTitle
          : '??? - Guess the Song'
        : activeSongText;

    return (
      <aside
        aria-label="3D Marble Video Stage"
        data-testid="marble-stage-3d"
        className="flex flex-col h-full min-h-0 bg-[#10131A] border border-white/8 rounded-lg overflow-hidden"
      >
        {/* Stage Top Mini-Bar: Aspect, Camera Mode, Safe Zones */}
        <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#141821] border-b border-white/8 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="font-display font-semibold text-white whitespace-nowrap">
              3D Stage
            </span>
            <span className="text-slate-500">·</span>
            <span className="font-mono text-slate-400">
              {exportSettings.aspect === '9:16'
                ? '1080×1920'
                : exportSettings.aspect === '16:9'
                  ? '1920×1080'
                  : '1080×1080'}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <label className="sr-only" htmlFor="stage-camera-mode">Camera mode</label>
            <select
              id="stage-camera-mode"
              value={cameraSettings.mode}
              onChange={(e) =>
                onUpdateCamera({ mode: e.target.value as CameraSettings['mode'] })
              }
              className="bg-[#0B0D11] border border-white/10 rounded px-2 py-1 text-[11px] text-slate-200"
            >
              <option value="follow">Follow Cam</option>
              <option value="follow-orbit">Follow + Orbit</option>
              <option value="top-angle">Top-Angle</option>
            </select>

            <button
              type="button"
              onClick={() =>
                onUpdateExport({ showSafeZones: !exportSettings.showSafeZones })
              }
              title="Toggle Shorts safe-zone guides (never recorded)"
              className={`flex items-center gap-1 px-2 py-1 rounded border text-[11px] transition-colors whitespace-nowrap ${
                exportSettings.showSafeZones
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  : 'bg-[#0B0D11] border-white/10 text-slate-400 hover:text-white'
              }`}
            >
              <Eye className="w-3 h-3" />
              Safe Zone
            </button>
          </div>
        </div>

        {/* Centered Aspect-Locked 3D Frame Container (100% unobstructed) */}
        <div className="flex-1 min-h-0 flex items-center justify-center p-2.5 bg-[#090B0F] overflow-hidden">
          <div
            ref={frameBoxRef}
            className={`relative ${aspectClass} rounded-md overflow-hidden shadow-2xl border border-white/12 bg-[#121620]`}
          >
            {/* Dedicated Empty WebGL Mount Container */}
            <div ref={mountRef} className="w-full h-full" data-testid="three-canvas-mount" />

            {webglLost && (
              <div className="absolute inset-0 flex items-center justify-center bg-[#0B0D11]/90 text-xs text-amber-300 p-4 text-center">
                WebGL context paused — waiting for graphics restore.
              </div>
            )}

            {/* Draggable Semantic Text Overlays */}
            {overlays.title.visible && (
              <div
                onPointerDown={(e) => handleDragOverlay('title', e)}
                title="Drag to reposition title"
                style={{
                  left: `${overlays.title.xPct}%`,
                  top: `${overlays.title.yPct}%`,
                  opacity: overlays.title.opacity,
                  fontSize: `${Math.max(12, Math.round(overlays.title.fontSize * 0.34))}px`,
                  WebkitTextStroke: `${Math.max(0.5, overlays.title.outlineWidth * 0.25)}px #000`,
                  textShadow: '0 2px 6px rgba(0,0,0,0.85)',
                }}
                className="absolute -translate-x-1/2 -translate-y-1/2 max-w-[90%] text-center font-display font-extrabold text-white leading-tight cursor-move select-none z-10 px-1"
              >
                {compiled.effectiveTitle || overlays.title.text}
              </div>
            )}

            {overlays.songLabel.visible && (
              <div
                onPointerDown={(e) => handleDragOverlay('songLabel', e)}
                title="Drag to reposition song label"
                style={{
                  left: `${overlays.songLabel.xPct}%`,
                  top: `${overlays.songLabel.yPct}%`,
                  opacity: overlays.songLabel.opacity,
                  fontSize: `${Math.max(10, Math.round(overlays.songLabel.fontSize * 0.33))}px`,
                  WebkitTextStroke: `${Math.max(0.5, overlays.songLabel.outlineWidth * 0.22)}px #000`,
                  textShadow: '0 2px 5px rgba(0,0,0,0.85)',
                  filter:
                    modeSettings.mode === 'guess' && !guessRevealed
                      ? 'blur(5px)'
                      : 'none',
                }}
                className="absolute -translate-x-1/2 -translate-y-1/2 max-w-[88%] text-center font-display font-bold text-white cursor-move select-none z-10 px-1"
              >
                {displaySongLabel}
              </div>
            )}

            {overlays.watermark.visible && overlays.watermark.placement !== 'floor' && (
              <div
                onPointerDown={(e) => handleDragOverlay('watermark', e)}
                title="Drag to reposition watermark"
                style={{
                  left: `${overlays.watermark.xPct}%`,
                  top: `${overlays.watermark.yPct}%`,
                  opacity: overlays.watermark.opacity,
                  fontSize: `${Math.max(9, Math.round(overlays.watermark.fontSize * 0.34))}px`,
                  textShadow: '0 1px 4px rgba(0,0,0,0.85)',
                }}
                className="absolute -translate-x-1/2 -translate-y-1/2 font-mono font-semibold text-white cursor-move select-none z-10 whitespace-nowrap"
              >
                {overlays.watermark.text}
              </div>
            )}

            {/* Comparison End Vote Summary Frame */}
            {showEndVoteOverlay && modeSettings.mode === 'comparison' && (
              <div className="absolute inset-x-4 top-1/2 -translate-y-1/2 bg-[#0B0D11]/85 border border-amber-400 rounded-md p-3 text-center z-20 space-y-1.5">
                <div className="text-sm font-display font-extrabold text-white">
                  VOTE IN COMMENTS!
                </div>
                {compiled.songSpans.map((s) => (
                  <div
                    key={s.songIndex}
                    className="text-xs font-display font-bold"
                    style={{ color: s.flashColor }}
                  >
                    {s.numberLabel} - {s.title}
                  </div>
                ))}
              </div>
            )}

            {/* Race Progress Dots Overlay */}
            {modeSettings.mode === 'race' && modeSettings.raceShowProgressDots && (
              <div className="absolute bottom-4 inset-x-6 bg-[#0B0D11]/80 border border-white/15 rounded px-3 py-2 z-10 pointer-events-none">
                <div className="relative h-3 flex items-center">
                  <div className="w-full h-0.5 bg-white/25 rounded" />
                  <div
                    className="absolute w-3 h-3 rounded-full -translate-x-1/2 -translate-y-1 border border-white"
                    style={{
                      left: `${Math.round(raceProgress[0] * 100)}%`,
                      backgroundColor: look.marbleColor,
                    }}
                  />
                  <div
                    className="absolute w-3 h-3 rounded-full -translate-x-1/2 translate-y-1 border border-white"
                    style={{
                      left: `${Math.round(raceProgress[1] * 100)}%`,
                      backgroundColor: look.marbleColor2,
                    }}
                  />
                </div>
              </div>
            )}

            {/* Shorts Safe-Zone Guides (preview only — NEVER baked into WebM/PNG) */}
            {exportSettings.showSafeZones && (
              <div className="absolute inset-0 pointer-events-none z-30">
                <div className="absolute top-0 inset-x-0 h-[12%] border-b border-dashed border-amber-400/70 bg-amber-500/8 flex items-end justify-center pb-0.5 text-[9px] font-mono text-amber-300">
                  Top UI Zone
                </div>
                <div className="absolute bottom-0 inset-x-0 h-[22%] border-t border-dashed border-amber-400/70 bg-amber-500/8 flex items-start justify-center pt-0.5 text-[9px] font-mono text-amber-300">
                  Caption / Action Safe Zone (Not Recorded)
                </div>
                <div className="absolute right-0 top-[42%] bottom-[22%] w-[16%] border-l border-dashed border-amber-400/70 bg-amber-500/8" />
              </div>
            )}
          </div>
        </div>

        {/* Bottom Transport & Quick Capture Dock (Outside 3D Canvas — Zero Occlusion) */}
        <div className="px-3 py-2.5 bg-[#141821] border-t border-white/8 space-y-2">
          {/* Timeline Scrubber */}
          <div className="flex items-center gap-2 text-[11px] font-mono">
            <span className="text-amber-300 w-10 text-right">
              {playheadSec.toFixed(1)}s
            </span>
            <input
              type="range"
              aria-label="Preview timeline scrubber"
              min={0}
              max={Math.max(0.5, compiled.totalDurationSec)}
              step={0.05}
              value={Math.min(compiled.totalDurationSec, playheadSec)}
              onChange={(e) => onSeekSec(Number(e.target.value))}
              className="studio-slider flex-1"
            />
            <span className="text-slate-400 w-10">
              {compiled.totalDurationSec.toFixed(1)}s
            </span>
          </div>

          {/* Transport Buttons */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={isPlaying ? onPause : onPlay}
                aria-label={isPlaying ? 'Pause preview' : 'Play preview'}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs transition-colors whitespace-nowrap"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {isPlaying ? 'Pause' : 'Play'}
              </button>
              <button
                type="button"
                onClick={onStop}
                aria-label="Stop and reset to start"
                className="p-1.5 rounded-md bg-[#1B202C] hover:bg-[#252C3D] border border-white/10 text-slate-200 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={capturePngInternal}
                title="Capture PNG Frame at full export resolution"
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#1B202C] hover:bg-[#252C3D] border border-white/10 text-xs text-slate-200 transition-colors whitespace-nowrap"
              >
                <Camera className="w-3.5 h-3.5" />
                PNG
              </button>
              <button
                type="button"
                onClick={isRecording ? stopRecordingInternal : startRecordingInternal}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  isRecording
                    ? 'bg-rose-600 hover:bg-rose-500 text-white'
                    : 'bg-teal-500/15 hover:bg-teal-500/25 border border-teal-500/40 text-teal-200'
                }`}
              >
                {isRecording ? (
                  <>
                    <Square className="w-3 h-3 fill-current" />
                    Stop Rec
                  </>
                ) : (
                  <>
                    <Video className="w-3.5 h-3.5" />
                    Record WebM
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </aside>
    );
  }
);

MarbleStage3D.displayName = 'MarbleStage3D';
