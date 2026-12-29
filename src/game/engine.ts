import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundEngine } from './audio';
import { LoadedGlbCar, loadNormalizedGlbCar } from './glbCarLoader';
import { createSkyDome, createTextureBundle, TextureBundle } from './textures';
import {
  HALF_ROAD,
  LANE_OFFSETS,
  LANE_WIDTH,
  roadCenterX,
  roadCurvature,
  roadHeightY,
  roadSlopeY,
  roadYaw,
  tunnelFactor,
} from './trackMath';
import {
  CAR_CATALOG,
  CameraMode,
  GameMode,
  HudSnapshot,
  SaveData,
  UpgradeKey,
  WeatherType,
  getCarSpec,
  getEffectiveCarStats,
  getPaintSwatch,
  getRimStyle,
  getUpgradeCost,
  loadSaveData,
  persistSaveData,
  MAX_UPGRADE_LEVEL,
  defaultUpgrades,
} from './types';
import { PlayerCarRig, TrafficArchetype, TrafficCarRig, buildPlayerCar, buildTrafficCar } from './vehicles';
import { MiamiWorld, WATER_LEVEL } from './world';

interface WeatherPreset {
  zenith: string;
  horizon: string;
  sunColor: string;
  sunIntensity: number;
  sunPos: [number, number, number];
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  fogColor: string;
  fogDensity: number;
  cloudCover: number;
  cloudTint: string;
  wetness: number;
  rain: number;
  exposure: number;
  gripFactor: number;
}

const WEATHER_PRESETS: Record<WeatherType, WeatherPreset> = {
  [WeatherType.Clear]: {
    zenith: '#1d69c8',
    horizon: '#b8ddf6',
    sunColor: '#fff2d2',
    sunIntensity: 2.35,
    sunPos: [58, 62, -72],
    hemiSky: '#a8d5ff',
    hemiGround: '#4e5d58',
    hemiIntensity: 1.05,
    fogColor: '#b8ddf6',
    fogDensity: 0.0017,
    cloudCover: 0.24,
    cloudTint: '#ffffff',
    wetness: 0.04,
    rain: 0,
    exposure: 1.08,
    gripFactor: 1.0,
  },
  [WeatherType.Dusk]: {
    zenith: '#2c2f66',
    horizon: '#eb8b6c',
    sunColor: '#ff9d5c',
    sunIntensity: 2.15,
    sunPos: [76, 18, -80],
    hemiSky: '#7d7fb8',
    hemiGround: '#3d3034',
    hemiIntensity: 0.88,
    fogColor: '#d98874',
    fogDensity: 0.0021,
    cloudCover: 0.42,
    cloudTint: '#f7bfa4',
    wetness: 0.16,
    rain: 0,
    exposure: 1.05,
    gripFactor: 0.96,
  },
  [WeatherType.Rain]: {
    zenith: '#33465c',
    horizon: '#6d8296',
    sunColor: '#c9dcf0',
    sunIntensity: 1.05,
    sunPos: [45, 55, -60],
    hemiSky: '#8aa3b8',
    hemiGround: '#2f3842',
    hemiIntensity: 0.95,
    fogColor: '#6d8296',
    fogDensity: 0.0031,
    cloudCover: 0.78,
    cloudTint: '#94a3b8',
    wetness: 0.86,
    rain: 0.68,
    exposure: 1.02,
    gripFactor: 0.79,
  },
  [WeatherType.Storm]: {
    zenith: '#161e2e',
    horizon: '#344257',
    sunColor: '#9fb6cf',
    sunIntensity: 0.62,
    sunPos: [30, 48, -50],
    hemiSky: '#586e8a',
    hemiGround: '#1b222c',
    hemiIntensity: 0.78,
    fogColor: '#344257',
    fogDensity: 0.0039,
    cloudCover: 0.94,
    cloudTint: '#475569',
    wetness: 1.0,
    rain: 1.0,
    exposure: 0.98,
    gripFactor: 0.68,
  },
};

const WEATHER_ORDER: WeatherType[] = [
  WeatherType.Clear,
  WeatherType.Dusk,
  WeatherType.Rain,
  WeatherType.Storm,
];

interface BotVehicle {
  rig: TrafficCarRig;
  lane: number;
  targetLane: number;
  laneXOffset: number; // smoothly interpolates to LANE_OFFSETS[targetLane]
  z: number;
  speed: number;
  targetSpeed: number;
  direction: -1 | 1; // -1 = same direction (-Z), +1 = oncoming (+Z)
  signalTimer: number;
  nearMissAwarded: boolean;
  hitCooldown: number;
  wheelRot: number;
}

const TRAFFIC_COUNT = 76;
const ARCHETYPES: TrafficArchetype[] = ['sedan', 'suv', 'convertible', 'van', 'coupe'];

// Scratch objects (zero allocations per frame)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _c1 = new THREE.Color();
const _c2 = new THREE.Color();
const _c3 = new THREE.Color();

export interface TouchInput {
  left: boolean;
  right: boolean;
  throttle: boolean;
  brake: boolean;
  nitro: boolean;
  drift: boolean;
}

export class BiscayneEngine {
  private container: HTMLElement;
  private onHudUpdate: (snap: HudSnapshot) => void;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private textures: TextureBundle;
  private sky: ReturnType<typeof createSkyDome>;
  private world: MiamiWorld;
  private sound = new SoundEngine();

  private sunLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.FogExp2;
  private pmrem: THREE.PMREMGenerator;

  private playerRig: PlayerCarRig;
  private activeGlb: LoadedGlbCar | null = null;
  private glbLoadGen = 0;
  private modelStatus: 'ready' | 'loading' | 'loaded-glb' | 'fallback' = 'ready';
  private bots: BotVehicle[] = [];

  private save: SaveData;
  private mode: GameMode = GameMode.Title;
  private cameraMode: CameraMode = CameraMode.Chase;

  // Player physical state
  private playerX = LANE_OFFSETS[4];
  private playerZ = 0;
  private playerY = 0;
  private playerYaw = 0;
  private speed = 22; // m/s (forward positive)
  private lateralVel = 0;
  private steerAngle = 0;
  private steerVel = 0;
  private wheelSpin = 0;
  private bodyPitch = 0;
  private bodyRoll = 0;
  private suspensionY = 0;
  private suspensionVel = 0;
  private nitro = 1.0;
  private gear = 1;
  private prevGear = 1;
  private shiftDipTimer = 0;
  private rpmNorm = 0.25;
  private drifting = false;
  private nitroActive = false;

  // Progression & combo state
  private startZ = 0;
  private distanceKm = 0;
  private sessionCredits = 0;
  private nearMissCount = 0;
  private comboMultiplier = 1;
  private comboTimer = 0;
  private oncomingTimer = 0;
  private toastText = '';
  private toastKind: 'info' | 'bonus' | 'impact' = 'info';
  private toastTimer = 0;

  // Dynamic weather blend state
  private currentWeather: WeatherType = WeatherType.Clear;
  private weatherCycleTimer = 0;
  private currWetness = 0.04;
  private currRain = 0;
  private currGripFactor = 1.0;
  private lightningIntensity = 0;
  private nextLightningTimer = 9;
  private currSunColor = new THREE.Color('#fff2d2');
  private currFogColor = new THREE.Color('#b8ddf6');
  private currSunDir = new THREE.Vector3(0.45, 0.34, -0.82).normalize();

  // Camera & feel
  private camPos = new THREE.Vector3(LANE_OFFSETS[4], 4.5, 11);
  private camLook = new THREE.Vector3(LANE_OFFSETS[4], 1.2, -10);
  private camLagX = 0;
  private camLagZ = 0;
  private shakeMag = 0;
  private hitstopTimer = 0;
  private showroomYaw = 0.65;
  private showroomDragging = false;
  private lastDragX = 0;

  // Input state
  private keys = new Set<string>();
  public touch: TouchInput = {
    left: false,
    right: false,
    throttle: false,
    brake: false,
    nitro: false,
    drift: false,
  };

  // Loop & lifecycle
  private frameId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private hudEmitAccum = 0;
  private disposed = false;
  private webGlLost = false;
  private resizeObserver: ResizeObserver | null = null;

  constructor(container: HTMLElement, onHudUpdate: (snap: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.save = loadSaveData();
    this.currentWeather = this.save.weather;
    this.sound.setMuted(this.save.muted);

    // Detect software WebGL strictly for rendering cost (never alter scene content)
    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    // Renderer setup
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // WebGL context loss safety
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);

    // Scene, Fog & Camera
    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2('#b8ddf6', 0.0017);
    this.scene.fog = this.fog;

    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(62, aspect, 0.25, 1100);
    this.camera.position.copy(this.camPos);

    // Mandatory studio environment reflection (RoomEnvironment + PMREM)
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    // 3-point + hemisphere GI lighting rig
    this.hemiLight = new THREE.HemisphereLight('#a8d5ff', '#4e5d58', 1.05);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff2d2', 2.35);
    this.sunLight.position.set(58, 62, -72);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 220;
    const d = 56;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.fillLight = new THREE.DirectionalLight('#7cc4e8', 0.65);
    this.fillLight.position.set(-40, 28, 30);
    this.scene.add(this.fillLight);

    // Procedural PBR textures, sky dome, and endless Miami world
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createTextureBundle(maxAniso);

    this.sky = createSkyDome();
    this.scene.add(this.sky.mesh);

    this.world = new MiamiWorld(this.textures, this.isSoftwareGl);
    this.scene.add(this.world.group);

    // Build initial hero car (and kick off real GLB fetch if available)
    const spec = getCarSpec(this.save.selectedCarId);
    this.playerRig = buildPlayerCar(
      spec,
      this.save.paintByCar[spec.id] ?? 'coral',
      this.save.rimByCar[spec.id] ?? 'alloy',
      this.textures.contactShadow
    );
    this.scene.add(this.playerRig.root);
    this.tryAttachGlbForSpec(spec.id, this.save.customGlbUrl || spec.glbUrl);

    // Build dense Miami traffic fleet
    this.initTraffic();

    // Snap initial weather preset instantly so first frame looks polished
    this.applyWeatherInstant(this.currentWeather);

    // Pre-warm shaders on GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind input & resize events
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.emitHud();
    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.webGlLost = true;
    this.emitHud();
  };

  private handleContextRestored = (): void => {
    this.webGlLost = false;
    this.emitHud();
  };

  private handleResize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }
    this.sound.unlock();
    const wasDown = this.keys.has(code);
    this.keys.add(code);

    if (wasDown) return;

    if (this.mode === GameMode.Title && (code === 'Enter' || code === 'Space')) {
      this.startPlaying();
      return;
    }
    if (code === 'Escape' || code === 'KeyP') {
      if (this.mode === GameMode.Playing) this.setMode(GameMode.Paused);
      else if (this.mode === GameMode.Paused) this.setMode(GameMode.Playing);
      else if (this.mode === GameMode.Showroom) this.setMode(GameMode.Playing);
    } else if (code === 'KeyC' && this.mode === GameMode.Playing) {
      this.cycleCamera();
    } else if (code === 'KeyM') {
      this.toggleMute();
    } else if (code === 'KeyR' && this.mode === GameMode.Playing) {
      this.resetOnRoad();
    } else if (code === 'KeyV') {
      this.cycleWeather();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleWindowBlur = (): void => {
    this.keys.clear();
    this.touch.left = false;
    this.touch.right = false;
    this.touch.throttle = false;
    this.touch.brake = false;
    this.touch.nitro = false;
    this.touch.drift = false;
  };

  private handlePointerDown = (e: PointerEvent): void => {
    this.sound.unlock();
    if (this.mode === GameMode.Showroom) {
      this.showroomDragging = true;
      this.lastDragX = e.clientX;
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.mode === GameMode.Showroom && this.showroomDragging) {
      const dx = e.clientX - this.lastDragX;
      this.lastDragX = e.clientX;
      this.showroomYaw -= dx * 0.009;
    }
  };

  private handlePointerUp = (): void => {
    this.showroomDragging = false;
  };

  private initTraffic(): void {
    // Seed 76 busy Miami vehicles across all 6 lanes immediately ahead of the player
    const laneCursors = [-24, -18, -28, -22, -32, -26];
    for (let i = 0; i < TRAFFIC_COUNT; i++) {
      // Slightly favor the 3 forward lanes (3, 4, 5) so your driving path is bustling & exciting
      const isForward = i % 5 < 3;
      const lane = isForward ? 3 + (i % 3) : i % 3;
      const direction: -1 | 1 = lane >= 3 ? -1 : 1;
      const arch = ARCHETYPES[(i * 3) % ARCHETYPES.length];
      const rig = buildTrafficCar(arch, i, this.textures.contactShadow);

      const gap = 15 + (i % 4) * 5.2 + Math.random() * 8;
      laneCursors[lane] -= gap;
      const z = laneCursors[lane];
      const speed = direction === -1 ? 15 + (i % 6) * 3.1 : 18 + (i % 5) * 3.0;

      this.scene.add(rig.root);
      this.bots.push({
        rig,
        lane,
        targetLane: lane,
        laneXOffset: LANE_OFFSETS[lane],
        z,
        speed,
        targetSpeed: speed,
        direction,
        signalTimer: 0,
        nearMissAwarded: false,
        hitCooldown: 0,
        wheelRot: Math.random() * Math.PI * 2,
      });
    }
  }

  private rebuildPlayerCar(carId: string, overrideGlbUrl?: string): void {
    this.activeGlb = null;
    this.scene.remove(this.playerRig.root);
    this.playerRig.dispose();
    const spec = getCarSpec(carId);
    this.playerRig = buildPlayerCar(
      spec,
      this.save.paintByCar[spec.id] ?? 'coral',
      this.save.rimByCar[spec.id] ?? 'alloy',
      this.textures.contactShadow
    );
    this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.scene.add(this.playerRig.root);

    const url = overrideGlbUrl !== undefined ? overrideGlbUrl : (this.save.customGlbUrl || spec.glbUrl);
    this.tryAttachGlbForSpec(carId, url);
  }

  private tryAttachGlbForSpec(carId: string, url?: string): void {
    const gen = ++this.glbLoadGen;
    if (!url || !url.trim()) {
      this.modelStatus = 'ready';
      return;
    }
    const spec = getCarSpec(carId);
    this.modelStatus = 'loading';
    this.emitHud();

    loadNormalizedGlbCar(url.trim(), spec)
      .then((loaded) => {
        if (this.disposed || gen !== this.glbLoadGen) return;
        // Hide procedural shell/wheels while keeping contact shadow & nitro flames
        this.playerRig.bodyGroup.visible = false;
        this.playerRig.wheels.forEach((w) => (w.pivot.visible = false));

        // Remove any previous GLB group
        if (this.activeGlb) {
          this.playerRig.root.remove(this.activeGlb.group);
        }
        this.activeGlb = loaded;
        this.playerRig.root.add(loaded.group);

        // Apply active paint/rim swatches to imported GLB materials
        const paint = getPaintSwatch(this.save.paintByCar[spec.id] ?? 'coral');
        for (const m of loaded.paintMaterials) {
          m.color.set(paint.hex);
          m.metalness = paint.metalness;
          m.roughness = paint.roughness;
          m.clearcoat = paint.clearcoat;
        }
        const rim = getRimStyle(this.save.rimByCar[spec.id] ?? 'alloy');
        for (const rm of loaded.rimMaterials) {
          rm.color.set(rim.color);
          rm.metalness = rim.metalness;
          rm.roughness = rim.roughness;
        }
        this.modelStatus = 'loaded-glb';
        this.showToast(`Loaded 3D model: ${spec.name}`, 'bonus');
        this.emitHud();
      })
      .catch(() => {
        if (this.disposed || gen !== this.glbLoadGen) return;
        this.modelStatus = 'fallback';
        this.playerRig.bodyGroup.visible = true;
        this.playerRig.wheels.forEach((w) => (w.pivot.visible = true));
        this.emitHud();
      });
  }

  public applyCustomGlbUrl(url: string): void {
    const trimmed = url.trim();
    this.save.customGlbUrl = trimmed;
    persistSaveData(this.save);
    if (!trimmed) {
      this.rebuildPlayerCar(this.save.selectedCarId, '');
      this.showToast('Using studio car models', 'info');
    } else {
      this.showToast('Loading 3D .GLB car...', 'info');
      this.rebuildPlayerCar(this.save.selectedCarId, trimmed);
    }
    this.emitHud();
  }

  private applyWeatherInstant(w: WeatherType): void {
    const p = WEATHER_PRESETS[w];
    this.sky.uniforms.uZenithColor.value.set(p.zenith);
    this.sky.uniforms.uHorizonColor.value.set(p.horizon);
    this.sky.uniforms.uSunColor.value.set(p.sunColor);
    this.sky.uniforms.uCloudCover.value = p.cloudCover;
    this.sky.uniforms.uCloudTint.value.set(p.cloudTint);
    this.currSunDir.set(p.sunPos[0], p.sunPos[1], p.sunPos[2]).normalize();
    this.sky.uniforms.uSunDir.value.copy(this.currSunDir);
    this.currSunColor.set(p.sunColor);
    this.currFogColor.set(p.fogColor);
    this.sunLight.color.set(p.sunColor);
    this.sunLight.intensity = p.sunIntensity;
    this.hemiLight.color.set(p.hemiSky);
    this.hemiLight.groundColor.set(p.hemiGround);
    this.hemiLight.intensity = p.hemiIntensity;
    this.fog.color.set(p.fogColor);
    this.fog.density = p.fogDensity;
    this.renderer.toneMappingExposure = p.exposure;
    this.currWetness = p.wetness;
    this.currRain = p.rain;
    this.currGripFactor = p.gripFactor;
  }

  // Public API for React UI
  public getSaveData(): SaveData {
    return {
      ...this.save,
      ownedCarIds: [...this.save.ownedCarIds],
      upgradesByCar: { ...this.save.upgradesByCar },
      paintByCar: { ...this.save.paintByCar },
      rimByCar: { ...this.save.rimByCar },
    };
  }

  public startPlaying(): void {
    this.sound.unlock();
    if (this.mode === GameMode.Title) {
      this.startZ = this.playerZ;
      this.distanceKm = 0;
      this.sessionCredits = 0;
      this.nearMissCount = 0;
      this.comboMultiplier = 1;
      this.comboTimer = 0;
    }
    this.setMode(GameMode.Playing);
  }

  public setMode(newMode: GameMode): void {
    this.sound.unlock();
    this.mode = newMode;
    this.keys.clear();
    if (newMode === GameMode.Showroom) {
      this.showroomYaw = 0.68;
      // Place player car neatly in right-forward lane for dramatic skyline backdrop
      const cx = roadCenterX(this.playerZ);
      this.playerX = cx + 0.5;
      this.playerY = roadHeightY(this.playerZ);
      this.playerYaw = roadYaw(this.playerZ);
      this.lateralVel = 0;
      this.bodyPitch = 0;
      this.bodyRoll = 0;
      this.suspensionY = 0;
      this.steerAngle = 0.14;
      this.speed = 0;
      this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
      this.playerRig.root.rotation.y = this.playerYaw;
      this.playerRig.bodyGroup.position.y = 0;
      this.playerRig.bodyGroup.rotation.set(0, 0, 0);
    }
    this.emitHud();
  }

  public resetOnRoad(): void {
    this.playerX = roadCenterX(this.playerZ) + LANE_OFFSETS[4];
    this.playerYaw = roadYaw(this.playerZ);
    this.lateralVel = 0;
    this.steerAngle = 0;
    this.speed = Math.max(14, this.speed * 0.55);
    this.showToast('Centered on lane', 'info');
    this.emitHud();
  }

  public cycleCamera(): void {
    const order = [CameraMode.Chase, CameraMode.Low, CameraMode.Hood];
    const next = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.cameraMode = next;
    this.emitHud();
  }

  public toggleMute(): void {
    this.save.muted = !this.save.muted;
    this.sound.setMuted(this.save.muted);
    persistSaveData(this.save);
    this.emitHud();
  }

  public setWeather(w: WeatherType, disableAuto = true): void {
    this.currentWeather = w;
    this.save.weather = w;
    if (disableAuto) this.save.autoWeather = false;
    this.weatherCycleTimer = 0;
    persistSaveData(this.save);
    this.emitHud();
  }

  public toggleAutoWeather(): void {
    this.save.autoWeather = !this.save.autoWeather;
    this.weatherCycleTimer = 0;
    persistSaveData(this.save);
    this.emitHud();
  }

  public cycleWeather(): void {
    const idx = WEATHER_ORDER.indexOf(this.currentWeather);
    this.setWeather(WEATHER_ORDER[(idx + 1) % WEATHER_ORDER.length], true);
  }

  public selectOrBuyCar(carId: string): boolean {
    const spec = getCarSpec(carId);
    if (this.save.ownedCarIds.includes(carId)) {
      this.save.selectedCarId = carId;
      this.rebuildPlayerCar(carId);
      persistSaveData(this.save);
      this.sound.playPurchase();
      this.showToast(`${spec.name} selected`, 'info');
      this.emitHud();
      return true;
    }
    if (this.save.credits < spec.price) {
      this.showToast('Need more credits', 'impact');
      this.emitHud();
      return false;
    }
    this.save.credits -= spec.price;
    this.save.ownedCarIds.push(carId);
    this.save.selectedCarId = carId;
    if (!this.save.upgradesByCar[carId]) this.save.upgradesByCar[carId] = defaultUpgrades();
    this.rebuildPlayerCar(carId);
    persistSaveData(this.save);
    this.sound.playPurchase();
    this.showToast(`Purchased ${spec.name}!`, 'bonus');
    this.emitHud();
    return true;
  }

  public previewCar(carId: string): void {
    this.rebuildPlayerCar(carId);
  }

  public restoreSelectedCar(): void {
    this.rebuildPlayerCar(this.save.selectedCarId);
  }

  public buyUpgrade(carId: string, key: UpgradeKey): boolean {
    if (!this.save.ownedCarIds.includes(carId)) return false;
    const upg = this.save.upgradesByCar[carId] ?? defaultUpgrades();
    const cur = upg[key];
    if (cur >= MAX_UPGRADE_LEVEL) return false;
    const cost = getUpgradeCost(key, cur);
    if (this.save.credits < cost) {
      this.showToast('Need more credits', 'impact');
      this.emitHud();
      return false;
    }
    this.save.credits -= cost;
    upg[key] = cur + 1;
    this.save.upgradesByCar[carId] = upg;
    persistSaveData(this.save);
    this.sound.playPurchase();
    this.showToast(`${key.toUpperCase()} upgraded to Lv ${cur + 1}`, 'bonus');
    this.emitHud();
    return true;
  }

  public setPaint(carId: string, paintId: string): void {
    this.save.paintByCar[carId] = paintId;
    const paint = getPaintSwatch(paintId);
    for (const mat of this.playerRig.paintMaterials) {
      mat.color.set(paint.hex);
      mat.metalness = paint.metalness;
      mat.roughness = paint.roughness;
      mat.clearcoat = paint.clearcoat;
    }
    if (this.activeGlb) {
      for (const mat of this.activeGlb.paintMaterials) {
        mat.color.set(paint.hex);
        mat.metalness = paint.metalness;
        mat.roughness = paint.roughness;
        mat.clearcoat = paint.clearcoat;
      }
    }
    persistSaveData(this.save);
    this.emitHud();
  }

  public setRim(carId: string, rimId: string): void {
    this.save.rimByCar[carId] = rimId;
    const rim = getRimStyle(rimId);
    for (const mat of this.playerRig.rimMaterials) {
      mat.color.set(rim.color);
      mat.metalness = rim.metalness;
      mat.roughness = rim.roughness;
    }
    if (this.activeGlb) {
      for (const mat of this.activeGlb.rimMaterials) {
        mat.color.set(rim.color);
        mat.metalness = rim.metalness;
        mat.roughness = rim.roughness;
      }
    }
    persistSaveData(this.save);
    this.emitHud();
  }

  private showToast(text: string, kind: 'info' | 'bonus' | 'impact'): void {
    this.toastText = text;
    this.toastKind = kind;
    this.toastTimer = 2.0;
  }

  private updateWeather(dt: number): void {
    if (this.save.autoWeather && this.mode === GameMode.Playing) {
      this.weatherCycleTimer += dt;
      if (this.weatherCycleTimer > 52) {
        this.weatherCycleTimer = 0;
        const idx = WEATHER_ORDER.indexOf(this.currentWeather);
        this.currentWeather = WEATHER_ORDER[(idx + 1) % WEATHER_ORDER.length];
        this.save.weather = this.currentWeather;
      }
    }

    const p = WEATHER_PRESETS[this.currentWeather];
    const k = 1 - Math.exp(-0.55 * dt);

    _c1.set(p.zenith);
    this.sky.uniforms.uZenithColor.value.lerp(_c1, k);
    _c2.set(p.horizon);
    this.sky.uniforms.uHorizonColor.value.lerp(_c2, k);
    _c3.set(p.sunColor);
    this.sky.uniforms.uSunColor.value.lerp(_c3, k);
    this.currSunColor.lerp(_c3, k);

    this.sky.uniforms.uCloudCover.value = THREE.MathUtils.lerp(this.sky.uniforms.uCloudCover.value, p.cloudCover, k);
    _c1.set(p.cloudTint);
    this.sky.uniforms.uCloudTint.value.lerp(_c1, k);
    this.sky.uniforms.uTime.value = this.elapsed;

    _v1.set(p.sunPos[0], p.sunPos[1], p.sunPos[2]).normalize();
    this.currSunDir.lerp(_v1, k).normalize();
    this.sky.uniforms.uSunDir.value.copy(this.currSunDir);

    const inTunnel = tunnelFactor(this.playerZ);
    this.sunLight.color.lerp(_c3, k);
    const targetSunInt = p.sunIntensity * (1 - inTunnel * 0.88);
    this.sunLight.intensity = THREE.MathUtils.lerp(this.sunLight.intensity, targetSunInt, Math.max(k, 1 - Math.exp(-5 * dt)));
    _c1.set(p.hemiSky);
    this.hemiLight.color.lerp(_c1, k);
    _c2.set(p.hemiGround);
    this.hemiLight.groundColor.lerp(_c2, k);
    const targetHemiInt = THREE.MathUtils.lerp(p.hemiIntensity, 0.42, inTunnel);
    this.hemiLight.intensity = THREE.MathUtils.lerp(this.hemiLight.intensity, targetHemiInt, Math.max(k, 1 - Math.exp(-5 * dt)));

    _c1.set(p.fogColor);
    if (inTunnel > 0.01) {
      _c2.set('#1a2232');
      _c1.lerp(_c2, inTunnel * 0.82);
    }
    this.currFogColor.lerp(_c1, Math.max(k, 1 - Math.exp(-4.5 * dt)));
    this.fog.color.copy(this.currFogColor);
    const targetFog = p.fogDensity + inTunnel * 0.0022;
    this.fog.density = THREE.MathUtils.lerp(this.fog.density, targetFog, Math.max(k, 1 - Math.exp(-4.5 * dt)));

    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(this.renderer.toneMappingExposure, p.exposure, k);
    this.currWetness = THREE.MathUtils.lerp(this.currWetness, p.wetness, k);
    this.currRain = THREE.MathUtils.lerp(this.currRain, p.rain, k);
    this.currGripFactor = THREE.MathUtils.lerp(this.currGripFactor, p.gripFactor, k);

    // Lightning & thunder during tropical storm
    if (this.currentWeather === WeatherType.Storm) {
      this.nextLightningTimer -= dt;
      if (this.nextLightningTimer <= 0) {
        this.lightningIntensity = 1.0;
        this.nextLightningTimer = 6.5 + Math.random() * 11;
        this.sound.playThunder();
      }
    }
    this.lightningIntensity = Math.max(0, this.lightningIntensity - dt * 3.4);
    this.sky.uniforms.uLightning.value = this.lightningIntensity;
    this.sunLight.intensity += this.lightningIntensity * 2.2;

    // Position sun shadow frustum tightly around player car so shadows stay razor-sharp endlessly
    const targetX = this.playerX;
    const targetY = this.playerY;
    const targetZ = this.playerZ - 18;
    this.sunLight.target.position.set(targetX, targetY, targetZ);
    this.sunLight.position.set(
      targetX + this.currSunDir.x * 110,
      targetY + this.currSunDir.y * 110,
      targetZ + this.currSunDir.z * 110
    );
    this.sky.mesh.position.set(this.playerX, this.playerY, this.playerZ);
  }

  private updatePhysics(dt: number): void {
    const spec = getCarSpec(this.save.selectedCarId);
    const upg = this.save.upgradesByCar[spec.id] ?? defaultUpgrades();
    const stats = getEffectiveCarStats(spec, upg);

    const isTitleCruise = this.mode === GameMode.Title;

    let throttle = 0;
    let brake = 0;
    let steerInput = 0;
    let wantDrift = false;
    let wantNitro = false;

    if (isTitleCruise) {
      // Smooth autonomous coastal cruise in middle forward lane of 6-lane highway
      const roadX = roadCenterX(this.playerZ - 20) + LANE_OFFSETS[4];
      const dx = roadX - this.playerX;
      const desiredYaw = roadYaw(this.playerZ - 20) + THREE.MathUtils.clamp(-dx * 0.04, -0.25, 0.25);
      steerInput = THREE.MathUtils.clamp((desiredYaw - this.playerYaw) * 2.2, -0.6, 0.6);
      throttle = this.speed < 28 ? 0.6 : 0.15;
    } else if (this.mode === GameMode.Playing) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.touch.throttle) throttle = 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.touch.brake) brake = 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.touch.left) steerInput += 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.touch.right) steerInput -= 1;
      wantDrift = this.keys.has('Space') || this.touch.drift;
      wantNitro =
        (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touch.nitro) &&
        this.nitro > 0.04 &&
        this.speed > 5;
    }

    // Weather-adjusted effective grip
    const wetTraction = Math.min(1.0, this.currGripFactor + stats.wetGripBonus);
    const grip = stats.grip * wetTraction;

    // Nitro boost
    this.nitroActive = wantNitro;
    if (this.nitroActive) {
      this.nitro = Math.max(0, this.nitro - stats.nitroDrain * dt);
    } else {
      this.nitro = Math.min(1, this.nitro + stats.nitroRegen * dt * (this.drifting ? 2.4 : 1.0));
    }

    // Longitudinal acceleration, torque curve, shift punch, drag & braking
    if (this.shiftDipTimer > 0) this.shiftDipTimer = Math.max(0, this.shiftDipTimer - dt);
    const shiftTorqueMul = this.shiftDipTimer > 0 ? 0.58 : 1.0;
    const speedRatio = Math.min(1.2, Math.abs(this.speed) / stats.maxSpeedMs);
    const torqueCurve = 1.08 - 0.56 * speedRatio * speedRatio;
    const accelForce =
      throttle * stats.acceleration * Math.max(0.18, torqueCurve) * (0.86 + 0.14 * wetTraction) * shiftTorqueMul;
    const nitroForce = this.nitroActive ? stats.nitroThrust : 0;
    const dragForce = stats.aeroDrag * this.speed * Math.abs(this.speed);
    const rolling = this.speed * 0.11;

    if (this.speed >= 0) {
      const brakeForce = brake * stats.braking * wetTraction;
      this.speed += (accelForce + nitroForce - brakeForce - dragForce - rolling) * dt;
      if (brake > 0 && this.speed < 0.8 && throttle === 0) {
        this.speed = -Math.min(12, Math.abs(this.speed) + 8 * dt);
      }
    } else {
      // Reverse gear
      const revAccel = brake * 10 - throttle * stats.braking;
      this.speed += (revAccel - dragForce - rolling) * dt;
      this.speed = Math.max(-14, this.speed);
    }

    // Hard top speed cap with slight nitro overboost
    const cap = stats.maxSpeedMs * (this.nitroActive ? 1.18 : 1.0);
    this.speed = THREE.MathUtils.clamp(this.speed, -14, cap);

    // Speed-dependent second-order steering inertia (heavier, planted feel at top speed)
    const weightRatio = THREE.MathUtils.clamp(Math.abs(this.speed) / Math.max(40, stats.maxSpeedMs), 0, 1.15);
    const speedFactor = THREE.MathUtils.clamp(1.0 - weightRatio * 0.62, 0.30, 1.0);
    const maxSteer = 0.56 * speedFactor;
    const targetSteer = steerInput * maxSteer;
    const steerStiffness = THREE.MathUtils.lerp(135, 78, Math.min(1, weightRatio));
    const steerDamping = THREE.MathUtils.lerp(18.5, 13.5, Math.min(1, weightRatio));
    const steerAccel = (targetSteer - this.steerAngle) * steerStiffness - this.steerVel * steerDamping;
    this.steerVel += steerAccel * dt;
    this.steerAngle = THREE.MathUtils.clamp(this.steerAngle + this.steerVel * dt, -0.6, 0.6);

    // Yaw rate & bicycle-inspired lateral slip / drift physics
    const dirSign = this.speed >= -0.2 ? 1 : -1;
    const forwardMag = Math.abs(this.speed);
    const turnStrength = Math.min(1, forwardMag / 9.5);
    const driftFactor = wantDrift && forwardMag > 11 ? 1.48 : 1.0;
    this.drifting = wantDrift && forwardMag > 12 && Math.abs(steerInput) > 0.1;

    const targetYawRate = this.steerAngle * 2.15 * stats.handling * turnStrength * driftFactor * dirSign;
    this.playerYaw += targetYawRate * dt;

    // Gentle auto-alignment toward road tangent only when cruising on title
    const rYaw = roadYaw(this.playerZ);
    const yawDiff = this.normalizeAngle(this.playerYaw - rYaw);
    if (!isTitleCruise && Math.abs(yawDiff) > 1.18) {
      // Soft prevent full 180-degree spinout stall
      this.playerYaw = rYaw + Math.sign(yawDiff) * 1.18;
    }

    // Forward direction vector in world XZ (-Z is heading 0)
    const sinY = Math.sin(this.playerYaw);
    const cosY = Math.cos(this.playerYaw);
    // Vehicle forward = (-sinY, -cosY)
    const forwardX = -sinY;
    const forwardZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    // Lateral velocity transfer during sharp cornering or wet drifting
    const lateralImpulse = -targetYawRate * forwardMag * (this.drifting ? 0.38 : 0.14);
    const lateralDecay = Math.exp(-(this.drifting ? 2.4 : 7.8 * grip) * dt);
    this.lateralVel = this.lateralVel * lateralDecay + lateralImpulse * dt * 2.2;
    this.lateralVel = THREE.MathUtils.clamp(this.lateralVel, -14, 14);

    // Advance position
    this.playerX += (forwardX * this.speed + rightX * this.lateralVel) * dt;
    this.playerZ += (forwardZ * this.speed + rightZ * this.lateralVel) * dt;

    // Keep player inside coastal boulevard guardrails with elastic curb bump
    const cx = roadCenterX(this.playerZ);
    const maxOffset = HALF_ROAD - spec.width * 0.56;
    const relX = this.playerX - cx;
    if (Math.abs(relX) > maxOffset) {
      const sign = Math.sign(relX);
      this.playerX = cx + sign * maxOffset;
      this.speed *= 0.94;
      this.lateralVel *= -0.35;
      // Gently steer yaw back along road
      this.playerYaw = THREE.MathUtils.damp(this.playerYaw, rYaw, 6, dt);
      if (this.speed > 10) {
        this.shakeMag = Math.max(this.shakeMag, 0.22);
        this.world.spawnSparks(this.playerX + sign * 0.85, this.playerY + 0.35, this.playerZ, 8);
        this.sound.playImpact(0.32);
      }
    }

    // Track road elevation, aerodynamic downforce squat & spring suspension feel
    const targetY = roadHeightY(this.playerZ);
    const roadPitch = Math.atan(roadSlopeY(this.playerZ));
    this.playerY = targetY;

    const downforceSquat = -Math.min(1.15, weightRatio) * Math.min(1.15, weightRatio) * 0.068;
    const bump =
      Math.sin(this.playerZ * 0.42) * 0.01 * Math.min(1, forwardMag / 35) +
      Math.sin(this.playerZ * 1.18) * 0.008 * weightRatio * weightRatio;
    const springK = THREE.MathUtils.lerp(62, 86, Math.min(1, weightRatio));
    const springD = THREE.MathUtils.lerp(9.2, 11.4, Math.min(1, weightRatio));
    const springForce = (-this.suspensionY + downforceSquat + bump) * springK - this.suspensionVel * springD;
    this.suspensionVel += springForce * dt;
    this.suspensionY += this.suspensionVel * dt;

    // Weight transfer body pitch (squat on accel/nitro, dive on brake, shift jolt) & corner roll
    const shiftPitchKick = this.shiftDipTimer > 0 ? Math.sin((this.shiftDipTimer / 0.14) * Math.PI) * 0.022 : 0;
    const targetPitch =
      roadPitch + (brake * 0.052 - (throttle * 0.032 + (this.nitroActive ? 0.034 : 0))) + shiftPitchKick;
    const curv = roadCurvature(this.playerZ);
    const targetRoll = THREE.MathUtils.clamp(
      -this.steerAngle * Math.min(1.15, forwardMag / 20) * (0.16 + weightRatio * 0.05) - curv * 1.65,
      -0.125,
      0.125
    );
    const rollStiff = THREE.MathUtils.lerp(8.5, 6.2, Math.min(1, weightRatio));
    this.bodyPitch = THREE.MathUtils.damp(this.bodyPitch, targetPitch, 7.6, dt);
    this.bodyRoll = THREE.MathUtils.damp(this.bodyRoll, targetRoll, rollStiff, dt);

    // Transmission automatic gear, upshift punch & RPM curve
    if (this.speed < -0.5) {
      this.gear = -1;
      this.rpmNorm = Math.min(1, Math.abs(this.speed) / 15);
    } else {
      const nGears = spec.gears;
      const norm = Math.max(0, this.speed / stats.maxSpeedMs);
      this.gear = Math.max(1, Math.min(nGears, Math.floor(norm * nGears) + 1));
      if (this.gear > this.prevGear && this.prevGear > 0 && throttle > 0.25 && this.mode === GameMode.Playing) {
        this.shiftDipTimer = 0.14;
        this.shakeMag = Math.max(this.shakeMag, 0.045 + weightRatio * 0.04);
      }
      const gFloor = (this.gear - 1) / nGears;
      const gCeil = this.gear / nGears;
      const inGear = (norm - gFloor) / Math.max(0.05, gCeil - gFloor);
      this.rpmNorm = THREE.MathUtils.clamp(0.24 + inGear * 0.72 + (this.nitroActive ? 0.08 : 0), 0.18, 1.0);
    }
    this.prevGear = this.gear;

    // Distance, oncoming bonus & credits progression
    if (this.mode === GameMode.Playing) {
      const stepDistKm = Math.max(0, -forwardZ * this.speed * dt) / 1000;
      this.distanceKm += stepDistKm;
      if (this.distanceKm > this.save.bestDistanceKm) {
        this.save.bestDistanceKm = this.distanceKm;
      }
      const kmh = Math.round(Math.abs(this.speed) * 3.6);
      if (kmh > this.save.topSpeedKmh) {
        this.save.topSpeedKmh = kmh;
      }

      // Passive distance credit earnings (scaled by speed!)
      if (this.speed > 12) {
        const earned = stepDistKm * 240;
        this.sessionCredits += earned;
        this.save.credits += earned;
      }

      // Oncoming lane bravery bonus
      const inOncoming = relX < -0.4 && this.speed > 20;
      if (inOncoming) {
        this.oncomingTimer += dt;
        const bonus = dt * 32 * this.comboMultiplier;
        this.sessionCredits += bonus;
        this.save.credits += bonus;
      } else {
        this.oncomingTimer = Math.max(0, this.oncomingTimer - dt * 2);
      }

      // Drift credit bonus
      if (this.drifting) {
        const bonus = dt * 45;
        this.sessionCredits += bonus;
        this.save.credits += bonus;
      }

      // Combo decay
      if (this.comboTimer > 0) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) {
          this.comboMultiplier = 1;
        }
      }

      // Gold coin ($100) pickup collision
      for (const coin of this.world.coins) {
        if (!coin.active) continue;
        const dx = coin.x - this.playerX;
        const dz = coin.z - this.playerZ;
        if (dx * dx + dz * dz < 8.5) {
          coin.active = false;
          this.save.coinsCollected++;
          const reward = coin.value * this.comboMultiplier;
          this.sessionCredits += reward;
          this.save.credits += reward;
          this.nitro = Math.min(1, this.nitro + 0.14);
          this.world.spawnSparks(coin.x, this.playerY + 0.9, coin.z, 10);
          this.sound.playCoin();
          this.showToast(`Coin +$${reward}`, 'bonus');
        }
      }

      // Bundled green $500 dollar stack pickup collision
      for (const bill of this.world.dollars) {
        if (!bill.active) continue;
        const dx = bill.x - this.playerX;
        const dz = bill.z - this.playerZ;
        if (dx * dx + dz * dz < 9.5) {
          bill.active = false;
          this.save.coinsCollected++;
          const reward = bill.value * this.comboMultiplier;
          this.sessionCredits += reward;
          this.save.credits += reward;
          this.nitro = Math.min(1, this.nitro + 0.3);
          this.world.spawnSparks(bill.x, this.playerY + 1.0, bill.z, 18);
          this.sound.playPurchase();
          this.showToast(`Dollar Stack +$${reward}!`, 'bonus');
        }
      }
    }

    // Update audio engine
    const slip = Math.abs(this.lateralVel) / 6.5 + (this.drifting ? 0.65 : 0);
    this.sound.updateContinuous(
      this.mode === GameMode.Playing,
      this.rpmNorm,
      throttle,
      this.nitroActive,
      slip,
      this.currRain,
      Math.min(1, forwardMag / stats.maxSpeedMs)
    );

    // Sync player 3D visuals
    this.wheelSpin -= (this.speed / spec.wheelRadius) * dt;
    this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.playerRig.bodyGroup.position.y = this.suspensionY;
    this.playerRig.bodyGroup.rotation.x = this.bodyPitch;
    this.playerRig.bodyGroup.rotation.z = this.bodyRoll;
    this.playerRig.brakeLightMaterial.emissiveIntensity = brake > 0.1 ? 3.8 : 1.0;

    // Headlight intensity adapts dynamically to dusk/rain/storm and coastal tunnels
    const inTunnel = tunnelFactor(this.playerZ);
    const lightBoost = THREE.MathUtils.clamp(
      this.currWetness * 1.4 + (1 - this.currSunDir.y * 2) * 1.2 + inTunnel * 1.2,
      0,
      1.35
    );
    this.playerRig.headlightMaterial.emissiveIntensity = 0.9 + lightBoost * 2.6;

    for (const w of this.playerRig.wheels) {
      if (w.isFront) w.pivot.rotation.y = this.steerAngle;
      w.spin.rotation.x = this.wheelSpin;
    }

    // Sync wheels & body roll on loaded external GLB car
    if (this.activeGlb) {
      this.activeGlb.group.position.y = this.suspensionY;
      this.activeGlb.group.rotation.x = this.bodyPitch;
      this.activeGlb.group.rotation.z = this.bodyRoll;
      for (const wn of this.activeGlb.wheelNodes) {
        wn.node.rotation.x = this.wheelSpin;
        if (wn.isFront) wn.node.rotation.y = this.steerAngle * 0.65;
      }
    }

    for (const flame of this.playerRig.nitroFlames) {
      flame.visible = this.nitroActive;
      if (this.nitroActive) {
        const flick = 0.78 + Math.random() * 0.55;
        flame.scale.set(1, 1, flick);
      }
    }
  }

  private updateTraffic(dt: number): void {
    const spec = getCarSpec(this.save.selectedCarId);
    const pHalfW = spec.width * 0.48;
    const pHalfL = spec.length * 0.48;
    const lightsOn = THREE.MathUtils.clamp(this.currWetness * 1.2 + (1 - this.currSunDir.y * 2) * 1.2, 0, 1);
    const blinkOn = Math.floor(this.elapsed * 3.5) % 2 === 0;

    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i];
      if (b.hitCooldown > 0) b.hitCooldown -= dt;

      // Smart lane-keeping & car-following AI (avoid stacking into slower bots ahead)
      let desiredSpeed = b.targetSpeed;
      for (let j = 0; j < this.bots.length; j++) {
        if (i === j) continue;
        const other = this.bots[j];
        if (other.direction !== b.direction || other.targetLane !== b.targetLane) continue;
        const dz = (other.z - b.z) * b.direction; // positive means ahead
        if (dz > 0 && dz < 22) {
          desiredSpeed = Math.min(desiredSpeed, other.speed * 0.92);
          // Smooth lane change across 3 forward lanes (3, 4, 5)
          if (b.direction === -1 && dz < 16 && b.signalTimer <= 0 && b.targetLane === b.lane) {
            const altLane = b.lane === 3 ? 4 : b.lane === 5 ? 4 : Math.random() < 0.5 ? 3 : 5;
            const clear = !this.bots.some(
              (o) => o !== b && o.targetLane === altLane && Math.abs(o.z - b.z) < 20
            );
            if (clear) {
              b.targetLane = altLane;
              b.signalTimer = 2.0;
            }
          }
        }
      }

      b.speed = THREE.MathUtils.damp(b.speed, desiredSpeed, 3.0, dt);
      b.z += b.direction * b.speed * dt;

      if (b.signalTimer > 0) b.signalTimer -= dt;
      const targetOff = LANE_OFFSETS[b.targetLane];
      const deltaOff = targetOff - b.laneXOffset;
      b.laneXOffset = THREE.MathUtils.damp(b.laneXOffset, targetOff, 2.2, dt);
      if (Math.abs(deltaOff) < 0.08) b.lane = b.targetLane;

      // Turn signal blinkers & dynamic headlights inside tunnels
      const botTunnel = tunnelFactor(b.z);
      const changingLeft = deltaOff < -0.18;
      const changingRight = deltaOff > 0.18;
      b.rig.leftSignalMat.emissiveIntensity = changingLeft && blinkOn ? 3.2 : 0;
      b.rig.rightSignalMat.emissiveIntensity = changingRight && blinkOn ? 3.2 : 0;
      b.rig.headlightMat.emissiveIntensity = 0.45 + Math.max(lightsOn, botTunnel) * 2.6;
      b.rig.taillightMat.emissiveIntensity =
        desiredSpeed < b.targetSpeed - 2 ? 2.8 : 0.75 + Math.max(lightsOn, botTunnel) * 1.3;

      // Recycle endlessly into a dense visible highway window ahead across all 6 lanes
      if (b.z > this.playerZ + 38 || b.z < this.playerZ - 375) {
        const nextLane = b.direction === -1 ? 3 + Math.floor(Math.random() * 3) : Math.floor(Math.random() * 3);
        let candidateZ =
          b.direction === -1
            ? this.playerZ - 190 - Math.random() * 145
            : this.playerZ - 210 - Math.random() * 140;

        // Keep modest bumper clearance so cars stay dense without overlapping
        for (let attempt = 0; attempt < 5; attempt++) {
          const crowded = this.bots.some(
            (o) => o !== b && o.targetLane === nextLane && Math.abs(o.z - candidateZ) < 13
          );
          if (!crowded) break;
          candidateZ -= 16;
        }

        b.lane = nextLane;
        b.targetLane = nextLane;
        b.laneXOffset = LANE_OFFSETS[nextLane];
        b.z = candidateZ;
        b.nearMissAwarded = false;
      }

      const wx = roadCenterX(b.z) + b.laneXOffset;
      const wy = roadHeightY(b.z);
      const rYaw = roadYaw(b.z);
      const heading = b.direction === -1 ? rYaw : rYaw + Math.PI;
      b.rig.root.position.set(wx, wy, b.z);
      b.rig.root.rotation.y = heading;

      b.wheelRot -= (b.speed / 0.34) * dt;
      for (const wg of b.rig.wheels) {
        wg.rotation.x = b.wheelRot;
      }

      // Collision & Near-Miss detection during Playing mode
      if (this.mode === GameMode.Playing) {
        const dx = this.playerX - wx;
        const dz = this.playerZ - b.z;
        const minW = pHalfW + b.rig.halfWidth;
        const minL = pHalfL + b.rig.halfLength;

        if (Math.abs(dx) < minW && Math.abs(dz) < minL) {
          if (b.hitCooldown <= 0) {
            b.hitCooldown = 0.6;
            const impactSpeed = Math.abs(this.speed - b.direction * -b.speed);
            const strength = Math.min(1, impactSpeed / 42);
            // Elastic lateral & longitudinal bump — game keeps going endlessly!
            const pushDir = dx >= 0 ? 1 : -1;
            this.playerX += pushDir * (minW - Math.abs(dx) + 0.35);
            this.lateralVel = pushDir * 6.5;
            this.speed = Math.max(8, this.speed * (b.direction === 1 ? 0.52 : 0.72));
            this.comboMultiplier = 1;
            this.comboTimer = 0;
            this.shakeMag = Math.max(this.shakeMag, 0.38 + strength * 0.6);
            this.hitstopTimer = Math.min(0.05, 0.025 + strength * 0.03);
            this.world.spawnSparks((this.playerX + wx) * 0.5, wy + 0.7, (this.playerZ + b.z) * 0.5, 22);
            this.sound.playImpact(strength);
            this.showToast('Traffic bump · Keep rolling', 'impact');
          }
        } else if (
          !b.nearMissAwarded &&
          this.speed > 26 &&
          Math.abs(dz) < minL + 2.2 &&
          Math.abs(dx) < minW + 1.55
        ) {
          b.nearMissAwarded = true;
          this.nearMissCount++;
          this.save.totalNearMisses++;
          this.comboMultiplier = Math.min(8, this.comboMultiplier + 1);
          this.comboTimer = 4.2;
          const bonus = (b.direction === 1 ? 220 : 120) * this.comboMultiplier;
          this.sessionCredits += bonus;
          this.save.credits += bonus;
          this.nitro = Math.min(1, this.nitro + 0.14);
          this.sound.playNearMiss(this.comboMultiplier);
          this.showToast(
            `${b.direction === 1 ? 'Close oncoming pass' : 'Near miss'} ×${this.comboMultiplier} · +$${bonus}`,
            'bonus'
          );
        }
      }
    }
  }

  private updateCamera(dt: number): void {
    const kPos = 1 - Math.exp(-8.5 * dt);
    const kLook = 1 - Math.exp(-12.0 * dt);

    if (this.mode === GameMode.Showroom) {
      if (!this.showroomDragging) {
        this.showroomYaw += dt * 0.24;
      }
      const dist = 6.4;
      const desiredX = this.playerX + Math.sin(this.showroomYaw) * dist;
      const desiredZ = this.playerZ + Math.cos(this.showroomYaw) * dist;
      const desiredY = this.playerY + 1.85;
      _v1.set(desiredX, desiredY, desiredZ);
      _v2.set(this.playerX, this.playerY + 0.65, this.playerZ);
      this.camPos.lerp(_v1, 1 - Math.exp(-6.0 * dt));
      this.camLook.lerp(_v2, 1 - Math.exp(-8.0 * dt));
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 48, 6, dt);
      this.camera.updateProjectionMatrix();
    } else if (this.mode === GameMode.Title) {
      // Atmospheric coastal drone orbit trailing behind & slightly ocean-side of hero car
      const drift = Math.sin(this.elapsed * 0.28) * 3.8;
      const sinY = Math.sin(this.playerYaw);
      const cosY = Math.cos(this.playerYaw);
      _v1.set(
        this.playerX + sinY * 10.2 + cosY * (3.6 + drift),
        this.playerY + 3.8 + Math.sin(this.elapsed * 0.4) * 0.4,
        this.playerZ + cosY * 10.2 - sinY * (3.6 + drift)
      );
      _v2.set(
        this.playerX - sinY * 22,
        this.playerY + 2.0,
        this.playerZ - cosY * 22
      );
      this.camPos.lerp(_v1, 1 - Math.exp(-3.5 * dt));
      this.camLook.lerp(_v2, 1 - Math.exp(-4.5 * dt));
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 58, 5, dt);
      this.camera.updateProjectionMatrix();
    } else {
      const sinY = Math.sin(this.playerYaw);
      const cosY = Math.cos(this.playerYaw);
      const speedNorm = Math.min(1, Math.abs(this.speed) / 85);

      if (this.cameraMode === CameraMode.Hood) {
        _v1.set(this.playerX - sinY * 0.65, this.playerY + 1.18, this.playerZ - cosY * 0.65);
        _v2.set(this.playerX - sinY * 32, this.playerY + 1.1, this.playerZ - cosY * 32);
        this.camPos.lerp(_v1, 1 - Math.exp(-26 * dt));
        this.camLook.lerp(_v2, 1 - Math.exp(-26 * dt));
      } else if (this.cameraMode === CameraMode.Low) {
        const back = 5.4 + speedNorm * 0.9;
        _v1.set(this.playerX + sinY * back, this.playerY + 1.52, this.playerZ + cosY * back);
        _v2.set(this.playerX - sinY * 24, this.playerY + 1.05, this.playerZ - cosY * 24);
        this.camPos.lerp(_v1, kPos);
        this.camLook.lerp(_v2, kLook);
      } else {
        // Dynamic Chase Camera with weighty longitudinal/lateral inertia lag
        const targetLagZ = speedNorm * 0.9 + (this.nitroActive ? 0.95 : 0) - (this.shiftDipTimer > 0 ? 0.25 : 0);
        const targetLagX = -this.lateralVel * 0.12 - this.steerAngle * speedNorm * 0.95;
        this.camLagZ = THREE.MathUtils.damp(this.camLagZ, targetLagZ, 4.2, dt);
        this.camLagX = THREE.MathUtils.damp(this.camLagX, targetLagX, 5.2, dt);

        const back = 7.2 + speedNorm * 1.05 + this.camLagZ;
        const height = 2.95 + speedNorm * 0.34 - (this.nitroActive ? 0.08 : 0);
        _v1.set(
          this.playerX + sinY * back + cosY * this.camLagX,
          this.playerY + height,
          this.playerZ + cosY * back - sinY * this.camLagX
        );
        _v2.set(
          this.playerX - sinY * 20 - cosY * (this.camLagX * 0.25),
          this.playerY + 1.25,
          this.playerZ - cosY * 20 + sinY * (this.camLagX * 0.25)
        );
        this.camPos.lerp(_v1, 1 - Math.exp(-6.8 * dt));
        this.camLook.lerp(_v2, kLook);
      }

      // Speed FOV widening + subtle nitro kick
      const targetFov = 60 + speedNorm * 14 + (this.nitroActive ? 7.5 : 0);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
      this.camera.updateProjectionMatrix();
    }

    // Apply decaying impact camera shake + subtle high-speed road weight tremor
    let sx = 0, sy = 0;
    if (this.shakeMag > 0.004) {
      sx = (Math.random() - 0.5) * this.shakeMag;
      sy = (Math.random() - 0.5) * this.shakeMag;
      this.shakeMag *= Math.exp(-9.5 * dt);
    } else {
      this.shakeMag = 0;
    }

    if (this.mode === GameMode.Playing) {
      const kmh = Math.abs(this.speed) * 3.6;
      const highSpeedNorm = THREE.MathUtils.clamp((kmh - 155) / 185, 0, 1);
      if (highSpeedNorm > 0) {
        const amp = (0.012 + highSpeedNorm * 0.026) * (this.nitroActive ? 1.45 : 1.0);
        sx += Math.sin(this.elapsed * 41.0) * amp;
        sy += Math.cos(this.elapsed * 53.0) * amp * 0.85;
      }
    }

    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    this.camera.lookAt(this.camLook);
    this.camera.rotation.z += this.mode === GameMode.Playing ? -this.bodyRoll * 0.34 : 0;
  }

  private normalizeAngle(a: number): number {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  private emitHud(): void {
    const spec = getCarSpec(this.save.selectedCarId);
    const upg = this.save.upgradesByCar[spec.id] ?? defaultUpgrades();
    const stats = getEffectiveCarStats(spec, upg);
    const wetTraction = Math.min(1, this.currGripFactor + stats.wetGripBonus);
    const relX = this.playerX - roadCenterX(this.playerZ);

    this.onHudUpdate({
      mode: this.mode,
      speedKmh: Math.round(Math.abs(this.speed) * 3.6),
      gear: this.gear,
      rpmNorm: this.rpmNorm,
      nitro: this.nitro,
      nitroActive: this.nitroActive,
      drifting: this.drifting,
      distanceKm: this.distanceKm,
      sessionCredits: Math.round(this.sessionCredits),
      totalCredits: Math.round(this.save.credits),
      coinsCollected: this.save.coinsCollected,
      nearMissCount: this.nearMissCount,
      comboMultiplier: this.comboMultiplier,
      comboTimerNorm: Math.min(1, this.comboTimer / 4.2),
      wrongWay: Math.abs(this.normalizeAngle(this.playerYaw - roadYaw(this.playerZ))) > 1.7,
      oncomingBonus: relX < -0.4 && this.speed > 20 && this.mode === GameMode.Playing,
      weather: this.currentWeather,
      autoWeather: this.save.autoWeather,
      wetness: this.currWetness,
      gripPct: Math.round(wetTraction * 100),
      cameraMode: this.cameraMode,
      muted: this.save.muted,
      topSpeedKmh: this.save.topSpeedKmh,
      bestDistanceKm: this.save.bestDistanceKm,
      toastText: this.toastTimer > 0 ? this.toastText : '',
      toastKind: this.toastKind,
      modelStatus: this.modelStatus,
      isWebGlLost: this.webGlLost,
    });
  }

  private scheduleAfterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private loop = (now: number): void => {
    if (this.disposed) return;
    const rawDt = Math.max(0.001, (now - this.lastTime) / 1000);
    this.lastTime = now;
    const dt = Math.min(rawDt, 0.05);

    if (this.mode !== GameMode.Paused) {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        this.elapsed += dt;
        this.updateWeather(dt);
        if (this.mode === GameMode.Playing || this.mode === GameMode.Title) {
          this.updatePhysics(dt);
          this.updateTraffic(dt);
        }
        this.world.update(
          this.playerZ,
          this.playerX,
          Math.max(0, this.speed),
          dt,
          this.elapsed,
          this.currWetness,
          this.currFogColor,
          this.currSunColor,
          this.currSunDir,
          this.fog.density,
          this.currRain
        );
        this.updateCamera(dt);
      }
    }

    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - dt);
    }

    // Real planar reflection pass for Biscayne Bay coastal water (GPU only; bypassed cleanly on software WebGL)
    this.world.renderPlanarReflection(
      this.renderer,
      this.scene,
      this.camera,
      WATER_LEVEL
    );

    // Main render pass
    this.renderer.render(this.scene, this.camera);

    // Throttled HUD updates + periodic save
    this.hudEmitAccum += rawDt;
    if (this.hudEmitAccum >= 0.065) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }

    if (Math.floor((this.elapsed - dt) / 8) !== Math.floor(this.elapsed / 8) && this.mode === GameMode.Playing) {
      persistSaveData(this.save);
    }

    if (this.isSoftwareGl) {
      this.scheduleAfterDraw(() => this.loop(performance.now()));
    } else {
      this.frameId = requestAnimationFrame(this.loop);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    persistSaveData(this.save);

    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.resizeObserver?.disconnect();

    this.sound.dispose();
    this.playerRig.dispose();
    this.world.dispose();
    this.textures.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

// Re-export unused helper reference so lane spacing stays documented
export { LANE_WIDTH };
