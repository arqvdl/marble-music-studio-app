// ============================================================================
// Section 3 — Built-in Audio FX Chain Presets & Defaults
// ============================================================================

import { AudioFXSettings, DelaySync, FXPreset, InstrumentType } from '../types/studio';

export const DEFAULT_AUDIO_FX: AudioFXSettings = {
  reverbWet: 32,
  reverbDecay: 2.1,
  reverbPreDelay: 18,
  reverbRoomSize: 55,
  reverbDamping: 42,
  echoSync: '1/8',
  echoTimeMs: 250,
  echoFeedback: 26,
  echoWet: 18,
  echoPingPong: true,
  stereoWidth: 115,
  lowpassHz: 16500,
  highpassHz: 45,
  eqLowDb: 1,
  eqMidDb: 0,
  eqHighDb: 1.5,
  compressorEnabled: true,
  masterVolume: 82,
  noteBrightness: 68,
};

export const BUILTIN_FX_PRESETS: FXPreset[] = [
  {
    id: 'dry-studio',
    name: 'Dry Studio',
    settings: {
      reverbWet: 6,
      reverbDecay: 0.45,
      reverbPreDelay: 4,
      reverbRoomSize: 18,
      reverbDamping: 65,
      echoSync: '1/8',
      echoTimeMs: 250,
      echoFeedback: 8,
      echoWet: 0,
      echoPingPong: false,
      stereoWidth: 100,
      lowpassHz: 18500,
      highpassHz: 40,
      eqLowDb: 0,
      eqMidDb: 0.5,
      eqHighDb: 1,
      compressorEnabled: true,
      masterVolume: 85,
      noteBrightness: 74,
    },
  },
  {
    id: 'small-room',
    name: 'Small Room',
    settings: {
      reverbWet: 28,
      reverbDecay: 1.2,
      reverbPreDelay: 14,
      reverbRoomSize: 38,
      reverbDamping: 52,
      echoSync: '1/16',
      echoTimeMs: 125,
      echoFeedback: 16,
      echoWet: 12,
      echoPingPong: false,
      stereoWidth: 110,
      lowpassHz: 16000,
      highpassHz: 50,
      eqLowDb: 1,
      eqMidDb: 0,
      eqHighDb: 1,
      compressorEnabled: true,
      masterVolume: 84,
      noteBrightness: 68,
    },
  },
  {
    id: 'cathedral',
    name: 'Cathedral',
    settings: {
      reverbWet: 68,
      reverbDecay: 6.2,
      reverbPreDelay: 48,
      reverbRoomSize: 94,
      reverbDamping: 26,
      echoSync: '1/4',
      echoTimeMs: 500,
      echoFeedback: 34,
      echoWet: 26,
      echoPingPong: true,
      stereoWidth: 155,
      lowpassHz: 14500,
      highpassHz: 60,
      eqLowDb: 1.5,
      eqMidDb: -1,
      eqHighDb: 2.5,
      compressorEnabled: true,
      masterVolume: 80,
      noteBrightness: 76,
    },
  },
  {
    id: 'underwater',
    name: 'Underwater',
    settings: {
      reverbWet: 76,
      reverbDecay: 5.8,
      reverbPreDelay: 35,
      reverbRoomSize: 88,
      reverbDamping: 84,
      echoSync: '1/8d',
      echoTimeMs: 375,
      echoFeedback: 48,
      echoWet: 38,
      echoPingPong: true,
      stereoWidth: 140,
      lowpassHz: 1150,
      highpassHz: 75,
      eqLowDb: 4,
      eqMidDb: 1,
      eqHighDb: -7,
      compressorEnabled: true,
      masterVolume: 84,
      noteBrightness: 24,
    },
  },
  {
    id: 'lofi',
    name: 'Lo-Fi',
    settings: {
      reverbWet: 36,
      reverbDecay: 1.8,
      reverbPreDelay: 22,
      reverbRoomSize: 48,
      reverbDamping: 78,
      echoSync: '1/8d',
      echoTimeMs: 375,
      echoFeedback: 30,
      echoWet: 24,
      echoPingPong: false,
      stereoWidth: 72,
      lowpassHz: 3200,
      highpassHz: 210,
      eqLowDb: 2.5,
      eqMidDb: 2,
      eqHighDb: -5,
      compressorEnabled: true,
      masterVolume: 84,
      noteBrightness: 38,
    },
  },
  {
    id: 'arena',
    name: 'Arena',
    settings: {
      reverbWet: 58,
      reverbDecay: 4.4,
      reverbPreDelay: 65,
      reverbRoomSize: 92,
      reverbDamping: 34,
      echoSync: '1/4',
      echoTimeMs: 500,
      echoFeedback: 42,
      echoWet: 34,
      echoPingPong: true,
      stereoWidth: 165,
      lowpassHz: 15000,
      highpassHz: 55,
      eqLowDb: 3,
      eqMidDb: -1.5,
      eqHighDb: 2,
      compressorEnabled: true,
      masterVolume: 82,
      noteBrightness: 78,
    },
  },
];

export const INSTRUMENT_OPTIONS: Array<{
  id: InstrumentType;
  label: string;
  character: string;
}> = [
  { id: 'music-box', label: 'Music Box', character: 'Crystalline metallic tines' },
  { id: 'piano', label: 'Studio Piano', character: 'Warm felt hammer & body' },
  { id: 'marimba', label: 'Wood Marimba', character: 'Hollow rosewood resonant hit' },
  { id: 'synth-pluck', label: 'Synth Pluck', character: 'Punchy resonant filter snap' },
  { id: 'glass-bell', label: 'Glass Bell', character: 'Shimmering harmonic crystal' },
];

export function resolveDelaySeconds(sync: DelaySync, freeMs: number, bpm: number): number {
  const beatSec = 60 / Math.max(30, bpm);
  let sec = freeMs / 1000;
  switch (sync) {
    case '1/4':
      sec = beatSec;
      break;
    case '1/8':
      sec = beatSec / 2;
      break;
    case '1/8d':
      sec = beatSec * 0.75;
      break;
    case '1/16':
      sec = beatSec / 4;
      break;
    case 'free':
    default:
      sec = freeMs / 1000;
      break;
  }
  return Math.max(0.015, Math.min(2.0, sec));
}
