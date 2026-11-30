import { useEffect, useRef, useState } from 'react';
import {
  Volume2,
  VolumeX,
  LogOut,
  Zap,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  Shield,
  Magnet,
  GitFork,
  Hourglass,
  Sparkles,
  Skull,
  CheckCircle2,
} from 'lucide-react';
import {
  ARENA_RADIUS,
  BOSS_SURVIVE_TICK_SEC,
  MIN_BOOST_SCORE,
  POWER_ORB_COLORS,
  PUBLIC_ROOM_ID,
  SNAKE_SKINS,
  getEvolutionLabel,
  type RoomStatePayload,
} from '../game/constants';

export interface JoystickVisualState {
  active: boolean;
  originX: number;
  originY: number;
  knobX: number;
  knobY: number;
}

interface GameHUDProps {
  roomId: string;
  state: RoomStatePayload | null;
  boosting: boolean;
  muted: boolean;
  isTouchDevice: boolean;
  joystick: JoystickVisualState;
  showDesktopHint: boolean;
  evolutionBanner: string | null;
  questBanner: string | null;
  onToggleMute: () => void;
  onExitToLobby: () => void;
  onBoostStart: () => void;
  onBoostEnd: () => void;
}

export function GameHUD({
  roomId,
  state,
  boosting,
  muted,
  isTouchDevice,
  joystick,
  showDesktopHint,
  evolutionBanner,
  questBanner,
  onToggleMute,
  onExitToLobby,
  onBoostStart,
  onBoostEnd,
}: GameHUDProps) {
  const [lbExpandedMobile, setLbExpandedMobile] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);

  const selfSnake = state?.snakes.find((s) => s.id === state.selfId) || null;
  const currentLength = selfSnake ? selfSnake.score : 24;
  const currentKills = selfSnake ? selfSnake.kills : 0;
  const currentStage = selfSnake?.evolution || 'hatchling';
  const canBoost = currentLength > MIN_BOOST_SCORE;
  const isPrivateRoom = roomId !== PUBLIC_ROOM_ID;

  // Render crisp circular minimap radar
  useEffect(() => {
    const canvas = minimapRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 104;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== size * dpr) {
      canvas.width = size * dpr;
      canvas.height = size * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2;
    const r = size / 2 - 4;

    // Radar base circle
    ctx.fillStyle = 'rgba(7, 11, 24, 0.82)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // Subtle crosshair & inner ring
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.5, 0, Math.PI * 2);
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx + r, cy);
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx, cy + r);
    ctx.stroke();

    // Outer neon border
    ctx.strokeStyle = 'rgba(255, 82, 119, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    if (state) {
      const scale = (r - 3) / ARENA_RADIUS;

      // Storm zone overlay + crisp white safe circle on minimap
      if (state.storm) {
        const safeR = Math.max(3, Math.min(r, state.storm.currentRadius * scale));
        const nextR = Math.max(2, Math.min(r, state.storm.nextRadius * scale));

        if (safeR < r - 0.5) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.arc(cx, cy, safeR, 0, Math.PI * 2, true);
          ctx.fillStyle = 'rgba(168, 85, 247, 0.34)';
          ctx.fill('evenodd');
          ctx.restore();
        }

        // Next target safe circle (thin dashed white)
        if (nextR < safeR - 1.5) {
          ctx.save();
          ctx.setLineDash([3, 3]);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(cx, cy, nextR, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Current safe circle (crisp white circle)
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(cx, cy, safeR, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Big loot clusters first
      for (const blip of state.minimap) {
        if (!blip.isLoot) continue;
        ctx.fillStyle = 'rgba(255, 184, 0, 0.55)';
        ctx.beginPath();
        ctx.arc(cx + blip.x * scale, cy + blip.y * scale, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Power Orbs on minimap
      for (const blip of state.minimap) {
        if (!blip.powerType) continue;
        const pColor = POWER_ORB_COLORS[blip.powerType].primary;
        const px = cx + blip.x * scale;
        const py = cy + blip.y * scale;
        ctx.fillStyle = pColor;
        ctx.beginPath();
        ctx.arc(px, py, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 0.7;
        ctx.stroke();
      }

      // Enemy snakes
      for (const blip of state.minimap) {
        if (blip.isLoot || blip.powerType || blip.isSelf || blip.isBoss) continue;
        const bx = cx + blip.x * scale;
        const by = cy + blip.y * scale;
        ctx.fillStyle = blip.isLeader ? '#FACC15' : 'rgba(148, 163, 184, 0.65)';
        ctx.beginPath();
        ctx.arc(bx, by, blip.isLeader ? 3.2 : 2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Storm Wyrm Boss blip on minimap
      const bossBlip = state.minimap.find((b) => b.isBoss);
      if (bossBlip) {
        const bx = cx + bossBlip.x * scale;
        const by = cy + bossBlip.y * scale;
        ctx.fillStyle = 'rgba(220, 38, 38, 0.34)';
        ctx.beginPath();
        ctx.arc(bx, by, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#EF4444';
        ctx.beginPath();
        ctx.arc(bx, by, 4.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FECACA';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Self blip on top
      const selfBlip = state.minimap.find((b) => b.isSelf);
      if (selfBlip) {
        const sx = cx + selfBlip.x * scale;
        const sy = cy + selfBlip.y * scale;
        ctx.fillStyle = 'rgba(0, 245, 255, 0.32)';
        ctx.beginPath();
        ctx.arc(sx, sy, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#00F5FF';
        ctx.beginPath();
        ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, [state]);

  const handleCopyRoom = async () => {
    try {
      await navigator.clipboard.writeText(roomId);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  const leaderboard = state?.leaderboard ?? [];
  const killFeed = state?.killFeed ?? [];

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none">
      {/* Top-Left: Compact Telemetry & Controls */}
      <div className="fixed top-0 left-0 safe-top safe-left flex flex-col gap-2">
        <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-slate-700/70 bg-[#0A0F20]/80 px-3 py-1.5 backdrop-blur-md">
          <div className="flex items-center gap-3 text-xs">
            <div>
              <span className="text-slate-400 mr-1">Len</span>
              <span className="font-mono-num font-bold text-cyan-300">
                {currentLength.toLocaleString()}
              </span>
            </div>
            <span className="text-slate-700" aria-hidden="true">·</span>
            <div>
              <span className="text-slate-400 mr-1">Kills</span>
              <span className="font-mono-num font-bold text-rose-300">{currentKills}</span>
            </div>
            <span className="text-slate-700" aria-hidden="true">·</span>
            <div>
              <span className="text-slate-400 mr-1">Rank</span>
              <span className="font-mono-num font-bold text-amber-300">
                #{state?.selfRank || '-'}
                <span className="text-slate-500">/{state?.totalSnakes || '-'}</span>
              </span>
            </div>
          </div>

          <div className="ml-1 flex items-center gap-1 border-l border-slate-700/70 pl-2">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Unmute sound' : 'Mute sound'}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-300 transition hover:bg-slate-800 hover:text-white"
            >
              {muted ? <VolumeX className="h-4 w-4 text-slate-400" /> : <Volume2 className="h-4 w-4 text-cyan-400" />}
            </button>
            <button
              type="button"
              onClick={onExitToLobby}
              aria-label="Leave arena"
              title="Back to Lobby"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-300 transition hover:bg-slate-800 hover:text-rose-300"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Private Room Code Quick Copy */}
        {isPrivateRoom && (
          <button
            type="button"
            onClick={handleCopyRoom}
            className="pointer-events-auto inline-flex w-fit items-center gap-1.5 rounded-lg border border-amber-500/40 bg-[#0A0F20]/80 px-2.5 py-1 text-[11px] font-mono-num font-semibold text-amber-300 backdrop-blur-md transition hover:border-amber-400"
          >
            <span>Room {roomId}</span>
            {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
        )}
      </div>

      {/* Unified Responsive Circular Minimap (top-left under stats on narrow phones, bottom-left on larger screens) */}
      <div
        className={`fixed left-0 safe-left ${
          isPrivateRoom ? 'top-[96px]' : 'top-[62px]'
        } sm:top-auto sm:bottom-0 sm:safe-bottom`}
      >
        <canvas
          ref={minimapRef}
          className="h-[82px] w-[82px] sm:h-[104px] sm:w-[104px] block"
          aria-label="Arena minimap"
        />
      </div>

      {/* Top-Right: Live Top-10 Leaderboard */}
      <div className="fixed top-0 right-0 safe-top safe-right">
        <div className="pointer-events-auto w-[168px] sm:w-[210px] rounded-xl border border-slate-700/70 bg-[#0A0F20]/78 px-3 py-2 backdrop-blur-md">
          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-800/80">
            <span className="font-display text-xs font-bold tracking-wide text-slate-200">
              Leaderboard
            </span>
            <button
              type="button"
              onClick={() => setLbExpandedMobile((v) => !v)}
              className="sm:hidden inline-flex items-center gap-0.5 text-[11px] text-cyan-400"
              aria-label="Toggle full top 10"
            >
              <span>{lbExpandedMobile ? 'Top 5' : 'Top 10'}</span>
              {lbExpandedMobile ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
          </div>

          <ol className="mt-1.5 space-y-0.5">
            {leaderboard.map((item, index) => {
              const isSelf = item.id === state?.selfId;
              const skin = SNAKE_SKINS[item.skinIndex] || SNAKE_SKINS[0];
              const hideOnCompactMobile = !lbExpandedMobile && index >= 5;
              return (
                <li
                  key={item.id}
                  className={`${hideOnCompactMobile ? 'hidden sm:flex' : 'flex'} items-center justify-between gap-2 rounded px-1 py-0.5 text-[11px] sm:text-xs ${
                    isSelf ? 'bg-cyan-400/18 text-white font-semibold' : 'text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="w-4 font-mono-num text-slate-400 shrink-0">
                      {index + 1}.
                    </span>
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: skin.primary }}
                    />
                    <span className="truncate">{item.name}</span>
                  </div>
                  <span className="font-mono-num text-cyan-200 shrink-0">
                    {item.score.toLocaleString()}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>

      {/* Top-Center: Battle Royale Storm Timer, Announcements & Kill Feed */}
      <div className="fixed top-[58px] sm:top-3 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 max-w-[92vw] sm:max-w-md">
        {state?.storm && (
          <div className="flex items-center gap-2.5 rounded-xl border border-slate-700/75 bg-[#0A0F20]/82 px-3 py-1.5 text-[11px] sm:text-xs backdrop-blur-md whitespace-nowrap">
            <span className="font-mono-num font-bold text-white">
              {Math.floor(state.storm.matchRemainingSeconds / 60)}:
              {(state.storm.matchRemainingSeconds % 60).toString().padStart(2, '0')}
            </span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="font-mono-num text-emerald-300 font-semibold">
              {state.totalSnakes} Alive
            </span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            {state.storm.shrinking ? (
              <span className="font-semibold text-fuchsia-300">Storm is shrinking!</span>
            ) : (
              <span className="font-mono-num text-slate-200">
                Storm shrinks in 0:{state.storm.secondsUntilShrink.toString().padStart(2, '0')}
              </span>
            )}
            <span className="hidden sm:inline text-slate-600" aria-hidden="true">·</span>
            <span
              className={`hidden sm:inline font-semibold ${
                currentStage === 'dragon'
                  ? 'text-amber-300'
                  : currentStage === 'wyvern'
                  ? 'text-cyan-300'
                  : currentStage === 'serpent'
                  ? 'text-emerald-300'
                  : 'text-slate-300'
              }`}
            >
              {getEvolutionLabel(currentStage)}
            </span>
          </div>
        )}

        {/* Active Power Orb Icons + Countdowns */}
        {selfSnake &&
          (selfSnake.hasShield ||
            selfSnake.magnetRemainingSec > 0 ||
            selfSnake.splitRemainingSec > 0 ||
            selfSnake.slowRemainingSec > 0 ||
            selfSnake.isSlowed) && (
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {selfSnake.hasShield && (
                <div className="flex items-center gap-1.5 rounded-lg border border-sky-400/70 bg-sky-950/85 px-2.5 py-1 text-xs font-semibold text-sky-200 shadow-sm shadow-sky-500/25 backdrop-blur-md">
                  <Shield className="h-3.5 w-3.5 text-sky-300" />
                  <span>Shield</span>
                </div>
              )}
              {selfSnake.magnetRemainingSec > 0 && (
                <div className="flex items-center gap-1.5 rounded-lg border border-purple-400/70 bg-purple-950/85 px-2.5 py-1 text-xs font-semibold text-purple-200 shadow-sm shadow-purple-500/25 backdrop-blur-md">
                  <Magnet className="h-3.5 w-3.5 text-purple-300" />
                  <span className="font-mono-num">{selfSnake.magnetRemainingSec.toFixed(1)}s</span>
                </div>
              )}
              {selfSnake.splitRemainingSec > 0 && (
                <div className="flex items-center gap-1.5 rounded-lg border border-emerald-400/70 bg-emerald-950/85 px-2.5 py-1 text-xs font-semibold text-emerald-200 shadow-sm shadow-emerald-500/25 backdrop-blur-md">
                  <GitFork className="h-3.5 w-3.5 text-emerald-300" />
                  <span className="font-mono-num">{selfSnake.splitRemainingSec.toFixed(1)}s</span>
                </div>
              )}
              {selfSnake.slowRemainingSec > 0 && (
                <div className="flex items-center gap-1.5 rounded-lg border border-amber-400/70 bg-amber-950/85 px-2.5 py-1 text-xs font-semibold text-amber-200 shadow-sm shadow-amber-500/25 backdrop-blur-md">
                  <Hourglass className="h-3.5 w-3.5 text-amber-300" />
                  <span className="font-mono-num">{selfSnake.slowRemainingSec.toFixed(1)}s</span>
                </div>
              )}
              {selfSnake.isSlowed && (
                <div className="flex items-center gap-1.5 rounded-lg border border-yellow-500/60 bg-yellow-950/80 px-2.5 py-1 text-[11px] font-semibold text-yellow-200 backdrop-blur-md">
                  <Hourglass className="h-3.5 w-3.5 text-yellow-300" />
                  <span>Slowed -30%</span>
                </div>
              )}
            </div>
          )}

        {/* Storm Wyrm Boss Health / Length Bar at Top */}
        {state?.boss?.active && (
          <div className="w-[260px] sm:w-[330px] rounded-xl border border-red-500/75 bg-[#12060B]/88 px-3 py-2 shadow-lg shadow-red-900/35 backdrop-blur-md">
            <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs">
              <div className="flex items-center gap-1.5 font-display font-extrabold tracking-wider text-red-200">
                <Skull className="h-3.5 w-3.5 text-red-400 shrink-0" />
                <span>{state.boss.name}</span>
              </div>
              <span className="font-mono-num font-bold text-red-300">
                {state.boss.hp} / {state.boss.maxHp}
              </span>
            </div>
            <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-red-950/90 border border-red-900/80">
              <div
                className="h-full rounded-full bg-gradient-to-r from-red-700 via-red-500 to-amber-400 transition-[width] duration-150"
                style={{
                  width: `${Math.max(
                    2,
                    Math.min(100, (state.boss.hp / Math.max(1, state.boss.maxHp)) * 100)
                  )}%`,
                }}
              />
            </div>
            {state.boss.selfCircleProgressSec > 0 && (
              <div className="mt-1 flex items-center justify-between text-[10px] font-semibold text-amber-200">
                <span>Inside Boss Circle — damaging Wyrm</span>
                <span className="font-mono-num">
                  {state.boss.selfCircleProgressSec.toFixed(1)}s / {BOSS_SURVIVE_TICK_SEC}s
                </span>
              </div>
            )}
          </div>
        )}

        {state?.boss?.announcement && (
          <div className="rounded-xl border border-red-500/85 bg-gradient-to-r from-[#24060D]/95 via-red-950/95 to-[#24060D]/95 px-4 py-1.5 font-display text-sm sm:text-base font-extrabold tracking-wide text-red-100 shadow-lg shadow-red-600/35 backdrop-blur-md whitespace-nowrap">
            {state.boss.announcement}
          </div>
        )}

        {questBanner && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-400/80 bg-gradient-to-r from-emerald-950/92 via-teal-950/92 to-emerald-950/92 px-4 py-1.5 font-display text-xs sm:text-sm font-extrabold tracking-wide text-emerald-100 shadow-lg shadow-emerald-500/25 backdrop-blur-md whitespace-nowrap">
            <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0" />
            <span>{questBanner}</span>
          </div>
        )}

        {evolutionBanner && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-400/80 bg-gradient-to-r from-amber-950/90 via-orange-950/90 to-amber-950/90 px-4 py-1.5 font-display text-sm sm:text-base font-extrabold tracking-wide text-amber-100 shadow-lg shadow-amber-500/30 backdrop-blur-md whitespace-nowrap">
            <Sparkles className="h-4 w-4 text-amber-300 shrink-0" />
            <span>{evolutionBanner}</span>
          </div>
        )}

        {state?.storm?.announcement && (
          <div className="rounded-xl border border-fuchsia-400/70 bg-fuchsia-950/85 px-4 py-1.5 font-display text-sm sm:text-base font-extrabold tracking-wide text-fuchsia-100 shadow-lg shadow-fuchsia-600/25 backdrop-blur-md whitespace-nowrap">
            {state.storm.announcement}
          </div>
        )}

        {state?.storm?.selfOutsideStorm && (
          <div className="rounded-lg border border-rose-400/70 bg-rose-950/85 px-3 py-1 text-xs font-semibold text-rose-100 backdrop-blur-sm whitespace-nowrap">
            Outside safe circle — losing length! Return inside!
          </div>
        )}

        {killFeed.length > 0 && (
          <div className="flex flex-col items-center gap-1 max-w-[260px] sm:max-w-xs">
            {killFeed.slice(-3).map((entry) => (
              <div
                key={entry.id}
                className="rounded-lg bg-[#0A0F20]/75 border border-slate-800/80 px-2.5 py-1 text-[11px] text-slate-200 backdrop-blur-sm whitespace-nowrap truncate max-w-full"
              >
                {entry.reason === 'storm' ? (
                  <span>
                    <span className="font-semibold text-fuchsia-300">{entry.victimName}</span> lost
                    to the Storm
                  </span>
                ) : entry.reason === 'border' ? (
                  <span>
                    <span className="font-semibold text-rose-300">{entry.victimName}</span> hit the
                    border
                  </span>
                ) : (
                  <span>
                    <span className="font-semibold text-cyan-300">{entry.killerName}</span>
                    <span className="text-slate-400 mx-1">eliminated</span>
                    <span className="font-semibold text-rose-300">{entry.victimName}</span>
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Desktop brief controls reminder */}
      {showDesktopHint && !isTouchDevice && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 rounded-lg bg-[#0A0F20]/75 border border-slate-800 px-3.5 py-1.5 text-xs text-slate-300 backdrop-blur-sm whitespace-nowrap">
          Move mouse to steer · Hold Click or Space to boost
        </div>
      )}

      {/* Floating Dynamic Touch Joystick Visual */}
      {joystick.active && (
        <div
          className="fixed z-20 pointer-events-none"
          style={{
            left: joystick.originX - 54,
            top: joystick.originY - 54,
            width: 108,
            height: 108,
          }}
        >
          <div className="h-full w-full rounded-full border-2 border-cyan-400/40 bg-cyan-400/10 backdrop-blur-[2px]" />
          <div
            className="absolute h-11 w-11 rounded-full border-2 border-cyan-300 bg-cyan-400/35 shadow-[0_0_16px_rgba(0,245,255,0.55)]"
            style={{
              left: 54 - 22 + (joystick.knobX - joystick.originX),
              top: 54 - 22 + (joystick.knobY - joystick.originY),
            }}
          />
        </div>
      )}

      {/* Big Tactile Right-Side BOOST Button (Mobile + Touch / Always reachable on touch screens) */}
      <div className="fixed bottom-0 right-0 safe-bottom safe-right p-2 sm:p-4">
        <button
          type="button"
          onTouchStart={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onBoostStart();
          }}
          onTouchEnd={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onBoostEnd();
          }}
          onTouchCancel={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onBoostEnd();
          }}
          onMouseDown={(e) => {
            e.stopPropagation();
            onBoostStart();
          }}
          onMouseUp={(e) => {
            e.stopPropagation();
            onBoostEnd();
          }}
          onMouseLeave={() => {
            if (boosting) onBoostEnd();
          }}
          aria-label="Hold to boost speed"
          className={`pointer-events-auto flex h-[86px] w-[86px] sm:h-[88px] sm:w-[88px] flex-col items-center justify-center rounded-full border-2 transition-transform select-none touch-none ${
            !canBoost
              ? 'border-slate-700 bg-slate-900/65 text-slate-500 opacity-60'
              : boosting
              ? 'scale-95 border-cyan-200 bg-cyan-400/35 text-white shadow-[0_0_32px_rgba(0,245,255,0.7)]'
              : 'border-cyan-400/80 bg-[#0A1328]/80 text-cyan-200 shadow-[0_0_20px_rgba(0,245,255,0.3)] hover:bg-cyan-400/20'
          }`}
        >
          <Zap className={`h-7 w-7 ${boosting ? 'fill-cyan-200 text-white' : 'text-cyan-300'}`} />
          <span className="mt-0.5 font-display text-[11px] font-extrabold tracking-wider">
            BOOST
          </span>
        </button>
      </div>
    </div>
  );
}
