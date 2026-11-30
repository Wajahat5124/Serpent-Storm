import { X, Smartphone, Monitor, Zap, ShieldAlert, Trophy } from 'lucide-react';

interface HowToPlayModalProps {
  open: boolean;
  onClose: () => void;
}

export function HowToPlayModal({ open, onClose }: HowToPlayModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="how-to-play-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[88dvh] overflow-y-auto rounded-2xl border border-slate-700/80 bg-[#0D1326] p-5 sm:p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-slate-800 pb-3.5">
          <h2 id="how-to-play-title" className="font-display text-xl font-bold text-white">
            How to Play
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close How to Play"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-300 transition hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-sm text-slate-300">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5">
              <div className="flex items-center gap-2 font-semibold text-white">
                <Smartphone className="h-4 w-4 text-cyan-400 shrink-0" />
                <span>Mobile Controls</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                Drag anywhere on the left or center screen to steer with the floating joystick.
                Hold the right-side Boost button to sprint.
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5">
              <div className="flex items-center gap-2 font-semibold text-white">
                <Monitor className="h-4 w-4 text-cyan-400 shrink-0" />
                <span>Desktop Controls</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                Move your cursor to steer your snake. Hold Left Click or press Space / Shift to
                boost speed.
              </p>
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <div className="flex items-start gap-3">
              <Trophy className="mt-0.5 h-4 w-4 text-amber-400 shrink-0" />
              <p className="text-xs sm:text-sm leading-relaxed">
                <span className="font-semibold text-white">Eat Glowing Orbs:</span> Collect ambient
                orbs and massive loot clusters dropped by eliminated snakes to grow longer and thicker.
              </p>
            </div>

            <div className="flex items-start gap-3">
              <Zap className="mt-0.5 h-4 w-4 text-cyan-400 shrink-0" />
              <p className="text-xs sm:text-sm leading-relaxed">
                <span className="font-semibold text-white">Boost Smartly:</span> Boosting surges
                your speed to cut off rivals, but slowly burns your length and leaves a trail of orbs.
              </p>
            </div>

            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 h-4 w-4 text-fuchsia-400 shrink-0" />
              <p className="text-xs sm:text-sm leading-relaxed">
                <span className="font-semibold text-white">Shrinking Storm Circle:</span> Matches
                last up to 5 minutes. Every 60 seconds the safe circle shrinks — stay inside the
                white ring on the minimap or lose length and perish in the storm.
              </p>
            </div>

            <div className="flex items-start gap-3">
              <Trophy className="mt-0.5 h-4 w-4 text-emerald-400 shrink-0" />
              <p className="text-xs sm:text-sm leading-relaxed">
                <span className="font-semibold text-white">Win Condition:</span> Last serpent
                standing wins Champion — or if the 5-minute clock runs out, the longest surviving
                serpent takes the crown.
              </p>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-5 min-h-[46px] w-full rounded-xl bg-cyan-400 px-5 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-cyan-300 active:scale-[0.98]"
        >
          Got It
        </button>
      </div>
    </div>
  );
}
