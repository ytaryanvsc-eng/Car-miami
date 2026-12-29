import { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Globe, Play } from 'lucide-react';
import {
  CAR_CATALOG,
  MAX_UPGRADE_LEVEL,
  PAINT_SWATCHES,
  RIM_STYLES,
  SaveData,
  UPGRADE_META,
  UpgradeKey,
  defaultUpgrades,
  formatMoney,
  getCarSpec,
  getEffectiveCarStats,
  getUpgradeCost,
} from '../game/types';

interface ShowroomDockProps {
  save: SaveData;
  modelStatus: 'ready' | 'loading' | 'loaded-glb' | 'fallback';
  onSelectOrBuyCar: (carId: string) => void;
  onPreviewCar: (carId: string) => void;
  onRestoreSelectedCar: () => void;
  onBuyUpgrade: (carId: string, key: UpgradeKey) => void;
  onSetPaint: (carId: string, paintId: string) => void;
  onSetRim: (carId: string, rimId: string) => void;
  onApplyCustomGlbUrl: (url: string) => void;
  onDrive: () => void;
}

type DockTab = 'cars' | 'upgrades' | 'paint' | 'glb';

const PRESET_MODELS = [
  {
    label: 'Ferrari 458 (Three.js)',
    url: 'https://raw.githubusercontent.com/mrdoob/three.js/master/examples/models/gltf/ferrari.glb',
  },
  {
    label: 'Ferrari 458 (jsDelivr)',
    url: 'https://cdn.jsdelivr.net/npm/three@0.174.0/examples/models/gltf/ferrari.glb',
  },
];

export function ShowroomDock({
  save,
  modelStatus,
  onSelectOrBuyCar,
  onPreviewCar,
  onRestoreSelectedCar,
  onBuyUpgrade,
  onSetPaint,
  onSetRim,
  onApplyCustomGlbUrl,
  onDrive,
}: ShowroomDockProps) {
  const [tab, setTab] = useState<DockTab>('cars');
  const [focusedCarId, setFocusedCarId] = useState<string>(save.selectedCarId);
  const [collapsed, setCollapsed] = useState(false);
  const [customUrl, setCustomUrl] = useState(save.customGlbUrl ?? '');

  const spec = getCarSpec(focusedCarId);
  const owned = save.ownedCarIds.includes(spec.id);
  const isSelected = save.selectedCarId === spec.id;
  const upgrades = save.upgradesByCar[spec.id] ?? defaultUpgrades();
  const stats = getEffectiveCarStats(spec, upgrades);
  const paintId = save.paintByCar[spec.id] ?? 'coral';
  const rimId = save.rimByCar[spec.id] ?? 'alloy';

  const handleFocusCar = (id: string) => {
    setFocusedCarId(id);
    onPreviewCar(id);
  };

  const handleCloseStore = () => {
    onRestoreSelectedCar();
    onDrive();
  };

  const statusText =
    modelStatus === 'loading'
      ? 'Loading 3D GLB model...'
      : modelStatus === 'loaded-glb'
      ? 'Real GLB model loaded'
      : modelStatus === 'fallback'
      ? 'Studio fallback active'
      : 'Studio 3D model';

  return (
    <div className="safe-pad pointer-events-none fixed inset-0 z-20 flex flex-col justify-between">
      {/* Top bar: showroom title, bank balance & Drive button (unobstructed center!) */}
      <div className="flex items-start justify-between gap-4">
        <div
          className="rounded-lg border border-white/15 px-4 py-2.5 text-white"
          style={{ backgroundColor: 'rgba(10, 15, 26, 0.8)' }}
        >
          <div className="flex items-baseline gap-3">
            <h2 className="font-display text-lg font-bold tracking-wide">{spec.name}</h2>
            <span className="text-xs text-slate-300">{spec.category}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2.5 text-xs text-slate-300 tabular-nums">
            <span>{stats.maxSpeedKmh} km/h</span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span>Rating {stats.rating}</span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span className={modelStatus === 'loaded-glb' ? 'text-teal-300' : 'text-slate-300'}>
              {statusText}
            </span>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-2.5">
          <div
            className="rounded-lg border border-white/15 px-3.5 py-2 font-display text-base font-semibold text-amber-300 tabular-nums"
            style={{ backgroundColor: 'rgba(10, 15, 26, 0.8)' }}
          >
            {formatMoney(save.credits)}
          </div>
          <button
            type="button"
            onClick={handleCloseStore}
            className="flex cursor-pointer items-center gap-2 rounded-lg bg-teal-400 px-5 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-teal-300"
          >
            <Play className="h-4 w-4 fill-slate-950" />
            <span className="whitespace-nowrap">Drive</span>
          </button>
        </div>
      </div>

      {/* Collapsible bottom dock */}
      <div className="pointer-events-auto mx-auto flex w-full max-w-[940px] flex-col items-center">
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="mb-1.5 flex cursor-pointer items-center gap-1.5 rounded-md border border-white/15 px-3 py-1 text-xs font-medium text-slate-200 transition-colors hover:border-white/30"
          style={{ backgroundColor: 'rgba(10, 15, 26, 0.82)' }}
        >
          {collapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          <span>{collapsed ? 'Show Controls' : 'Hide Controls'}</span>
        </button>

        {!collapsed && (
          <div
            className="w-full rounded-xl border border-white/15 p-3.5 text-white"
            style={{ backgroundColor: 'rgba(10, 15, 26, 0.9)' }}
          >
            {/* Tab row */}
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
              <div className="flex items-center gap-1 rounded-lg bg-white/8 p-1">
                {(
                  [
                    { id: 'cars', label: 'Cars' },
                    { id: 'upgrades', label: 'Upgrades' },
                    { id: 'paint', label: 'Paint & Rims' },
                    { id: 'glb', label: '3D Model (.GLB)' },
                  ] as { id: DockTab; label: string }[]
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={`cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                      tab === t.id
                        ? 'bg-teal-400 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {tab === 'cars' && (
                <button
                  type="button"
                  onClick={() => onSelectOrBuyCar(spec.id)}
                  disabled={!owned && save.credits < spec.price}
                  className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-bold transition-colors ${
                    isSelected
                      ? 'bg-white/15 text-teal-300'
                      : owned
                      ? 'bg-teal-400 text-slate-950 hover:bg-teal-300'
                      : save.credits >= spec.price
                      ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                      : 'cursor-not-allowed bg-white/10 text-slate-400'
                  }`}
                >
                  {isSelected && <Check className="h-3.5 w-3.5" />}
                  <span className="whitespace-nowrap tabular-nums">
                    {isSelected
                      ? 'Active Car'
                      : owned
                      ? 'Select Car'
                      : `Buy ${formatMoney(spec.price)}`}
                  </span>
                </button>
              )}
            </div>

            {/* Tab content */}
            {tab === 'cars' && (
              <div className="no-scrollbar flex gap-2.5 overflow-x-auto pb-1">
                {CAR_CATALOG.map((car) => {
                  const isOwned = save.ownedCarIds.includes(car.id);
                  const active = focusedCarId === car.id;
                  const equipped = save.selectedCarId === car.id;
                  const progress = car.price > 0 ? Math.min(100, Math.round((save.credits / car.price) * 100)) : 100;
                  return (
                    <button
                      key={car.id}
                      type="button"
                      onClick={() => handleFocusCar(car.id)}
                      className={`flex min-w-[148px] shrink-0 cursor-pointer flex-col items-start gap-1 rounded-lg border px-3 py-2 text-left transition-colors ${
                        active
                          ? 'border-teal-400 bg-teal-400/12'
                          : 'border-white/12 bg-white/5 hover:border-white/30'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="truncate text-xs font-bold text-white">{car.name}</span>
                        {equipped && <Check className="h-3 w-3 shrink-0 text-teal-300" />}
                      </div>
                      <span className="text-[11px] text-slate-400">
                        {car.category}
                      </span>
                      <div className="mt-0.5 flex w-full items-center justify-between text-[11px] font-semibold tabular-nums">
                        <span className={isOwned ? 'text-teal-300' : 'text-amber-300'}>
                          {isOwned ? 'Owned' : formatMoney(car.price)}
                        </span>
                        {car.glbUrl && (
                          <span className="text-[10px] font-medium text-sky-300">GLB</span>
                        )}
                      </div>
                      {!isOwned && (
                        <div className="mt-0.5 h-1 w-full overflow-hidden rounded-full bg-white/12">
                          <div
                            className="h-full bg-amber-400"
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {tab === 'upgrades' && (
              <div>
                {!owned ? (
                  <p className="py-3 text-center text-xs text-slate-300">
                    Purchase {spec.name} in the Cars tab to unlock performance upgrades.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                    {UPGRADE_META.map((u) => {
                      const lv = upgrades[u.key];
                      const isMax = lv >= MAX_UPGRADE_LEVEL;
                      const cost = getUpgradeCost(u.key, lv);
                      const canBuy = !isMax && save.credits >= cost;
                      return (
                        <div
                          key={u.key}
                          className="flex flex-col justify-between gap-2 rounded-lg border border-white/10 bg-white/5 p-2.5"
                        >
                          <div>
                            <div className="flex items-center justify-between text-xs font-semibold">
                              <span>{u.label}</span>
                              <span className="text-teal-300 tabular-nums">
                                {lv}/{MAX_UPGRADE_LEVEL}
                              </span>
                            </div>
                            <div className="mt-1.5 flex gap-1">
                              {Array.from({ length: MAX_UPGRADE_LEVEL }).map((_, idx) => (
                                <span
                                  key={idx}
                                  className={`h-1.5 flex-1 rounded-sm ${
                                    idx < lv ? 'bg-teal-400' : 'bg-white/15'
                                  }`}
                                />
                              ))}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={!canBuy}
                            onClick={() => onBuyUpgrade(spec.id, u.key)}
                            className={`cursor-pointer rounded-md py-1.5 text-[11px] font-bold tabular-nums transition-colors ${
                              isMax
                                ? 'cursor-default bg-white/10 text-teal-300'
                                : canBuy
                                ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                                : 'cursor-not-allowed bg-white/8 text-slate-400'
                            }`}
                          >
                            {isMax ? 'Maxed' : formatMoney(cost)}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {tab === 'paint' && (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-400">Body Finish</span>
                  <div className="flex flex-wrap gap-2">
                    {PAINT_SWATCHES.map((sw) => (
                      <button
                        key={sw.id}
                        type="button"
                        onClick={() => onSetPaint(spec.id, sw.id)}
                        title={sw.name}
                        aria-label={sw.name}
                        className={`h-7 w-7 cursor-pointer rounded-full border-2 transition-transform hover:scale-110 ${
                          paintId === sw.id ? 'scale-110 border-white' : 'border-white/25'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-400">Wheel Finish</span>
                  <div className="flex flex-wrap gap-2">
                    {RIM_STYLES.map((rm) => (
                      <button
                        key={rm.id}
                        type="button"
                        onClick={() => onSetRim(spec.id, rm.id)}
                        className={`flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          rimId === rm.id
                            ? 'border-teal-400 bg-teal-400/15 text-white'
                            : 'border-white/15 bg-white/5 text-slate-300 hover:border-white/30'
                        }`}
                      >
                        <span
                          className="h-3 w-3 rounded-full border border-white/30"
                          style={{ backgroundColor: rm.color }}
                        />
                        <span className="whitespace-nowrap">{rm.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {tab === 'glb' && (
              <div className="flex flex-col gap-2.5">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="relative flex-1">
                    <Globe className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="url"
                      value={customUrl}
                      onChange={(e) => setCustomUrl(e.target.value)}
                      placeholder="Paste any direct .glb car model URL (CORS-enabled)"
                      className="w-full rounded-lg border border-white/15 bg-slate-900/90 py-2 pl-8 pr-3 text-xs text-white placeholder-slate-400 focus:border-teal-400 focus:outline-none"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => onApplyCustomGlbUrl(customUrl)}
                      className="cursor-pointer whitespace-nowrap rounded-lg bg-teal-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-teal-300"
                    >
                      Load URL
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomUrl('');
                        onApplyCustomGlbUrl('');
                      }}
                      className="cursor-pointer whitespace-nowrap rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 hover:border-white/30"
                    >
                      Reset
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                  <span>Presets:</span>
                  {PRESET_MODELS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setCustomUrl(preset.url);
                        onApplyCustomGlbUrl(preset.url);
                      }}
                      className="cursor-pointer rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-slate-200 hover:border-teal-300/60"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
