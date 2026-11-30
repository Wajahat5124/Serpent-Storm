import {
  AMBIENT_ORB_COUNT,
  ARENA_RADIUS,
  BASE_SPEED,
  BASE_TURN_RATE,
  BOOST_BURN_PER_SEC,
  BOOST_SPEED,
  BOSS_BASE_RADIUS,
  BOSS_CIRCLE_RADIUS,
  BOSS_DAMAGE_CRASH,
  BOSS_DAMAGE_SNAKE_DEATH,
  BOSS_DAMAGE_SURVIVE_10S,
  BOSS_ID,
  BOSS_LOOT_FOOD_ORBS,
  BOSS_LOOT_POWER_ORBS,
  BOSS_MAX_HP,
  BOSS_NAME,
  BOSS_SEGMENTS,
  BOSS_SPAWN_AT_SEC,
  BOSS_SURVIVE_TICK_SEC,
  BOT_NAMES,
  INITIAL_SCORE,
  MATCH_DURATION_SEC,
  MAX_TOTAL_ORBS,
  MIN_ARENA_SNAKES,
  MIN_BOOST_SCORE,
  ORB_COLORS,
  POWER_MAGNET_DURATION_MS,
  POWER_MAGNET_RADIUS,
  POWER_ORB_MAX_PER_TYPE,
  POWER_ORB_RADIUS,
  POWER_ORB_RESPAWN_MS,
  POWER_ORB_TYPES,
  POWER_SLOW_DURATION_MS,
  POWER_SLOW_MULTIPLIER,
  POWER_SPLIT_DURATION_MS,
  SEGMENT_SPACING,
  SHIELD_BREAK_GRACE_MS,
  SHIELD_LENGTH_PENALTY,
  SNAKE_SKINS,
  SPAWN_GRACE_MS,
  STORM_CYCLE_SEC,
  STORM_LENGTH_DRAIN_PER_SEC,
  STORM_MAX_OUTSIDE_SEC,
  STORM_MIN_SURVIVAL_SCORE,
  STORM_RADII,
  STORM_SHRINK_SEC,
  STORM_WAIT_SEC,
  TARGET_BOT_COUNT,
  computeSegmentCount,
  computeSnakeRadius,
  getEvolutionRank,
  getEvolutionStage,
  normalizeAngle,
  sanitizePlayerName,
  type BossState,
  type EvolutionStage,
  type KillFeedEntry,
  type LeaderboardItem,
  type MatchStats,
  type MinimapBlip,
  type OrbData,
  type PowerOrbData,
  type PowerOrbType,
  type RoomStatePayload,
  type SnakeSnapshot,
  type StormState,
  type Vec2,
} from './constants.ts';

type BotPersonality = 'forager' | 'hunter' | 'cautious' | 'opportunist';

interface InternalSnake {
  id: string;
  name: string;
  skinIndex: number;
  isBot: boolean;
  isDecoy: boolean;
  isBoss: boolean;
  isBossSlayer: boolean;
  decoyOwnerId: string | null;
  decoyExpiresAt: number;
  alive: boolean;
  score: number;
  kills: number;
  angle: number;
  targetAngle: number;
  boosting: boolean;
  spawnedAt: number;
  bestRank: number;
  radius: number;
  segments: Vec2[];
  boostDropTimer: number;
  stormExposureSec: number;
  // Power-up & Evolution fields
  hasShield: boolean;
  shieldGraceUntilMs: number;
  magnetUntilMs: number;
  splitUntilMs: number;
  slowUntilMs: number;
  highestEvolutionRank: number;
  // AI fields
  personality: BotPersonality;
  aiThinkTimer: number;
  aiWanderAngle: number;
  aiBoostUntil: number;
  // Bounding box cache for fast collision & culling
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface ArenaEvents {
  onPlayerDied?: (playerId: string, stats: MatchStats, deathPos: Vec2, color: string) => void;
  onPlayerVictory?: (playerId: string, stats: MatchStats) => void;
  onSnakeDied?: (snakeId: string, pos: Vec2, color: string, killerId: string | null) => void;
  onPlayerAte?: (playerId: string, x: number, y: number, color: string, isLoot: boolean) => void;
  onPlayerKill?: (killerId: string, victimName: string) => void;
  onPowerPickup?: (snakeId: string, powerType: PowerOrbType, pos: Vec2) => void;
  onShieldBreak?: (snakeId: string, pos: Vec2) => void;
  onSnakeEvolved?: (snakeId: string, stage: EvolutionStage, pos: Vec2, color: string) => void;
  onBossSpawned?: (pos: Vec2) => void;
  onBossDamaged?: (pos: Vec2, hp: number, maxHp: number) => void;
  onBossDefeated?: (pos: Vec2, slayerId: string | null, slayerName: string | null) => void;
}

export class ArenaEngine {
  public readonly roomId: string;
  private snakes: Map<string, InternalSnake> = new Map();
  private orbs: Map<number, OrbData> = new Map();
  private powerOrbs: Map<number, PowerOrbData> = new Map();
  private nextOrbId: number = 1;
  private nextPowerOrbId: number = 1;
  private nextBotNum: number = 1;
  private nextDecoyNum: number = 1;
  private killFeed: KillFeedEntry[] = [];
  private pendingBotRespawns: number[] = [];
  private pendingPowerOrbRespawns: Array<{ type: PowerOrbType; respawnAt: number }> = [];
  private activeSlows: Array<{ ownerId: string; expiresAt: number }> = [];
  private nowMs: number = Date.now();
  private events: ArenaEvents;
  private leaderboardCache: LeaderboardItem[] = [];

  // Battle Royale match & storm state
  private matchActive: boolean = false;
  private matchElapsedSec: number = 0;
  private stormRadius: number = ARENA_RADIUS;
  private nextStormRadius: number = STORM_RADII[1];
  private stormPhase: number = 1;
  private stormShrinking: boolean = false;
  private secondsUntilShrink: number = STORM_WAIT_SEC;
  private announcement: string | null = null;
  private announcementUntilMs: number = 0;
  private announcementId: number = 0;
  private wasShrinking: boolean = false;

  // Storm Wyrm Boss Event state
  private bossSpawned: boolean = false;
  private bossDefeated: boolean = false;
  private bossHp: number = BOSS_MAX_HP;
  private bossMaxHp: number = BOSS_MAX_HP;
  private bossAnnouncement: string | null = null;
  private bossAnnouncementUntilMs: number = 0;
  private bossAnnouncementId: number = 0;
  private bossSlayerId: string | null = null;
  private bossSlayerName: string | null = null;
  private bossCircleTimers: Map<string, number> = new Map();
  private lastNearBossPlayerId: string | null = null;

  constructor(roomId: string, events: ArenaEvents = {}) {
    this.roomId = roomId;
    this.events = events;
    this.seedOrbs();
    this.seedPowerOrbs();
    this.seedBots(true);
  }

  public isMatchActive(): boolean {
    return this.matchActive;
  }

  public startFreshMatch(humans: Array<{ id: string; name: string; skinIndex: number }>): void {
    this.snakes.clear();
    this.orbs.clear();
    this.powerOrbs.clear();
    this.killFeed = [];
    this.pendingBotRespawns = [];
    this.pendingPowerOrbRespawns = [];
    this.activeSlows = [];
    this.leaderboardCache = [];

    this.matchActive = true;
    this.matchElapsedSec = 0;
    this.stormRadius = ARENA_RADIUS;
    this.nextStormRadius = STORM_RADII[1];
    this.stormPhase = 1;
    this.stormShrinking = false;
    this.secondsUntilShrink = STORM_WAIT_SEC;
    this.announcement = null;
    this.announcementUntilMs = 0;
    this.wasShrinking = false;

    this.bossSpawned = false;
    this.bossDefeated = false;
    this.bossHp = BOSS_MAX_HP;
    this.bossMaxHp = BOSS_MAX_HP;
    this.bossAnnouncement = null;
    this.bossAnnouncementUntilMs = 0;
    this.bossSlayerId = null;
    this.bossSlayerName = null;
    this.bossCircleTimers.clear();
    this.lastNearBossPlayerId = null;

    this.seedOrbs();
    this.seedPowerOrbs();

    // Everyone starts small in a fresh Battle Royale match
    for (let i = 0; i < TARGET_BOT_COUNT; i++) {
      this.spawnBot(false, INITIAL_SCORE);
    }
    for (const human of humans) {
      this.createSnake(human.id, human.name, human.skinIndex, false, INITIAL_SCORE);
    }

    this.updateLeaderboard();
  }

  private seedOrbs(): void {
    while (this.orbs.size < AMBIENT_ORB_COUNT) {
      this.spawnAmbientOrb();
    }
  }

  private seedPowerOrbs(): void {
    for (const type of POWER_ORB_TYPES) {
      for (let i = 0; i < POWER_ORB_MAX_PER_TYPE; i++) {
        this.spawnPowerOrb(type);
      }
    }
  }

  private countPowerOrbsOfType(type: PowerOrbType): number {
    let count = 0;
    for (const orb of this.powerOrbs.values()) {
      if (orb.type === type) count++;
    }
    return count;
  }

  private spawnPowerOrb(type: PowerOrbType, exactPos?: Vec2, bypassMax: boolean = false): void {
    if (!bypassMax && this.countPowerOrbsOfType(type) >= POWER_ORB_MAX_PER_TYPE) return;
    const pos = exactPos ?? this.randomArenaPosition(180);
    const id = this.nextPowerOrbId++;
    this.powerOrbs.set(id, {
      id,
      x: pos.x,
      y: pos.y,
      type,
      radius: POWER_ORB_RADIUS,
    });
  }

  private seedBots(varyInitialSize: boolean = true): void {
    for (let i = 0; i < TARGET_BOT_COUNT; i++) {
      this.spawnBot(varyInitialSize);
    }
  }

  private randomArenaPosition(margin: number = 220): Vec2 {
    const maxR = Math.max(160, (this.matchActive ? this.stormRadius : ARENA_RADIUS) - margin);
    const r = Math.sqrt(Math.random()) * maxR;
    const theta = Math.random() * Math.PI * 2;
    return {
      x: Math.cos(theta) * r,
      y: Math.sin(theta) * r,
    };
  }

  private findSafeSpawnPosition(): Vec2 {
    let bestPos = this.randomArenaPosition(360);
    let bestMinDist = -1;

    for (let attempt = 0; attempt < 18; attempt++) {
      const candidate = this.randomArenaPosition(360);
      let minDistSq = Infinity;

      for (const snake of this.snakes.values()) {
        if (!snake.alive) continue;
        // Sample every 3rd segment for quick clearance check
        for (let i = 0; i < snake.segments.length; i += 3) {
          const seg = snake.segments[i];
          const dx = seg.x - candidate.x;
          const dy = seg.y - candidate.y;
          const dSq = dx * dx + dy * dy;
          if (dSq < minDistSq) minDistSq = dSq;
        }
      }

      if (minDistSq > bestMinDist) {
        bestMinDist = minDistSq;
        bestPos = candidate;
      }
      if (minDistSq > 320 * 320) {
        return candidate;
      }
    }
    return bestPos;
  }

  private spawnAmbientOrb(): void {
    const pos = this.randomArenaPosition(90);
    const roll = Math.random();
    const value = roll > 0.92 ? 4 : roll > 0.7 ? 2 : 1;
    const radius = value === 4 ? 7.5 : value === 2 ? 5.6 : 4.2;
    const color = ORB_COLORS[Math.floor(Math.random() * ORB_COLORS.length)];
    const id = this.nextOrbId++;
    this.orbs.set(id, {
      id,
      x: pos.x,
      y: pos.y,
      value,
      color,
      radius,
      isLoot: false,
    });
  }

  private spawnLootOrb(
    x: number,
    y: number,
    value: number,
    color: string,
    bypassCap: boolean = false
  ): void {
    if (!bypassCap && this.orbs.size >= MAX_TOTAL_ORBS) return;
    const dist = Math.hypot(x, y);
    let ox = x;
    let oy = y;
    if (dist > ARENA_RADIUS - 45) {
      const scale = (ARENA_RADIUS - 45) / dist;
      ox *= scale;
      oy *= scale;
    }
    const id = this.nextOrbId++;
    const radius = Math.min(12, 5.5 + Math.sqrt(value) * 1.65);
    this.orbs.set(id, {
      id,
      x: ox,
      y: oy,
      value,
      color,
      radius,
      isLoot: true,
    });
  }

  private createSnake(
    id: string,
    name: string,
    skinIndex: number,
    isBot: boolean,
    initialScore: number = INITIAL_SCORE
  ): InternalSnake {
    const startPos = this.findSafeSpawnPosition();
    const angle = Math.atan2(-startPos.y, -startPos.x) + (Math.random() - 0.5) * 1.4;
    const segCount = computeSegmentCount(initialScore);
    const segments: Vec2[] = [];
    for (let i = 0; i < segCount; i++) {
      segments.push({
        x: startPos.x - Math.cos(angle) * i * SEGMENT_SPACING,
        y: startPos.y - Math.sin(angle) * i * SEGMENT_SPACING,
      });
    }

    const personalities: BotPersonality[] = ['forager', 'hunter', 'cautious', 'opportunist'];
    const personality = personalities[Math.floor(Math.random() * personalities.length)];

    const snake: InternalSnake = {
      id,
      name: sanitizePlayerName(name),
      skinIndex: ((skinIndex % SNAKE_SKINS.length) + SNAKE_SKINS.length) % SNAKE_SKINS.length,
      isBot,
      isDecoy: false,
      isBoss: false,
      isBossSlayer: false,
      decoyOwnerId: null,
      decoyExpiresAt: 0,
      alive: true,
      score: initialScore,
      kills: 0,
      angle,
      targetAngle: angle,
      boosting: false,
      spawnedAt: this.nowMs,
      bestRank: 99,
      radius: computeSnakeRadius(initialScore),
      segments,
      boostDropTimer: 0,
      stormExposureSec: 0,
      hasShield: false,
      shieldGraceUntilMs: 0,
      magnetUntilMs: 0,
      splitUntilMs: 0,
      slowUntilMs: 0,
      highestEvolutionRank: getEvolutionRank(getEvolutionStage(initialScore)),
      personality,
      aiThinkTimer: 0,
      aiWanderAngle: angle,
      aiBoostUntil: 0,
      minX: startPos.x - 100,
      maxX: startPos.x + 100,
      minY: startPos.y - 100,
      maxY: startPos.y + 100,
    };

    this.updateSnakeBounds(snake);
    this.snakes.set(id, snake);
    return snake;
  }

  private spawnDecoyFor(owner: InternalSnake): void {
    // Replace any previous decoy owned by this snake so timers stay clean
    for (const [id, existing] of this.snakes.entries()) {
      if (existing.isDecoy && existing.decoyOwnerId === owner.id) {
        this.snakes.delete(id);
      }
    }

    const decoyId = `decoy_${this.nextDecoyNum++}`;
    const offsetAngle = normalizeAngle(owner.angle + (Math.random() < 0.5 ? 0.6 : -0.6));
    const sideOffset = owner.radius * 2.2;
    const perpX = -Math.sin(owner.angle) * sideOffset;
    const perpY = Math.cos(owner.angle) * sideOffset;

    const segments: Vec2[] = owner.segments.map((seg) => ({
      x: seg.x + perpX,
      y: seg.y + perpY,
    }));

    const decoy: InternalSnake = {
      id: decoyId,
      name: owner.name,
      skinIndex: owner.skinIndex,
      isBot: true,
      isDecoy: true,
      isBoss: false,
      isBossSlayer: false,
      decoyOwnerId: owner.id,
      decoyExpiresAt: this.nowMs + POWER_SPLIT_DURATION_MS,
      alive: true,
      score: owner.score,
      kills: 0,
      angle: offsetAngle,
      targetAngle: offsetAngle,
      boosting: false,
      spawnedAt: this.nowMs - SPAWN_GRACE_MS, // Immediately tangible to enemies
      bestRank: 99,
      radius: owner.radius,
      segments,
      boostDropTimer: 0,
      stormExposureSec: 0,
      hasShield: false,
      shieldGraceUntilMs: 0,
      magnetUntilMs: 0,
      splitUntilMs: 0,
      slowUntilMs: 0,
      highestEvolutionRank: owner.highestEvolutionRank,
      personality: 'hunter',
      aiThinkTimer: 0,
      aiWanderAngle: offsetAngle,
      aiBoostUntil: 0,
      minX: owner.minX,
      maxX: owner.maxX,
      minY: owner.minY,
      maxY: owner.maxY,
    };

    this.updateSnakeBounds(decoy);
    this.snakes.set(decoyId, decoy);
  }

  private spawnBot(varyInitialSize: boolean = false, exactScore?: number): void {
    const usedNames = new Set<string>();
    for (const s of this.snakes.values()) {
      if (s.alive) usedNames.add(s.name);
    }
    const available = BOT_NAMES.filter((n) => !usedNames.has(n));
    const chosenName =
      available.length > 0
        ? available[Math.floor(Math.random() * available.length)]
        : `${BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)]}`;

    const id = `bot_${this.nextBotNum++}`;
    const skinIndex = Math.floor(Math.random() * SNAKE_SKINS.length);
    const startScore =
      exactScore !== undefined
        ? exactScore
        : varyInitialSize
        ? INITIAL_SCORE + Math.floor(Math.pow(Math.random(), 2.2) * 260)
        : INITIAL_SCORE + Math.floor(Math.random() * 45);

    this.createSnake(id, chosenName, skinIndex, true, startScore);
  }

  public addPlayer(id: string, name: string, skinIndex: number): SnakeSnapshot {
    const snake = this.createSnake(id, name, skinIndex, false, INITIAL_SCORE);
    return this.toSnapshot(snake);
  }

  public removePlayer(id: string): void {
    const snake = this.snakes.get(id);
    if (snake && snake.alive) {
      this.scatterSnakeOrbs(snake);
    }
    this.snakes.delete(id);
  }

  public setPlayerInput(id: string, angle: number, boosting: boolean): void {
    const snake = this.snakes.get(id);
    if (!snake || !snake.alive) return;
    if (Number.isFinite(angle)) {
      snake.targetAngle = angle;
    }
    snake.boosting = Boolean(boosting) && snake.score > MIN_BOOST_SCORE;
  }

  public getHumanCount(): number {
    let count = 0;
    for (const s of this.snakes.values()) {
      if (!s.isBot && !s.isDecoy && !s.isBoss) count++;
    }
    return count;
  }

  public getAliveCount(): number {
    let count = 0;
    for (const s of this.snakes.values()) {
      if (s.alive && !s.isDecoy && !s.isBoss) count++;
    }
    return count;
  }

  public getSnake(id: string): SnakeSnapshot | null {
    const s = this.snakes.get(id);
    return s ? this.toSnapshot(s) : null;
  }

  private isSnakeSlowed(snake: InternalSnake): boolean {
    for (let i = 0; i < this.activeSlows.length; i++) {
      const slow = this.activeSlows[i];
      if (
        slow.expiresAt > this.nowMs &&
        slow.ownerId !== snake.id &&
        slow.ownerId !== snake.decoyOwnerId
      ) {
        return true;
      }
    }
    return false;
  }

  public step(dtSeconds: number): void {
    const dt = Math.min(0.06, Math.max(0.004, dtSeconds));
    this.nowMs += dt * 1000;

    // 0. Expire finished slow fields and decoys
    if (this.activeSlows.length > 0) {
      this.activeSlows = this.activeSlows.filter((s) => s.expiresAt > this.nowMs);
    }
    for (const [id, snake] of this.snakes.entries()) {
      if (snake.isDecoy && this.nowMs >= snake.decoyExpiresAt) {
        this.snakes.delete(id);
      }
    }

    // 1. Maintain ambient orb population & 20s power orb respawns inside safe zone
    let orbsToSpawn = Math.min(12, AMBIENT_ORB_COUNT - this.orbs.size);
    while (orbsToSpawn > 0) {
      this.spawnAmbientOrb();
      orbsToSpawn--;
    }

    if (this.pendingPowerOrbRespawns.length > 0) {
      const remainingPowerRespawns: Array<{ type: PowerOrbType; respawnAt: number }> = [];
      for (const item of this.pendingPowerOrbRespawns) {
        if (this.nowMs >= item.respawnAt) {
          this.spawnPowerOrb(item.type);
        } else {
          remainingPowerRespawns.push(item);
        }
      }
      this.pendingPowerOrbRespawns = remainingPowerRespawns;
    }

    // 2. Update Battle Royale storm clock & 2:00 Storm Wyrm boss spawn OR keep attract-mode bots populated
    if (this.matchActive) {
      this.updateStormCycle(dt);
      if (!this.bossSpawned && this.matchElapsedSec >= BOSS_SPAWN_AT_SEC) {
        this.spawnStormWyrm();
      }
      if (this.bossAnnouncement && this.nowMs > this.bossAnnouncementUntilMs) {
        this.bossAnnouncement = null;
      }
    } else {
      const aliveBots = this.countAliveBots();
      const humans = this.getHumanCount();
      const desiredBots = Math.max(12, Math.min(18, Math.max(TARGET_BOT_COUNT, MIN_ARENA_SNAKES - humans)));

      if (this.pendingBotRespawns.length > 0) {
        const remaining: number[] = [];
        for (const respawnAt of this.pendingBotRespawns) {
          if (this.nowMs >= respawnAt) {
            if (this.countAliveBots() < desiredBots) {
              this.spawnBot(false);
            }
          } else {
            remaining.push(respawnAt);
          }
        }
        this.pendingBotRespawns = remaining;
      }

      if (aliveBots + this.pendingBotRespawns.length < desiredBots) {
        this.pendingBotRespawns.push(this.nowMs + 800 + Math.random() * 1400);
      }
    }

    // 3. AI thinking & movement for all snakes
    for (const snake of this.snakes.values()) {
      if (!snake.alive) continue;
      if (snake.isBoss) {
        this.updateBossAI(snake, dt);
      } else if (snake.isBot) {
        this.updateBotAI(snake, dt);
      }
      this.moveSnake(snake, dt);
    }

    // 4. Food orb & Power orb collection + evolution checks
    this.handleOrbEating(dt);
    this.handlePowerOrbEating();
    this.checkEvolutions();

    // 5. Storm damage outside safe circle
    if (this.matchActive) {
      this.applyStormDamage(dt);
    }

    // 6. Collisions (border + head-to-body)
    this.handleCollisions();

    // 6b. Boss circle survival damage (surviving 10s inside Storm Wyrm's circle damages it)
    if (this.matchActive) {
      this.updateBossCircleDamage(dt);
    }

    // 7. Clean expired kill feed entries (> 7s)
    const cutoff = this.nowMs - 7000;
    if (this.killFeed.length > 0 && this.killFeed[0].timestamp < cutoff) {
      this.killFeed = this.killFeed.filter((entry) => entry.timestamp >= cutoff);
    }

    // 8. Recompute live leaderboard & update best ranks
    this.updateLeaderboard();

    // 9. Evaluate Battle Royale win conditions
    if (this.matchActive) {
      this.checkWinConditions();
    }
  }

  private updateStormCycle(dt: number): void {
    this.matchElapsedSec = Math.min(MATCH_DURATION_SEC, this.matchElapsedSec + dt);

    const maxPhaseIdx = STORM_RADII.length - 2;
    const cycleIdx = Math.min(maxPhaseIdx, Math.floor(this.matchElapsedSec / STORM_CYCLE_SEC));
    const cycleTime = this.matchElapsedSec - cycleIdx * STORM_CYCLE_SEC;
    const fromR = STORM_RADII[cycleIdx];
    const toR = STORM_RADII[cycleIdx + 1];

    this.stormPhase = cycleIdx + 1;
    this.nextStormRadius = toR;

    if (cycleTime < STORM_WAIT_SEC) {
      this.stormShrinking = false;
      this.stormRadius = fromR;
      this.secondsUntilShrink = Math.max(0, Math.ceil(STORM_WAIT_SEC - cycleTime));
    } else {
      this.stormShrinking = true;
      const progress = Math.min(1, (cycleTime - STORM_WAIT_SEC) / STORM_SHRINK_SEC);
      this.stormRadius = fromR + (toR - fromR) * progress;
      this.secondsUntilShrink = Math.max(0, Math.ceil(STORM_SHRINK_SEC - (cycleTime - STORM_WAIT_SEC)));
    }

    if (this.stormShrinking && !this.wasShrinking) {
      this.announcement = 'Storm is shrinking!';
      this.announcementUntilMs = this.nowMs + 4500;
      this.announcementId += 1;
    }
    this.wasShrinking = this.stormShrinking;

    if (this.announcement && this.nowMs > this.announcementUntilMs) {
      this.announcement = null;
    }
  }

  private applyStormDamage(dt: number): void {
    const stormDeaths: InternalSnake[] = [];

    for (const snake of this.snakes.values()) {
      if (!snake.alive || snake.isDecoy || snake.isBoss) continue;
      const head = snake.segments[0];
      const dist = Math.hypot(head.x, head.y);

      if (dist > this.stormRadius) {
        snake.score = Math.max(0, snake.score - STORM_LENGTH_DRAIN_PER_SEC * dt);
        snake.stormExposureSec += dt;
        if (
          snake.score <= STORM_MIN_SURVIVAL_SCORE ||
          snake.stormExposureSec >= STORM_MAX_OUTSIDE_SEC
        ) {
          stormDeaths.push(snake);
        }
      } else if (snake.stormExposureSec > 0) {
        snake.stormExposureSec = Math.max(0, snake.stormExposureSec - dt * 2.2);
      }
    }

    for (const victim of stormDeaths) {
      if (victim.alive) {
        this.killSnake(victim, null, 'storm');
      }
    }
  }

  private checkWinConditions(): void {
    const aliveList: InternalSnake[] = [];
    for (const s of this.snakes.values()) {
      if (s.alive && !s.isDecoy && !s.isBoss) aliveList.push(s);
    }

    if (aliveList.length === 0) {
      this.matchActive = false;
      return;
    }

    let winReason: 'last_standing' | 'longest' | null = null;
    if (aliveList.length === 1) {
      winReason = 'last_standing';
    } else if (this.matchElapsedSec >= MATCH_DURATION_SEC) {
      winReason = 'longest';
    }

    if (!winReason) return;

    aliveList.sort((a, b) => b.score - a.score);
    const champion = aliveList[0];
    this.matchActive = false;

    const humansToConclude = aliveList.filter((s) => !s.isBot);
    for (const human of humansToConclude) {
      const survivalSeconds = Math.max(1, Math.round((this.nowMs - human.spawnedAt) / 1000));
      const head = human.segments[0];
      const skin = SNAKE_SKINS[human.skinIndex] || SNAKE_SKINS[0];

      if (human.id === champion.id) {
        const stats: MatchStats = {
          finalLength: Math.floor(human.score),
          kills: human.kills,
          bestRank: 1,
          survivalSeconds,
          eliminatedBy: '',
          reason: 'victory',
          isVictory: true,
          winReason,
          winnerName: champion.name,
          isBossSlayer: human.isBossSlayer || undefined,
        };
        if (this.events.onPlayerVictory) {
          this.events.onPlayerVictory(human.id, stats);
        }
      } else {
        const rank = aliveList.findIndex((s) => s.id === human.id) + 1;
        const stats: MatchStats = {
          finalLength: Math.floor(human.score),
          kills: human.kills,
          bestRank: Math.min(human.bestRank, rank),
          survivalSeconds,
          eliminatedBy: champion.name,
          reason: 'time_up',
          isVictory: false,
          winnerName: champion.name,
          isBossSlayer: human.isBossSlayer || undefined,
        };
        if (this.events.onPlayerDied) {
          this.events.onPlayerDied(human.id, stats, { x: head.x, y: head.y }, skin.primary);
        }
      }
      this.snakes.delete(human.id);
    }
  }

  private countAliveBots(): number {
    let count = 0;
    for (const s of this.snakes.values()) {
      if (s.isBot && !s.isDecoy && !s.isBoss && s.alive) count++;
    }
    return count;
  }

  private spawnStormWyrm(): void {
    this.bossSpawned = true;
    this.bossDefeated = false;
    this.bossHp = BOSS_MAX_HP;
    this.bossMaxHp = BOSS_MAX_HP;
    this.bossSlayerId = null;
    this.bossSlayerName = null;
    this.bossCircleTimers.clear();
    this.lastNearBossPlayerId = null;

    const angle = Math.random() * Math.PI * 2;
    const segments: Vec2[] = [];
    // Coil the colossal body cleanly around center (0, 0)
    for (let i = 0; i < BOSS_SEGMENTS; i++) {
      const coilTheta = angle + Math.PI + i * 0.14;
      const coilR = Math.min(260, i * 3.1);
      segments.push({
        x: Math.cos(coilTheta) * coilR,
        y: Math.sin(coilTheta) * coilR,
      });
    }
    segments[0] = { x: 0, y: 0 };

    const boss: InternalSnake = {
      id: BOSS_ID,
      name: BOSS_NAME,
      skinIndex: 5,
      isBot: true,
      isDecoy: false,
      isBoss: true,
      isBossSlayer: false,
      decoyOwnerId: null,
      decoyExpiresAt: 0,
      alive: true,
      score: BOSS_MAX_HP,
      kills: 0,
      angle,
      targetAngle: angle,
      boosting: false,
      spawnedAt: this.nowMs,
      bestRank: 99,
      radius: BOSS_BASE_RADIUS,
      segments,
      boostDropTimer: 0,
      stormExposureSec: 0,
      hasShield: false,
      shieldGraceUntilMs: this.nowMs + SPAWN_GRACE_MS,
      magnetUntilMs: 0,
      splitUntilMs: 0,
      slowUntilMs: 0,
      highestEvolutionRank: 3,
      personality: 'hunter',
      aiThinkTimer: 0,
      aiWanderAngle: angle,
      aiBoostUntil: 0,
      minX: -300,
      maxX: 300,
      minY: -300,
      maxY: 300,
    };

    this.updateSnakeBounds(boss);
    this.snakes.set(BOSS_ID, boss);

    this.bossAnnouncement = '⚠️ THE STORM WYRM HAS AWAKENED';
    this.bossAnnouncementUntilMs = this.nowMs + 5500;
    this.bossAnnouncementId += 1;

    if (this.events.onBossSpawned) {
      this.events.onBossSpawned({ x: 0, y: 0 });
    }
  }

  private updateBossAI(boss: InternalSnake, dt: number): void {
    boss.aiThinkTimer -= dt;
    const head = boss.segments[0];
    const distFromCenter = Math.hypot(head.x, head.y);
    const patrolLimit = Math.max(220, Math.min(this.stormRadius - 220, 780));

    // Keep Storm Wyrm patrolling the center of the safe zone
    if (distFromCenter > patrolLimit) {
      boss.targetAngle = Math.atan2(-head.y, -head.x);
      boss.boosting = distFromCenter > patrolLimit + 180;
      return;
    }

    // Immediate threat dodge (narrower cone so skilled players can bait it into crashing)
    const lookAhead = 125 + boss.radius * 1.4;
    let dangerX = 0;
    let dangerY = 0;
    let dangerCount = 0;
    for (const other of this.snakes.values()) {
      if (!other.alive || other.id === boss.id) continue;
      if (
        head.x + lookAhead < other.minX ||
        head.x - lookAhead > other.maxX ||
        head.y + lookAhead < other.minY ||
        head.y - lookAhead > other.maxY
      ) {
        continue;
      }
      const stride = other.segments.length > 50 ? 2 : 1;
      for (let i = 0; i < other.segments.length; i += stride) {
        const seg = other.segments[i];
        const dx = seg.x - head.x;
        const dy = seg.y - head.y;
        const dSq = dx * dx + dy * dy;
        const avoidDist = lookAhead + other.radius;
        if (dSq < avoidDist * avoidDist && dSq > 1) {
          const angleToSeg = Math.atan2(dy, dx);
          const diff = Math.abs(normalizeAngle(angleToSeg - boss.angle));
          if (diff < 0.95) {
            const weight = 1 / Math.max(45, Math.sqrt(dSq));
            dangerX -= dx * weight;
            dangerY -= dy * weight;
            dangerCount++;
          }
        }
      }
    }

    if (dangerCount > 0) {
      boss.targetAngle = Math.atan2(dangerY, dangerX);
      boss.boosting = false;
      return;
    }

    if (boss.aiThinkTimer > 0) {
      boss.boosting = this.nowMs < boss.aiBoostUntil;
      return;
    }
    boss.aiThinkTimer = 0.16 + Math.random() * 0.14;

    // Aggressively hunt the nearest alive snake near the center
    let prey: InternalSnake | null = null;
    let bestDistSq = Infinity;
    for (const other of this.snakes.values()) {
      if (!other.alive || other.isBoss || other.isDecoy) continue;
      const oh = other.segments[0];
      if (Math.hypot(oh.x, oh.y) > patrolLimit + 260) continue;
      const dx = oh.x - head.x;
      const dy = oh.y - head.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        prey = other;
      }
    }

    if (prey) {
      const oh = prey.segments[0];
      const leadDist = Math.min(180, Math.sqrt(bestDistSq) * 0.42);
      const interceptX = oh.x + Math.cos(prey.angle) * leadDist;
      const interceptY = oh.y + Math.sin(prey.angle) * leadDist;
      boss.targetAngle = Math.atan2(interceptY - head.y, interceptX - head.x);
      if (bestDistSq < 540 * 540 && bestDistSq > 170 * 170 && Math.random() < 0.42) {
        boss.aiBoostUntil = this.nowMs + 750;
      }
    } else {
      // Menacing circular prowl around the center
      const orbitAngle = Math.atan2(head.y, head.x) + Math.PI * 0.56;
      boss.aiWanderAngle = orbitAngle + (Math.random() - 0.5) * 0.35;
      boss.targetAngle = boss.aiWanderAngle;
    }

    boss.boosting = this.nowMs < boss.aiBoostUntil;
  }

  private updateBossCircleDamage(dt: number): void {
    const boss = this.snakes.get(BOSS_ID);
    if (!boss || !boss.alive) {
      if (this.bossCircleTimers.size > 0) {
        this.bossCircleTimers.clear();
      }
      return;
    }

    const bossHead = boss.segments[0];
    const circleSq = BOSS_CIRCLE_RADIUS * BOSS_CIRCLE_RADIUS;
    const nearSq = (BOSS_CIRCLE_RADIUS * 1.45) * (BOSS_CIRCLE_RADIUS * 1.45);
    const activeIds = new Set<string>();

    let closestHumanId: string | null = null;
    let closestHumanDistSq = Infinity;
    let closestAnyId: string | null = null;
    let closestAnyDistSq = Infinity;

    const triggeredDamagers: InternalSnake[] = [];

    for (const snake of this.snakes.values()) {
      if (!snake.alive || snake.isBoss || snake.isDecoy) continue;
      activeIds.add(snake.id);
      const head = snake.segments[0];
      const dx = head.x - bossHead.x;
      const dy = head.y - bossHead.y;
      const dSq = dx * dx + dy * dy;

      if (dSq <= nearSq) {
        if (!snake.isBot && dSq < closestHumanDistSq) {
          closestHumanDistSq = dSq;
          closestHumanId = snake.id;
        }
        if (dSq < closestAnyDistSq) {
          closestAnyDistSq = dSq;
          closestAnyId = snake.id;
        }
      }

      if (dSq <= circleSq) {
        const nextSec = (this.bossCircleTimers.get(snake.id) || 0) + dt;
        if (nextSec >= BOSS_SURVIVE_TICK_SEC) {
          this.bossCircleTimers.set(snake.id, nextSec - BOSS_SURVIVE_TICK_SEC);
          triggeredDamagers.push(snake);
        } else {
          this.bossCircleTimers.set(snake.id, nextSec);
        }
      } else {
        const prev = this.bossCircleTimers.get(snake.id);
        if (prev !== undefined) {
          const decayed = prev - dt * 1.6;
          if (decayed <= 0) {
            this.bossCircleTimers.delete(snake.id);
          } else {
            this.bossCircleTimers.set(snake.id, decayed);
          }
        }
      }
    }

    for (const id of this.bossCircleTimers.keys()) {
      if (!activeIds.has(id)) {
        this.bossCircleTimers.delete(id);
      }
    }

    if (closestHumanId) {
      this.lastNearBossPlayerId = closestHumanId;
    } else if (closestAnyId) {
      this.lastNearBossPlayerId = closestAnyId;
    }

    for (const damager of triggeredDamagers) {
      const stillAliveBoss = this.snakes.get(BOSS_ID);
      if (!stillAliveBoss || !stillAliveBoss.alive) break;
      this.damageBoss(BOSS_DAMAGE_SURVIVE_10S, damager);
    }
  }

  public damageBoss(amount: number, attacker: InternalSnake | null): void {
    const boss = this.snakes.get(BOSS_ID);
    if (!boss || !boss.alive || amount <= 0) return;

    this.bossHp = Math.max(0, Math.round(this.bossHp - amount));
    boss.score = Math.max(100, this.bossHp);
    const head = boss.segments[0];

    if (this.events.onBossDamaged) {
      this.events.onBossDamaged({ x: head.x, y: head.y }, this.bossHp, this.bossMaxHp);
    }

    if (this.bossHp <= 0) {
      this.defeatBoss(attacker);
    }
  }

  private defeatBoss(lastAttacker: InternalSnake | null): void {
    const boss = this.snakes.get(BOSS_ID);
    if (!boss || !boss.alive) return;

    boss.alive = false;
    this.bossDefeated = true;
    const bossHead = { x: boss.segments[0].x, y: boss.segments[0].y };

    // Choose Boss Slayer: closest alive human near boss, else last attacker, else closest alive snake
    let slayer: InternalSnake | null = null;
    let bestHumanDistSq = Infinity;
    let bestAnyDistSq = Infinity;
    let closestAny: InternalSnake | null = null;
    const creditRadiusSq = (BOSS_CIRCLE_RADIUS * 1.8) * (BOSS_CIRCLE_RADIUS * 1.8);

    for (const s of this.snakes.values()) {
      if (!s.alive || s.isBoss || s.isDecoy) continue;
      const dx = s.segments[0].x - bossHead.x;
      const dy = s.segments[0].y - bossHead.y;
      const dSq = dx * dx + dy * dy;
      if (!s.isBot && dSq <= creditRadiusSq && dSq < bestHumanDistSq) {
        bestHumanDistSq = dSq;
        slayer = s;
      }
      if (dSq < bestAnyDistSq) {
        bestAnyDistSq = dSq;
        closestAny = s;
      }
    }

    if (!slayer && lastAttacker && lastAttacker.alive && !lastAttacker.isBoss && !lastAttacker.isDecoy) {
      slayer = lastAttacker;
    }
    if (!slayer && this.lastNearBossPlayerId) {
      const lastNear = this.snakes.get(this.lastNearBossPlayerId);
      if (lastNear && lastNear.alive && !lastNear.isBoss && !lastNear.isDecoy) {
        slayer = lastNear;
      }
    }
    if (!slayer) {
      slayer = closestAny;
    }

    if (slayer) {
      slayer.isBossSlayer = true;
      slayer.kills += 1;
      this.bossSlayerId = slayer.id;
      this.bossSlayerName = slayer.name;
      if (!slayer.isBot && this.events.onPlayerKill) {
        this.events.onPlayerKill(slayer.id, BOSS_NAME);
      }
    }

    // Explode into 100 glowing food orbs + 2 Power Orbs
    const bossLootColors = ['#FF3B30', '#FFB800', '#FF6B00', '#FFE600', '#FF2A85', '#FFFFFF'];
    for (let i = 0; i < BOSS_LOOT_FOOD_ORBS; i++) {
      const seg = boss.segments[i % boss.segments.length];
      const scatterAngle = Math.random() * Math.PI * 2;
      const scatterDist = Math.random() * (boss.radius * 3.1);
      const color = bossLootColors[i % bossLootColors.length];
      const value = i % 5 === 0 ? 12 : i % 2 === 0 ? 8 : 5;
      this.spawnLootOrb(
        seg.x + Math.cos(scatterAngle) * scatterDist,
        seg.y + Math.sin(scatterAngle) * scatterDist,
        value,
        color,
        true
      );
    }

    const shuffledPowers = [...POWER_ORB_TYPES].sort(() => Math.random() - 0.5);
    for (let i = 0; i < BOSS_LOOT_POWER_ORBS; i++) {
      const pType = shuffledPowers[i % shuffledPowers.length];
      const pAngle = (i / BOSS_LOOT_POWER_ORBS) * Math.PI * 2 + Math.random() * 0.7;
      const px = bossHead.x + Math.cos(pAngle) * 95;
      const py = bossHead.y + Math.sin(pAngle) * 95;
      this.spawnPowerOrb(pType, { x: px, y: py }, true);
    }

    this.snakes.delete(BOSS_ID);
    this.bossCircleTimers.clear();

    this.bossAnnouncement = slayer
      ? `⚔️ STORM WYRM SLAIN BY ${slayer.name}!`
      : '⚔️ THE STORM WYRM HAS BEEN SLAIN!';
    this.bossAnnouncementUntilMs = this.nowMs + 5500;
    this.bossAnnouncementId += 1;

    this.killFeed.push({
      id: `${this.nowMs}_${BOSS_ID}`,
      killerName: slayer ? slayer.name : 'The Arena',
      victimName: BOSS_NAME,
      reason: 'snake',
      timestamp: this.nowMs,
    });
    if (this.killFeed.length > 6) {
      this.killFeed.shift();
    }

    if (this.events.onBossDefeated) {
      this.events.onBossDefeated(bossHead, this.bossSlayerId, this.bossSlayerName);
    }
  }

  private updateBotAI(bot: InternalSnake, dt: number): void {
    bot.aiThinkTimer -= dt;
    const head = bot.segments[0];
    const distFromCenter = Math.hypot(head.x, head.y);
    const activeSafeRadius = this.matchActive ? this.stormRadius : ARENA_RADIUS;

    // Emergency wall & storm avoidance
    if (distFromCenter > activeSafeRadius - 260) {
      const angleToCenter = Math.atan2(-head.y, -head.x);
      bot.targetAngle = angleToCenter;
      bot.boosting = distFromCenter > activeSafeRadius - 40 && bot.score > 28;
      return;
    }

    // Check immediate snake-body hazards ahead
    const lookAhead = 155 + bot.radius * 3.2;
    let dangerX = 0;
    let dangerY = 0;
    let dangerCount = 0;
    let closestThreatDistSq = Infinity;

    for (const other of this.snakes.values()) {
      if (!other.alive || other.id === bot.id) continue;
      if (bot.decoyOwnerId === other.id || other.decoyOwnerId === bot.id) continue;
      if (
        head.x + lookAhead < other.minX ||
        head.x - lookAhead > other.maxX ||
        head.y + lookAhead < other.minY ||
        head.y - lookAhead > other.maxY
      ) {
        continue;
      }

      const stepStride = other.segments.length > 60 ? 2 : 1;
      for (let i = 0; i < other.segments.length; i += stepStride) {
        const seg = other.segments[i];
        const dx = seg.x - head.x;
        const dy = seg.y - head.y;
        const dSq = dx * dx + dy * dy;
        const avoidDist = lookAhead + other.radius;
        if (dSq < avoidDist * avoidDist && dSq > 1) {
          const angleToSeg = Math.atan2(dy, dx);
          const diff = Math.abs(normalizeAngle(angleToSeg - bot.angle));
          if (diff < 1.45) {
            const weight = 1 / Math.max(40, Math.sqrt(dSq));
            dangerX -= dx * weight;
            dangerY -= dy * weight;
            dangerCount++;
            if (dSq < closestThreatDistSq) closestThreatDistSq = dSq;
          }
        }
      }
    }

    if (dangerCount > 0) {
      bot.targetAngle = Math.atan2(dangerY, dangerX);
      // Burst-boost to dodge if very close and has score
      bot.boosting =
        closestThreatDistSq < 115 * 115 &&
        bot.score > 30 &&
        (bot.personality === 'cautious' || bot.personality === 'opportunist');
      return;
    }

    if (bot.aiThinkTimer > 0) {
      bot.boosting = this.nowMs < bot.aiBoostUntil && bot.score > 26;
      return;
    }
    bot.aiThinkTimer = 0.14 + Math.random() * 0.18;

    // Non-decoy bots prioritize nearby Power Orbs inside the safe circle
    let bestTargetPos: Vec2 | null = null;
    let bestTargetBoost = false;
    if (!bot.isDecoy) {
      let bestPowerScore = -Infinity;
      const powerScanSq = 560 * 560;
      for (const pOrb of this.powerOrbs.values()) {
        if (this.matchActive && Math.hypot(pOrb.x, pOrb.y) > activeSafeRadius - 90) {
          continue;
        }
        const dx = pOrb.x - head.x;
        const dy = pOrb.y - head.y;
        const dSq = dx * dx + dy * dy;
        if (dSq > powerScanSq) continue;
        const dist = Math.sqrt(dSq) + 30;
        const score = 2600 / dist;
        if (score > bestPowerScore) {
          bestPowerScore = score;
          bestTargetPos = { x: pOrb.x, y: pOrb.y };
          bestTargetBoost = dSq < 260 * 260 && bot.score > 30;
        }
      }
    }

    // Seek best nearby food orb (heavily prioritizing death loot orbs)
    let bestOrb: OrbData | null = null;
    let bestOrbScore = -Infinity;
    const scanRadius = bot.personality === 'forager' ? 460 : 380;
    const scanSq = scanRadius * scanRadius;

    if (!bestTargetPos) {
      for (const orb of this.orbs.values()) {
        // Avoid chasing orbs outside the safe storm circle
        if (this.matchActive && Math.hypot(orb.x, orb.y) > activeSafeRadius - 90) {
          continue;
        }
        const dx = orb.x - head.x;
        const dy = orb.y - head.y;
        const dSq = dx * dx + dy * dy;
        if (dSq > scanSq) continue;

        const dist = Math.sqrt(dSq) + 25;
        const lootWeight = orb.isLoot ? 3.4 : 1.0;
        const score = (orb.value * lootWeight * 120) / dist;
        if (score > bestOrbScore) {
          bestOrbScore = score;
          bestOrb = orb;
        }
      }
    }

    if (bestTargetPos) {
      bot.targetAngle = Math.atan2(bestTargetPos.y - head.y, bestTargetPos.x - head.x);
      if (bestTargetBoost && Math.random() < 0.65) {
        bot.aiBoostUntil = this.nowMs + 500;
      }
    } else if (bestOrb) {
      bot.targetAngle = Math.atan2(bestOrb.y - head.y, bestOrb.x - head.x);
      if (bestOrb.isLoot && bestOrb.value >= 5 && bot.score > 32 && Math.random() < 0.48) {
        bot.aiBoostUntil = this.nowMs + 550;
      }
    } else {
      // Gentle organic wandering inside safe circle
      bot.aiWanderAngle += (Math.random() - 0.5) * 0.9;
      if (distFromCenter > activeSafeRadius * 0.65) {
        const inward = Math.atan2(-head.y, -head.x);
        bot.aiWanderAngle = bot.aiWanderAngle + normalizeAngle(inward - bot.aiWanderAngle) * 0.4;
      }
      bot.targetAngle = bot.aiWanderAngle;
    }

    // Hunter bots occasionally try cutting off a nearby snake
    if (bot.personality === 'hunter' && bot.score > 42 && Math.random() < 0.18) {
      for (const other of this.snakes.values()) {
        if (!other.alive || other.id === bot.id) continue;
        if (bot.decoyOwnerId === other.id || other.decoyOwnerId === bot.id) continue;
        const oh = other.segments[0];
        const dist = Math.hypot(oh.x - head.x, oh.y - head.y);
        if (dist > 130 && dist < 340) {
          const interceptX = oh.x + Math.cos(other.angle) * 140;
          const interceptY = oh.y + Math.sin(other.angle) * 140;
          bot.targetAngle = Math.atan2(interceptY - head.y, interceptX - head.x);
          bot.aiBoostUntil = this.nowMs + 700;
          break;
        }
      }
    }

    bot.boosting = this.nowMs < bot.aiBoostUntil && bot.score > 26;
  }

  private moveSnake(snake: InternalSnake, dt: number): void {
    // Turn rate smoothly slows slightly for giant snakes
    const sizeFactor = snake.isBoss
      ? 0.72
      : Math.max(0.58, 1 - (snake.radius - 11) * 0.022);
    const maxTurn = BASE_TURN_RATE * sizeFactor * dt;
    const diff = normalizeAngle(snake.targetAngle - snake.angle);
    if (Math.abs(diff) <= maxTurn) {
      snake.angle = snake.targetAngle;
    } else {
      snake.angle = normalizeAngle(snake.angle + Math.sign(diff) * maxTurn);
    }

    // Boost logic (boss & decoys do not burn score or drop loot orbs when boosting)
    const canBoost = snake.isBoss ? snake.boosting : snake.boosting && snake.score > MIN_BOOST_SCORE;
    if (!canBoost) {
      snake.boosting = false;
    }

    const baseMoveSpeed = snake.isBoss
      ? canBoost
        ? BOOST_SPEED * 0.92
        : BASE_SPEED * 1.08
      : canBoost
      ? BOOST_SPEED
      : BASE_SPEED;
    const speed = this.isSnakeSlowed(snake) ? baseMoveSpeed * POWER_SLOW_MULTIPLIER : baseMoveSpeed;
    if (canBoost) {
      if (!snake.isDecoy && !snake.isBoss) {
        snake.score = Math.max(MIN_BOOST_SCORE, snake.score - BOOST_BURN_PER_SEC * dt);
        snake.boostDropTimer += dt;
        if (snake.boostDropTimer >= 0.17) {
          snake.boostDropTimer = 0;
          const tail = snake.segments[snake.segments.length - 1];
          const skin = SNAKE_SKINS[snake.skinIndex] || SNAKE_SKINS[0];
          this.spawnLootOrb(
            tail.x + (Math.random() - 0.5) * 8,
            tail.y + (Math.random() - 0.5) * 8,
            2,
            skin.primary
          );
        }
      }
    } else {
      snake.boostDropTimer = 0;
    }

    // Advance head
    const head = snake.segments[0];
    const newHeadX = head.x + Math.cos(snake.angle) * speed * dt;
    const newHeadY = head.y + Math.sin(snake.angle) * speed * dt;
    head.x = newHeadX;
    head.y = newHeadY;

    // Update target segment count and radius
    snake.radius = snake.isBoss ? BOSS_BASE_RADIUS : computeSnakeRadius(snake.score);
    const targetSegs = snake.isBoss
      ? Math.max(36, Math.round(BOSS_SEGMENTS * (0.42 + 0.58 * (this.bossHp / this.bossMaxHp))))
      : computeSegmentCount(snake.score);
    const spacing = snake.isBoss
      ? SEGMENT_SPACING * 1.75
      : SEGMENT_SPACING * (1 + (snake.radius - 11) * 0.025);

    // Follow-the-leader spine solver
    for (let i = 1; i < snake.segments.length; i++) {
      const prev = snake.segments[i - 1];
      const curr = snake.segments[i];
      const dx = prev.x - curr.x;
      const dy = prev.y - curr.y;
      const dist = Math.hypot(dx, dy);
      if (dist > spacing && dist > 0.0001) {
        const pull = (dist - spacing) / dist;
        curr.x += dx * pull;
        curr.y += dy * pull;
      }
    }

    // Grow or trim tail
    while (snake.segments.length < targetSegs) {
      const tail = snake.segments[snake.segments.length - 1];
      snake.segments.push({ x: tail.x, y: tail.y });
    }
    while (snake.segments.length > targetSegs && snake.segments.length > 10) {
      snake.segments.pop();
    }

    this.updateSnakeBounds(snake);
  }

  private updateSnakeBounds(snake: InternalSnake): void {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const pad = snake.radius + 10;
    for (let i = 0; i < snake.segments.length; i++) {
      const s = snake.segments[i];
      if (s.x < minX) minX = s.x;
      if (s.x > maxX) maxX = s.x;
      if (s.y < minY) minY = s.y;
      if (s.y > maxY) maxY = s.y;
    }
    snake.minX = minX - pad;
    snake.maxX = maxX + pad;
    snake.minY = minY - pad;
    snake.maxY = maxY + pad;
  }

  private handleOrbEating(dt: number): void {
    for (const snake of this.snakes.values()) {
      if (!snake.alive || snake.isDecoy || snake.isBoss) continue;
      const head = snake.segments[0];
      const hasMagnet = snake.magnetUntilMs > this.nowMs;
      const magnetDist = snake.radius + (hasMagnet ? POWER_MAGNET_RADIUS : 32);
      const eatDist = snake.radius + 14;
      const magnetSq = magnetDist * magnetDist;
      const eatSq = eatDist * eatDist;

      for (const orb of this.orbs.values()) {
        const dx = head.x - orb.x;
        const dy = head.y - orb.y;
        const dSq = dx * dx + dy * dy;

        if (dSq < eatSq) {
          snake.score += orb.value;
          this.orbs.delete(orb.id);
          if (!snake.isBot && this.events.onPlayerAte) {
            this.events.onPlayerAte(snake.id, orb.x, orb.y, orb.color, Boolean(orb.isLoot));
          }
        } else if (dSq < magnetSq && dSq > 0.01) {
          if (hasMagnet) {
            // Strong magnetic pull so orbs visibly fly into the snake
            const dist = Math.sqrt(dSq);
            const pullStep = Math.min(dist, 560 * dt);
            orb.x += (dx / dist) * pullStep;
            orb.y += (dy / dist) * pullStep;
          } else {
            // Gentle magnetic pull toward mouth for juicy game feel
            orb.x += dx * 0.24;
            orb.y += dy * 0.24;
          }
        }
      }
    }
  }

  private handlePowerOrbEating(): void {
    if (this.powerOrbs.size === 0) return;

    for (const snake of this.snakes.values()) {
      if (!snake.alive || snake.isDecoy || snake.isBoss) continue;
      const head = snake.segments[0];

      for (const pOrb of this.powerOrbs.values()) {
        const dx = head.x - pOrb.x;
        const dy = head.y - pOrb.y;
        const pickupDist = snake.radius + pOrb.radius + 10;
        if (dx * dx + dy * dy <= pickupDist * pickupDist) {
          this.powerOrbs.delete(pOrb.id);
          this.pendingPowerOrbRespawns.push({
            type: pOrb.type,
            respawnAt: this.nowMs + POWER_ORB_RESPAWN_MS,
          });
          this.activatePowerOrb(snake, pOrb.type, { x: pOrb.x, y: pOrb.y });
        }
      }
    }
  }

  private activatePowerOrb(snake: InternalSnake, type: PowerOrbType, pos: Vec2): void {
    if (type === 'shield') {
      snake.hasShield = true;
    } else if (type === 'magnet') {
      snake.magnetUntilMs = this.nowMs + POWER_MAGNET_DURATION_MS;
    } else if (type === 'split') {
      snake.splitUntilMs = this.nowMs + POWER_SPLIT_DURATION_MS;
      this.spawnDecoyFor(snake);
    } else if (type === 'slow') {
      snake.slowUntilMs = this.nowMs + POWER_SLOW_DURATION_MS;
      // Refresh or add slow effect owned by this snake
      const existing = this.activeSlows.find((s) => s.ownerId === snake.id);
      if (existing) {
        existing.expiresAt = snake.slowUntilMs;
      } else {
        this.activeSlows.push({ ownerId: snake.id, expiresAt: snake.slowUntilMs });
      }
    }

    if (this.events.onPowerPickup) {
      this.events.onPowerPickup(snake.id, type, pos);
    }
  }

  private checkEvolutions(): void {
    for (const snake of this.snakes.values()) {
      if (!snake.alive || snake.isDecoy || snake.isBoss) continue;
      const stage = getEvolutionStage(snake.score);
      const rank = getEvolutionRank(stage);
      if (rank > snake.highestEvolutionRank) {
        snake.highestEvolutionRank = rank;
        const head = snake.segments[0];
        const skin = SNAKE_SKINS[snake.skinIndex] || SNAKE_SKINS[0];
        if (this.events.onSnakeEvolved) {
          this.events.onSnakeEvolved(snake.id, stage, { x: head.x, y: head.y }, skin.primary);
        }
      }
    }
  }

  private handleCollisions(): void {
    const deaths: Array<{
      victim: InternalSnake;
      killer: InternalSnake | null;
      reason: 'snake' | 'border';
    }> = [];

    for (const snake of this.snakes.values()) {
      if (!snake.alive) continue;
      const head = snake.segments[0];

      // 1. Arena border check
      const distFromOrigin = Math.hypot(head.x, head.y);
      if (distFromOrigin + snake.radius * 0.75 >= ARENA_RADIUS) {
        deaths.push({ victim: snake, killer: null, reason: 'border' });
        continue;
      }

      // 2. Spawn or post-shield invulnerability check
      if (
        this.nowMs - snake.spawnedAt < SPAWN_GRACE_MS ||
        snake.shieldGraceUntilMs > this.nowMs
      ) {
        continue;
      }

      // 3. Head-to-body collision against all other alive snakes
      let hitKiller: InternalSnake | null = null;
      for (const other of this.snakes.values()) {
        if (!other.alive || other.id === snake.id) continue;
        // Decoy and its owner never collide fatally with each other
        if (snake.decoyOwnerId === other.id || other.decoyOwnerId === snake.id) continue;
        if (
          this.nowMs - other.spawnedAt < SPAWN_GRACE_MS ||
          other.shieldGraceUntilMs > this.nowMs
        ) {
          continue;
        }

        if (
          head.x + snake.radius < other.minX ||
          head.x - snake.radius > other.maxX ||
          head.y + snake.radius < other.minY ||
          head.y - snake.radius > other.maxY
        ) {
          continue;
        }

        const hitDist = snake.radius * 0.78 + other.radius * 0.82;
        const hitDistSq = hitDist * hitDist;

        for (let i = 0; i < other.segments.length; i++) {
          const seg = other.segments[i];
          const dx = head.x - seg.x;
          const dy = head.y - seg.y;
          if (dx * dx + dy * dy < hitDistSq) {
            hitKiller = other;
            break;
          }
        }
        if (hitKiller) break;
      }

      if (hitKiller) {
        deaths.push({ victim: snake, killer: hitKiller, reason: 'snake' });
      }
    }

    for (const { victim, killer, reason } of deaths) {
      if (!victim.alive) continue;

      // Storm Wyrm Boss takes heavy damage when forced to crash instead of dying in one hit
      if (victim.isBoss) {
        victim.shieldGraceUntilMs = this.nowMs + 1200;
        const head = victim.segments[0];
        if (reason === 'border') {
          const dist = Math.hypot(head.x, head.y) || 1;
          const safeDist = ARENA_RADIUS - victim.radius - 40;
          head.x = (head.x / dist) * safeDist;
          head.y = (head.y / dist) * safeDist;
          const inward = Math.atan2(-head.y, -head.x);
          victim.angle = inward;
          victim.targetAngle = inward;
        } else {
          const turnAway = normalizeAngle(victim.angle + (Math.random() < 0.5 ? 1.35 : -1.35));
          victim.targetAngle = turnAway;
        }

        let effectiveAttacker = killer;
        if (killer && killer.isDecoy && killer.decoyOwnerId) {
          const owner = this.snakes.get(killer.decoyOwnerId);
          if (owner && owner.alive) effectiveAttacker = owner;
        }
        this.damageBoss(BOSS_DAMAGE_CRASH, effectiveAttacker);
        continue;
      }

      // Decoys simply disperse harmlessly on impact
      if (victim.isDecoy) {
        victim.alive = false;
        const head = victim.segments[0];
        this.snakes.delete(victim.id);
        if (this.events.onSnakeDied) {
          this.events.onSnakeDied(victim.id, { x: head.x, y: head.y }, '#4ADE80', null);
        }
        continue;
      }

      // Shield Orb: survive ONE fatal hit, lose 20% length, shield breaks!
      if (victim.hasShield) {
        victim.hasShield = false;
        victim.score = Math.max(10, Math.floor(victim.score * (1 - SHIELD_LENGTH_PENALTY)));
        victim.shieldGraceUntilMs = this.nowMs + SHIELD_BREAK_GRACE_MS;

        const head = victim.segments[0];
        if (reason === 'border') {
          const dist = Math.hypot(head.x, head.y) || 1;
          const safeDist = ARENA_RADIUS - victim.radius - 26;
          head.x = (head.x / dist) * safeDist;
          head.y = (head.y / dist) * safeDist;
          const inward = Math.atan2(-head.y, -head.x);
          victim.angle = inward;
          victim.targetAngle = inward;
        }

        if (this.events.onShieldBreak) {
          this.events.onShieldBreak(victim.id, { x: head.x, y: head.y });
        }
        continue;
      }

      // If killed by a decoy, attribute kill to the decoy's owner if alive
      let effectiveKiller = killer;
      if (killer && killer.isDecoy && killer.decoyOwnerId) {
        const owner = this.snakes.get(killer.decoyOwnerId);
        if (owner && owner.alive) {
          effectiveKiller = owner;
        }
      }

      this.killSnake(victim, effectiveKiller, reason);
    }
  }

  private killSnake(
    victim: InternalSnake,
    killer: InternalSnake | null,
    reason: 'snake' | 'border' | 'storm'
  ): void {
    victim.alive = false;
    victim.boosting = false;
    const head = victim.segments[0];
    const skin = SNAKE_SKINS[victim.skinIndex] || SNAKE_SKINS[0];

    this.scatterSnakeOrbs(victim);

    if (killer && killer.alive) {
      killer.kills += 1;
      if (!killer.isBot && this.events.onPlayerKill) {
        this.events.onPlayerKill(killer.id, victim.name);
      }
    }

    const causeLabel =
      reason === 'storm' ? 'The Storm' : killer ? killer.name : 'Arena Border';

    const entry: KillFeedEntry = {
      id: `${this.nowMs}_${victim.id}`,
      killerName: causeLabel,
      victimName: victim.name,
      reason,
      timestamp: this.nowMs,
    };
    this.killFeed.push(entry);
    if (this.killFeed.length > 6) {
      this.killFeed.shift();
    }

    if (this.events.onSnakeDied) {
      this.events.onSnakeDied(victim.id, { x: head.x, y: head.y }, skin.primary, killer ? killer.id : null);
    }

    // Any snake dying near the Storm Wyrm damages the boss
    const boss = this.snakes.get(BOSS_ID);
    if (boss && boss.alive && !victim.isBoss && !victim.isDecoy) {
      const bHead = boss.segments[0];
      const distToBoss = Math.hypot(head.x - bHead.x, head.y - bHead.y);
      if (distToBoss <= BOSS_CIRCLE_RADIUS + 140) {
        this.damageBoss(
          BOSS_DAMAGE_SNAKE_DEATH,
          killer && !killer.isBoss && !killer.isDecoy ? killer : null
        );
      }
    }

    if (!victim.isBot) {
      const survivalSeconds = Math.max(1, Math.round((this.nowMs - victim.spawnedAt) / 1000));
      const remainingAlive = Math.max(1, this.getAliveCount() + 1);
      const currentRank = Math.min(victim.bestRank, remainingAlive);
      const stats: MatchStats = {
        finalLength: Math.floor(victim.score),
        kills: victim.kills,
        bestRank: currentRank === 99 ? remainingAlive : currentRank,
        survivalSeconds,
        eliminatedBy: causeLabel,
        reason,
        isVictory: false,
        isBossSlayer: victim.isBossSlayer || undefined,
      };
      if (this.events.onPlayerDied) {
        this.events.onPlayerDied(victim.id, stats, { x: head.x, y: head.y }, skin.primary);
      }
      this.snakes.delete(victim.id);
    } else {
      this.snakes.delete(victim.id);
      if (!this.matchActive) {
        this.pendingBotRespawns.push(this.nowMs + 1500 + Math.random() * 2000);
      }
    }
  }

  private scatterSnakeOrbs(snake: InternalSnake): void {
    const skin = SNAKE_SKINS[snake.skinIndex] || SNAKE_SKINS[0];
    const totalValue = Math.max(12, Math.floor(snake.score * 0.72));
    const maxOrbs = Math.min(48, Math.max(10, Math.floor(snake.segments.length * 0.75)));
    const valuePerOrb = Math.max(3, Math.min(18, Math.round(totalValue / maxOrbs)));
    const step = Math.max(1, Math.floor(snake.segments.length / maxOrbs));

    for (let i = 0; i < snake.segments.length; i += step) {
      const seg = snake.segments[i];
      const jitter = snake.radius * 0.9;
      const color = i % 2 === 0 ? skin.primary : skin.secondary;
      this.spawnLootOrb(
        seg.x + (Math.random() - 0.5) * jitter * 2,
        seg.y + (Math.random() - 0.5) * jitter * 2,
        valuePerOrb,
        color
      );
    }
  }

  private updateLeaderboard(): void {
    const aliveList: InternalSnake[] = [];
    for (const s of this.snakes.values()) {
      if (s.alive && !s.isDecoy && !s.isBoss) aliveList.push(s);
    }
    aliveList.sort((a, b) => b.score - a.score);

    for (let i = 0; i < aliveList.length; i++) {
      const rank = i + 1;
      if (rank < aliveList[i].bestRank) {
        aliveList[i].bestRank = rank;
      }
    }

    this.leaderboardCache = aliveList.slice(0, 10).map((s) => ({
      id: s.id,
      name: s.name,
      score: Math.floor(s.score),
      kills: s.kills,
      skinIndex: s.skinIndex,
      isBot: s.isBot,
    }));
  }

  private toSnapshot(s: InternalSnake): SnakeSnapshot {
    const magnetRemainingSec =
      s.magnetUntilMs > this.nowMs ? Math.max(0, (s.magnetUntilMs - this.nowMs) / 1000) : 0;
    const splitRemainingSec =
      s.splitUntilMs > this.nowMs ? Math.max(0, (s.splitUntilMs - this.nowMs) / 1000) : 0;
    const slowRemainingSec =
      s.slowUntilMs > this.nowMs ? Math.max(0, (s.slowUntilMs - this.nowMs) / 1000) : 0;

    return {
      id: s.id,
      name: s.name,
      skinIndex: s.skinIndex,
      isBot: s.isBot,
      isDecoy: s.isDecoy || undefined,
      isBoss: s.isBoss || undefined,
      alive: s.alive,
      score: Math.floor(s.score),
      kills: s.kills,
      angle: s.angle,
      boosting: s.boosting,
      invulnerable:
        this.nowMs - s.spawnedAt < SPAWN_GRACE_MS || s.shieldGraceUntilMs > this.nowMs,
      radius: s.radius,
      evolution: s.isBoss ? 'dragon' : getEvolutionStage(s.score),
      hasShield: s.hasShield,
      magnetRemainingSec: Math.round(magnetRemainingSec * 10) / 10,
      splitRemainingSec: Math.round(splitRemainingSec * 10) / 10,
      slowRemainingSec: Math.round(slowRemainingSec * 10) / 10,
      isSlowed: this.isSnakeSlowed(s),
      segments: s.segments.map((pt) => ({
        x: Math.round(pt.x * 10) / 10,
        y: Math.round(pt.y * 10) / 10,
      })),
    };
  }

  public getStateForViewer(viewerId: string | null, viewRadius: number = 1850): RoomStatePayload {
    const viewer = viewerId ? this.snakes.get(viewerId) : null;
    const focusX = viewer && viewer.alive ? viewer.segments[0].x : 0;
    const focusY = viewer && viewer.alive ? viewer.segments[0].y : 0;
    const effectiveRadius = viewer
      ? viewRadius + Math.min(900, Math.sqrt(viewer.score) * 28)
      : viewRadius;

    const visibleSnakes: SnakeSnapshot[] = [];
    const leaderId = this.leaderboardCache.length > 0 ? this.leaderboardCache[0].id : null;
    const minimap: MinimapBlip[] = [];

    for (const snake of this.snakes.values()) {
      if (!snake.alive) continue;
      const head = snake.segments[0];
      const skin = SNAKE_SKINS[snake.skinIndex] || SNAKE_SKINS[0];

      minimap.push({
        x: Math.round(head.x),
        y: Math.round(head.y),
        isSelf: snake.id === viewerId,
        isLeader: !snake.isDecoy && !snake.isBoss && snake.id === leaderId,
        isBoss: snake.isBoss || undefined,
        color: snake.isBoss ? '#DC2626' : skin.primary,
      });

      const pad = snake.isBoss ? 500 : 0;
      if (
        snake.id === viewerId ||
        (snake.maxX >= focusX - effectiveRadius - pad &&
          snake.minX <= focusX + effectiveRadius + pad &&
          snake.maxY >= focusY - effectiveRadius - pad &&
          snake.minY <= focusY + effectiveRadius + pad)
      ) {
        visibleSnakes.push(this.toSnapshot(snake));
      }
    }

    const visiblePowerOrbs: PowerOrbData[] = [];
    for (const pOrb of this.powerOrbs.values()) {
      minimap.push({
        x: Math.round(pOrb.x),
        y: Math.round(pOrb.y),
        powerType: pOrb.type,
      });
      visiblePowerOrbs.push({
        id: pOrb.id,
        x: Math.round(pOrb.x * 10) / 10,
        y: Math.round(pOrb.y * 10) / 10,
        type: pOrb.type,
        radius: pOrb.radius,
      });
    }

    const visibleOrbs: OrbData[] = [];
    const orbRadSq = effectiveRadius * effectiveRadius;
    let lootBlips = 0;

    for (const orb of this.orbs.values()) {
      if (orb.isLoot && orb.value >= 6 && lootBlips < 24) {
        minimap.push({
          x: Math.round(orb.x),
          y: Math.round(orb.y),
          isLoot: true,
        });
        lootBlips++;
      }
      const dx = orb.x - focusX;
      const dy = orb.y - focusY;
      if (dx * dx + dy * dy <= orbRadSq) {
        visibleOrbs.push({
          id: orb.id,
          x: Math.round(orb.x * 10) / 10,
          y: Math.round(orb.y * 10) / 10,
          value: orb.value,
          color: orb.color,
          radius: orb.radius,
          isLoot: orb.isLoot,
        });
      }
    }

    let selfRank = 0;
    if (viewer && viewer.alive) {
      let higher = 0;
      for (const s of this.snakes.values()) {
        if (s.alive && !s.isDecoy && !s.isBoss && s.score > viewer.score) higher++;
      }
      selfRank = higher + 1;
    }

    const selfOutsideStorm =
      this.matchActive && viewer && viewer.alive
        ? Math.hypot(viewer.segments[0].x, viewer.segments[0].y) > this.stormRadius
        : false;

    const storm: StormState = {
      currentRadius: Math.round(this.stormRadius),
      nextRadius: Math.round(this.nextStormRadius),
      phase: this.stormPhase,
      shrinking: this.stormShrinking,
      secondsUntilShrink: this.secondsUntilShrink,
      matchRemainingSeconds: Math.max(0, Math.ceil(MATCH_DURATION_SEC - this.matchElapsedSec)),
      announcement: this.announcement,
      announcementId: this.announcementId,
      selfOutsideStorm,
    };

    const activeBoss = this.snakes.get(BOSS_ID);
    const bossAlive = Boolean(activeBoss && activeBoss.alive);
    const selfCircleProgressSec =
      bossAlive && viewer && viewer.alive
        ? Math.round((this.bossCircleTimers.get(viewer.id) || 0) * 10) / 10
        : 0;

    const boss: BossState = {
      active: bossAlive,
      defeated: this.bossDefeated,
      name: BOSS_NAME,
      hp: bossAlive ? this.bossHp : 0,
      maxHp: this.bossMaxHp,
      x: bossAlive && activeBoss ? Math.round(activeBoss.segments[0].x) : 0,
      y: bossAlive && activeBoss ? Math.round(activeBoss.segments[0].y) : 0,
      circleRadius: BOSS_CIRCLE_RADIUS,
      slayerName: this.bossSlayerName,
      announcement: this.bossAnnouncement,
      announcementId: this.bossAnnouncementId,
      selfCircleProgressSec,
    };

    return {
      roomId: this.roomId,
      serverTime: this.nowMs,
      selfId: viewer && viewer.alive ? viewer.id : null,
      snakes: visibleSnakes,
      orbs: visibleOrbs,
      powerOrbs: visiblePowerOrbs,
      leaderboard: this.leaderboardCache,
      minimap,
      killFeed: this.killFeed.slice(-4),
      playerCount: this.getHumanCount(),
      totalSnakes: this.getAliveCount(),
      selfRank,
      selfBestRank: viewer ? (viewer.bestRank === 99 ? selfRank : viewer.bestRank) : 0,
      selfSurvivalSeconds: viewer ? Math.max(0, Math.floor((this.nowMs - viewer.spawnedAt) / 1000)) : 0,
      storm,
      boss,
    };
  }
}
