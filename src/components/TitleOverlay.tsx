import { Car, Play } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import { formatMoney } from '../game/types';

interface TitleOverlayProps {
  credits: number;
  bestDistanceKm: number;
  topSpeedKmh: number;
  onStart: () => void;
  onOpenStore: () => void;
}

export function TitleOverlay({
  credits,
  bestDistanceKm,
  topSpeedKmh,
  onStart,
  onOpenStore,
}: TitleOverlayProps) {
  return (
    <div className="safe-pad pointer-events-none fixed inset-0 z-20 flex flex-col justify-between sm:p-8">
      {/* Upper calm sky scrim solely behind lockup for crisp readability */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 h-56"
        style={{
          background:
            'linear-gradient(180deg, rgba(8,14,26,0.62) 0%, rgba(8,14,26,0.22) 60%, rgba(8,14,26,0) 100%)',
        }}
      />

      {/* Top row: Bespoke inline SVG title lockup + quiet stats */}
      <div className="relative flex flex-wrap items-start justify-between gap-6">
        <div className="flex flex-col gap-2">
          <svg
            viewBox="0 0 460 76"
            className="h-14 w-auto sm:h-16 md:h-20"
            role="img"
            aria-label="Biscayne Drive"
          >
            {/* Geometric coastal horizon lines */}
            <path d="M4 58 H118" stroke="#f59e0b" strokeWidth="3.5" strokeLinecap="round" />
            <path d="M4 66 H78" stroke="#2dd4bf" strokeWidth="2.5" strokeLinecap="round" />
            <text
              x="2"
              y="45"
              fill="#f8fafc"
              fontFamily="Oxanium, Plus Jakarta Sans, sans-serif"
              fontWeight="700"
              fontSize="48"
              letterSpacing="3"
            >
              BISCAYNE
            </text>
            <text
              x="292"
              y="45"
              fill="#2dd4bf"
              fontFamily="Oxanium, Plus Jakarta Sans, sans-serif"
              fontWeight="600"
              fontSize="48"
              letterSpacing="3"
            >
              DRIVE
            </text>
          </svg>
          <p className="text-sm font-medium tracking-wide text-slate-200/90">
            Endless coastal highway through Miami Beach
          </p>
        </div>

        {/* Quiet unboxed personal records */}
        <div className="flex items-center gap-5 pt-2 text-xs font-medium text-slate-100/90 tabular-nums">
          <span>Bank {formatMoney(credits)}</span>
          {bestDistanceKm > 0.05 && (
            <>
              <span aria-hidden="true" className="text-slate-400">·</span>
              <span>Best {bestDistanceKm.toFixed(1)} km</span>
            </>
          )}
          {topSpeedKmh > 0 && (
            <>
              <span aria-hidden="true" className="text-slate-400">·</span>
              <span>Top {topSpeedKmh} km/h</span>
            </>
          )}
        </div>
      </div>

      {/* Bottom row: Primary actions + flat control hint line */}
      <div className="relative flex flex-col items-start gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="pointer-events-auto flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onStart}
            className="flex cursor-pointer items-center gap-2.5 rounded-lg bg-teal-400 px-7 py-3.5 text-sm font-bold tracking-wide text-slate-950 transition-transform duration-150 hover:scale-[1.02] hover:bg-teal-300 active:scale-[0.98]"
          >
            <Play className="h-4 w-4 fill-slate-950" />
            <span className="whitespace-nowrap">Start Driving</span>
          </button>

          <button
            type="button"
            onClick={onOpenStore}
            className="flex cursor-pointer items-center gap-2 rounded-lg border border-white/25 bg-slate-950/75 px-5 py-3.5 text-sm font-semibold text-white transition-colors duration-150 hover:border-teal-300/60 hover:bg-slate-900/90"
          >
            <Car className="h-4 w-4 text-teal-300" />
            <span className="whitespace-nowrap">Car Store</span>
          </button>

          <PWAInstallButton />
        </div>

        <p className="hidden text-xs font-medium tracking-wide text-slate-200/85 lg:block">
          WASD / Arrows Drive · Space Drift · Shift Nitro · C Camera · V Weather · Esc Pause
        </p>
      </div>
    </div>
  );
}
