export enum GameMode {
  Title = 'title',
  Playing = 'playing',
  Paused = 'paused',
  Showroom = 'showroom',
}

export enum WeatherType {
  Clear = 'clear',
  Dusk = 'dusk',
  Rain = 'rain',
  Storm = 'storm',
}

export enum CameraMode {
  Chase = 'chase',
  Low = 'low',
  Hood = 'hood',
}

export type UpgradeKey = 'engine' | 'tires' | 'brakes' | 'aero' | 'nitro';

export interface UpgradeLevels {
  engine: number; // 1..5
  tires: number; // 1..5
  brakes: number; // 1..5
  aero: number; // 1..5
  nitro: number; // 1..5
}

export interface CarSpec {
  id: string;
  name: string;
  category: string;
  price: number;
  bodyStyle: 'coupe' | 'cabrio' | 'widebody' | 'muscle' | 'super' | 'hyper';
  defaultColor: string;
  // Base physical parameters (scaled up by upgrades)
  maxSpeedKmh: number;
  acceleration: number; // m/s^2 peak wheel force factor
  grip: number; // lateral tire grip multiplier
  braking: number; // deceleration m/s^2
  aeroDrag: number;
  handling: number; // steering response
  gears: number;
  massKg: number;
  // Visual proportions
  length: number;
  width: number;
  height: number;
  wheelRadius: number;
  spoilerStyle: 'none' | 'lip' | 'wing' | 'gt' | 'active';
  exhaustCount: 2 | 4;
  glbUrl?: string;
  glbSourceLabel?: string;
}

export interface PaintSwatch {
  id: string;
  name: string;
  hex: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
}

export interface RimStyle {
  id: string;
  name: string;
  color: string;
  metalness: number;
  roughness: number;
}

export interface SaveData {
  credits: number;
  bestDistanceKm: number;
  topSpeedKmh: number;
  totalNearMisses: number;
  coinsCollected: number;
  ownedCarIds: string[];
  selectedCarId: string;
  upgradesByCar: Record<string, UpgradeLevels>;
  paintByCar: Record<string, string>;
  rimByCar: Record<string, string>;
  autoWeather: boolean;
  weather: WeatherType;
  muted: boolean;
  customGlbUrl?: string;
}

export interface HudSnapshot {
  mode: GameMode;
  speedKmh: number;
  gear: number; // -1 = R, 0 = N, 1..N
  rpmNorm: number; // 0..1
  nitro: number; // 0..1
  nitroActive: boolean;
  drifting: boolean;
  distanceKm: number;
  sessionCredits: number;
  totalCredits: number;
  coinsCollected: number;
  nearMissCount: number;
  comboMultiplier: number;
  comboTimerNorm: number; // 0..1
  wrongWay: boolean;
  oncomingBonus: boolean;
  weather: WeatherType;
  autoWeather: boolean;
  wetness: number; // 0..1
  gripPct: number; // 0..100
  cameraMode: CameraMode;
  muted: boolean;
  topSpeedKmh: number;
  bestDistanceKm: number;
  toastText: string;
  toastKind: 'info' | 'bonus' | 'impact';
  modelStatus: 'ready' | 'loading' | 'loaded-glb' | 'fallback';
  fps?: number;
  isWebGlLost: boolean;
}

export const CAR_CATALOG: CarSpec[] = [
  {
    id: 'solara_gt',
    name: 'Solara GT',
    category: 'Sport Coupe',
    price: 0,
    bodyStyle: 'coupe',
    defaultColor: '#e0533c',
    maxSpeedKmh: 228,
    acceleration: 14.5,
    grip: 1.0,
    braking: 22,
    aeroDrag: 0.0044,
    handling: 1.0,
    gears: 6,
    massKg: 1420,
    length: 4.55,
    width: 1.94,
    height: 1.28,
    wheelRadius: 0.35,
    spoilerStyle: 'lip',
    exhaustCount: 2,
  },
  {
    id: 'biscayne_cabrio',
    name: 'Biscayne Cabrio',
    category: 'Coastal Cruiser',
    price: 4500,
    bodyStyle: 'cabrio',
    defaultColor: '#16969e',
    maxSpeedKmh: 248,
    acceleration: 16.4,
    grip: 1.08,
    braking: 24,
    aeroDrag: 0.0042,
    handling: 1.08,
    gears: 6,
    massKg: 1380,
    length: 4.6,
    width: 1.96,
    height: 1.18,
    wheelRadius: 0.35,
    spoilerStyle: 'none',
    exhaustCount: 2,
  },
  {
    id: 'venetian_rs',
    name: 'Venetian RS',
    category: 'Street Turbo',
    price: 11000,
    bodyStyle: 'widebody',
    defaultColor: '#f1f3f5',
    maxSpeedKmh: 274,
    acceleration: 19.2,
    grip: 1.2,
    braking: 27,
    aeroDrag: 0.0039,
    handling: 1.18,
    gears: 7,
    massKg: 1340,
    length: 4.62,
    width: 2.08,
    height: 1.23,
    wheelRadius: 0.36,
    spoilerStyle: 'wing',
    exhaustCount: 4,
  },
  {
    id: 'coral_v8',
    name: 'Coral V8',
    category: 'Muscle Fastback',
    price: 19500,
    bodyStyle: 'muscle',
    defaultColor: '#d99a1e',
    maxSpeedKmh: 292,
    acceleration: 21.8,
    grip: 1.12,
    braking: 28,
    aeroDrag: 0.0038,
    handling: 1.12,
    gears: 7,
    massKg: 1520,
    length: 4.78,
    width: 2.06,
    height: 1.29,
    wheelRadius: 0.37,
    spoilerStyle: 'lip',
    exhaustCount: 4,
  },
  {
    id: 'key_largo_evo',
    name: 'Key Largo Evo',
    category: 'Track Supercar',
    price: 32000,
    bodyStyle: 'super',
    defaultColor: '#1f64d6',
    maxSpeedKmh: 318,
    acceleration: 24.8,
    grip: 1.32,
    braking: 32,
    aeroDrag: 0.0035,
    handling: 1.28,
    gears: 7,
    massKg: 1290,
    length: 4.66,
    width: 2.12,
    height: 1.14,
    wheelRadius: 0.36,
    spoilerStyle: 'gt',
    exhaustCount: 4,
    glbUrl: 'https://cdn.jsdelivr.net/npm/three@0.174.0/examples/models/gltf/ferrari.glb',
    glbSourceLabel: 'Three.js GT GLB',
  },
  {
    id: 'oceanus_apex',
    name: 'Ferrari 458 Italia',
    category: 'Real 3D Hypercar',
    price: 42000,
    bodyStyle: 'hyper',
    defaultColor: '#d91f26',
    maxSpeedKmh: 348,
    acceleration: 28.5,
    grip: 1.44,
    braking: 36,
    aeroDrag: 0.0032,
    handling: 1.38,
    gears: 7,
    massKg: 1210,
    length: 4.74,
    width: 2.16,
    height: 1.11,
    wheelRadius: 0.37,
    spoilerStyle: 'active',
    exhaustCount: 4,
    glbUrl: 'https://raw.githubusercontent.com/mrdoob/three.js/master/examples/models/gltf/ferrari.glb',
    glbSourceLabel: 'Official Three.js GLB',
  },
];

export const PAINT_SWATCHES: PaintSwatch[] = [
  { id: 'coral', name: 'Coral Sunset', hex: '#e0533c', metalness: 0.62, roughness: 0.24, clearcoat: 1.0 },
  { id: 'teal', name: 'Biscayne Teal', hex: '#16969e', metalness: 0.68, roughness: 0.22, clearcoat: 1.0 },
  { id: 'pearl', name: 'Pearl White', hex: '#f1f3f5', metalness: 0.28, roughness: 0.2, clearcoat: 1.0 },
  { id: 'amber', name: 'Solar Amber', hex: '#d99a1e', metalness: 0.72, roughness: 0.24, clearcoat: 1.0 },
  { id: 'cobalt', name: 'Bay Cobalt', hex: '#1f64d6', metalness: 0.75, roughness: 0.21, clearcoat: 1.0 },
  { id: 'flamingo', name: 'Art Deco Rose', hex: '#d84a7c', metalness: 0.58, roughness: 0.24, clearcoat: 1.0 },
  { id: 'emerald', name: 'Key Lime', hex: '#288f5c', metalness: 0.7, roughness: 0.23, clearcoat: 1.0 },
  { id: 'obsidian', name: 'Midnight Carbon', hex: '#141a26', metalness: 0.78, roughness: 0.19, clearcoat: 1.0 },
  { id: 'titanium', name: 'Silver Satin', hex: '#9ea8b8', metalness: 0.88, roughness: 0.34, clearcoat: 0.6 },
];

export const RIM_STYLES: RimStyle[] = [
  { id: 'alloy', name: 'Brushed Alloy', color: '#cfd6e0', metalness: 0.92, roughness: 0.22 },
  { id: 'graphite', name: 'Satin Graphite', color: '#2e3440', metalness: 0.82, roughness: 0.34 },
  { id: 'bronze', name: 'Forged Bronze', color: '#9c7849', metalness: 0.9, roughness: 0.26 },
  { id: 'gold', name: 'Champagne Gold', color: '#d4b464', metalness: 0.94, roughness: 0.2 },
];

export const UPGRADE_META: {
  key: UpgradeKey;
  label: string;
  description: string;
  baseCost: number;
}[] = [
  { key: 'engine', label: 'Engine', description: 'Top speed and acceleration', baseCost: 650 },
  { key: 'tires', label: 'Tires', description: 'Cornering and wet-road grip', baseCost: 550 },
  { key: 'brakes', label: 'Brakes', description: 'Stopping power and stability', baseCost: 500 },
  { key: 'aero', label: 'Aero', description: 'Downforce and steering response', baseCost: 600 },
  { key: 'nitro', label: 'Nitro', description: 'Boost thrust and recharge rate', baseCost: 700 },
];

export const MAX_UPGRADE_LEVEL = 5;

export function getUpgradeCost(key: UpgradeKey, currentLevel: number): number {
  const meta = UPGRADE_META.find((m) => m.key === key);
  const base = meta ? meta.baseCost : 600;
  return Math.round(base * Math.pow(1.65, currentLevel - 1) / 50) * 50;
}

export function defaultUpgrades(): UpgradeLevels {
  return { engine: 1, tires: 1, brakes: 1, aero: 1, nitro: 1 };
}

export function getEffectiveCarStats(spec: CarSpec, upgrades: UpgradeLevels) {
  const e = upgrades.engine - 1;
  const t = upgrades.tires - 1;
  const b = upgrades.brakes - 1;
  const a = upgrades.aero - 1;
  const n = upgrades.nitro - 1;
  return {
    maxSpeedMs: (spec.maxSpeedKmh * (1 + e * 0.068)) / 3.6,
    maxSpeedKmh: Math.round(spec.maxSpeedKmh * (1 + e * 0.068)),
    acceleration: spec.acceleration * (1 + e * 0.09),
    grip: spec.grip * (1 + t * 0.085),
    wetGripBonus: t * 0.045,
    braking: spec.braking * (1 + b * 0.11),
    handling: spec.handling * (1 + a * 0.075),
    aeroDrag: spec.aeroDrag * (1 - a * 0.045),
    nitroThrust: 13.5 * (1 + n * 0.12),
    nitroDrain: Math.max(0.18, 0.34 - n * 0.032),
    nitroRegen: 0.055 * (1 + n * 0.18),
    rating: Math.round(
      Math.min(
        99,
        42 +
          (spec.maxSpeedKmh - 210) * 0.25 +
          (e + t + b + a + n) * 1.35
      )
    ),
  };
}

export function getCarSpec(id: string): CarSpec {
  return CAR_CATALOG.find((c) => c.id === id) ?? CAR_CATALOG[0];
}

export function getPaintSwatch(id: string): PaintSwatch {
  return PAINT_SWATCHES.find((p) => p.id === id) ?? PAINT_SWATCHES[0];
}

export function getRimStyle(id: string): RimStyle {
  return RIM_STYLES.find((r) => r.id === id) ?? RIM_STYLES[0];
}

const SAVE_KEY = 'biscayne_drive_save_v1';

export function createInitialSave(): SaveData {
  const upgradesByCar: Record<string, UpgradeLevels> = {};
  const paintByCar: Record<string, string> = {};
  const rimByCar: Record<string, string> = {};
  for (const car of CAR_CATALOG) {
    upgradesByCar[car.id] = defaultUpgrades();
    paintByCar[car.id] =
      PAINT_SWATCHES.find((p) => p.hex.toLowerCase() === car.defaultColor.toLowerCase())?.id ??
      'coral';
    rimByCar[car.id] = car.id === 'oceanus_apex' ? 'gold' : 'alloy';
  }
  return {
    credits: 3500,
    bestDistanceKm: 0,
    topSpeedKmh: 0,
    totalNearMisses: 0,
    coinsCollected: 0,
    ownedCarIds: ['solara_gt'],
    selectedCarId: 'solara_gt',
    upgradesByCar,
    paintByCar,
    rimByCar,
    autoWeather: true,
    weather: WeatherType.Clear,
    muted: false,
    customGlbUrl: '',
  };
}

export function loadSaveData(): SaveData {
  const fallback = createInitialSave();
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const upgradesByCar = { ...fallback.upgradesByCar, ...(parsed.upgradesByCar ?? {}) };
    const paintByCar = { ...fallback.paintByCar, ...(parsed.paintByCar ?? {}) };
    const rimByCar = { ...fallback.rimByCar, ...(parsed.rimByCar ?? {}) };
    const ownedCarIds =
      Array.isArray(parsed.ownedCarIds) && parsed.ownedCarIds.length > 0
        ? Array.from(new Set(['solara_gt', ...parsed.ownedCarIds]))
        : fallback.ownedCarIds;
    const selectedCarId =
      typeof parsed.selectedCarId === 'string' && ownedCarIds.includes(parsed.selectedCarId)
        ? parsed.selectedCarId
        : 'solara_gt';
    return {
      credits: typeof parsed.credits === 'number' && Number.isFinite(parsed.credits) ? Math.max(0, Math.round(parsed.credits)) : fallback.credits,
      bestDistanceKm: typeof parsed.bestDistanceKm === 'number' ? Math.max(0, parsed.bestDistanceKm) : 0,
      topSpeedKmh: typeof parsed.topSpeedKmh === 'number' ? Math.max(0, Math.round(parsed.topSpeedKmh)) : 0,
      totalNearMisses: typeof parsed.totalNearMisses === 'number' ? Math.max(0, Math.round(parsed.totalNearMisses)) : 0,
      coinsCollected: typeof parsed.coinsCollected === 'number' ? Math.max(0, Math.round(parsed.coinsCollected)) : 0,
      ownedCarIds,
      selectedCarId,
      upgradesByCar,
      paintByCar,
      rimByCar,
      autoWeather: typeof parsed.autoWeather === 'boolean' ? parsed.autoWeather : true,
      weather: Object.values(WeatherType).includes(parsed.weather as WeatherType)
        ? (parsed.weather as WeatherType)
        : WeatherType.Clear,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : false,
      customGlbUrl: typeof parsed.customGlbUrl === 'string' ? parsed.customGlbUrl : '',
    };
  } catch {
    return fallback;
  }
}

export function persistSaveData(data: SaveData): void {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors gracefully.
  }
}

export function formatMoney(amount: number): string {
  return '$' + Math.round(amount).toLocaleString('en-US');
}
