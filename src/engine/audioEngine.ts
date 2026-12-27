// ============================================================================
// Section 3 — Web Audio API Synthesizer & Per-Note / Global Effects Engine
// 100% synthesized (no audio samples). Identical chain for preview & export.
// ============================================================================

import {
  AudioFXSettings,
  InstrumentType,
  NoteEvent,
  TrackFXOverride,
} from '../types/studio';
import { midiToFreq } from './musicTheory';
import { DEFAULT_AUDIO_FX, resolveDelaySeconds } from './audioPresets';

export interface PlaybackTimelineNote extends NoteEvent {
  instrument: InstrumentType;
  songIndex: number;
}

/**
 * Pure impulse-response generator (exponentially decaying stereo noise with
 * room-size early reflections and lowpass damping). Exported for unit testing.
 */
export function generateImpulseResponseData(
  sampleRate: number,
  decaySec: number,
  roomSizePct: number,
  dampingPct: number
): { left: Float32Array; right: Float32Array } {
  const safeDecay = Math.max(0.1, Math.min(8.5, decaySec));
  const length = Math.max(128, Math.floor(sampleRate * safeDecay));
  const left = new Float32Array(length);
  const right = new Float32Array(length);

  // One-pole lowpass coefficient controlled by damping (0..100%)
  const dampAlpha = 0.08 + (1 - Math.max(0, Math.min(100, dampingPct)) / 100) * 0.85;
  const roomScale = 0.35 + (Math.max(0, Math.min(100, roomSizePct)) / 100) * 0.65;

  // Deterministic PRNG so IR is clean & repeatable
  let s1 = 0x12345678;
  let s2 = 0x9abcdef0;
  const nextRand = (s: number) => {
    let x = s | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return x;
  };

  let lpL = 0;
  let lpR = 0;
  const earlyTaps = [0.008, 0.017, 0.029, 0.043, 0.061].map((t) =>
    Math.floor(t * roomScale * sampleRate)
  );

  for (let i = 0; i < length; i++) {
    s1 = nextRand(s1);
    s2 = nextRand(s2);
    const whiteL = ((s1 >>> 0) / 4294967296) * 2 - 1;
    const whiteR = ((s2 >>> 0) / 4294967296) * 2 - 1;

    const progress = i / length;
    // Smooth attack (3ms) + exponential decay
    const attack = Math.min(1, i / Math.max(1, sampleRate * 0.004));
    const env = attack * Math.pow(1 - progress, 1.2) * Math.exp(-progress * (4.6 / roomScale));

    // Progressive damping: high frequencies decay faster as tail progresses
    const dynAlpha = Math.max(0.04, dampAlpha * (1 - progress * 0.65));
    lpL += dynAlpha * (whiteL - lpL);
    lpR += dynAlpha * (whiteR - lpR);

    left[i] = lpL * env * 0.55;
    right[i] = lpR * env * 0.55;
  }

  // Add subtle early reflections for room impression
  earlyTaps.forEach((tapIdx, idx) => {
    if (tapIdx < length) {
      const amp = (0.35 / (idx + 1)) * roomScale;
      left[tapIdx] += idx % 2 === 0 ? amp : amp * 0.6;
      right[tapIdx] += idx % 2 === 1 ? amp : amp * 0.6;
    }
  });

  return { left, right };
}

export class MarbleAudioEngine {
  private ctx: AudioContext | null = null;
  private fx: AudioFXSettings = { ...DEFAULT_AUDIO_FX };
  private bpm = 120;

  // Core routing buses
  private dryBus: GainNode | null = null;
  private reverbSendBus: GainNode | null = null;
  private reverbPreDelay: DelayNode | null = null;
  private reverbConvolver: ConvolverNode | null = null;
  private reverbReturn: GainNode | null = null;

  private echoSendBus: GainNode | null = null;
  private echoDelayL: DelayNode | null = null;
  private echoDelayR: DelayNode | null = null;
  private echoFeedbackL: GainNode | null = null;
  private echoFeedbackR: GainNode | null = null;
  private echoPanL: StereoPannerNode | null = null;
  private echoPanR: StereoPannerNode | null = null;
  private echoReturn: GainNode | null = null;

  // Master tone & space chain
  private masterSum: GainNode | null = null;
  private hpFilter: BiquadFilterNode | null = null;
  private lpFilter: BiquadFilterNode | null = null;
  private eqLow: BiquadFilterNode | null = null;
  private eqMid: BiquadFilterNode | null = null;
  private eqHigh: BiquadFilterNode | null = null;

  // Stereo width (Mid/Side matrix)
  private widthSplit: ChannelSplitterNode | null = null;
  private widthMerge: ChannelMergerNode | null = null;
  private midGain: GainNode | null = null;
  private sideGain: GainNode | null = null;

  private compBypassGain: GainNode | null = null;
  private compActiveGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private safetyLimiter: DynamicsCompressorNode | null = null;
  private mediaDest: MediaStreamAudioDestinationNode | null = null;
  private analyser: AnalyserNode | null = null;

  // Uploaded soundtrack
  private uploadedBuffer: AudioBuffer | null = null;
  private activeTrackSource: AudioBufferSourceNode | null = null;
  private trackGainNode: GainNode | null = null;

  // IR cache key to avoid unnecessary convolver rebuilds
  private lastIRKey = '';

  // Scheduler state
  private isPlaying = false;
  private playStartCtxTime = 0;
  private playOffsetSec = 0;
  private schedulerTimer: number | null = null;
  private timeline: PlaybackTimelineNote[] = [];
  private scheduledIndices = new Set<number>();
  private trackOverrides: Record<number, TrackFXOverride> = {};

  public ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      this.ctx = new AudioCtx();
      this.buildGraph(this.ctx);
      this.applyFX(this.fx, this.bpm);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private buildGraph(ctx: AudioContext): void {
    this.dryBus = ctx.createGain();
    this.reverbSendBus = ctx.createGain();
    this.reverbPreDelay = ctx.createDelay(0.5);
    this.reverbConvolver = ctx.createConvolver();
    this.reverbReturn = ctx.createGain();

    this.echoSendBus = ctx.createGain();
    this.echoDelayL = ctx.createDelay(2.5);
    this.echoDelayR = ctx.createDelay(2.5);
    this.echoFeedbackL = ctx.createGain();
    this.echoFeedbackR = ctx.createGain();
    this.echoPanL = ctx.createStereoPanner();
    this.echoPanR = ctx.createStereoPanner();
    this.echoReturn = ctx.createGain();

    this.masterSum = ctx.createGain();
    this.hpFilter = ctx.createBiquadFilter();
    this.hpFilter.type = 'highpass';
    this.lpFilter = ctx.createBiquadFilter();
    this.lpFilter.type = 'lowpass';

    this.eqLow = ctx.createBiquadFilter();
    this.eqLow.type = 'lowshelf';
    this.eqLow.frequency.value = 210;

    this.eqMid = ctx.createBiquadFilter();
    this.eqMid.type = 'peaking';
    this.eqMid.frequency.value = 1200;
    this.eqMid.Q.value = 1.0;

    this.eqHigh = ctx.createBiquadFilter();
    this.eqHigh.type = 'highshelf';
    this.eqHigh.frequency.value = 4600;

    // Mid-Side stereo width matrix
    this.widthSplit = ctx.createChannelSplitter(2);
    this.widthMerge = ctx.createChannelMerger(2);
    const lToMid = ctx.createGain();
    const rToMid = ctx.createGain();
    lToMid.gain.value = 0.5;
    rToMid.gain.value = 0.5;
    const lToSide = ctx.createGain();
    const rToSide = ctx.createGain();
    lToSide.gain.value = 0.5;
    rToSide.gain.value = -0.5;
    this.midGain = ctx.createGain();
    this.sideGain = ctx.createGain();
    const sideInvert = ctx.createGain();
    sideInvert.gain.value = -1;

    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -14;
    this.compressor.knee.value = 12;
    this.compressor.ratio.value = 4;
    this.compressor.attack.value = 0.004;
    this.compressor.release.value = 0.14;

    this.compBypassGain = ctx.createGain();
    this.compActiveGain = ctx.createGain();

    this.masterGain = ctx.createGain();
    this.safetyLimiter = ctx.createDynamicsCompressor();
    this.safetyLimiter.threshold.value = -1.5;
    this.safetyLimiter.knee.value = 3;
    this.safetyLimiter.ratio.value = 16;
    this.safetyLimiter.attack.value = 0.001;
    this.safetyLimiter.release.value = 0.08;

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 256;

    this.mediaDest = ctx.createMediaStreamDestination();
    this.trackGainNode = ctx.createGain();

    // Connect Dry
    this.dryBus.connect(this.masterSum);

    // Connect Reverb chain
    this.reverbSendBus.connect(this.reverbPreDelay);
    this.reverbPreDelay.connect(this.reverbConvolver);
    this.reverbConvolver.connect(this.reverbReturn);
    this.reverbReturn.connect(this.masterSum);

    // Connect Echo chain (wired cleanly in applyFX for ping-pong vs standard)
    this.echoPanL.connect(this.echoReturn);
    this.echoPanR.connect(this.echoReturn);
    this.echoReturn.connect(this.masterSum);

    // Uploaded audio track goes through master tone/FX sum so export mixes identically
    this.trackGainNode.connect(this.masterSum);

    // Master tone chain
    this.masterSum.connect(this.hpFilter);
    this.hpFilter.connect(this.lpFilter);
    this.lpFilter.connect(this.eqLow);
    this.eqLow.connect(this.eqMid);
    this.eqMid.connect(this.eqHigh);

    // Stereo width M/S routing
    this.eqHigh.connect(this.widthSplit);
    this.widthSplit.connect(lToMid, 0);
    this.widthSplit.connect(rToMid, 1);
    lToMid.connect(this.midGain);
    rToMid.connect(this.midGain);

    this.widthSplit.connect(lToSide, 0);
    this.widthSplit.connect(rToSide, 1);
    lToSide.connect(this.sideGain);
    rToSide.connect(this.sideGain);
    this.sideGain.connect(sideInvert);

    // Recombine L = M + S, R = M - S
    this.midGain.connect(this.widthMerge, 0, 0);
    this.sideGain.connect(this.widthMerge, 0, 0);
    this.midGain.connect(this.widthMerge, 0, 1);
    sideInvert.connect(this.widthMerge, 0, 1);

    // Parallel compressor / bypass crossfade
    this.widthMerge.connect(this.compBypassGain);
    this.widthMerge.connect(this.compressor);
    this.compressor.connect(this.compActiveGain);

    this.compBypassGain.connect(this.masterGain);
    this.compActiveGain.connect(this.masterGain);

    // Master out -> safety limiter -> BOTH speakers and recording MediaStreamDestination!
    this.masterGain.connect(this.safetyLimiter);
    this.safetyLimiter.connect(this.analyser);
    this.safetyLimiter.connect(ctx.destination);
    this.safetyLimiter.connect(this.mediaDest);
  }

  public applyFX(fx: AudioFXSettings, bpm: number): void {
    this.fx = { ...fx };
    this.bpm = bpm;
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    // Reverb pre-delay & return
    this.reverbPreDelay?.delayTime.setTargetAtTime(
      Math.max(0, Math.min(0.25, fx.reverbPreDelay / 1000)),
      now,
      0.015
    );
    // Reverb return is kept at unity so per-note sends and global wet blend cleanly
    this.reverbReturn?.gain.setTargetAtTime(1.0, now, 0.02);

    // Regenerate IR only when decay / roomSize / damping changed
    const irKey = `${fx.reverbDecay.toFixed(2)}_${Math.round(fx.reverbRoomSize)}_${Math.round(fx.reverbDamping)}`;
    if (irKey !== this.lastIRKey && this.reverbConvolver) {
      this.lastIRKey = irKey;
      const { left, right } = generateImpulseResponseData(
        this.ctx.sampleRate,
        fx.reverbDecay,
        fx.reverbRoomSize,
        fx.reverbDamping
      );
      const irBuf = this.ctx.createBuffer(2, left.length, this.ctx.sampleRate);
      irBuf.copyToChannel(new Float32Array(left), 0);
      irBuf.copyToChannel(new Float32Array(right), 1);
      this.reverbConvolver.buffer = irBuf;
    }

    // Echo delay wiring (ping-pong vs stereo parallel)
    const delaySec = resolveDelaySeconds(fx.echoSync, fx.echoTimeMs, bpm);
    const fb = Math.max(0, Math.min(0.9, fx.echoFeedback / 100));
    if (
      this.echoSendBus &&
      this.echoDelayL &&
      this.echoDelayR &&
      this.echoFeedbackL &&
      this.echoFeedbackR &&
      this.echoPanL &&
      this.echoPanR
    ) {
      this.echoSendBus.disconnect();
      this.echoDelayL.disconnect();
      this.echoDelayR.disconnect();
      this.echoFeedbackL.disconnect();
      this.echoFeedbackR.disconnect();

      this.echoDelayL.delayTime.setTargetAtTime(delaySec, now, 0.02);
      this.echoDelayR.delayTime.setTargetAtTime(
        fx.echoPingPong ? delaySec : delaySec * 1.015,
        now,
        0.02
      );
      this.echoFeedbackL.gain.setTargetAtTime(fb, now, 0.02);
      this.echoFeedbackR.gain.setTargetAtTime(fb, now, 0.02);

      if (fx.echoPingPong) {
        this.echoPanL.pan.setTargetAtTime(-0.78, now, 0.02);
        this.echoPanR.pan.setTargetAtTime(0.78, now, 0.02);
        this.echoSendBus.connect(this.echoDelayL);
        this.echoDelayL.connect(this.echoPanL);
        this.echoDelayL.connect(this.echoFeedbackL);
        this.echoFeedbackL.connect(this.echoDelayR);
        this.echoDelayR.connect(this.echoPanR);
        this.echoDelayR.connect(this.echoFeedbackR);
        this.echoFeedbackR.connect(this.echoDelayL);
      } else {
        this.echoPanL.pan.setTargetAtTime(-0.2, now, 0.02);
        this.echoPanR.pan.setTargetAtTime(0.2, now, 0.02);
        this.echoSendBus.connect(this.echoDelayL);
        this.echoSendBus.connect(this.echoDelayR);
        this.echoDelayL.connect(this.echoPanL);
        this.echoDelayR.connect(this.echoPanR);
        this.echoDelayL.connect(this.echoFeedbackL);
        this.echoFeedbackL.connect(this.echoDelayL);
        this.echoDelayR.connect(this.echoFeedbackR);
        this.echoFeedbackR.connect(this.echoDelayR);
      }
    }
    this.echoReturn?.gain.setTargetAtTime(1.0, now, 0.02);

    // Space & Tone
    this.hpFilter?.frequency.setTargetAtTime(
      Math.max(20, Math.min(2000, fx.highpassHz)),
      now,
      0.02
    );
    this.lpFilter?.frequency.setTargetAtTime(
      Math.max(400, Math.min(20000, fx.lowpassHz)),
      now,
      0.02
    );
    this.eqLow?.gain.setTargetAtTime(fx.eqLowDb, now, 0.02);
    this.eqMid?.gain.setTargetAtTime(fx.eqMidDb, now, 0.02);
    this.eqHigh?.gain.setTargetAtTime(fx.eqHighDb, now, 0.02);

    const width = Math.max(0, Math.min(2, fx.stereoWidth / 100));
    this.midGain?.gain.setTargetAtTime(1.0, now, 0.02);
    this.sideGain?.gain.setTargetAtTime(width, now, 0.02);

    this.compActiveGain?.gain.setTargetAtTime(fx.compressorEnabled ? 1 : 0, now, 0.02);
    this.compBypassGain?.gain.setTargetAtTime(fx.compressorEnabled ? 0 : 1, now, 0.02);

    const vol = Math.max(0, Math.min(1.2, fx.masterVolume / 100));
    this.masterGain?.gain.setTargetAtTime(vol, now, 0.02);
  }

  public setUploadedBuffer(buffer: AudioBuffer | null): void {
    this.uploadedBuffer = buffer;
  }

  public hasUploadedBuffer(): boolean {
    return this.uploadedBuffer !== null;
  }

  public getRecordingStream(): MediaStream | null {
    this.ensureContext();
    return this.mediaDest?.stream ?? null;
  }

  public getAudioStatusLabel(includeUploaded: boolean, synthMix: boolean): {
    label: string;
    healthy: boolean;
  } {
    const hasCtx =
      typeof window !== 'undefined' &&
      Boolean(
        window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext
      );
    if (!hasCtx) {
      return { label: '⚠ no audio path', healthy: false };
    }
    if (this.uploadedBuffer && includeUploaded) {
      return {
        label: synthMix
          ? 'Audio: original + synth through FX chain'
          : 'Audio: original soundtrack through FX chain',
        healthy: true,
      };
    }
    return { label: 'Audio: synth only through FX chain', healthy: true };
  }

  /**
   * Computes exact per-note send gains (pure helper also usable in unit tests).
   */
  public static computeNoteSendGains(
    note: Pick<NoteEvent, 'reverbSend' | 'echoSend'>,
    fx: AudioFXSettings,
    override?: TrackFXOverride
  ): { dryGain: number; reverbSendGain: number; echoSendGain: number } {
    const revScale = override?.reverbWetScale ?? 1;
    const echoScale = override?.echoWetScale ?? 1;
    const volScale = override?.volumeScale ?? 1;

    const globalRev = Math.max(0, Math.min(1, fx.reverbWet / 100));
    const globalEcho = Math.max(0, Math.min(1, fx.echoWet / 100));

    // When a note has reverbSend === 0 it stays 100% dry even if global reverbWet is 80%.
    // When a note has high reverbSend (e.g. 0.8), it feeds strongly into the convolver
    // proportional to global wet (or directly if global wet > 0).
    const reverbSendGain =
      note.reverbSend <= 0.001
        ? 0
        : Math.min(1.6, note.reverbSend * Math.max(globalRev, note.reverbSend >= 0.7 ? 0.65 : 0) * 1.45 * revScale * volScale);

    const echoSendGain =
      note.echoSend <= 0.001
        ? 0
        : Math.min(1.3, note.echoSend * Math.max(globalEcho, note.echoSend >= 0.7 ? 0.5 : 0) * 1.25 * echoScale * volScale);

    const dryGain = Math.max(0.22, (1 - Math.min(0.65, reverbSendGain * 0.45)) * volScale);
    return { dryGain, reverbSendGain, echoSendGain };
  }

  /**
   * Triggers a single synthesized note at exact Web Audio time `whenSec`.
   */
  public triggerNote(
    note: Pick<NoteEvent, 'pitch' | 'durSec' | 'velocity' | 'reverbSend' | 'echoSend' | 'trackIndex'>,
    instrument: InstrumentType,
    whenSec?: number,
    override?: TrackFXOverride
  ): void {
    const ctx = this.ensureContext();
    if (!this.dryBus || !this.reverbSendBus || !this.echoSendBus) return;

    const start = Math.max(ctx.currentTime, whenSec ?? ctx.currentTime);
    const freq = midiToFreq(note.pitch);
    const vel = Math.max(0.08, Math.min(1, note.velocity));
    const brightness = Math.max(
      5,
      Math.min(100, this.fx.noteBrightness + (override?.brightnessOffset ?? 0))
    );
    const dur = Math.max(0.08, Math.min(4.0, note.durSec));

    const voiceOut = ctx.createGain();
    voiceOut.gain.setValueAtTime(1, start);

    // Subtle pitch-based stereo panning (-0.35..+0.35)
    const panner = ctx.createStereoPanner();
    const panVal = Math.max(-0.45, Math.min(0.45, ((note.pitch - 66) / 30) * 0.35));
    panner.pan.setValueAtTime(panVal, start);
    voiceOut.connect(panner);

    const { dryGain, reverbSendGain, echoSendGain } = MarbleAudioEngine.computeNoteSendGains(
      note,
      this.fx,
      override
    );

    const dryTap = ctx.createGain();
    dryTap.gain.setValueAtTime(dryGain, start);
    panner.connect(dryTap);
    dryTap.connect(this.dryBus);

    if (reverbSendGain > 0.001) {
      const revTap = ctx.createGain();
      revTap.gain.setValueAtTime(reverbSendGain, start);
      panner.connect(revTap);
      revTap.connect(this.reverbSendBus);
    }

    if (echoSendGain > 0.001) {
      const echoTap = ctx.createGain();
      echoTap.gain.setValueAtTime(echoSendGain, start);
      panner.connect(echoTap);
      echoTap.connect(this.echoSendBus);
    }

    const cutoffScale = 0.35 + (brightness / 100) * 1.4;
    let releaseTail = dur + 0.4;

    if (instrument === 'music-box') {
      // Crystalline music-box tine: fundamental + metallic overtones + pluck transient
      const tail = Math.max(0.55, dur * 1.5);
      releaseTail = tail;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(freq, start);

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(freq * 2.0, start);

      const osc3 = ctx.createOscillator();
      osc3.type = 'sine';
      osc3.frequency.setValueAtTime(freq * 4.02, start);

      const g1 = ctx.createGain();
      const g2 = ctx.createGain();
      const g3 = ctx.createGain();

      g1.gain.setValueAtTime(0.0001, start);
      g1.gain.linearRampToValueAtTime(0.36 * vel, start + 0.003);
      g1.gain.exponentialRampToValueAtTime(0.0001, start + tail);

      g2.gain.setValueAtTime(0.0001, start);
      g2.gain.linearRampToValueAtTime(0.11 * vel * cutoffScale, start + 0.002);
      g2.gain.exponentialRampToValueAtTime(0.0001, start + tail * 0.45);

      g3.gain.setValueAtTime(0.0001, start);
      g3.gain.linearRampToValueAtTime(0.06 * vel * cutoffScale, start + 0.0015);
      g3.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);

      osc1.connect(g1).connect(voiceOut);
      osc2.connect(g2).connect(voiceOut);
      osc3.connect(g3).connect(voiceOut);

      osc1.start(start);
      osc2.start(start);
      osc3.start(start);
      osc1.stop(start + tail + 0.05);
      osc2.stop(start + tail + 0.05);
      osc3.stop(start + 0.2);
    } else if (instrument === 'piano') {
      const tail = Math.max(0.6, dur + 0.45);
      releaseTail = tail;

      const oscA = ctx.createOscillator();
      oscA.type = 'triangle';
      oscA.frequency.setValueAtTime(freq, start);

      const oscB = ctx.createOscillator();
      oscB.type = 'sawtooth';
      oscB.frequency.setValueAtTime(freq * 1.0018, start);

      const oscSub = ctx.createOscillator();
      oscSub.type = 'sine';
      oscSub.frequency.setValueAtTime(freq, start);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      const peakCutoff = Math.min(16000, freq * (3.5 + 5.5 * vel) * cutoffScale);
      filter.frequency.setValueAtTime(peakCutoff, start);
      filter.frequency.exponentialRampToValueAtTime(Math.max(220, freq * 1.6), start + tail * 0.85);
      filter.Q.value = 0.8;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(0.32 * vel, start + 0.006);
      env.gain.exponentialRampToValueAtTime(0.14 * vel, start + Math.min(dur, 0.25));
      env.gain.exponentialRampToValueAtTime(0.0001, start + tail);

      const sawMix = ctx.createGain();
      sawMix.gain.value = 0.35;

      oscA.connect(filter);
      oscB.connect(sawMix).connect(filter);
      oscSub.connect(filter);
      filter.connect(env).connect(voiceOut);

      oscA.start(start);
      oscB.start(start);
      oscSub.start(start);
      oscA.stop(start + tail + 0.05);
      oscB.stop(start + tail + 0.05);
      oscSub.stop(start + tail + 0.05);
    } else if (instrument === 'marimba') {
      const tail = Math.max(0.28, Math.min(0.85, dur * 1.1));
      releaseTail = tail;

      const oscFund = ctx.createOscillator();
      oscFund.type = 'sine';
      oscFund.frequency.setValueAtTime(freq, start);

      const osc4 = ctx.createOscillator();
      osc4.type = 'sine';
      osc4.frequency.setValueAtTime(freq * 4, start);

      const gFund = ctx.createGain();
      gFund.gain.setValueAtTime(0.0001, start);
      gFund.gain.linearRampToValueAtTime(0.45 * vel, start + 0.004);
      gFund.gain.exponentialRampToValueAtTime(0.0001, start + tail);

      const g4 = ctx.createGain();
      g4.gain.setValueAtTime(0.0001, start);
      g4.gain.linearRampToValueAtTime(0.14 * vel * cutoffScale, start + 0.002);
      g4.gain.exponentialRampToValueAtTime(0.0001, start + 0.045);

      oscFund.connect(gFund).connect(voiceOut);
      osc4.connect(g4).connect(voiceOut);

      oscFund.start(start);
      osc4.start(start);
      oscFund.stop(start + tail + 0.05);
      osc4.stop(start + 0.07);
    } else if (instrument === 'synth-pluck') {
      const tail = Math.max(0.26, dur * 1.15);
      releaseTail = tail;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.setValueAtTime(freq, start);

      const osc2 = ctx.createOscillator();
      osc2.type = 'square';
      osc2.frequency.setValueAtTime(freq * 0.5, start);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 3.2;
      filter.frequency.setValueAtTime(Math.min(14000, freq * 8 * cutoffScale), start);
      filter.frequency.exponentialRampToValueAtTime(Math.max(180, freq * 1.25), start + 0.16);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(0.26 * vel, start + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, start + tail);

      const subGain = ctx.createGain();
      subGain.gain.value = 0.25;

      osc1.connect(filter);
      osc2.connect(subGain).connect(filter);
      filter.connect(env).connect(voiceOut);

      osc1.start(start);
      osc2.start(start);
      osc1.stop(start + tail + 0.05);
      osc2.stop(start + tail + 0.05);
    } else {
      // glass-bell
      const tail = Math.max(0.9, dur * 1.8);
      releaseTail = tail;

      const ratios = [1.0, 2.0, 3.01, 4.16];
      const amps = [0.32, 0.14, 0.07 * cutoffScale, 0.04 * cutoffScale];
      const decays = [tail, tail * 0.65, tail * 0.35, tail * 0.2];

      ratios.forEach((r, idx) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq * r, start);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(amps[idx] * vel, start + 0.003);
        g.gain.exponentialRampToValueAtTime(0.0001, start + decays[idx]);
        osc.connect(g).connect(voiceOut);
        osc.start(start);
        osc.stop(start + decays[idx] + 0.05);
      });
    }

    // Schedule clean node disconnection after tail
    window.setTimeout(() => {
      try {
        voiceOut.disconnect();
        panner.disconnect();
      } catch {
        // ignore already-disconnected nodes
      }
    }, Math.ceil((Math.max(0, start - ctx.currentTime) + releaseTail + 0.25) * 1000));
  }

  public startPlayback(
    timeline: PlaybackTimelineNote[],
    offsetSec: number,
    options: {
      includeUploadedAudio: boolean;
      synthMixWithAudio: boolean;
      trimStartSec: number;
      trackOverrides: Record<number, TrackFXOverride>;
    }
  ): void {
    const ctx = this.ensureContext();
    this.stopPlayback();

    this.timeline = [...timeline].sort((a, b) => a.startSec - b.startSec);
    this.trackOverrides = options.trackOverrides;
    this.scheduledIndices.clear();
    this.isPlaying = true;
    this.playOffsetSec = Math.max(0, offsetSec);
    this.playStartCtxTime = ctx.currentTime - this.playOffsetSec;

    const shouldPlaySynth = !this.uploadedBuffer || !options.includeUploadedAudio || options.synthMixWithAudio;

    // Start uploaded soundtrack if present & enabled
    if (this.uploadedBuffer && options.includeUploadedAudio && this.trackGainNode) {
      const src = ctx.createBufferSource();
      src.buffer = this.uploadedBuffer;
      src.connect(this.trackGainNode);
      const audioStart = Math.max(0, options.trimStartSec + this.playOffsetSec);
      if (audioStart < this.uploadedBuffer.duration) {
        src.start(ctx.currentTime, audioStart);
        this.activeTrackSource = src;
      }
      this.trackGainNode.gain.setValueAtTime(options.synthMixWithAudio ? 0.72 : 1.0, ctx.currentTime);
    }

    // Lookahead scheduler (25ms interval, 140ms lookahead)
    const scheduleChunk = () => {
      if (!this.isPlaying || !this.ctx) return;
      const nowSongSec = this.ctx.currentTime - this.playStartCtxTime;
      const lookaheadEnd = nowSongSec + 0.14;

      if (shouldPlaySynth) {
        for (let i = 0; i < this.timeline.length; i++) {
          if (this.scheduledIndices.has(i)) continue;
          const note = this.timeline[i];
          if (note.startSec < this.playOffsetSec - 0.02) {
            this.scheduledIndices.add(i);
            continue;
          }
          if (note.startSec > lookaheadEnd) break;
          this.scheduledIndices.add(i);
          const whenCtx = this.playStartCtxTime + note.startSec;
          const ov = this.trackOverrides[note.trackIndex ?? 0];
          const inst = ov?.instrument ?? note.instrument;
          this.triggerNote(note, inst, whenCtx, ov);
        }
      }
    };

    scheduleChunk();
    this.schedulerTimer = window.setInterval(scheduleChunk, 25);
  }

  public stopPlayback(): void {
    this.isPlaying = false;
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.activeTrackSource) {
      try {
        this.activeTrackSource.stop();
        this.activeTrackSource.disconnect();
      } catch {
        // already stopped
      }
      this.activeTrackSource = null;
    }
  }

  public getCurrentSongTimeSec(): number {
    if (!this.isPlaying || !this.ctx) return this.playOffsetSec;
    return Math.max(0, this.ctx.currentTime - this.playStartCtxTime);
  }

  public getPeakLevel(): number {
    if (!this.analyser) return 0;
    const data = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteTimeDomainData(data);
    let maxDev = 0;
    for (let i = 0; i < data.length; i++) {
      const dev = Math.abs(data[i] - 128) / 128;
      if (dev > maxDev) maxDev = dev;
    }
    return maxDev;
  }

  public dispose(): void {
    this.stopPlayback();
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}
