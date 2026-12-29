import { useEffect, useState } from 'react';
import { Maximize2, RotateCcw } from 'lucide-react';
import { enterLandscapeFullscreen } from '../game/landscape';

/**
 * Shown only on narrow portrait mobile viewports to prompt switching into landscape driving mode.
 */
export function RotateDeviceOverlay() {
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);

  useEffect(() => {
    const check = () => {
      const portrait = window.innerHeight > window.innerWidth;
      const mobileSized = window.innerWidth < 768;
      setIsPortraitMobile(portrait && mobileSized);
    };
    check();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
    };
  }, []);

  if (!isPortraitMobile) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 p-6 text-center text-white"
      style={{ backgroundColor: 'rgba(8, 14, 26, 0.96)' }}
    >
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-teal-400/35 bg-teal-400/10 text-teal-300">
        <RotateCcw className="h-8 w-8 -rotate-90" />
      </div>
      <div className="space-y-1.5">
        <h2 className="font-display text-2xl font-bold tracking-wide">Rotate for Landscape Mode</h2>
        <p className="max-w-xs text-xs leading-relaxed text-slate-300">
          Turn your phone sideways to play Biscayne Drive across the full 6-lane coastal highway.
        </p>
      </div>
      <button
        type="button"
        onClick={() => {
          void enterLandscapeFullscreen();
        }}
        className="flex cursor-pointer items-center gap-2 rounded-lg bg-teal-400 px-5 py-3 text-xs font-bold text-slate-950 hover:bg-teal-300"
      >
        <Maximize2 className="h-4 w-4" />
        <span>Lock Fullscreen Landscape</span>
      </button>
    </div>
  );
}
