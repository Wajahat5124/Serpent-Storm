export interface Vec2 {
  x: number;
  y: number;
}

export interface SnakeSkin {
  id: number;
  name: string;
  primary: string;
  secondary: string;
  glow: string;
  accent: string;
  pattern: 'solid' | 'striped' | 'pulse' | 'gradient';
}

export type PowerOrbType = 'shield' | 'magnet' | 'split' | 'slow';

export type EvolutionStage = 'hatchling' | 'serpent' | 'wyvern' | 'dragon';

export interface PowerOrbData {
  id: number;
  x: number;
  y: number;
  type: PowerOrbType;
  radius: number;
}

export interface OrbData {
  id: number;
  x: number;
  y: number;
  value: number;
  color: string;
  radius: number;
  isLoot?: boolean;
}

export interface SnakeSnapshot {
  id: string;
  name: string;
  skinIndex: number;
  isBot: boolean;
  isDecoy?: boolean;
  isBoss?: boolean;
  alive: boolean;
  score: number;
  kills: number;
  angle: number;
  boosting: boolean;
  invulnerable: boolean;
  radius: number;
  evolution: EvolutionStage;
  hasShield: boolean;
  magnetRemainingSec: number;
  splitRemainingSec: number;
  slowRemainingSec: number;
  isSlowed: boolean;
  segments: Vec2[];
}

export interface LeaderboardItem {
  id: string;
  name: string;
  score: number;
  kills: number;
  skinIndex: number;
  isBot: boolean;
}

export interface KillFeedEntry {
  id: string;
  killerName: string;
  victimName: string;
  reason: 'snake' | 'border' | 'storm';
  timestamp: number;
}

export interface MinimapBlip {
  x: number;
  y: number;
  isSelf?: boolean;
  isLeader?: boolean;
  isLoot?: boolean;
  isBoss?: boolean;
  powerType?: PowerOrbType;
  color?: string;
}

export interface StormState {
  currentRadius: number;
  nextRadius: number;
  phase: number;
  shrinking: boolean;
  secondsUntilShrink: number;
  matchRemainingSeconds: number;
  announcement: string | null;
  announcementId: number;
  selfOutsideStorm: boolean;
}

export interface BossState {
  active: boolean;
  defeated: boolean;
  name: string;
  hp: number;
  maxHp: number;
  x: number;
  y: number;
  circleRadius: number;
  slayerName: string | null;
  announcement: string | null;
  announcementId: number;
  selfCircleProgressSec: number;
}

export interface MatchStats {
  finalLength: number;
  kills: number;
  bestRank: number;
  survivalSeconds: number;
  eliminatedBy: string;
  reason: 'snake' | 'border' | 'storm' | 'victory' | 'time_up';
  isVictory?: boolean;
  winReason?: 'last_standing' | 'longest';
  winnerName?: string;
  isBossSlayer?: boolean;
}

export interface RoomStatePayload {
  roomId: string;
  serverTime: number;
  selfId: string | null;
  snakes: SnakeSnapshot[];
  orbs: OrbData[];
  powerOrbs: PowerOrbData[];
  leaderboard: LeaderboardItem[];
  minimap: MinimapBlip[];
  killFeed: KillFeedEntry[];
  playerCount: number;
  totalSnakes: number;
  selfRank: number;
  selfBestRank: number;
  selfSurvivalSeconds: number;
  storm: StormState;
  boss: BossState;
}

export const ARENA_RADIUS = 2600;
export const BASE_SPEED = 185;
export const BOOST_SPEED = 340;
export const BASE_TURN_RATE = 4.6;
export const SEGMENT_SPACING = 7.5;
export const INITIAL_SCORE = 24;
export const MIN_BOOST_SCORE = 16;
export const BOOST_BURN_PER_SEC = 14;
export const SPAWN_GRACE_MS = 2200;
export const TARGET_BOT_COUNT = 15;
export const MIN_ARENA_SNAKES = 16;
export const AMBIENT_ORB_COUNT = 540;
export const MAX_TOTAL_ORBS = 1100;
export const PUBLIC_ROOM_ID = 'PUBLIC';

// Battle Royale Match & Storm Constants
export const MATCH_DURATION_SEC = 300; // 5 minutes max
export const STORM_CYCLE_SEC = 60; // Every 60s safe circle shrinks
export const STORM_WAIT_SEC = 45; // 45s countdown ("Storm shrinks in 0:45")
export const STORM_SHRINK_SEC = 15; // 15s active shrink ("Storm is shrinking!")
export const STORM_RADII = [2600, 2020, 1480, 980, 560, 240];
export const STORM_LENGTH_DRAIN_PER_SEC = 18;
export const STORM_MIN_SURVIVAL_SCORE = 8;
export const STORM_MAX_OUTSIDE_SEC = 7.5;

// Power Orbs Constants
export const POWER_ORB_TYPES: PowerOrbType[] = ['shield', 'magnet', 'split', 'slow'];
export const POWER_ORB_MAX_PER_TYPE = 2;
export const POWER_ORB_RESPAWN_MS = 20_000;
export const POWER_ORB_RADIUS = 16;
export const POWER_MAGNET_DURATION_MS = 10_000;
export const POWER_MAGNET_RADIUS = 310;
export const POWER_SPLIT_DURATION_MS = 8_000;
export const POWER_SLOW_DURATION_MS = 4_000;
export const POWER_SLOW_MULTIPLIER = 0.7;
export const SHIELD_LENGTH_PENALTY = 0.2;
export const SHIELD_BREAK_GRACE_MS = 1400;

export const POWER_ORB_COLORS: Record<PowerOrbType, { primary: string; glow: string; label: string }> = {
  shield: { primary: '#38BDF8', glow: 'rgba(56, 189, 248, 0.55)', label: 'Shield' },
  magnet: { primary: '#C084FC', glow: 'rgba(192, 132, 252, 0.55)', label: 'Magnet' },
  split: { primary: '#4ADE80', glow: 'rgba(74, 222, 128, 0.55)', label: 'Split' },
  slow: { primary: '#FACC15', glow: 'rgba(250, 204, 21, 0.55)', label: 'Slow' },
};

// Boss Event (Storm Wyrm) Constants
export const BOSS_ID = 'boss_storm_wyrm';
export const BOSS_NAME = 'STORM WYRM';
export const BOSS_SPAWN_AT_SEC = 120; // 2:00 into every match
export const BOSS_MAX_HP = 1000;
export const BOSS_BASE_RADIUS = 44; // ~3x thicker than standard snakes
export const BOSS_SEGMENTS = 95;
export const BOSS_CIRCLE_RADIUS = 460;
export const BOSS_SURVIVE_TICK_SEC = 10;
export const BOSS_DAMAGE_SNAKE_DEATH = 180;
export const BOSS_DAMAGE_SURVIVE_10S = 220;
export const BOSS_DAMAGE_CRASH = 280;
export const BOSS_LOOT_FOOD_ORBS = 100;
export const BOSS_LOOT_POWER_ORBS = 2;

export const SNAKE_SKINS: SnakeSkin[] = [
  {
    id: 0,
    name: 'Cyber Cyan',
    primary: '#00F5FF',
    secondary: '#0088FF',
    glow: 'rgba(0, 245, 255, 0.55)',
    accent: '#B8FFFF',
    pattern: 'gradient',
  },
  {
    id: 1,
    name: 'Venom Lime',
    primary: '#39FF14',
    secondary: '#00C853',
    glow: 'rgba(57, 255, 20, 0.52)',
    accent: '#D2FFBA',
    pattern: 'pulse',
  },
  {
    id: 2,
    name: 'Plasma Rose',
    primary: '#FF2A85',
    secondary: '#C81D77',
    glow: 'rgba(255, 42, 133, 0.55)',
    accent: '#FFB3D1',
    pattern: 'gradient',
  },
  {
    id: 3,
    name: 'Solar Amber',
    primary: '#FFB800',
    secondary: '#FF5500',
    glow: 'rgba(255, 184, 0, 0.55)',
    accent: '#FFF0B3',
    pattern: 'striped',
  },
  {
    id: 4,
    name: 'Electric Violet',
    primary: '#C06CFF',
    secondary: '#6C3CE9',
    glow: 'rgba(192, 108, 255, 0.55)',
    accent: '#EBD1FF',
    pattern: 'pulse',
  },
  {
    id: 5,
    name: 'Crimson Flare',
    primary: '#FF3B30',
    secondary: '#B71C1C',
    glow: 'rgba(255, 59, 48, 0.55)',
    accent: '#FFC2BD',
    pattern: 'striped',
  },
  {
    id: 6,
    name: 'Glacier Mint',
    primary: '#2AF598',
    secondary: '#009EFD',
    glow: 'rgba(42, 245, 152, 0.55)',
    accent: '#C9FFE6',
    pattern: 'gradient',
  },
  {
    id: 7,
    name: 'Prism Gold',
    primary: '#FFE600',
    secondary: '#00E5FF',
    glow: 'rgba(255, 230, 0, 0.52)',
    accent: '#FFF9C4',
    pattern: 'striped',
  },
];

export const ORB_COLORS = [
  '#00F5FF',
  '#39FF14',
  '#FF2A85',
  '#FFB800',
  '#C06CFF',
  '#FF5E57',
  '#2AF598',
  '#FFE600',
  '#54A0FF',
];

export const BOT_NAMES = [
  'ViperX',
  'NeonFang',
  'SlyCoil',
  'VoltStrike',
  'NovaTail',
  'ApexCobra',
  'ByteMamba',
  'Krait99',
  'LumenBoa',
  'PulseAdder',
  'HyperAsp',
  'ZedScale',
  'OnyxSide',
  'PrismHydra',
  'FrostFang',
  'RiftSerpent',
  'EchoViper',
  'TurboBoa',
  'DriftCobra',
  'SolarKrait',
  'FluxMamba',
  'GhostTail',
  'IonPython',
  'RazorCoil',
  'ArcViper',
  'VortexAsp',
  'BlitzBoa',
  'CipherFang',
  'AstraCoil',
  'SigmaMamba',
];

export function sanitizePlayerName(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9 _\-]/g, '').trim().slice(0, 20);
  return cleaned.length > 0 ? cleaned : 'NeonPlayer';
}

export function sanitizeRoomCode(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '').toUpperCase().slice(0, 16);
  return cleaned;
}

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function getEvolutionStage(score: number): EvolutionStage {
  if (score >= 500) return 'dragon';
  if (score >= 250) return 'wyvern';
  if (score >= 100) return 'serpent';
  return 'hatchling';
}

export function getEvolutionRank(stage: EvolutionStage): number {
  switch (stage) {
    case 'dragon':
      return 3;
    case 'wyvern':
      return 2;
    case 'serpent':
      return 1;
    default:
      return 0;
  }
}

export function getEvolutionLabel(stage: EvolutionStage): string {
  switch (stage) {
    case 'dragon':
      return 'Dragon';
    case 'wyvern':
      return 'Wyvern';
    case 'serpent':
      return 'Serpent';
    default:
      return 'Hatchling';
  }
}

export function computeSnakeRadius(score: number): number {
  const base = 10.5 + Math.min(18, Math.pow(Math.max(10, score), 0.34) * 1.15);
  const stage = getEvolutionStage(score);
  const bonus = stage === 'dragon' ? 4.5 : stage === 'wyvern' ? 3.0 : stage === 'serpent' ? 2.0 : 0;
  return base + bonus;
}

export function computeSegmentCount(score: number): number {
  return Math.max(12, Math.min(260, Math.floor(8 + Math.pow(Math.max(10, score), 0.62) * 2.15)));
}

export function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
