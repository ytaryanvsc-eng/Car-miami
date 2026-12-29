import { Maximize2, Play, RotateCcw, ShoppingBag } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import { enterLandscapeFullscreen } from '../game/landscape';
import { HudSnapshot, WeatherType, formatMoney } from '../game/types';

interface PauseModalProps {
  hud: HudSnapshot;
  onResume: () => void;
  onResetOnRoad: () => void;
  onOpenStore: () => void;
  onSetWeather: (w: WeatherType) => void;
  onToggleAutoWeather: () => void;
}

const WEATHERS: { value: WeatherType; label: string }[] = [
  { value: WeatherType.Clear, label: 'Clear Sun' },
  { value: WeatherType.Dusk, label: 'Golden Dusk' },
  { value: WeatherType.Rain, label: 'Rain' },
  { value: WeatherType.Storm, label: 'Tropical Storm' },
];

export function PauseModal({
  hud,
  onResume,
  onResetOnRoad,
  onOpenStore,
  onSetWeather,
  onToggleAutoWeather,
}: PauseModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center overflow-y-auto p-3" style={{ backgroundColor: 'rgba(6, 10, 18, 0.68)' }}>
      <div
        className="w-full max-w-md rounded-xl border border-white/15 p-5 text-white"
        style={{ backgroundColor: 'rgba(12, 18, 30, 0.94)' }}
      >
        <h2 className="font-display text-2xl font-bold tracking-wide">Paused</h2>
        <p className="mt-1 text-xs text-slate-400">
          Endless Drive · Distance {hud.distanceKm.toFixed(2)} km · Earned {formatMoney(hud.sessionCredits)}
        </p>

        {/* Weather selector */}
        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-300">Weather</span>
            <button
              type="button"
              onClick={onToggleAutoWeather}
              className={`cursor-pointer text-xs font-medium ${
                hud.autoWeather ? 'text-teal-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Auto Cycle: {hud.autoWeather ? 'On' : 'Off'}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {WEATHERS.map((w) => (
              <button
                key={w.value}
                type="button"
                onClick={() => onSetWeather(w.value)}
                className={`cursor-pointer rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                  hud.weather === w.value && !hud.autoWeather
                    ? 'border-teal-400 bg-teal-400/18 text-teal-200'
                    : hud.weather === w.value
                    ? 'border-white/30 bg-white/10 text-white'
                    : 'border-white/10 bg-white/5 text-slate-300 hover:border-white/25'
                }`}
              >
                {w.label}
              </button>
            ))}
          </div>
        </div>

        {/* Session summary line */}
        <div className="mt-5 flex items-center justify-between border-y border-white/10 py-3 text-xs tabular-nums">
          <div>
            <div className="text-slate-400">Near Misses</div>
            <div className="font-display text-base font-semibold">{hud.nearMissCount}</div>
          </div>
          <div>
            <div className="text-slate-400">Top Speed</div>
            <div className="font-display text-base font-semibold">{hud.topSpeedKmh} km/h</div>
          </div>
          <div>
            <div className="text-slate-400">Best Run</div>
            <div className="font-display text-base font-semibold">{hud.bestDistanceKm.toFixed(1)} km</div>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-teal-400 py-3 text-sm font-bold text-slate-950 transition-colors hover:bg-teal-300"
          >
            <Play className="h-4 w-4 fill-slate-950" />
            <span>Resume Driving</span>
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onOpenStore}
              className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 py-2.5 text-xs font-semibold text-white hover:border-white/30"
            >
              <ShoppingBag className="h-3.5 w-3.5 text-teal-300" />
              <span>Car Store</span>
            </button>
            <button
              type="button"
              onClick={onResetOnRoad}
              className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 py-2.5 text-xs font-semibold text-white hover:border-white/30"
            >
              <RotateCcw className="h-3.5 w-3.5 text-slate-300" />
              <span>Center on Road</span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                void enterLandscapeFullscreen();
              }}
              className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 hover:border-white/30"
            >
              <Maximize2 className="h-3.5 w-3.5 text-teal-300" />
              <span>Landscape Fullscreen</span>
            </button>
            <PWAInstallButton compact />
          </div>
        </div>
      </div>
    </div>
  );
}
