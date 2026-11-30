import { RotateCcw, Home, LogIn, Trophy, Swords } from 'lucide-react';
import type { MatchStats } from '../game/constants';

interface GameOverModalProps {
  stats: MatchStats;
  isNewBest: boolean;
  isSignedIn: boolean;
  signingIn: boolean;
  onPlayAgain: () => void;
  onBackToLobby: () => void;
  onSignIn: () => void;
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function GameOverModal({
  stats,
  isNewBest,
  isSignedIn,
  signingIn,
  onPlayAgain,
  onBackToLobby,
  onSignIn,
}: GameOverModalProps) {
  const isVictory = Boolean(stats.isVictory);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/72 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="game-over-title"
    >
      <div
        className={`w-full max-w-md rounded-2xl border bg-[#0D1326]/95 p-5 sm:p-6 shadow-2xl ${
          isVictory
            ? 'border-amber-400/70 shadow-amber-500/20'
            : 'border-slate-700/80'
        }`}
      >
        <div className="text-center">
          {isVictory && (
            <div className="mx-auto mb-2.5 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400/15 border border-amber-400/40">
              <Trophy className="h-8 w-8 text-amber-300" />
            </div>
          )}

          {isNewBest && (
            <p className="mb-1 text-xs font-semibold tracking-wide text-amber-400">
              New Personal Best
            </p>
          )}

          <h2
            id="game-over-title"
            className={`font-display text-3xl sm:text-4xl font-extrabold tracking-tight ${
              isVictory ? 'text-amber-300' : 'text-white'
            }`}
          >
            {isVictory ? 'CHAMPION' : 'Game Over'}
          </h2>

          {stats.isBossSlayer && (
            <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-xl border border-red-400/75 bg-gradient-to-r from-red-950/90 via-rose-950/90 to-amber-950/80 px-3.5 py-1.5 text-xs font-display font-extrabold tracking-wide text-amber-200 shadow-md shadow-red-600/25">
              <Swords className="h-4 w-4 text-red-400 shrink-0" />
              <span>Boss Slayer</span>
            </div>
          )}

          <p className="mt-1.5 text-sm text-slate-300">
            {isVictory ? (
              <span>
                {stats.winReason === 'longest'
                  ? 'Longest serpent when time expired!'
                  : 'Last serpent standing!'}
              </span>
            ) : stats.reason === 'storm' ? (
              <span>Consumed by the shrinking Storm</span>
            ) : stats.reason === 'time_up' ? (
              <span>
                Time expired — Won by{' '}
                <span className="font-semibold text-amber-300">
                  {stats.winnerName || stats.eliminatedBy}
                </span>
              </span>
            ) : stats.reason === 'border' ? (
              <span>You collided with the Arena Border</span>
            ) : (
              <span>
                Eliminated by <span className="font-semibold text-rose-300">{stats.eliminatedBy}</span>
              </span>
            )}
          </p>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3 text-center">
            <div className="text-xs text-slate-400">Final Length</div>
            <div className="mt-1 font-mono-num text-2xl font-bold text-cyan-300">
              {stats.finalLength.toLocaleString()}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3 text-center">
            <div className="text-xs text-slate-400">Eliminations</div>
            <div className="mt-1 font-mono-num text-2xl font-bold text-rose-300">
              {stats.kills}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3 text-center">
            <div className="text-xs text-slate-400">{isVictory ? 'Final Rank' : 'Best Rank'}</div>
            <div className="mt-1 font-mono-num text-2xl font-bold text-amber-300">
              #{isVictory ? 1 : stats.bestRank}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3 text-center">
            <div className="text-xs text-slate-400">Time Survived</div>
            <div className="mt-1 font-mono-num text-2xl font-bold text-emerald-300">
              {formatDuration(stats.survivalSeconds)}
            </div>
          </div>
        </div>

        {!isSignedIn && (
          <button
            type="button"
            disabled={signingIn}
            onClick={onSignIn}
            className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900/80 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-cyan-400/60 hover:text-white disabled:opacity-60 whitespace-nowrap"
          >
            <LogIn className="h-4 w-4 text-cyan-400 shrink-0" />
            <span>{signingIn ? 'Signing in...' : 'Sign in with Google to save high score'}</span>
          </button>
        )}

        <div className="mt-5 flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={onPlayAgain}
            className={`flex min-h-[50px] flex-1 items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-slate-950 shadow-lg transition active:scale-[0.98] whitespace-nowrap ${
              isVictory
                ? 'bg-gradient-to-r from-amber-300 to-cyan-300 shadow-amber-500/25 hover:brightness-110'
                : 'bg-cyan-400 shadow-cyan-500/20 hover:bg-cyan-300'
            }`}
          >
            <RotateCcw className="h-4 w-4 shrink-0" />
            <span>Play Again</span>
          </button>

          <button
            type="button"
            onClick={onBackToLobby}
            className="flex min-h-[50px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900/80 px-5 py-3 text-sm font-semibold text-slate-200 transition hover:bg-slate-800 hover:text-white active:scale-[0.98] whitespace-nowrap"
          >
            <Home className="h-4 w-4 shrink-0" />
            <span>Lobby</span>
          </button>
        </div>
      </div>
    </div>
  );
}
