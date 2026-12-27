// ============================================================================
// Section 5 — Look Presets ("Marvin", "Shark", + 3 Originals) & Seeded Randomizer
// ============================================================================

import { LookPresetId, LookSettings } from '../types/studio';

export interface LookPresetDefinition {
  id: Exclude<LookPresetId, 'custom'>;
  name: string;
  subtitle: string;
  settings: Omit<LookSettings, 'seed'>;
}

export const LOOK_PRESETS: LookPresetDefinition[] = [
  {
    id: 'marvin',
    name: 'Marvin',
    subtitle: 'Pale studio sky · yellow flash · glossy teal marble',
    settings: {
      presetId: 'marvin',
      bgTop: '#dce6f2',
      bgBottom: '#b8c9dc',
      blockColor: '#16181e',
      flashColor: '#ffd43b',
      flashIntensity: 2.3,
      flashDecayMs: 320,
      marbleColor: '#0d9488',
      marbleColor2: '#e11d48',
      marbleGlow: 0.45,
      marbleTrail: true,
      showFloor: true,
      floorColor: '#c5d3e3',
      railColor: '#7b8798',
    },
  },
  {
    id: 'shark',
    name: 'Shark',
    subtitle: 'Slate floor · electric neon flash · crimson marble',
    settings: {
      presetId: 'shark',
      bgTop: '#263244',
      bgBottom: '#151c27',
      blockColor: '#11141b',
      flashColor: '#22d3ee',
      flashIntensity: 2.8,
      flashDecayMs: 360,
      marbleColor: '#ef4444',
      marbleColor2: '#38bdf8',
      marbleGlow: 0.85,
      marbleTrail: true,
      showFloor: true,
      floorColor: '#2b3648',
      railColor: '#94a3b8',
    },
  },
  {
    id: 'obsidian-gold',
    name: 'Obsidian Gold',
    subtitle: 'Deep graphite · molten amber flash · liquid gold marble',
    settings: {
      presetId: 'obsidian-gold',
      bgTop: '#1c1d24',
      bgBottom: '#0d0e13',
      blockColor: '#14151a',
      flashColor: '#f59e0b',
      flashIntensity: 2.5,
      flashDecayMs: 380,
      marbleColor: '#fbbf24',
      marbleColor2: '#f43f5e',
      marbleGlow: 0.75,
      marbleTrail: true,
      showFloor: true,
      floorColor: '#181a22',
      railColor: '#a89f91',
    },
  },
  {
    id: 'nordic-mint',
    name: 'Nordic Mint',
    subtitle: 'Crisp porcelain · emerald mint flash · cobalt marble',
    settings: {
      presetId: 'nordic-mint',
      bgTop: '#e7f1ee',
      bgBottom: '#cdded8',
      blockColor: '#1a2026',
      flashColor: '#10b981',
      flashIntensity: 2.2,
      flashDecayMs: 300,
      marbleColor: '#2563eb',
      marbleColor2: '#f97316',
      marbleGlow: 0.4,
      marbleTrail: true,
      showFloor: true,
      floorColor: '#d7e5e0',
      railColor: '#64748b',
    },
  },
  {
    id: 'sunset-velvet',
    name: 'Sunset Velvet',
    subtitle: 'Warm dusk · coral glow flash · pearl rose marble',
    settings: {
      presetId: 'sunset-velvet',
      bgTop: '#312338',
      bgBottom: '#1c1424',
      blockColor: '#17131d',
      flashColor: '#fb7185',
      flashIntensity: 2.6,
      flashDecayMs: 390,
      marbleColor: '#f97316',
      marbleColor2: '#a78bfa',
      marbleGlow: 0.7,
      marbleTrail: true,
      showFloor: true,
      floorColor: '#251a2e',
      railColor: '#c4b5fd',
    },
  },
];

export const COMPARISON_FLASH_PALETTE = [
  '#facc15', // Song 1 — Vivid Gold
  '#22d3ee', // Song 2 — Electric Cyan
  '#fb7185', // Song 3 — Coral Rose
  '#4ade80', // Song 4 — Emerald
];

function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hslToHex(h: number, s: number, l: number): string {
  const sn = s / 100;
  const ln = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sn * Math.min(ln, 1 - ln);
  const f = (n: number) =>
    ln - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const toHex = (v: number) =>
    Math.round(v * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(f(0))}${toHex(f(8))}${toHex(f(4))}`;
}

export function randomizeLookWithSeed(seed: number): LookSettings {
  const rng = seededRandom(seed);
  const lightTheme = rng() > 0.45;
  const baseHue = Math.floor(rng() * 360);
  const flashHue = (baseHue + 140 + Math.floor(rng() * 80)) % 360;
  const marbleHue = (baseHue + 210 + Math.floor(rng() * 60)) % 360;

  return {
    presetId: 'custom',
    bgTop: lightTheme ? hslToHex(baseHue, 24, 88) : hslToHex(baseHue, 26, 17),
    bgBottom: lightTheme ? hslToHex(baseHue, 20, 76) : hslToHex(baseHue, 24, 9),
    blockColor: '#15171e',
    flashColor: hslToHex(flashHue, 92, 58),
    flashIntensity: Math.round((1.9 + rng() * 1.3) * 10) / 10,
    flashDecayMs: Math.round(220 + rng() * 280),
    marbleColor: hslToHex(marbleHue, 78, 48),
    marbleColor2: hslToHex((marbleHue + 165) % 360, 82, 54),
    marbleGlow: Math.round((0.35 + rng() * 0.85) * 100) / 100,
    marbleTrail: true,
    showFloor: true,
    floorColor: lightTheme ? hslToHex(baseHue, 18, 80) : hslToHex(baseHue, 22, 14),
    railColor: lightTheme ? '#6b7280' : '#94a3b8',
    seed,
  };
}
