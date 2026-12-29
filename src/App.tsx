import { useCallback, useEffect, useRef, useState } from 'react';
import { HudOverlay } from './components/HudOverlay';
import { PauseModal } from './components/PauseModal';
import { OfflineIndicator } from './components/PWAInstallButton';
import { RotateDeviceOverlay } from './components/RotateDeviceOverlay';
import { ShowroomDock } from './components/ShowroomDock';
import { TitleOverlay } from './components/TitleOverlay';
import { BiscayneEngine } from './game/engine';
import { enterLandscapeFullscreen } from './game/landscape';
import {
  CameraMode,
  GameMode,
  HudSnapshot,
  SaveData,
  UpgradeKey,
  WeatherType,
  createInitialSave,
} from './game/types';

const INITIAL_HUD: HudSnapshot = {
  mode: GameMode.Title,
  speedKmh: 0,
  gear: 1,
  rpmNorm: 0.25,
  nitro: 1,
  nitroActive: false,
  drifting: false,
  distanceKm: 0,
  sessionCredits: 0,
  totalCredits: 3500,
  coinsCollected: 0,
  nearMissCount: 0,
  comboMultiplier: 1,
  comboTimerNorm: 0,
  wrongWay: false,
  oncomingBonus: false,
  weather: WeatherType.Clear,
  autoWeather: true,
  wetness: 0.04,
  gripPct: 100,
  cameraMode: CameraMode.Chase,
  muted: false,
  topSpeedKmh: 0,
  bestDistanceKm: 0,
  toastText: '',
  toastKind: 'info',
  modelStatus: 'ready',
  isWebGlLost: false,
};

export default function App() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BiscayneEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [saveSnapshot, setSaveSnapshot] = useState<SaveData>(() => createInitialSave());

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const engine = new BiscayneEngine(host, (snap) => {
      setHud(snap);
    });
    engineRef.current = engine;
    setSaveSnapshot(engine.getSaveData());

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const syncSave = useCallback(() => {
    if (engineRef.current) {
      setSaveSnapshot(engineRef.current.getSaveData());
    }
  }, []);

  const handleStart = useCallback(() => {
    void enterLandscapeFullscreen();
    engineRef.current?.startPlaying();
  }, []);

  const handleOpenStore = useCallback(() => {
    const eng = engineRef.current;
    if (!eng) return;
    setSaveSnapshot(eng.getSaveData());
    eng.setMode(GameMode.Showroom);
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.setMode(GameMode.Playing);
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.setMode(GameMode.Paused);
  }, []);

  const handleResetOnRoad = useCallback(() => {
    engineRef.current?.resetOnRoad();
    engineRef.current?.setMode(GameMode.Playing);
  }, []);

  const handleCycleWeather = useCallback(() => {
    engineRef.current?.cycleWeather();
  }, []);

  const handleSetWeather = useCallback((w: WeatherType) => {
    engineRef.current?.setWeather(w, true);
  }, []);

  const handleToggleAutoWeather = useCallback(() => {
    engineRef.current?.toggleAutoWeather();
  }, []);

  const handleCycleCamera = useCallback(() => {
    engineRef.current?.cycleCamera();
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const handleSelectOrBuyCar = useCallback(
    (carId: string) => {
      engineRef.current?.selectOrBuyCar(carId);
      syncSave();
    },
    [syncSave]
  );

  const handlePreviewCar = useCallback((carId: string) => {
    engineRef.current?.previewCar(carId);
  }, []);

  const handleRestoreSelectedCar = useCallback(() => {
    engineRef.current?.restoreSelectedCar();
    syncSave();
  }, [syncSave]);

  const handleBuyUpgrade = useCallback(
    (carId: string, key: UpgradeKey) => {
      engineRef.current?.buyUpgrade(carId, key);
      syncSave();
    },
    [syncSave]
  );

  const handleSetPaint = useCallback(
    (carId: string, paintId: string) => {
      engineRef.current?.setPaint(carId, paintId);
      syncSave();
    },
    [syncSave]
  );

  const handleSetRim = useCallback(
    (carId: string, rimId: string) => {
      engineRef.current?.setRim(carId, rimId);
      syncSave();
    },
    [syncSave]
  );

  const handleApplyCustomGlbUrl = useCallback(
    (url: string) => {
      engineRef.current?.applyCustomGlbUrl(url);
      syncSave();
    },
    [syncSave]
  );

  const touchRef = engineRef.current?.touch ?? {
    left: false,
    right: false,
    throttle: false,
    brake: false,
    nitro: false,
    drift: false,
  };

  return (
    <div className="relative h-[100dvh] w-[100dvw] overflow-hidden bg-[#0b1220]">
      {/* Isolated full-bleed WebGL container */}
      <div ref={canvasHostRef} className="absolute inset-0 h-full w-full" />
      <OfflineIndicator />
      <RotateDeviceOverlay />

      {/* Context-lost safety fallback */}
      {hud.isWebGlLost && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 p-6 text-center text-white"
          style={{ backgroundColor: 'rgba(10, 15, 26, 0.94)' }}
        >
          <h2 className="font-display text-2xl font-bold">Graphics context interrupted</h2>
          <p className="max-w-sm text-sm text-slate-300">
            Waiting for WebGL to restore. Refresh the page if the scene stays paused.
          </p>
        </div>
      )}

      {/* Title Screen */}
      {hud.mode === GameMode.Title && (
        <TitleOverlay
          credits={hud.totalCredits}
          bestDistanceKm={hud.bestDistanceKm}
          topSpeedKmh={hud.topSpeedKmh}
          onStart={handleStart}
          onOpenStore={handleOpenStore}
        />
      )}

      {/* Active Driving HUD */}
      {hud.mode === GameMode.Playing && (
        <HudOverlay
          hud={hud}
          touchRef={touchRef}
          onCycleWeather={handleCycleWeather}
          onCycleCamera={handleCycleCamera}
          onToggleMute={handleToggleMute}
          onOpenStore={handleOpenStore}
          onPause={handlePause}
        />
      )}

      {/* Car Store & Upgrades Showroom */}
      {hud.mode === GameMode.Showroom && (
        <ShowroomDock
          save={saveSnapshot}
          modelStatus={hud.modelStatus}
          onSelectOrBuyCar={handleSelectOrBuyCar}
          onPreviewCar={handlePreviewCar}
          onRestoreSelectedCar={handleRestoreSelectedCar}
          onBuyUpgrade={handleBuyUpgrade}
          onSetPaint={handleSetPaint}
          onSetRim={handleSetRim}
          onApplyCustomGlbUrl={handleApplyCustomGlbUrl}
          onDrive={handleStart}
        />
      )}

      {/* Pause Modal */}
      {hud.mode === GameMode.Paused && (
        <PauseModal
          hud={hud}
          onResume={handleResume}
          onResetOnRoad={handleResetOnRoad}
          onOpenStore={handleOpenStore}
          onSetWeather={handleSetWeather}
          onToggleAutoWeather={handleToggleAutoWeather}
        />
      )}
    </div>
  );
}
