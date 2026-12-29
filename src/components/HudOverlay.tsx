import { useEffect, useState } from 'react';
import {
  Camera,
  CloudLightning,
  CloudRain,
  Pause,
  ShoppingBag,
  Sun,
  Sunset,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CameraMode, HudSnapshot, WeatherType, formatMoney } from '../game/types';
import { TouchInput } from '../game/engine';

interface HudOverlayProps {
  hud: HudSnapshot;
  touchRef: TouchInput;
  onCycleWeather: () => void;
  onCycleCamera: () => void;
  onToggleMute: () => void;
  onOpenStore: () => void;
  onPause: () => void;
}

const WEATHER_LABEL: Record<WeatherType, string> = {
  [WeatherType.Clear]: 'Clear Sun',
  [WeatherType.Dusk]: 'Golden Dusk',
  [WeatherType.Rain]: 'Rain',
  [WeatherType.Storm]: 'Tropical Storm',
};

const CAM_LABEL: Record<CameraMode, string> = {
  [CameraMode.Chase]: 'Chase',
  [CameraMode.Low]: 'Low',
  [CameraMode.Hood]: 'Hood',
};

function WeatherIcon({ weather }: { weather: WeatherType }) {
  if (weather === WeatherType.Dusk) return <Sunset className="h-4 w-4 text-amber-300" />;
  if (weather === WeatherType.Rain) return <CloudRain className="h-4 w-4 text-sky-300" />;
  if (weather === WeatherType.Storm) return <CloudLightning className="h-4 w-4 text-indigo-300" />;
  return <Sun className="h-4 w-4 text-amber-200" />;
}

export function HudOverlay({
  hud,
  touchRef,
  onCycleWeather,
  onCycleCamera,
  onToggleMute,
  onOpenStore,
  onPause,
}: HudOverlayProps) {
  const gearLabel = hud.gear < 0 ? 'R' : `D${hud.gear}`;
  const rpmPct = Math.round(Math.min(1, hud.rpmNorm) * 100);
  const nitroPct = Math.round(Math.min(1, hud.nitro) * 100);

  const [isTouch, setIsTouch] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(pointer: coarse)');
    const update = () => setIsTouch(mq.matches || navigator.maxTouchPoints > 0);
    update();
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, []);

  // Arc math for crisp compact SVG tachometer
  const arcLen = 157; // half-circle r=50
  const dashOffset = arcLen - (arcLen * Math.min(1, hud.rpmNorm));
  const rpmStroke = hud.nitroActive ? '#38bdf8' : hud.rpmNorm > 0.86 ? '#f87171' : '#2dd4bf';

  return (
    <div className="safe-pad pointer-events-none fixed inset-0 z-10 flex flex-col justify-between">
      {/* Top Perimeter */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-left telemetry cluster */}
        <div
          className="flex items-center gap-5 rounded-lg border border-white/12 px-4 py-2.5 text-white"
          style={{ backgroundColor: 'rgba(10, 15, 26, 0.74)' }}
        >
          <div className="flex flex-col">
            <span className="text-[10px] font-semibold tracking-wider text-slate-400">DISTANCE</span>
            <span className="font-display text-lg font-semibold leading-tight tabular-nums">
              {hud.distanceKm.toFixed(2)} <span className="text-xs font-normal text-slate-400">km</span>
            </span>
          </div>
          <div className="h-7 w-px bg-white/12" />
          <div className="flex flex-col">
            <span className="text-[10px] font-semibold tracking-wider text-slate-400">CREDITS</span>
            <span className="font-display text-lg font-semibold leading-tight text-amber-300 tabular-nums">
              {formatMoney(hud.totalCredits)}
            </span>
          </div>
          <div className="hidden h-7 w-px bg-white/12 sm:block" />
          <div className="hidden flex-col sm:flex">
            <span className="text-[10px] font-semibold tracking-wider text-slate-400">CASH</span>
            <span className="font-display text-lg font-semibold leading-tight text-emerald-300 tabular-nums">
              {hud.coinsCollected}
            </span>
          </div>
          {hud.comboMultiplier > 1 && (
            <>
              <div className="h-7 w-px bg-white/12" />
              <div className="flex flex-col">
                <span className="text-[10px] font-semibold tracking-wider text-teal-300">COMBO</span>
                <div className="flex items-center gap-2">
                  <span className="font-display text-lg font-bold leading-tight text-teal-300 tabular-nums">
                    ×{hud.comboMultiplier}
                  </span>
                  <div className="h-1.5 w-10 overflow-hidden rounded-full bg-white/15">
                    <div
                      className="h-full bg-teal-300"
                      style={{ width: `${Math.round(hud.comboTimerNorm * 100)}%` }}
                    />
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Top-right compact functional actions */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={onCycleWeather}
            title="Switch weather (V)"
            className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/12 px-2.5 py-2 text-xs font-medium text-slate-100 transition-colors hover:border-white/30"
            style={{ backgroundColor: 'rgba(10, 15, 26, 0.74)' }}
          >
            <WeatherIcon weather={hud.weather} />
            <span className="hidden whitespace-nowrap sm:inline">{WEATHER_LABEL[hud.weather]}</span>
          </button>

          <button
            type="button"
            onClick={onCycleCamera}
            title="Camera view (C)"
            className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/12 px-2.5 py-2 text-xs font-medium text-slate-100 transition-colors hover:border-white/30"
            style={{ backgroundColor: 'rgba(10, 15, 26, 0.74)' }}
          >
            <Camera className="h-4 w-4 text-slate-200" />
            <span className="hidden whitespace-nowrap sm:inline">{CAM_LABEL[hud.cameraMode]}</span>
          </button>

          <button
            type="button"
            onClick={onOpenStore}
            title="Car Store & Upgrades"
            className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-teal-400/35 px-2.5 py-2 text-xs font-semibold text-teal-200 transition-colors hover:border-teal-300"
            style={{ backgroundColor: 'rgba(10, 15, 26, 0.78)' }}
          >
            <ShoppingBag className="h-4 w-4" />
            <span className="hidden whitespace-nowrap sm:inline">Store</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
            className="flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-lg border border-white/12 text-slate-100 transition-colors hover:border-white/30"
            style={{ backgroundColor: 'rgba(10, 15, 26, 0.74)' }}
          >
            {hud.muted ? <VolumeX className="h-4 w-4 text-slate-400" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onPause}
            aria-label="Pause"
            className="flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-lg border border-white/12 text-slate-100 transition-colors hover:border-white/30"
            style={{ backgroundColor: 'rgba(10, 15, 26, 0.74)' }}
          >
            <Pause className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Transient center-upper bonus/impact feedback */}
      {hud.toastText && (
        <div className="pointer-events-none flex justify-center">
          <div
            className={`rounded-md px-4 py-1.5 font-display text-sm font-semibold tracking-wide ${
              hud.toastKind === 'bonus'
                ? 'text-amber-300'
                : hud.toastKind === 'impact'
                ? 'text-rose-300'
                : 'text-slate-100'
            }`}
            style={{ backgroundColor: 'rgba(10, 15, 26, 0.76)' }}
          >
            {hud.toastText}
          </div>
        </div>
      )}

      {/* Bottom Perimeter */}
      <div className="flex flex-col gap-3">
        {/* Subtle oncoming lane bonus indicator */}
        <div className="flex items-end justify-between gap-4">
          {/* Bottom-left weather & grip line (clean unboxed typography) */}
          <div className="flex flex-col gap-1">
            {hud.oncomingBonus && (
              <span className="font-display text-xs font-bold tracking-wider text-amber-300">
                ONCOMING BONUS
              </span>
            )}
            {hud.drifting && (
              <span className="font-display text-xs font-bold tracking-wider text-sky-300">
                DRIFT
              </span>
            )}
            <div
              className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium text-slate-200 tabular-nums"
              style={{ backgroundColor: 'rgba(10, 15, 26, 0.68)' }}
            >
              <span>{WEATHER_LABEL[hud.weather]}</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span>Grip {hud.gripPct}%</span>
              {hud.wetness > 0.35 && (
                <>
                  <span aria-hidden="true" className="text-slate-500">·</span>
                  <span className="text-sky-300">Wet road</span>
                </>
              )}
            </div>
          </div>

          {/* Bottom-right Speedometer, Gear, RPM arc & Nitro bar */}
          <div
            className="flex items-end gap-4 rounded-xl border border-white/12 px-4 pb-3 pt-2.5 text-white"
            style={{ backgroundColor: 'rgba(10, 15, 26, 0.78)' }}
          >
            <div className="flex flex-col items-end gap-1.5 pb-1">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-semibold tracking-wider text-slate-400">GEAR</span>
                <span className="font-display text-lg font-bold leading-none text-teal-300 tabular-nums">
                  {gearLabel}
                </span>
              </div>
              {/* Nitro bar */}
              <div className="flex flex-col items-end gap-0.5">
                <div className="flex w-24 items-center justify-between text-[10px] font-semibold tracking-wider text-slate-400">
                  <span>NITRO</span>
                  <span className="tabular-nums text-sky-300">{nitroPct}%</span>
                </div>
                <div className="h-1.5 w-24 overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full transition-[width] duration-75"
                    style={{
                      width: `${nitroPct}%`,
                      backgroundColor: hud.nitroActive ? '#7dd3fc' : '#0ea5e9',
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Compact SVG RPM arc + digital KM/H */}
            <div className="relative h-[68px] w-[112px]">
              <svg viewBox="0 0 120 72" className="h-full w-full">
                <path
                  d="M10 62 A50 50 0 0 1 110 62"
                  fill="none"
                  stroke="rgba(255,255,255,0.14)"
                  strokeWidth="7"
                  strokeLinecap="round"
                />
                <path
                  d="M10 62 A50 50 0 0 1 110 62"
                  fill="none"
                  stroke={rpmStroke}
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={arcLen}
                  strokeDashoffset={dashOffset}
                />
              </svg>
              <div className="absolute inset-x-0 bottom-0 flex flex-col items-center leading-none">
                <span className="font-display text-3xl font-bold tracking-tight tabular-nums">
                  {hud.speedKmh}
                </span>
                <span className="mt-0.5 text-[10px] font-semibold tracking-widest text-slate-400">
                  KM/H · {rpmPct}%
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Landscape touch controls (shown on mobile/tablet touch devices, including wide landscape phones) */}
        {isTouch && (
          <div className="pointer-events-auto flex items-end justify-between">
            <div className="flex gap-2.5">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  touchRef.left = true;
                }}
                onPointerUp={() => (touchRef.left = false)}
                onPointerCancel={() => (touchRef.left = false)}
                onPointerLeave={() => (touchRef.left = false)}
                className="flex h-14 w-16 items-center justify-center rounded-xl border border-white/25 text-2xl font-bold text-white active:bg-white/20"
                style={{ backgroundColor: 'rgba(10,15,26,0.76)' }}
                aria-label="Steer left"
              >
                ‹
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  touchRef.right = true;
                }}
                onPointerUp={() => (touchRef.right = false)}
                onPointerCancel={() => (touchRef.right = false)}
                onPointerLeave={() => (touchRef.right = false)}
                className="flex h-14 w-16 items-center justify-center rounded-xl border border-white/25 text-2xl font-bold text-white active:bg-white/20"
                style={{ backgroundColor: 'rgba(10,15,26,0.76)' }}
                aria-label="Steer right"
              >
                ›
              </button>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  touchRef.drift = true;
                }}
                onPointerUp={() => (touchRef.drift = false)}
                onPointerCancel={() => (touchRef.drift = false)}
                onPointerLeave={() => (touchRef.drift = false)}
                className="flex h-14 items-center justify-center rounded-xl border border-amber-400/45 px-3 text-xs font-bold text-amber-200 active:bg-amber-400/25"
                style={{ backgroundColor: 'rgba(10,15,26,0.78)' }}
              >
                DRF
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  touchRef.nitro = true;
                }}
                onPointerUp={() => (touchRef.nitro = false)}
                onPointerCancel={() => (touchRef.nitro = false)}
                onPointerLeave={() => (touchRef.nitro = false)}
                className="flex h-14 items-center justify-center rounded-xl border border-sky-400/45 px-3.5 text-xs font-bold text-sky-200 active:bg-sky-400/25"
                style={{ backgroundColor: 'rgba(10,15,26,0.78)' }}
              >
                NOS
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  touchRef.brake = true;
                }}
                onPointerUp={() => (touchRef.brake = false)}
                onPointerCancel={() => (touchRef.brake = false)}
                onPointerLeave={() => (touchRef.brake = false)}
                className="flex h-14 items-center justify-center rounded-xl border border-rose-400/45 px-3.5 text-xs font-bold text-rose-200 active:bg-rose-400/25"
                style={{ backgroundColor: 'rgba(10,15,26,0.78)' }}
              >
                BRK
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  touchRef.throttle = true;
                }}
                onPointerUp={() => (touchRef.throttle = false)}
                onPointerCancel={() => (touchRef.throttle = false)}
                onPointerLeave={() => (touchRef.throttle = false)}
                className="flex h-14 items-center justify-center rounded-xl bg-teal-400 px-5 text-xs font-bold text-slate-950 active:bg-teal-300"
              >
                GAS
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
