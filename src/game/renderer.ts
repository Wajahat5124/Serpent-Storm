import {
  ARENA_RADIUS,
  BOSS_SURVIVE_TICK_SEC,
  ORB_COLORS,
  POWER_ORB_COLORS,
  SNAKE_SKINS,
  normalizeAngle,
  type BossState,
  type EvolutionStage,
  type OrbData,
  type PowerOrbData,
  type RoomStatePayload,
  type StormState,
  type Vec2,
} from './constants';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: string;
}

interface InterpolatedSnake {
  id: string;
  name: string;
  skinIndex: number;
  isBot: boolean;
  isDecoy: boolean;
  isBoss: boolean;
  score: number;
  kills: number;
  angle: number;
  targetAngle: number;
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
  targetSegments: Vec2[];
  lastSeenMs: number;
}

interface StarMote {
  x: number;
  y: number;
  size: number;
  alpha: number;
}

export class ArenaRenderer {
  private orbSprites: Map<string, HTMLCanvasElement> = new Map();
  private particles: Particle[] = [];
  private shockwaves: Shockwave[] = [];
  private interpSnakes: Map<string, InterpolatedSnake> = new Map();
  private stars: StarMote[] = [];

  public cameraX: number = 0;
  public cameraY: number = 0;
  public cameraZoom: number = 0.85;
  private shakeIntensity: number = 0;
  private timeSec: number = 0;
  private attractAngle: number = 0;
  private snapCameraToSelf: boolean = true;
  private lastSelfId: string | null = null;

  constructor() {
    this.buildOrbSpriteCache();
    this.seedStars();
  }

  private buildOrbSpriteCache(): void {
    const allColors = new Set<string>(ORB_COLORS);
    for (const skin of SNAKE_SKINS) {
      allColors.add(skin.primary);
      allColors.add(skin.secondary);
    }
    for (const cfg of Object.values(POWER_ORB_COLORS)) {
      allColors.add(cfg.primary);
    }

    for (const color of allColors) {
      const size = 64;
      const off = document.createElement('canvas');
      off.width = size;
      off.height = size;
      const ctx = off.getContext('2d');
      if (!ctx) continue;

      const half = size / 2;
      const grad = ctx.createRadialGradient(half, half, 2, half, half, half);
      grad.addColorStop(0, '#FFFFFF');
      grad.addColorStop(0.24, color);
      grad.addColorStop(0.55, this.hexToRgba(color, 0.35));
      grad.addColorStop(1, 'rgba(0,0,0,0)');

      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      this.orbSprites.set(color, off);
    }
  }

  private seedStars(): void {
    for (let i = 0; i < 140; i++) {
      const r = Math.sqrt(Math.random()) * (ARENA_RADIUS + 400);
      const a = Math.random() * Math.PI * 2;
      this.stars.push({
        x: Math.cos(a) * r,
        y: Math.sin(a) * r,
        size: 1 + Math.random() * 2,
        alpha: 0.12 + Math.random() * 0.25,
      });
    }
  }

  private hexToRgba(hex: string, alpha: number): string {
    const cleaned = hex.replace('#', '');
    if (cleaned.length !== 6) return `rgba(0, 245, 255, ${alpha})`;
    const r = parseInt(cleaned.slice(0, 2), 16);
    const g = parseInt(cleaned.slice(2, 4), 16);
    const b = parseInt(cleaned.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  public spawnEatParticles(x: number, y: number, color: string, isLoot: boolean): void {
    const count = isLoot ? 10 : 5;
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 260) this.particles.shift();
      const angle = Math.random() * Math.PI * 2;
      const speed = (isLoot ? 85 : 55) + Math.random() * 110;
      const life = 0.28 + Math.random() * 0.25;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life,
        maxLife: life,
        size: (isLoot ? 3.8 : 2.5) + Math.random() * 2,
        color,
      });
    }
  }

  public spawnDeathExplosion(x: number, y: number, color: string, intensity: number = 1): void {
    const count = Math.floor(28 * intensity);
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 320) this.particles.shift();
      const angle = Math.random() * Math.PI * 2;
      const speed = 70 + Math.random() * 260;
      const life = 0.45 + Math.random() * 0.45;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life,
        maxLife: life,
        size: 3 + Math.random() * 4.5,
        color: i % 3 === 0 ? '#FFFFFF' : color,
      });
    }

    this.shockwaves.push({
      x,
      y,
      radius: 16,
      maxRadius: 150 * intensity,
      alpha: 0.85,
      color,
    });

    const distToCam = Math.hypot(x - this.cameraX, y - this.cameraY);
    if (distToCam < 900) {
      this.shakeIntensity = Math.min(14, this.shakeIntensity + 8 * intensity * (1 - distToCam / 900));
    }
  }

  public spawnPowerBurst(x: number, y: number, color: string): void {
    for (let i = 0; i < 18; i++) {
      if (this.particles.length > 320) this.particles.shift();
      const angle = (i / 18) * Math.PI * 2 + Math.random() * 0.2;
      const speed = 75 + Math.random() * 145;
      const life = 0.38 + Math.random() * 0.28;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life,
        maxLife: life,
        size: 3 + Math.random() * 2.8,
        color: i % 3 === 0 ? '#FFFFFF' : color,
      });
    }
    this.shockwaves.push({
      x,
      y,
      radius: 14,
      maxRadius: 115,
      alpha: 0.9,
      color,
    });
  }

  public spawnEvolutionBurst(x: number, y: number, color: string): void {
    for (let i = 0; i < 30; i++) {
      if (this.particles.length > 340) this.particles.shift();
      const angle = (i / 30) * Math.PI * 2 + Math.random() * 0.15;
      const speed = 95 + Math.random() * 210;
      const life = 0.55 + Math.random() * 0.35;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life,
        maxLife: life,
        size: 3.4 + Math.random() * 3.5,
        color: i % 2 === 0 ? '#FFD700' : color,
      });
    }
    this.shockwaves.push({
      x,
      y,
      radius: 18,
      maxRadius: 180,
      alpha: 0.95,
      color: '#FFD700',
    });
    this.shockwaves.push({
      x,
      y,
      radius: 10,
      maxRadius: 130,
      alpha: 0.85,
      color,
    });
  }

  public spawnBossExplosion(x: number, y: number): void {
    const colors = ['#DC2626', '#FF3B30', '#FFB800', '#FF6B00', '#FFFFFF'];
    for (let i = 0; i < 64; i++) {
      if (this.particles.length > 380) this.particles.shift();
      const angle = (i / 64) * Math.PI * 2 + Math.random() * 0.2;
      const speed = 95 + Math.random() * 340;
      const life = 0.65 + Math.random() * 0.6;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life,
        maxLife: life,
        size: 4 + Math.random() * 5.5,
        color: colors[i % colors.length],
      });
    }
    this.shockwaves.push({
      x,
      y,
      radius: 26,
      maxRadius: 340,
      alpha: 1,
      color: '#DC2626',
    });
    this.shockwaves.push({
      x,
      y,
      radius: 18,
      maxRadius: 240,
      alpha: 0.95,
      color: '#FFB800',
    });
    this.shakeIntensity = Math.min(20, this.shakeIntensity + 14);
  }

  public ingestSnapshot(state: RoomStatePayload): void {
    const now = performance.now();
    const seenIds = new Set<string>();

    for (const s of state.snakes) {
      seenIds.add(s.id);
      const existing = this.interpSnakes.get(s.id);
      if (!existing) {
        this.interpSnakes.set(s.id, {
          id: s.id,
          name: s.name,
          skinIndex: s.skinIndex,
          isBot: s.isBot,
          isDecoy: Boolean(s.isDecoy),
          isBoss: Boolean(s.isBoss),
          score: s.score,
          kills: s.kills,
          angle: s.angle,
          targetAngle: s.angle,
          boosting: s.boosting,
          invulnerable: s.invulnerable,
          radius: s.radius,
          evolution: s.evolution || 'hatchling',
          hasShield: Boolean(s.hasShield),
          magnetRemainingSec: s.magnetRemainingSec || 0,
          splitRemainingSec: s.splitRemainingSec || 0,
          slowRemainingSec: s.slowRemainingSec || 0,
          isSlowed: Boolean(s.isSlowed),
          segments: s.segments.map((p) => ({ x: p.x, y: p.y })),
          targetSegments: s.segments.map((p) => ({ x: p.x, y: p.y })),
          lastSeenMs: now,
        });
      } else {
        existing.name = s.name;
        existing.skinIndex = s.skinIndex;
        existing.isDecoy = Boolean(s.isDecoy);
        existing.isBoss = Boolean(s.isBoss);
        existing.score = s.score;
        existing.kills = s.kills;
        existing.targetAngle = s.angle;
        existing.boosting = s.boosting;
        existing.invulnerable = s.invulnerable;
        existing.radius = s.radius;
        existing.evolution = s.evolution || 'hatchling';
        existing.hasShield = Boolean(s.hasShield);
        existing.magnetRemainingSec = s.magnetRemainingSec || 0;
        existing.splitRemainingSec = s.splitRemainingSec || 0;
        existing.slowRemainingSec = s.slowRemainingSec || 0;
        existing.isSlowed = Boolean(s.isSlowed);
        existing.targetSegments = s.segments;
        existing.lastSeenMs = now;

        while (existing.segments.length < s.segments.length) {
          const tail = existing.segments[existing.segments.length - 1] || s.segments[0];
          existing.segments.push({ x: tail.x, y: tail.y });
        }
        if (existing.segments.length > s.segments.length) {
          existing.segments.length = s.segments.length;
        }
      }
    }

    for (const [id, snake] of this.interpSnakes.entries()) {
      if (!seenIds.has(id) && now - snake.lastSeenMs > 120) {
        this.interpSnakes.delete(id);
      }
    }
  }

  public requestCameraSnap(): void {
    this.snapCameraToSelf = true;
    this.lastSelfId = null;
  }

  public reset(): void {
    this.interpSnakes.clear();
    this.particles = [];
    this.shockwaves = [];
    this.shakeIntensity = 0;
    this.snapCameraToSelf = true;
    this.lastSelfId = null;
  }

  public render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    state: RoomStatePayload | null,
    dt: number,
    isPlaying: boolean
  ): void {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    this.timeSec += safeDt;

    // 1. Interpolate snakes smoothly toward latest server positions
    const lerpFactor = Math.min(1, safeDt * 18);
    for (const snake of this.interpSnakes.values()) {
      const aDiff = normalizeAngle(snake.targetAngle - snake.angle);
      snake.angle = normalizeAngle(snake.angle + aDiff * Math.min(1, safeDt * 16));

      for (let i = 0; i < snake.segments.length; i++) {
        const cur = snake.segments[i];
        const tgt = snake.targetSegments[i];
        if (!tgt) continue;
        const dx = tgt.x - cur.x;
        const dy = tgt.y - cur.y;
        if (dx * dx + dy * dy > 220 * 220) {
          cur.x = tgt.x;
          cur.y = tgt.y;
        } else {
          cur.x += dx * lerpFactor;
          cur.y += dy * lerpFactor;
        }
      }

      // Emit subtle boost trail sparks
      if (snake.boosting && Math.random() < 0.45 && snake.segments.length > 3) {
        const tail = snake.segments[snake.segments.length - 1];
        const skin = SNAKE_SKINS[snake.skinIndex] || SNAKE_SKINS[0];
        if (this.particles.length < 280) {
          this.particles.push({
            x: tail.x + (Math.random() - 0.5) * snake.radius,
            y: tail.y + (Math.random() - 0.5) * snake.radius,
            vx: -Math.cos(snake.angle) * (40 + Math.random() * 50),
            vy: -Math.sin(snake.angle) * (40 + Math.random() * 50),
            life: 0.28,
            maxLife: 0.28,
            size: 2.2 + Math.random() * 2,
            color: skin.accent,
          });
        }
      }

      // Storm Wyrm Boss & Dragon Evolution ember trails
      if (snake.isBoss && snake.segments.length > 4 && Math.random() < 0.8) {
        const idx = Math.floor(Math.random() * snake.segments.length);
        const pt = snake.segments[idx];
        const bossColors = ['#DC2626', '#7F1D1D', '#FF3B30', '#18050A'];
        if (this.particles.length < 340) {
          this.particles.push({
            x: pt.x + (Math.random() - 0.5) * snake.radius * 1.6,
            y: pt.y + (Math.random() - 0.5) * snake.radius * 1.6,
            vx: (Math.random() - 0.5) * 55 - Math.cos(snake.angle) * 32,
            vy: (Math.random() - 0.5) * 55 - Math.sin(snake.angle) * 32,
            life: 0.42 + Math.random() * 0.3,
            maxLife: 0.72,
            size: 3.6 + Math.random() * 4,
            color: bossColors[Math.floor(Math.random() * bossColors.length)],
          });
        }
      } else if (snake.evolution === 'dragon' && snake.segments.length > 4 && Math.random() < 0.65) {
        const idx =
          Math.random() < 0.55
            ? snake.segments.length - 1
            : Math.floor(Math.random() * snake.segments.length);
        const pt = snake.segments[idx];
        const fireColors = ['#FF6B00', '#FFD700', '#FF3B1F', '#FFF3B0'];
        if (this.particles.length < 320) {
          this.particles.push({
            x: pt.x + (Math.random() - 0.5) * snake.radius * 1.4,
            y: pt.y + (Math.random() - 0.5) * snake.radius * 1.4,
            vx: (Math.random() - 0.5) * 45 - Math.cos(snake.angle) * 28,
            vy: (Math.random() - 0.5) * 45 - Math.sin(snake.angle) * 28,
            life: 0.36 + Math.random() * 0.28,
            maxLife: 0.64,
            size: 2.8 + Math.random() * 3.2,
            color: fireColors[Math.floor(Math.random() * fireColors.length)],
          });
        }
      }
    }

    // 2. Update camera follow & smooth dynamic zoom-out as player grows
    const selfSnake = state?.selfId ? this.interpSnakes.get(state.selfId) : null;
    const minViewport = Math.min(width, height);
    const mobileScale = minViewport < 600 ? 0.78 : 1.0;

    if (isPlaying && selfSnake && selfSnake.segments.length > 0) {
      const head = selfSnake.segments[0];
      const growthZoom = Math.max(0.46, Math.min(1.06, 1.18 - Math.pow(selfSnake.score, 0.24) * 0.155));
      const targetZoom = growthZoom * mobileScale;

      const distToHead = Math.hypot(head.x - this.cameraX, head.y - this.cameraY);
      const isNewSpawn = this.snapCameraToSelf || this.lastSelfId !== selfSnake.id || distToHead > 850;
      if (isNewSpawn) {
        this.cameraX = head.x;
        this.cameraY = head.y;
        this.cameraZoom = targetZoom;
        this.snapCameraToSelf = false;
        this.lastSelfId = selfSnake.id;
      } else {
        const camLerp = Math.min(1, safeDt * 10.5);
        this.cameraX += (head.x - this.cameraX) * camLerp;
        this.cameraY += (head.y - this.cameraY) * camLerp;
        this.cameraZoom += (targetZoom - this.cameraZoom) * Math.min(1, safeDt * 3.5);
      }
    } else {
      // Smooth scenic orbit over live arena during lobby / game over
      this.attractAngle += safeDt * 0.085;
      const targetX = Math.cos(this.attractAngle) * 520;
      const targetY = Math.sin(this.attractAngle * 0.7) * 420;
      this.cameraX += (targetX - this.cameraX) * Math.min(1, safeDt * 1.4);
      this.cameraY += (targetY - this.cameraY) * Math.min(1, safeDt * 1.4);
      const targetZoom = 0.68 * mobileScale;
      this.cameraZoom += (targetZoom - this.cameraZoom) * Math.min(1, safeDt * 2);
    }

    // Screen shake decay
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeIntensity > 0.1) {
      shakeX = (Math.random() - 0.5) * this.shakeIntensity;
      shakeY = (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity *= Math.pow(0.05, safeDt);
    } else {
      this.shakeIntensity = 0;
    }

    // 3. Clear backdrop
    ctx.fillStyle = '#060812';
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.translate(width / 2 + shakeX, height / 2 + shakeY);
    ctx.scale(this.cameraZoom, this.cameraZoom);
    ctx.translate(-this.cameraX, -this.cameraY);

    const viewHalfW = width / (2 * this.cameraZoom) + 180;
    const viewHalfH = height / (2 * this.cameraZoom) + 180;

    // 4. Draw subtle dark neon grid & star motes
    this.drawArenaFloor(ctx, viewHalfW, viewHalfH);

    // 5. Draw glowing food orbs + special Power Orbs
    if (state) {
      this.drawOrbs(ctx, state.orbs, viewHalfW, viewHalfH);
      if (state.powerOrbs && state.powerOrbs.length > 0) {
        this.drawPowerOrbs(ctx, state.powerOrbs, viewHalfW, viewHalfH);
      }
    }

    // 6. Draw glowing circular arena border, shrinking Battle Royale storm wall & Boss Circle
    this.drawArenaBorder(ctx);
    if (state?.storm) {
      this.drawStormWall(ctx, state.storm);
    }
    if (state?.boss?.active) {
      this.drawBossCircle(ctx, state.boss, selfSnake);
    }

    // 7. Draw shockwaves & particles
    this.updateAndDrawEffects(ctx, safeDt);

    // 8. Draw all snakes (others first, player on top)
    const leaderId = state && state.leaderboard.length > 0 ? state.leaderboard[0].id : null;
    for (const snake of this.interpSnakes.values()) {
      if (snake.id === state?.selfId) continue;
      this.drawSnake(ctx, snake, snake.id === leaderId, false);
    }
    if (selfSnake) {
      this.drawSnake(ctx, selfSnake, selfSnake.id === leaderId, true);
    }

    ctx.restore();

    // 9. Pulsing storm damage vignette OR red border proximity vignette
    if (isPlaying && state?.storm.selfOutsideStorm) {
      const pulse = 0.65 + 0.35 * Math.sin(this.timeSec * 11);
      const vig = ctx.createRadialGradient(
        width / 2,
        height / 2,
        Math.min(width, height) * 0.22,
        width / 2,
        height / 2,
        Math.max(width, height) * 0.7
      );
      vig.addColorStop(0, 'rgba(168, 85, 247, 0)');
      vig.addColorStop(1, `rgba(192, 38, 211, ${(0.44 * pulse).toFixed(3)})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, width, height);
    } else if (isPlaying && selfSnake && selfSnake.segments.length > 0) {
      const dist = Math.hypot(selfSnake.segments[0].x, selfSnake.segments[0].y);
      const safeR = state?.storm ? state.storm.currentRadius : ARENA_RADIUS;
      const warnStart = safeR - 360;
      if (dist > warnStart) {
        const danger = Math.min(1, (dist - warnStart) / 360);
        const pulse = 0.65 + 0.35 * Math.sin(this.timeSec * 9);
        const vig = ctx.createRadialGradient(
          width / 2,
          height / 2,
          Math.min(width, height) * 0.25,
          width / 2,
          height / 2,
          Math.max(width, height) * 0.7
        );
        vig.addColorStop(0, 'rgba(255, 30, 80, 0)');
        vig.addColorStop(1, `rgba(255, 30, 80, ${(danger * 0.34 * pulse).toFixed(3)})`);
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, width, height);
      }
    }
  }

  private drawArenaFloor(ctx: CanvasRenderingContext2D, viewHalfW: number, viewHalfH: number): void {
    // Subtle dark gradient outside arena
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, ARENA_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = '#090D1C';
    ctx.fill();
    ctx.clip();

    // Neon coordinate grid
    const gridStep = 100;
    const minX = Math.floor((this.cameraX - viewHalfW) / gridStep) * gridStep;
    const maxX = Math.ceil((this.cameraX + viewHalfW) / gridStep) * gridStep;
    const minY = Math.floor((this.cameraY - viewHalfH) / gridStep) * gridStep;
    const maxY = Math.ceil((this.cameraY + viewHalfH) / gridStep) * gridStep;

    ctx.beginPath();
    for (let x = minX; x <= maxX; x += gridStep) {
      ctx.moveTo(x, minY);
      ctx.lineTo(x, maxY);
    }
    for (let y = minY; y <= maxY; y += gridStep) {
      ctx.moveTo(minX, y);
      ctx.lineTo(maxX, y);
    }
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.065)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Major accent grid intersections every 500 units
    const majorStep = 500;
    const majMinX = Math.floor((this.cameraX - viewHalfW) / majorStep) * majorStep;
    const majMaxX = Math.ceil((this.cameraX + viewHalfW) / majorStep) * majorStep;
    const majMinY = Math.floor((this.cameraY - viewHalfH) / majorStep) * majorStep;
    const majMaxY = Math.ceil((this.cameraY + viewHalfH) / majorStep) * majorStep;

    ctx.beginPath();
    for (let x = majMinX; x <= majMaxX; x += majorStep) {
      ctx.moveTo(x, majMinY);
      ctx.lineTo(x, majMaxY);
    }
    for (let y = majMinY; y <= majMaxY; y += majorStep) {
      ctx.moveTo(majMinX, y);
      ctx.lineTo(majMaxX, y);
    }
    ctx.strokeStyle = 'rgba(99, 102, 241, 0.14)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Subtle concentric arena rings
    ctx.strokeStyle = 'rgba(0, 245, 255, 0.05)';
    ctx.lineWidth = 2;
    for (const r of [750, 1500, 2200]) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Subtle background motes
    ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
    for (let i = 0; i < this.stars.length; i++) {
      const st = this.stars[i];
      if (
        Math.abs(st.x - this.cameraX) > viewHalfW ||
        Math.abs(st.y - this.cameraY) > viewHalfH
      ) {
        continue;
      }
      ctx.globalAlpha = st.alpha;
      ctx.fillRect(st.x, st.y, st.size, st.size);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  private drawArenaBorder(ctx: CanvasRenderingContext2D): void {
    const pulse = 0.72 + 0.28 * Math.sin(this.timeSec * 3.5);

    // Outer hazard wash
    ctx.beginPath();
    ctx.arc(0, 0, ARENA_RADIUS + 18, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 42, 109, ${(0.22 * pulse).toFixed(3)})`;
    ctx.lineWidth = 36;
    ctx.stroke();

    // Mid neon bloom
    ctx.beginPath();
    ctx.arc(0, 0, ARENA_RADIUS + 4, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 59, 107, ${(0.55 * pulse).toFixed(3)})`;
    ctx.lineWidth = 10;
    ctx.stroke();

    // Crisp hot core ring
    ctx.beginPath();
    ctx.arc(0, 0, ARENA_RADIUS, 0, Math.PI * 2);
    ctx.strokeStyle = '#FF5277';
    ctx.lineWidth = 3.5;
    ctx.stroke();
  }

  private drawStormWall(ctx: CanvasRenderingContext2D, storm: StormState): void {
    const r = storm.currentRadius;
    const nextR = storm.nextRadius;
    const pulse = 0.75 + 0.25 * Math.sin(this.timeSec * (storm.shrinking ? 7.5 : 3.2));

    // Next safe circle dashed white preview ring
    if (nextR > 0 && nextR < r - 8) {
      ctx.save();
      ctx.setLineDash([18, 16]);
      ctx.beginPath();
      ctx.arc(0, 0, nextR, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }

    // Only draw active storm wash & glowing storm wall once storm starts or has shrunk
    if (r < ARENA_RADIUS - 2 || storm.shrinking) {
      // Shaded hazardous storm zone outside safe circle
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, ARENA_RADIUS + 40, 0, Math.PI * 2);
      ctx.arc(0, 0, Math.max(10, r), 0, Math.PI * 2, true);
      ctx.fillStyle = `rgba(126, 34, 206, ${(0.24 + 0.06 * pulse).toFixed(3)})`;
      ctx.fill('evenodd');

      // Outer glowing storm aura
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(10, r + 14), 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(192, 38, 211, ${(0.34 * pulse).toFixed(3)})`;
      ctx.lineWidth = 32;
      ctx.stroke();

      // Inner bright storm plasma ring
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(10, r + 2), 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(217, 70, 239, ${(0.72 * pulse).toFixed(3)})`;
      ctx.lineWidth = 10;
      ctx.stroke();

      // Razor-sharp luminous white-violet wall edge
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(10, r), 0, Math.PI * 2);
      ctx.strokeStyle = '#F5D0FE';
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawBossCircle(
    ctx: CanvasRenderingContext2D,
    boss: BossState,
    selfSnake: InterpolatedSnake | null | undefined
  ): void {
    const bossEntity = this.interpSnakes.get('boss_storm_wyrm');
    const bx = bossEntity && bossEntity.segments.length > 0 ? bossEntity.segments[0].x : boss.x;
    const by = bossEntity && bossEntity.segments.length > 0 ? bossEntity.segments[0].y : boss.y;
    const r = boss.circleRadius;
    const pulse = 0.72 + 0.28 * Math.sin(this.timeSec * 4.5);

    ctx.save();
    // Subtle dark crimson threat zone fill
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(153, 27, 27, ${(0.075 * pulse).toFixed(3)})`;
    ctx.fill();

    // Rotating dashed warning perimeter
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(this.timeSec * 0.35);
    ctx.setLineDash([22, 14]);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(239, 68, 68, ${(0.62 * pulse).toFixed(3)})`;
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.restore();

    // If player is surviving inside the boss circle, draw progress arc around player's head
    if (boss.selfCircleProgressSec > 0 && selfSnake && selfSnake.segments.length > 0) {
      const sh = selfSnake.segments[0];
      const frac = Math.min(1, boss.selfCircleProgressSec / BOSS_SURVIVE_TICK_SEC);
      ctx.beginPath();
      ctx.arc(
        sh.x,
        sh.y,
        selfSnake.radius + 19,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * frac
      );
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 3.5;
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawOrbs(
    ctx: CanvasRenderingContext2D,
    orbs: OrbData[],
    viewHalfW: number,
    viewHalfH: number
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < orbs.length; i++) {
      const orb = orbs[i];
      if (
        Math.abs(orb.x - this.cameraX) > viewHalfW ||
        Math.abs(orb.y - this.cameraY) > viewHalfH
      ) {
        continue;
      }
      const sprite = this.orbSprites.get(orb.color) || this.orbSprites.get(ORB_COLORS[0]);
      if (!sprite) continue;

      const wobble = 1 + 0.14 * Math.sin(this.timeSec * 4.5 + orb.id * 0.7);
      const drawSize = orb.radius * (orb.isLoot ? 4.4 : 3.7) * wobble;
      ctx.drawImage(sprite, orb.x - drawSize / 2, orb.y - drawSize / 2, drawSize, drawSize);
    }
    ctx.restore();
  }

  private drawPowerOrbs(
    ctx: CanvasRenderingContext2D,
    powerOrbs: PowerOrbData[],
    viewHalfW: number,
    viewHalfH: number
  ): void {
    for (let i = 0; i < powerOrbs.length; i++) {
      const orb = powerOrbs[i];
      if (
        Math.abs(orb.x - this.cameraX) > viewHalfW + 40 ||
        Math.abs(orb.y - this.cameraY) > viewHalfH + 40
      ) {
        continue;
      }

      const cfg = POWER_ORB_COLORS[orb.type];
      const pulse = 1 + 0.12 * Math.sin(this.timeSec * 4.2 + orb.id);
      const r = orb.radius * pulse;

      // Soft additive halo
      const sprite = this.orbSprites.get(cfg.primary);
      if (sprite) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const haloSize = r * 5.6;
        ctx.drawImage(sprite, orb.x - haloSize / 2, orb.y - haloSize / 2, haloSize, haloSize);
        ctx.restore();
      }

      ctx.save();
      ctx.translate(orb.x, orb.y);

      // Rotating dashed outer energy ring
      ctx.save();
      ctx.rotate(this.timeSec * 1.4 + orb.id);
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, r + 7, 0, Math.PI * 2);
      ctx.strokeStyle = cfg.primary;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.restore();

      // Core orb disc
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = '#090F22';
      ctx.fill();
      ctx.fillStyle = this.hexToRgba(cfg.primary, 0.32);
      ctx.fill();
      ctx.strokeStyle = cfg.primary;
      ctx.lineWidth = 2.6;
      ctx.stroke();

      // Crisp centered emblem per power type
      ctx.strokeStyle = '#FFFFFF';
      ctx.fillStyle = '#FFFFFF';
      ctx.lineWidth = 2.1;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (orb.type === 'shield') {
        // Shield crest
        ctx.beginPath();
        ctx.moveTo(0, -8);
        ctx.lineTo(7, -4.8);
        ctx.lineTo(6.2, 2.2);
        ctx.quadraticCurveTo(0, 8.8, 0, 8.8);
        ctx.quadraticCurveTo(0, 8.8, -6.2, 2.2);
        ctx.lineTo(-7, -4.8);
        ctx.closePath();
        ctx.fillStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.fill();
        ctx.stroke();
      } else if (orb.type === 'magnet') {
        // U-shaped magnet
        ctx.beginPath();
        ctx.arc(0, 1, 5.5, 0, Math.PI, false);
        ctx.moveTo(-5.5, 1);
        ctx.lineTo(-5.5, -5.5);
        ctx.moveTo(5.5, 1);
        ctx.lineTo(5.5, -5.5);
        ctx.stroke();
        ctx.strokeStyle = '#F5D0FE';
        ctx.beginPath();
        ctx.moveTo(-7.2, -5.5);
        ctx.lineTo(-3.8, -5.5);
        ctx.moveTo(3.8, -5.5);
        ctx.lineTo(7.2, -5.5);
        ctx.stroke();
      } else if (orb.type === 'split') {
        // Split / twin forks emblem
        ctx.beginPath();
        ctx.moveTo(0, 7);
        ctx.lineTo(0, 0);
        ctx.lineTo(-5.5, -5.5);
        ctx.moveTo(0, 0);
        ctx.lineTo(5.5, -5.5);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(-5.5, -5.5, 2.1, 0, Math.PI * 2);
        ctx.arc(5.5, -5.5, 2.1, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Slow / hourglass emblem
        ctx.beginPath();
        ctx.moveTo(-5.5, -6.5);
        ctx.lineTo(5.5, -6.5);
        ctx.lineTo(0, 0);
        ctx.lineTo(5.5, 6.5);
        ctx.lineTo(-5.5, 6.5);
        ctx.lineTo(0, 0);
        ctx.closePath();
        ctx.fillStyle = 'rgba(250, 204, 21, 0.45)';
        ctx.fill();
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  private updateAndDrawEffects(ctx: CanvasRenderingContext2D, dt: number): void {
    // Shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.radius += (sw.maxRadius - sw.radius) * Math.min(1, dt * 8);
      sw.alpha -= dt * 1.9;
      if (sw.alpha <= 0.02) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.strokeStyle = this.hexToRgba(sw.color, sw.alpha);
      ctx.lineWidth = 3.5 * sw.alpha;
      ctx.stroke();
    }

    // Particles
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      const t = p.life / p.maxLife;
      ctx.globalAlpha = t;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * t), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  private drawSnake(
    ctx: CanvasRenderingContext2D,
    snake: InterpolatedSnake,
    isLeader: boolean,
    isSelf: boolean
  ): void {
    const segs = snake.segments;
    if (segs.length < 2) return;

    const skin = SNAKE_SKINS[snake.skinIndex] || SNAKE_SKINS[0];
    const baseRadius = snake.radius;
    const evolution = snake.evolution || 'hatchling';

    ctx.save();
    if (snake.invulnerable) {
      ctx.globalAlpha = 0.58 + 0.32 * Math.sin(this.timeSec * 16);
    } else if (snake.isDecoy) {
      ctx.globalAlpha = 0.86;
    }

    // 1. Soft outer neon bloom spline (fast single stroke, no per-segment shadowBlur!)
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(segs[0].x, segs[0].y);
    for (let i = 1; i < segs.length; i += 2) {
      ctx.lineTo(segs[i].x, segs[i].y);
    }
    const lastSeg = segs[segs.length - 1];
    ctx.lineTo(lastSeg.x, lastSeg.y);

    const isBoss = Boolean(snake.isBoss);

    // Storm Wyrm Boss & Dragon Evolution outer aura glow
    if (isBoss) {
      const bossPulse = 0.78 + 0.22 * Math.sin(this.timeSec * 7.5);
      ctx.strokeStyle = `rgba(185, 28, 28, ${(0.42 * bossPulse).toFixed(3)})`;
      ctx.lineWidth = baseRadius * 3.4;
      ctx.stroke();

      ctx.strokeStyle = `rgba(239, 68, 68, ${(0.3 * bossPulse).toFixed(3)})`;
      ctx.lineWidth = baseRadius * 2.55;
      ctx.stroke();
    } else if (evolution === 'dragon') {
      const firePulse = 0.8 + 0.2 * Math.sin(this.timeSec * 9);
      ctx.strokeStyle = `rgba(255, 92, 0, ${(0.34 * firePulse).toFixed(3)})`;
      ctx.lineWidth = baseRadius * 3.85;
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 210, 40, ${(0.24 * firePulse).toFixed(3)})`;
      ctx.lineWidth = baseRadius * 2.8;
      ctx.stroke();
    }

    if (!isBoss) {
      if (snake.boosting) {
        ctx.strokeStyle = this.hexToRgba(skin.primary, 0.34);
        ctx.lineWidth = baseRadius * 3.35;
        ctx.stroke();

        ctx.strokeStyle = this.hexToRgba(skin.accent, 0.25);
        ctx.lineWidth = baseRadius * 2.45;
        ctx.stroke();
      } else {
        ctx.strokeStyle = this.hexToRgba(skin.primary, 0.16);
        ctx.lineWidth = baseRadius * 2.65;
        ctx.stroke();
      }
    }

    // 1b. Wyvern (250-499), Dragon (500+) & Boss swept wings / pectoral fins behind head
    if ((isBoss || evolution === 'wyvern' || evolution === 'dragon') && segs.length >= 6) {
      this.drawEvolutionWings(ctx, snake, skin, isBoss ? 'dragon' : evolution === 'dragon' ? 'dragon' : 'wyvern');
    }

    // 2. Draw tapered overlapping body segments from tail to head
    const total = segs.length;
    const stride = total > 140 ? 2 : 1;
    for (let i = total - 1; i >= 0; i -= stride) {
      const pt = segs[i];
      const tailFactor = i > total - 8 ? Math.max(0.45, (total - i) / 8) : 1;
      const segR = baseRadius * tailFactor;

      let fill = skin.primary;
      if (isBoss) {
        // Dark red & obsidian black armored plates for Storm Wyrm
        const band = Math.floor(i / 3) % 3;
        fill = band === 0 ? '#11060A' : band === 1 ? '#7F1D1D' : '#1E080F';
      } else if (skin.pattern === 'striped') {
        fill = Math.floor(i / 3) % 2 === 0 ? skin.primary : skin.secondary;
      } else if (skin.pattern === 'pulse') {
        const wave = Math.sin(i * 0.45 - this.timeSec * (snake.boosting ? 14 : 6));
        fill = wave > 0.25 ? skin.accent : i % 2 === 0 ? skin.primary : skin.secondary;
      } else {
        fill = i % 4 < 2 ? skin.primary : skin.secondary;
      }

      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, segR, 0, Math.PI * 2);
      ctx.fill();

      if (isBoss && i % 2 === 0) {
        ctx.strokeStyle = 'rgba(220, 38, 38, 0.55)';
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }

      // Specular dorsal highlight on alternating segments for rich depth
      if (i % 3 === 0) {
        ctx.fillStyle = isBoss
          ? 'rgba(239, 68, 68, 0.36)'
          : snake.boosting
          ? 'rgba(255, 255, 255, 0.34)'
          : 'rgba(255, 255, 255, 0.16)';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, segR * 0.48, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 2b. Boss / Serpent / Wyvern / Dragon: Luminous glowing dorsal stripe along spine
    if ((isBoss || evolution !== 'hatchling') && segs.length >= 4) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(segs[1].x, segs[1].y);
      const endIdx = Math.max(2, segs.length - 3);
      for (let i = 2; i < endIdx; i += 2) {
        ctx.lineTo(segs[i].x, segs[i].y);
      }
      ctx.lineTo(segs[endIdx].x, segs[endIdx].y);

      const stripePulse = 0.72 + 0.28 * Math.sin(this.timeSec * 6.5);
      ctx.strokeStyle = isBoss
        ? `rgba(220, 38, 38, ${(0.88 * stripePulse).toFixed(3)})`
        : evolution === 'dragon'
        ? `rgba(255, 196, 0, ${(0.72 * stripePulse).toFixed(3)})`
        : this.hexToRgba(skin.accent, 0.58 * stripePulse);
      ctx.lineWidth = Math.max(4, baseRadius * 0.44);
      ctx.stroke();

      ctx.strokeStyle = isBoss
        ? 'rgba(254, 202, 202, 0.85)'
        : evolution === 'dragon'
        ? 'rgba(255, 248, 210, 0.85)'
        : 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = Math.max(2, baseRadius * 0.18);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Head + expressive directional eyes
    const head = segs[0];
    const headR = baseRadius * 1.08;
    const cosA = Math.cos(snake.angle);
    const sinA = Math.sin(snake.angle);
    const perpX = -sinA;
    const perpY = cosA;

    // Boss & Dragon Evolution: Swept-back curved horns on the head
    if (isBoss || evolution === 'dragon') {
      ctx.save();
      ctx.translate(head.x, head.y);
      ctx.rotate(snake.angle);
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(-headR * 0.08, side * headR * 0.58);
        ctx.quadraticCurveTo(
          -headR * 0.9,
          side * headR * 1.48,
          -headR * (isBoss ? 1.95 : 1.72),
          side * headR * 1.22
        );
        ctx.quadraticCurveTo(
          -headR * 0.95,
          side * headR * 0.98,
          -headR * 0.42,
          side * headR * 0.34
        );
        ctx.closePath();
        ctx.fillStyle = isBoss ? '#22060B' : '#FFE4A0';
        ctx.fill();
        ctx.strokeStyle = isBoss ? '#EF4444' : '#FF7A00';
        ctx.lineWidth = isBoss ? 3 : 2;
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.fillStyle = isBoss ? '#140509' : skin.primary;
    ctx.beginPath();
    ctx.arc(head.x, head.y, headR, 0, Math.PI * 2);
    ctx.fill();

    // Subtle bright rim on head
    ctx.strokeStyle = isBoss ? '#EF4444' : evolution === 'dragon' ? '#FFD166' : skin.accent;
    ctx.lineWidth = isBoss ? 3.5 : isSelf ? 2.4 : evolution === 'dragon' ? 2.0 : 1.2;
    ctx.stroke();

    // Active Power Visuals around the snake head
    if (snake.hasShield) {
      const shieldPulse = 0.75 + 0.25 * Math.sin(this.timeSec * 8);
      ctx.save();
      ctx.beginPath();
      ctx.arc(head.x, head.y, headR + 11, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(56, 189, 248, ${(0.18 * shieldPulse).toFixed(3)})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(125, 211, 252, ${(0.92 * shieldPulse).toFixed(3)})`;
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(head.x, head.y, headR + 16, this.timeSec * 2, this.timeSec * 2 + Math.PI * 2);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.58)';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.restore();
    }

    if (snake.magnetRemainingSec > 0) {
      ctx.save();
      const wave1 = 1 - ((this.timeSec * 1.3) % 1);
      const wave2 = 1 - ((this.timeSec * 1.3 + 0.5) % 1);
      for (const w of [wave1, wave2]) {
        const mr = headR + 18 + w * 95;
        ctx.beginPath();
        ctx.arc(head.x, head.y, mr, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(192, 132, 252, ${((1 - w) * 0.52).toFixed(3)})`;
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }
      ctx.restore();
    }

    if (snake.isSlowed) {
      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(head.x, head.y, headR + 7, -this.timeSec * 2.5, -this.timeSec * 2.5 + Math.PI * 2);
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();
    } else if (snake.slowRemainingSec > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(head.x, head.y, headR + 8, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.65)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // Subtle directional nose indicator & spawn shield ring for player snake
    if (isSelf) {
      const arrowDist = headR + 14;
      const ax = head.x + Math.cos(snake.angle) * arrowDist;
      const ay = head.y + Math.sin(snake.angle) * arrowDist;
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(snake.angle);
      ctx.fillStyle = this.hexToRgba(skin.accent, 0.75);
      ctx.beginPath();
      ctx.moveTo(6, 0);
      ctx.lineTo(-4, -4.5);
      ctx.lineTo(-2, 0);
      ctx.lineTo(-4, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      if (snake.invulnerable) {
        ctx.beginPath();
        ctx.arc(head.x, head.y, headR + 10, 0, Math.PI * 2);
        ctx.strokeStyle = this.hexToRgba(skin.accent, 0.65);
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }
    }

    // Eyes positioned forward-left and forward-right
    const eyeForward = headR * 0.42;
    const eyeSpread = headR * 0.52;
    const eyeRadius = Math.max(3.6, headR * 0.34);
    const pupilRadius = eyeRadius * 0.52;

    for (const side of [-1, 1]) {
      const ex = head.x + cosA * eyeForward + perpX * eyeSpread * side;
      const ey = head.y + sinA * eyeForward + perpY * eyeSpread * side;

      // Sclera (glowing crimson eyes for Storm Wyrm, warm golden for Dragons)
      ctx.fillStyle = isBoss ? '#FF2A2A' : evolution === 'dragon' ? '#FFF3B0' : '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ex, ey, eyeRadius, 0, Math.PI * 2);
      ctx.fill();

      // Pupil tracking steering angle
      const px = ex + cosA * (eyeRadius * 0.34);
      const py = ey + sinA * (eyeRadius * 0.34);
      ctx.fillStyle = isBoss ? '#180205' : '#090D1C';
      ctx.beginPath();
      ctx.arc(px, py, pupilRadius, 0, Math.PI * 2);
      ctx.fill();

      // Tiny glint
      ctx.fillStyle = isBoss ? '#FCA5A5' : '#FFFFFF';
      ctx.beginPath();
      ctx.arc(px - pupilRadius * 0.25, py - pupilRadius * 0.25, pupilRadius * 0.28, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Floating Name Label + Leader Crown / Boss Title
    ctx.globalAlpha = 0.95;
    const labelY = head.y - headR - (snake.hasShield ? 20 : isBoss ? 18 : 14);
    ctx.font = isBoss
      ? `800 20px "Space Grotesk", "Plus Jakarta Sans", sans-serif`
      : `600 ${Math.max(12, Math.min(16, 11 + headR * 0.14))}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';

    const labelText = isBoss ? `☠️ ${snake.name}` : isLeader ? `👑 ${snake.name}` : snake.name;
    ctx.lineWidth = isBoss ? 4.5 : 3.5;
    ctx.strokeStyle = 'rgba(6, 8, 18, 0.92)';
    ctx.strokeText(labelText, head.x, labelY);
    ctx.fillStyle = isBoss ? '#FCA5A5' : isSelf ? '#FFFFFF' : '#E2E8F0';
    ctx.fillText(labelText, head.x, labelY);

    ctx.restore();
  }

  private drawEvolutionWings(
    ctx: CanvasRenderingContext2D,
    snake: InterpolatedSnake,
    skin: (typeof SNAKE_SKINS)[number],
    evolution: 'wyvern' | 'dragon'
  ): void {
    const segs = snake.segments;
    const anchorIdx = Math.min(3, segs.length - 2);
    const anchor = segs[anchorIdx];
    const prev = segs[Math.max(0, anchorIdx - 1)];
    const neckAngle = Math.atan2(prev.y - anchor.y, prev.x - anchor.x);
    const flap = Math.sin(this.timeSec * (snake.boosting ? 11 : 5.5) + snake.skinIndex) * 0.16;

    const isDragon = evolution === 'dragon';
    const span = snake.radius * (isDragon ? 2.85 : 2.15);
    const chord = snake.radius * (isDragon ? 2.4 : 1.7);

    ctx.save();
    ctx.translate(anchor.x, anchor.y);
    ctx.rotate(neckAngle);

    for (const side of [-1, 1]) {
      ctx.save();
      ctx.rotate(side * flap);
      ctx.beginPath();
      ctx.moveTo(snake.radius * 0.25, side * snake.radius * 0.45);
      ctx.quadraticCurveTo(
        -chord * 0.15,
        side * (span * 0.92),
        -chord * 0.72,
        side * (span * 1.12)
      );
      if (isDragon) {
        // Scalloped dragon wing trailing edge
        ctx.quadraticCurveTo(-chord * 0.95, side * (span * 0.7), -chord * 1.22, side * (span * 0.78));
        ctx.quadraticCurveTo(-chord * 1.05, side * (span * 0.35), -chord * 0.98, side * snake.radius * 0.45);
      } else {
        // Sleek swept wyvern fin/wing edge
        ctx.quadraticCurveTo(-chord * 0.95, side * (span * 0.45), -chord * 0.85, side * snake.radius * 0.4);
      }
      ctx.closePath();

      const isBoss = Boolean(snake.isBoss);
      ctx.fillStyle = isBoss
        ? 'rgba(153, 27, 27, 0.56)'
        : isDragon
        ? 'rgba(255, 115, 0, 0.42)'
        : this.hexToRgba(skin.primary, 0.34);
      ctx.fill();
      ctx.strokeStyle = isBoss ? '#EF4444' : isDragon ? '#FFD166' : skin.accent;
      ctx.lineWidth = isBoss ? 3 : isDragon ? 2.2 : 1.7;
      ctx.stroke();

      // Inner wing rib for extra detail
      ctx.beginPath();
      ctx.moveTo(0, side * snake.radius * 0.5);
      ctx.lineTo(-chord * 0.65, side * (span * 0.96));
      ctx.strokeStyle = isBoss
        ? 'rgba(252, 165, 165, 0.72)'
        : isDragon
        ? 'rgba(255, 240, 180, 0.75)'
        : this.hexToRgba(skin.accent, 0.65);
      ctx.lineWidth = isBoss ? 2.2 : 1.4;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // Secondary smaller flank fins midway down body for Wyvern & Dragon
    if (segs.length >= 16) {
      const midIdx = Math.floor(segs.length * 0.45);
      const midPt = segs[midIdx];
      const midPrev = segs[midIdx - 1];
      const midAngle = Math.atan2(midPrev.y - midPt.y, midPrev.x - midPt.x);
      const finSpan = snake.radius * (isDragon ? 1.65 : 1.35);
      const isBoss = Boolean(snake.isBoss);

      ctx.save();
      ctx.translate(midPt.x, midPt.y);
      ctx.rotate(midAngle);
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(snake.radius * 0.1, side * snake.radius * 0.5);
        ctx.lineTo(-snake.radius * 1.1, side * finSpan);
        ctx.lineTo(-snake.radius * 0.95, side * snake.radius * 0.45);
        ctx.closePath();
        ctx.fillStyle = isBoss
          ? 'rgba(127, 29, 29, 0.56)'
          : isDragon
          ? 'rgba(255, 145, 0, 0.38)'
          : this.hexToRgba(skin.secondary, 0.42);
        ctx.fill();
        ctx.strokeStyle = isBoss ? '#EF4444' : isDragon ? '#FFD166' : skin.accent;
        ctx.lineWidth = isBoss ? 2.2 : 1.3;
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}

export function drawMiniSnakePreview(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  skinIndex: number,
  timeSec: number
): void {
  ctx.clearRect(0, 0, width, height);
  const skin = SNAKE_SKINS[skinIndex] || SNAKE_SKINS[0];
  const count = 18;
  const baseR = 11.5;
  const pts: Vec2[] = [];

  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const x = width * 0.78 - t * width * 0.56;
    const y = height * 0.5 + Math.sin(timeSec * 3.6 - i * 0.42) * 11;
    pts.push({ x, y });
  }

  // Soft neon glow stroke
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.strokeStyle = skin.glow;
  ctx.lineWidth = baseR * 2.7;
  ctx.stroke();

  // Body segments tail -> head
  for (let i = pts.length - 1; i >= 0; i--) {
    const tailFactor = i > pts.length - 5 ? Math.max(0.45, (pts.length - i) / 5) : 1;
    const r = baseR * tailFactor;
    let fill = skin.primary;
    if (skin.pattern === 'striped') {
      fill = Math.floor(i / 2) % 2 === 0 ? skin.primary : skin.secondary;
    } else if (skin.pattern === 'pulse') {
      fill = Math.sin(i * 0.6 - timeSec * 7) > 0.25 ? skin.accent : i % 2 === 0 ? skin.primary : skin.secondary;
    } else {
      fill = i % 3 < 2 ? skin.primary : skin.secondary;
    }
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(pts[i].x, pts[i].y, r, 0, Math.PI * 2);
    ctx.fill();

    if (i % 2 === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.arc(pts[i].x, pts[i].y, r * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Head & eyes facing right
  const head = pts[0];
  const next = pts[1];
  const angle = Math.atan2(head.y - next.y, head.x - next.x);
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const perpX = -sinA;
  const perpY = cosA;

  ctx.fillStyle = skin.primary;
  ctx.beginPath();
  ctx.arc(head.x, head.y, baseR * 1.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = skin.accent;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  for (const side of [-1, 1]) {
    const ex = head.x + cosA * 4.8 + perpX * 5.8 * side;
    const ey = head.y + sinA * 4.8 + perpY * 5.8 * side;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ex, ey, 4.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#090D1C';
    ctx.beginPath();
    ctx.arc(ex + cosA * 1.5, ey + sinA * 1.5, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
