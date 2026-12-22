import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { photoPosition } from '../equipment-photos';
import type * as THREE_TYPES from 'three';
import type { OrbitControls as OrbitControlsType } from 'three/examples/jsm/controls/OrbitControls.js';
import { getAsset3dCatalogEntry, type Asset3dCatalogEntry } from './pump-3d-catalog';
import type { BuiltAssetScene } from './pump-3d-scenes';
import {
  PumpHotspotConfig,
  PumpHotspotProjected,
  PumpLiveTelemetryInput,
  PumpPartId,
  PumpViewMode,
} from './pump-3d-viewer.models';

const INITIAL_PIN_COORDS: readonly (readonly [number, number])[] = [
  [88, 78],
  [92, 162],
  [186, 108],
  [284, 86],
];

@Component({
  selector: 'app-pump-3d-viewer',
  imports: [],
  templateUrl: './pump-3d-viewer.html',
  styleUrl: './pump-3d-viewer.css',
  host: {
    '[class.is-fullscreen]': 'isFullscreen()',
    '(document:keydown.escape)': 'onEscapeFullscreen($event)',
  },
})
export class Pump3dViewer {
  private readonly destroyRef = inject(DestroyRef);

  public readonly assetId = input<string>('eq-102');
  public readonly assetCode = input<string>('Motobomba #102');
  public readonly assetName = input<string>('Bomba Centrífuga KSB MegaCPK 100-250');
  public readonly tempLimit = input<number>(85);
  public readonly telemetry = input.required<PumpLiveTelemetryInput>();
  public readonly monitoring = input(false);
  public readonly demo = input(true);
  protected readonly compact = computed(() => this.monitoring() && !this.isFullscreen());
  protected readonly unavailable = signal(false);
  protected readonly photoPosition = photoPosition;
  protected readonly temperature = computed(() => {
    const temp = this.telemetry().temperatureC;
    return Number.isFinite(temp) ? temp.toFixed(1).replace('.', ',') + ' °C' : '—';
  });
  public readonly expanded = input<boolean>(false);
  public readonly initialPart = input<PumpPartId>('seal_bearing');

  public readonly inspectRequested = output<PumpPartId>();

  private readonly rootRef = viewChild<ElementRef<HTMLDivElement>>('rootEl');
  private readonly stageRef = viewChild<ElementRef<HTMLDivElement>>('stageEl');
  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('canvasEl');

  protected readonly viewMode = signal<PumpViewMode>('standard');
  protected readonly autoRotate = linkedSignal(() => !this.monitoring());
  protected readonly isFullscreen = signal<boolean>(false);
  protected readonly showFullscreenSpecs = signal<boolean>(true);
  protected readonly selectedPartId = linkedSignal(() => this.initialPart());

  protected readonly catalogEntry = computed(() =>
    getAsset3dCatalogEntry(
      this.assetId(),
      this.assetCode(),
      this.assetName(),
      this.telemetry(),
      this.tempLimit(),
    ),
  );

  protected readonly hotspotsConfig = computed<readonly PumpHotspotConfig[]>(
    () => this.catalogEntry().hotspots,
  );

  protected readonly hudMetrics = computed(
    () => this.telemetry().hudMetrics ?? this.catalogEntry().hudMetrics,
  );

  protected readonly selectedPartSpec = computed<PumpHotspotConfig | null>(() => {
    const id = this.selectedPartId();
    return this.hotspotsConfig().find((p) => p.id === id) ?? this.hotspotsConfig()[0] ?? null;
  });

  private readonly webglProjected = signal<readonly PumpHotspotProjected[] | null>(null);

  protected readonly projectedHotspots = computed<readonly PumpHotspotProjected[]>(() => {
    const live = this.webglProjected();
    const configs = this.hotspotsConfig();
    if (live && live.length === configs.length) {
      return configs.map((cfg, idx) => ({
        ...cfg,
        screenX: live[idx].screenX,
        screenY: live[idx].screenY,
        visible: live[idx].visible,
      }));
    }
    return configs.map((cfg, idx) => ({
      ...cfg,
      screenX: INITIAL_PIN_COORDS[idx]?.[0] ?? 120,
      screenY: INITIAL_PIN_COORDS[idx]?.[1] ?? 110,
      visible: true,
    }));
  });

  // Three.js Runtime References
  private threeLib: typeof THREE_TYPES | null = null;
  private scenesMod: typeof import('./pump-3d-scenes') | null = null;
  private sceneRef: THREE_TYPES.Scene | null = null;
  private activeBuiltScene: BuiltAssetScene | null = null;
  private mountedAssetId: string | null = null;
  private controls: OrbitControlsType | null = null;
  private camera: THREE_TYPES.PerspectiveCamera | null = null;
  private desiredTarget: THREE_TYPES.Vector3 | null = null;
  private currentExplodeFactor = 0;

  constructor() {
    effect(() => {
      const nextId = this.assetId();
      if (this.sceneRef && this.threeLib && this.scenesMod && this.mountedAssetId !== nextId) {
        this.mountAssetModel(nextId, true);
      }
    });

    afterNextRender(() => {
      const onFsChange = (): void => {
        const rootEl = this.rootRef()?.nativeElement;
        const activeFs = typeof document !== 'undefined' ? document.fullscreenElement : null;
        if (activeFs === rootEl) {
          this.applyFullscreenState(true);
        } else if (!activeFs && this.usedNativeFullscreen) {
          this.usedNativeFullscreen = false;
          this.applyFullscreenState(false);
        }
      };

      document.addEventListener('fullscreenchange', onFsChange);
      this.destroyRef.onDestroy(() => {
        document.removeEventListener('fullscreenchange', onFsChange);
        if (this.isFullscreen()) {
          this.applyFullscreenState(false);
        }
        const rootEl = this.rootRef()?.nativeElement;
        if (typeof document !== 'undefined' && rootEl && document.fullscreenElement === rootEl) {
          void document.exitFullscreen?.().catch(() => {});
        }
      });

      void this.initThreeScene().catch(() => this.unavailable.set(true));
    });
  }

  private usedNativeFullscreen = false;

  private applyFullscreenState(full: boolean): void {
    this.isFullscreen.set(full);
    if (this.controls) {
      this.controls.minDistance = full ? 1.35 : 2.05;
      this.controls.maxDistance = full ? 8.2 : 6.6;
    }
    if (typeof document !== 'undefined') {
      document.body.style.overflow = full ? 'hidden' : '';
    }
  }

  public toggleFullscreen(): void {
    const next = !this.isFullscreen();
    const rootEl = this.rootRef()?.nativeElement;

    if (next) {
      this.showFullscreenSpecs.set(true);
      this.applyFullscreenState(true);
      if (rootEl && typeof rootEl.requestFullscreen === 'function') {
        try {
          const p = rootEl.requestFullscreen();
          if (p && typeof p.then === 'function') {
            p.then(() => {
              this.usedNativeFullscreen = true;
            }).catch(() => {
              this.usedNativeFullscreen = false;
            });
          }
        } catch {
          this.usedNativeFullscreen = false;
        }
      }
    } else {
      this.usedNativeFullscreen = false;
      this.applyFullscreenState(false);
      if (
        typeof document !== 'undefined' &&
        document.fullscreenElement &&
        typeof document.exitFullscreen === 'function'
      ) {
        try {
          void document.exitFullscreen().catch(() => {});
        } catch {
          /* Fallback viewport mode already exited */
        }
      }
    }
  }

  protected toggleFullscreenSpecs(): void {
    this.showFullscreenSpecs.update((v) => !v);
  }

  protected onEscapeFullscreen(event: Event): void {
    if (this.isFullscreen() && (typeof document === 'undefined' || !document.fullscreenElement)) {
      event.stopPropagation();
      this.applyFullscreenState(false);
    }
  }

  protected toggleAutoRotate(): void {
    if (this.compact() && this.viewMode() !== 'standard') {
      this.resetCamera();
      return;
    }
    this.autoRotate.update((v) => !v);
    if (this.controls) {
      this.controls.autoRotate = this.autoRotate();
    }
  }

  protected setMode(mode: PumpViewMode): void {
    if (this.compact() && this.autoRotate()) this.toggleAutoRotate();
    const next = this.viewMode() === mode ? 'standard' : mode;
    this.viewMode.set(next);
    if (next === 'xray' || next === 'exploded') {
      this.selectedPartId.set('impeller');
    }
  }

  protected selectPart(partId: PumpPartId): void {
    this.selectedPartId.set(partId);
    const cfg = this.hotspotsConfig().find((h) => h.id === partId);
    if (cfg && this.threeLib && this.desiredTarget) {
      const exp =
        this.viewMode() === 'exploded'
          ? (cfg.explodedOffset ?? [cfg.explodedOffsetX, 0, 0])
          : [0, 0, 0];
      this.desiredTarget.set(
        cfg.cameraTargetOffset[0] + exp[0],
        cfg.cameraTargetOffset[1] + exp[1],
        cfg.cameraTargetOffset[2] + exp[2],
      );
    }
  }

  private cameraView(): Pick<Asset3dCatalogEntry, 'cameraPos' | 'cameraTarget'> {
    if (!this.monitoring()) return this.catalogEntry();
    if (this.assetId() === 'eq-102')
      return { cameraPos: [-3.12, 1.16, 4.72], cameraTarget: [0, 0.01, 0] };
    return { cameraPos: [-3, 1.85, 4.9], cameraTarget: [0, 0.23, 0] };
  }

  protected resetCamera(): void {
    this.viewMode.set('standard');
    const entry = this.cameraView();
    if (this.camera && this.controls && this.desiredTarget) {
      this.camera.position.set(...entry.cameraPos);
      this.desiredTarget.set(...entry.cameraTarget);
      this.controls.target.set(...entry.cameraTarget);
      this.controls.update();
    }
  }

  private mountAssetModel(assetId: string, resetView: boolean): void {
    if (!this.sceneRef || !this.threeLib || !this.scenesMod) {
      return;
    }
    if (this.activeBuiltScene) {
      this.sceneRef.remove(this.activeBuiltScene.root);
      this.activeBuiltScene.dispose();
      this.activeBuiltScene = null;
    }
    this.mountedAssetId = assetId;
    this.currentExplodeFactor = 0;
    const built = this.scenesMod.buildAsset3dScene(this.threeLib, assetId, this.monitoring());
    if (this.monitoring()) {
      built.root.traverse((part) => {
        if ('geometry' in part && part.geometry instanceof this.threeLib!.RingGeometry)
          part.visible = false;
      });
    }
    this.sceneRef.add(built.root);
    this.activeBuiltScene = built;

    if (resetView) {
      this.viewMode.set('standard');
      this.selectedPartId.set(this.telemetry().isAnomaly ? 'seal_bearing' : 'suction_volute');
      this.resetCamera();
    }
  }

  private async initThreeScene(): Promise<void> {
    let isDisposed = false;
    this.destroyRef.onDestroy(() => {
      isDisposed = true;
    });

    const stage = this.stageRef()?.nativeElement;
    const canvas = this.canvasRef()?.nativeElement;
    if (!stage || !canvas) {
      return;
    }

    const [THREE, orbitMod, scenesMod] = await Promise.all([
      import('three'),
      import('three/examples/jsm/controls/OrbitControls.js'),
      import('./pump-3d-scenes'),
    ]);

    if (isDisposed) {
      return;
    }

    this.threeLib = THREE;
    this.scenesMod = scenesMod;

    let renderer: THREE_TYPES.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      this.unavailable.set(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, stage.closest(".balanced") ? 1 : 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;

    const scene = new THREE.Scene();
    this.sceneRef = scene;
    if (this.monitoring()) {
      const { RoomEnvironment } =
        await import('three/examples/jsm/environments/RoomEnvironment.js');
      if (isDisposed) {
        renderer.dispose();
        return;
      }
      const studio = new RoomEnvironment();
      const generator = new THREE.PMREMGenerator(renderer);
      const lighting = generator.fromScene(studio, 0.035);
      scene.environment = lighting.texture;
      scene.environmentIntensity = 0.8;
      generator.dispose();
      studio.dispose();
      this.destroyRef.onDestroy(() => lighting.dispose());
    }

    const initialW = Math.max(240, stage.clientWidth || 340);
    const initialH = Math.max(180, stage.clientHeight || 242);
    renderer.setSize(initialW, initialH, false);

    const entry = this.cameraView();
    const camera = new THREE.PerspectiveCamera(36, initialW / initialH, 0.1, 50);
    camera.position.set(...entry.cameraPos);
    this.camera = camera;
    this.desiredTarget = new THREE.Vector3(...entry.cameraTarget);

    const controls = new orbitMod.OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 2.05;
    controls.maxDistance = 6.6;
    controls.maxPolarAngle = Math.PI * 0.54;
    controls.autoRotate = this.autoRotate();
    controls.autoRotateSpeed = 1.15;
    controls.target.copy(this.desiredTarget);
    this.controls = controls;

    const onControlStart = (): void => {
      if (this.autoRotate()) {
        this.autoRotate.set(false);
        controls.autoRotate = false;
      }
    };
    controls.addEventListener('start', onControlStart);

    // Studio + Industrial Thermal Lighting
    const hemiLight = new THREE.HemisphereLight(0xc2cbd2, 0x20272c, 1.18);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xf1ede6, 2.15);
    keyLight.position.set(-3.5, 4.5, 4.0);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xb4c5d2, 0.9);
    rimLight.position.set(-4.0, 1.5, -3.5);
    scene.add(rimLight);

    const thermalPointLight = new THREE.PointLight(0xd49968, 0, 4.6, 1.6);
    thermalPointLight.position.set(0.35, 0.35, 0.85);
    scene.add(thermalPointLight);

    // Build initial asset 3D assembly
    this.mountAssetModel(this.assetId(), false);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entryRect of entries) {
        const w = Math.max(200, Math.floor(entryRect.contentRect.width));
        const h = Math.max(160, Math.floor(entryRect.contentRect.height));
        camera.aspect = w / h;
        // Keep the horizontal field of view when the panel narrows or rotates.
        camera.zoom = Math.min(1, camera.aspect / (this.monitoring() ? 1.45 : 1.95));
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    });
    resizeObserver.observe(stage);

    let animFrameId = 0;
    let lastTime = performance.now();
    let hotspotFrameTick = 0;
    const scratchVec = new THREE.Vector3();

    const animate = (now: number): void => {
      if (isDisposed) {
        return;
      }
      animFrameId = window.requestAnimationFrame(animate);

      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const live = this.telemetry();
      const mode = this.viewMode();

      const targetExplode = mode === 'exploded' ? 1 : 0;
      this.currentExplodeFactor +=
        (targetExplode - this.currentExplodeFactor) * Math.min(1, dt * 7);

      this.activeBuiltScene?.update(dt, now, this.currentExplodeFactor, mode, live);

      const pulse = 0.5 + 0.5 * Math.sin(now * 0.0045);
      thermalPointLight.intensity = mode === 'thermal' && live.isAnomaly ? 0.72 + pulse * 0.16 : 0;

      if (this.desiredTarget) {
        controls.target.lerp(this.desiredTarget, Math.min(1, dt * 6));
      }
      controls.update();

      renderer.render(scene, camera);

      hotspotFrameTick += 1;
      if (hotspotFrameTick % 2 === 0) {
        const w = stage.clientWidth;
        const h = stage.clientHeight;
        if (w > 0 && h > 0) {
          const rootY = this.activeBuiltScene?.root.position.y ?? 0.06;
          const configs = this.hotspotsConfig();
          const projected: PumpHotspotProjected[] = configs.map((spot) => {
            const bearing =
              this.compact() && this.assetId() === 'eq-102' && spot.id === 'seal_bearing';
            const position = bearing ? [-0.58, 0.01, 0.33] : spot.basePosition;
            const exp = spot.explodedOffset ?? [spot.explodedOffsetX, 0, 0];
            scratchVec.set(
              position[0] + exp[0] * this.currentExplodeFactor,
              position[1] + rootY + exp[1] * this.currentExplodeFactor,
              position[2] + exp[2] * this.currentExplodeFactor,
            );
            scratchVec.project(camera);

            const inFront = scratchVec.z < 1;
            const sx = Math.round((scratchVec.x * 0.5 + 0.5) * w);
            const sy = Math.round((-scratchVec.y * 0.5 + 0.5) * h);
            const visible = inFront && sx > 24 && sx < w - 24 && sy > 30 && sy < h - 28;

            return {
              ...spot,
              screenX: sx,
              screenY: sy,
              visible,
            };
          });
          const prior = this.webglProjected();
          if (
            !prior ||
            prior.length !== projected.length ||
            projected.some(
              (spot, i) =>
                spot.screenX !== prior[i].screenX ||
                spot.screenY !== prior[i].screenY ||
                spot.visible !== prior[i].visible,
            )
          )
            this.webglProjected.set(projected);
        }
      }
    };

    animFrameId = window.requestAnimationFrame(animate);

    this.destroyRef.onDestroy(() => {
      window.cancelAnimationFrame(animFrameId);
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      resizeObserver.disconnect();
      this.activeBuiltScene?.dispose();
      this.activeBuiltScene = null;
      renderer.dispose();
    });
  }
}
