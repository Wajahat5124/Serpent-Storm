import { useState } from 'react';
import {
  Play,
  Volume2,
  VolumeX,
  HelpCircle,
  Copy,
  Check,
  Shuffle,
  Users,
  Globe,
  Lock,
  LogIn,
  LogOut,
  Trophy,
  CheckCircle2,
  Circle,
  ClipboardCheck,
} from 'lucide-react';
import {
  PUBLIC_ROOM_ID,
  SNAKE_SKINS,
  generateRoomCode,
  sanitizeRoomCode,
} from '../game/constants';
import { getQuestProgressList, type DailyQuestState } from '../game/quests';
import { SnakePreview } from './SnakePreview';
import type { HallOfFameEntry, UserProfileData } from '../services/firebaseService';

interface LobbyOverlayProps {
  playerName: string;
  onPlayerNameChange: (name: string) => void;
  skinIndex: number;
  onSkinChange: (index: number) => void;
  roomMode: 'public' | 'private';
  onRoomModeChange: (mode: 'public' | 'private') => void;
  privateRoomCode: string;
  onPrivateRoomCodeChange: (code: string) => void;
  publicSnakesCount: number;
  onlineHumansCount: number;
  muted: boolean;
  onToggleMute: () => void;
  onOpenHowToPlay: () => void;
  onPlay: () => void;
  // Auth & Firebase Hall of Fame
  isSignedIn: boolean;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  userEmail: string | null;
  profile: UserProfileData | null;
  hallOfFame: HallOfFameEntry[];
  dailyQuests: DailyQuestState;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function LobbyOverlay({
  playerName,
  onPlayerNameChange,
  skinIndex,
  onSkinChange,
  roomMode,
  onRoomModeChange,
  privateRoomCode,
  onPrivateRoomCodeChange,
  publicSnakesCount,
  onlineHumansCount,
  muted,
  onToggleMute,
  onOpenHowToPlay,
  onPlay,
  isSignedIn,
  authReady,
  signingIn,
  authError,
  userEmail,
  profile,
  hallOfFame,
  dailyQuests,
  onSignIn,
  onSignOut,
}: LobbyOverlayProps) {
  const [copied, setCopied] = useState(false);
  const selectedSkin = SNAKE_SKINS[skinIndex] || SNAKE_SKINS[0];
  const questItems = getQuestProgressList(dailyQuests);
  const completedTodayCount = questItems.filter((q) => q.completed).length;
  const lifetimeQuestsCompleted = Math.max(
    dailyQuests.totalCompletedQuests,
    profile?.completedQuests ?? 0
  );

  const handleGenerateCode = () => {
    const code = generateRoomCode();
    onPrivateRoomCodeChange(code);
    setCopied(false);
  };

  const handleCopyCode = async () => {
    const codeToCopy = sanitizeRoomCode(privateRoomCode);
    if (!codeToCopy) return;
    try {
      await navigator.clipboard.writeText(codeToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in some iframe contexts
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onPlay();
  };

  const effectiveRoomValid =
    roomMode === 'public' || sanitizeRoomCode(privateRoomCode).length >= 4;

  return (
    <div className="fixed inset-0 z-30 overflow-y-auto bg-[#060812]/55 backdrop-blur-[3px]">
      <div className="mx-auto flex min-h-full w-full max-w-5xl flex-col justify-center px-4 py-5 safe-top safe-bottom">
        {/* Top Utility Bar */}
        <header className="mb-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-baseline gap-3 flex-wrap">
              <h1 className="font-display text-xl sm:text-3xl font-extrabold tracking-tight text-white whitespace-nowrap">
                SERPENT <span className="text-fuchsia-400">STORM</span>{' '}
                <span className="text-cyan-400 font-bold">— Battle Royale</span>
              </h1>
            </div>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-300">
              Last serpent standing wins.
              <span className="hidden sm:inline text-slate-400">
                {' '}· {publicSnakesCount} snakes · {Math.max(1, onlineHumansCount)} online
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenHowToPlay}
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#0D1326]/90 px-3.5 text-xs font-semibold text-slate-200 transition hover:border-cyan-400/50 hover:text-white whitespace-nowrap"
            >
              <HelpCircle className="h-4 w-4 text-cyan-400 shrink-0" />
              <span className="hidden xs:inline sm:inline">How to Play</span>
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Unmute sound' : 'Mute sound'}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-700/80 bg-[#0D1326]/90 text-slate-200 transition hover:border-cyan-400/50 hover:text-white"
            >
              {muted ? <VolumeX className="h-5 w-5 text-slate-400" /> : <Volume2 className="h-5 w-5 text-cyan-400" />}
            </button>
          </div>
        </header>

        {/* Main Responsive Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-stretch">
          {/* Primary Play & Customization Panel */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-7 flex flex-col justify-between rounded-2xl border border-slate-700/80 bg-[#0D1326]/92 p-5 sm:p-6 shadow-2xl"
          >
            <div>
              {/* Live Animated Snake Skin Preview */}
              <div className="relative rounded-xl border border-slate-800/90 bg-[#070B18] px-4 py-2.5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Skin Preview</span>
                  <span className="font-medium" style={{ color: selectedSkin.primary }}>
                    {selectedSkin.name}
                  </span>
                </div>
                <SnakePreview skinIndex={skinIndex} />
              </div>

              {/* Player Name Input */}
              <div className="mt-4">
                <label htmlFor="player-name-input" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Nickname
                </label>
                <input
                  id="player-name-input"
                  type="text"
                  maxLength={20}
                  value={playerName}
                  onChange={(e) => onPlayerNameChange(e.target.value)}
                  placeholder="Enter your arena name..."
                  autoComplete="off"
                  className="min-h-[46px] w-full rounded-xl border border-slate-700 bg-[#070B18] px-4 py-2.5 text-sm font-medium text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/25"
                />
              </div>

              {/* 8 Neon Skin Selector */}
              <div className="mt-4">
                <div className="flex items-center justify-between text-xs font-medium text-slate-300 mb-2">
                  <span>Choose Neon Skin</span>
                  <span className="font-mono-num text-slate-400">{skinIndex + 1} / {SNAKE_SKINS.length}</span>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                  {SNAKE_SKINS.map((skin) => {
                    const active = skin.id === skinIndex;
                    return (
                      <button
                        key={skin.id}
                        type="button"
                        onClick={() => onSkinChange(skin.id)}
                        title={skin.name}
                        aria-label={`Select ${skin.name} skin`}
                        aria-pressed={active}
                        className={`relative flex h-11 w-full items-center justify-center rounded-xl border transition active:scale-95 ${
                          active
                            ? 'border-white bg-slate-800/90 ring-2 ring-cyan-400/60'
                            : 'border-slate-800 bg-slate-900/70 hover:border-slate-600'
                        }`}
                      >
                        <span
                          className="h-6 w-6 rounded-full"
                          style={{
                            background: `linear-gradient(135deg, ${skin.primary}, ${skin.secondary})`,
                            boxShadow: active ? `0 0 14px ${skin.primary}` : `0 0 6px ${skin.glow}`,
                          }}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Arena Mode Segmented Selector */}
              <div className="mt-4">
                <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#070B18] p-1 border border-slate-800">
                  <button
                    type="button"
                    onClick={() => onRoomModeChange('public')}
                    className={`flex min-h-[42px] items-center justify-center gap-2 rounded-lg px-3 text-xs sm:text-sm font-semibold transition whitespace-nowrap ${
                      roomMode === 'public'
                        ? 'bg-slate-800 text-white shadow-sm'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Globe className="h-4 w-4 text-cyan-400 shrink-0" />
                    <span>Public Arena</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onRoomModeChange('private');
                      if (!privateRoomCode) {
                        onPrivateRoomCodeChange(generateRoomCode());
                      }
                    }}
                    className={`flex min-h-[42px] items-center justify-center gap-2 rounded-lg px-3 text-xs sm:text-sm font-semibold transition whitespace-nowrap ${
                      roomMode === 'private'
                        ? 'bg-slate-800 text-white shadow-sm'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Lock className="h-4 w-4 text-amber-400 shrink-0" />
                    <span>Private Room</span>
                  </button>
                </div>

                {roomMode === 'private' && (
                  <div className="mt-2.5 flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={16}
                      value={privateRoomCode}
                      onChange={(e) => onPrivateRoomCodeChange(sanitizeRoomCode(e.target.value))}
                      placeholder="ROOM CODE"
                      aria-label="Private room code"
                      className="min-h-[44px] flex-1 rounded-xl border border-slate-700 bg-[#070B18] px-3.5 font-mono-num text-sm font-bold tracking-widest text-amber-300 uppercase placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleGenerateCode}
                      title="Generate new room code"
                      aria-label="Generate new room code"
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-slate-200 transition hover:border-amber-400/60 hover:text-white"
                    >
                      <Shuffle className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      title="Copy room code"
                      aria-label="Copy room code"
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-slate-200 transition hover:border-cyan-400/60 hover:text-white"
                    >
                      {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                    </button>
                  </div>
                )}

                {roomMode === 'private' && (
                  <p className="mt-1.5 text-xs text-slate-400">
                    Share this code with friends to play in the same live arena with AI bots.
                  </p>
                )}
              </div>
              {/* Daily Quests Card */}
              <div className="mt-4 rounded-xl border border-slate-800/90 bg-[#070B18] p-3.5">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
                  <div className="flex items-center gap-1.5">
                    <ClipboardCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                    <h3 className="font-display text-xs sm:text-sm font-bold text-white">
                      Daily Quests
                    </h3>
                  </div>
                  <span className="font-mono-num text-[11px] font-semibold text-emerald-300">
                    {completedTodayCount}/{questItems.length} · Resets daily
                  </span>
                </div>
                <ul className="mt-2.5 space-y-2">
                  {questItems.map((quest) => (
                    <li
                      key={quest.id}
                      className="flex items-center justify-between gap-2.5 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {quest.completed ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                        ) : (
                          <Circle className="h-4 w-4 text-slate-600 shrink-0" />
                        )}
                        <span
                          className={
                            quest.completed
                              ? 'text-emerald-200 line-through decoration-emerald-400/60'
                              : 'text-slate-200'
                          }
                        >
                          {quest.label}
                        </span>
                      </div>
                      <span
                        className={`font-mono-num text-[11px] font-bold shrink-0 ${
                          quest.completed ? 'text-emerald-300' : 'text-slate-400'
                        }`}
                      >
                        {quest.completed ? '✓ Done' : `${quest.current}/${quest.target}`}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Primary Play CTA */}
            <div className="mt-5">
              <button
                type="submit"
                disabled={!effectiveRoomValid}
                className="flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 px-6 py-3.5 font-display text-base sm:text-lg font-extrabold text-slate-950 shadow-lg shadow-cyan-500/25 transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50 whitespace-nowrap"
              >
                <Play className="h-5 w-5 fill-current shrink-0" />
                <span>
                  {roomMode === 'public'
                    ? 'Play Public Arena'
                    : `Join Room ${sanitizeRoomCode(privateRoomCode) || PUBLIC_ROOM_ID}`}
                </span>
              </button>
            </div>
          </form>

          {/* Right Panel: Firebase Account & Global Hall of Fame */}
          <aside className="lg:col-span-5 flex flex-col justify-between rounded-2xl border border-slate-700/80 bg-[#0D1326]/92 p-5 sm:p-6 shadow-2xl">
            {/* Firebase Auth Account Block */}
            <div>
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-cyan-400 shrink-0" />
                  <h2 className="font-display text-base font-bold text-white">Player Profile</h2>
                </div>
                {authReady && isSignedIn && (
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-400 transition hover:bg-slate-800 hover:text-white whitespace-nowrap"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign out</span>
                  </button>
                )}
              </div>

              {!authReady ? (
                <p className="mt-3 text-xs text-slate-400">Checking account session...</p>
              ) : isSignedIn ? (
                <div className="mt-3">
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span className="font-semibold text-white truncate max-w-[190px]">
                      {profile?.displayName || playerName}
                    </span>
                    <span className="text-slate-400 truncate max-w-[160px]">{userEmail}</span>
                  </div>
                  <div className="mt-3 grid grid-cols-4 gap-2 text-center">
                    <div className="rounded-lg bg-[#070B18] py-2 px-1.5 border border-slate-800/80">
                      <div className="text-[11px] text-slate-400">Best</div>
                      <div className="font-mono-num text-sm font-bold text-cyan-300">
                        {(profile?.bestLength ?? 0).toLocaleString()}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#070B18] py-2 px-1.5 border border-slate-800/80">
                      <div className="text-[11px] text-slate-400">Kills</div>
                      <div className="font-mono-num text-sm font-bold text-rose-300">
                        {profile?.totalKills ?? 0}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#070B18] py-2 px-1.5 border border-slate-800/80">
                      <div className="text-[11px] text-slate-400">Matches</div>
                      <div className="font-mono-num text-sm font-bold text-emerald-300">
                        {profile?.gamesPlayed ?? 0}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#070B18] py-2 px-1.5 border border-slate-800/80">
                      <div className="text-[11px] text-slate-400">Quests</div>
                      <div className="font-mono-num text-sm font-bold text-amber-300">
                        {lifetimeQuestsCompleted}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="mt-3">
                  <div className="mb-2.5 flex items-center justify-between rounded-lg bg-[#070B18] px-3 py-2 border border-slate-800/80 text-xs">
                    <span className="text-slate-400">Completed Quests</span>
                    <span className="font-mono-num font-bold text-amber-300">
                      {lifetimeQuestsCompleted}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-400">
                    Sign in with Google to save your career stats, completed quests, preferred neon
                    skin, and compete on the synced Hall of Fame.
                  </p>
                  <button
                    type="button"
                    disabled={signingIn}
                    onClick={onSignIn}
                    className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:border-cyan-400/60 hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
                  >
                    <LogIn className="h-4 w-4 text-cyan-400 shrink-0" />
                    <span>{signingIn ? 'Connecting...' : 'Sign in with Google'}</span>
                  </button>
                  {authError && (
                    <p className="mt-2 text-xs text-rose-400">{authError}</p>
                  )}
                </div>
              )}

              {/* Synced Hall of Fame Leaderboard */}
              <div className="mt-5">
                <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                  <div className="flex items-center gap-2">
                    <Trophy className="h-4 w-4 text-amber-400 shrink-0" />
                    <h2 className="font-display text-base font-bold text-white">Hall of Fame</h2>
                  </div>
                  <span className="text-xs text-slate-400">All-Time Best</span>
                </div>

                {!isSignedIn ? (
                  <p className="mt-3 text-xs text-slate-400 leading-relaxed">
                    Sign in to view and submit scores to the global Firebase Hall of Fame. You can
                    still play Public &amp; Private arenas immediately as a guest.
                  </p>
                ) : hallOfFame.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-400">
                    No records yet — finish your first match to claim #1.
                  </p>
                ) : (
                  <ol className="mt-2.5 space-y-1.5 max-h-[210px] overflow-y-auto pr-1">
                    {hallOfFame.slice(0, 8).map((entry, idx) => {
                      const skin = SNAKE_SKINS[entry.skinIndex] || SNAKE_SKINS[0];
                      return (
                        <li
                          key={entry.uid}
                          className="flex items-center justify-between gap-2 rounded-lg bg-[#070B18]/80 px-2.5 py-1.5 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-5 font-mono-num text-slate-400 shrink-0">
                              #{idx + 1}
                            </span>
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: skin.primary }}
                            />
                            <span className="truncate font-medium text-slate-100">
                              {entry.playerName}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 font-mono-num shrink-0">
                            {entry.completedQuests > 0 && (
                              <span
                                className="text-amber-300"
                                title={`${entry.completedQuests} quests completed`}
                              >
                                {entry.completedQuests}Q
                              </span>
                            )}
                            <span className="text-slate-400">{entry.kills}K</span>
                            <span className="font-bold text-cyan-300">
                              {entry.bestLength.toLocaleString()}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-800/80 text-[11px] text-slate-400 flex items-center justify-between gap-2">
              <span>Mobile Joystick + Boost</span>
              <span>·</span>
              <span>Mouse + Space</span>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
