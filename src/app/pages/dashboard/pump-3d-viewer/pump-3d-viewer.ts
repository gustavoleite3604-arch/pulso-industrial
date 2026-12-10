import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import type * as THREE_TYPES from 'three';
import type { OrbitControls as OrbitControlsType } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  PumpHotspotConfig,
  PumpHotspotProjected,
  PumpLiveTelemetryInput,
  PumpPartId,
  PumpViewMode,
} from './pump-3d-viewer.models';

@Component({
  selector: 'app-pump-3d-viewer',
  imports: [],
  templateUrl: './pump-3d-viewer.html',
  styleUrl: './pump-3d-viewer.css',
})
export class Pump3dViewer {
  private readonly destroyRef = inject(DestroyRef);

  public readonly telemetry = input.required<PumpLiveTelemetryInput>();
  public readonly expanded = input<boolean>(false);

  private readonly stageRef = viewChild<ElementRef<HTMLDivElement>>('stageEl');
  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('canvasEl');

  protected readonly photoFallback = signal(false);
  protected readonly viewMode = signal<PumpViewMode>('standard');
  protected readonly autoRotate = signal<boolean>(true);
  readonly initialPart = input<PumpPartId>('seal_bearing');
  protected readonly selectedPartId = linkedSignal(() => this.initialPart());

  // Dynamic Hotspot Configurations enriched with Live Telemetry
  protected readonly hotspotsConfig = computed<readonly PumpHotspotConfig[]>(() => {
    const data = this.telemetry();
    const sealStatus = data.isAnomaly ? 'critical' : 'normal';
    const motorStatus = data.isAnomaly ? 'warning' : 'normal';

    return [
      {
        id: 'suction_volute',
        badgeNumber: '1',
        title: 'Voluta',
        subtitle: 'Carcaça Espiral DN100/80',
        material: 'Ferro Fundido Nodular GGG-40',
        status: 'normal',
        basePosition: [-1.42, 0.58, 0.28],
        explodedOffsetX: -0.95,
        cameraTargetOffset: [-1.25, 0.1, 0],
        specs: [
          { label: 'Vazão', value: `${data.flowRateM3h.toFixed(1)} m³/h` },
          { label: 'Pressão', value: `${data.headPressureBar.toFixed(2)} bar` },
          { label: 'Sucção/Rec.', value: 'DN100 / DN80' },
          { label: 'Classe', value: 'PN16 (16 bar)' },
        ],
      },
      {
        id: 'impeller',
        badgeNumber: '2',
        title: 'Rotor',
        subtitle: 'Impelidor Fechado 7 Pás',
        material: 'Bronze Naval / Inox AISI 316L',
        status: 'normal',
        basePosition: [-1.28, -0.12, 0.48],
        explodedOffsetX: -0.35,
        cameraTargetOffset: [-1.1, -0.05, 0],
        specs: [
          { label: 'Diâmetro', value: 'Ø 260 mm' },
          { label: 'Rotação', value: `${data.rpm} RPM` },
          { label: 'Rendimento', value: `${data.efficiencyPct.toFixed(1)}%` },
          { label: 'NPSHr', value: '3.2 mca' },
        ],
      },
      {
        id: 'seal_bearing',
        badgeNumber: '3',
        title: 'Mancal/Selo',
        subtitle: 'Selo Cartucho & Rolamentos',
        material: 'Carbeto de Silício (SiC / Viton)',
        status: sealStatus,
        basePosition: [-0.36, 0.42, 0.34],
        explodedOffsetX: 0.12,
        cameraTargetOffset: [-0.35, 0.05, 0],
        specs: [
          {
            label: 'Temperatura',
            value: `${data.temperatureC.toFixed(1)} °C`,
            isAlert: data.isAnomaly,
          },
          {
            label: 'Vibração RMS',
            value: `${data.vibrationMms.toFixed(2)} mm/s`,
            isAlert: data.vibrationMms > 5.0,
          },
          { label: 'Rolamentos', value: '2x SKF 7309 BEP' },
          { label: 'Lubrificação', value: 'ISO VG 46' },
        ],
      },
      {
        id: 'motor_drive',
        badgeNumber: '4',
        title: 'Motor IE4',
        subtitle: 'Trifásico WEG W22 2 Polos',
        material: 'Carcaça 225S/M Ferro Fundido FC-200',
        status: motorStatus,
        basePosition: [1.18, 0.68, 0.25],
        explodedOffsetX: 0.85,
        cameraTargetOffset: [1.05, 0.08, 0],
        specs: [
          { label: 'Potência', value: `${data.powerKw.toFixed(1)} kW (65 cv)` },
          { label: 'Corrente', value: `${data.currentAmp.toFixed(1)} A` },
          { label: 'Tensão/Freq.', value: '380/660V • 60Hz' },
          { label: 'Grau Prot.', value: 'IP66 • Isol. F' },
        ],
      },
    ];
  });

  protected readonly selectedPartSpec = computed<PumpHotspotConfig | null>(() => {
    const id = this.selectedPartId();
    return this.hotspotsConfig().find((p) => p.id === id) ?? this.hotspotsConfig()[0] ?? null;
  });

  protected readonly projectedHotspots = signal<readonly PumpHotspotProjected[]>([]);

  // Three.js Runtime References
  private threeLib: typeof THREE_TYPES | null = null;
  private controls: OrbitControlsType | null = null;
  private camera: THREE_TYPES.PerspectiveCamera | null = null;
  private desiredTarget: THREE_TYPES.Vector3 | null = null;
  private currentExplodeFactor = 0;

  constructor() {
    afterNextRender(() => {
      void this.initThreeScene();
    });
  }

  protected toggleAutoRotate(): void {
    this.autoRotate.update((v) => !v);
    if (this.controls) {
      this.controls.autoRotate = this.autoRotate();
    }
  }

  protected setMode(mode: PumpViewMode): void {
    const next = this.viewMode() === mode ? 'standard' : mode;
    this.viewMode.set(next);
    if (next === 'xray' || next === 'exploded') {
      // Automatically highlight the internal impeller when entering X-Ray or Exploded view
      this.selectedPartId.set('impeller');
    }
  }

  protected selectPart(partId: PumpPartId): void {
    this.selectedPartId.set(partId);
    const cfg = this.hotspotsConfig().find((h) => h.id === partId);
    if (cfg && this.threeLib && this.desiredTarget) {
      const explodeOffset = this.viewMode() === 'exploded' ? cfg.explodedOffsetX : 0;
      this.desiredTarget.set(
        cfg.cameraTargetOffset[0] + explodeOffset,
        cfg.cameraTargetOffset[1],
        cfg.cameraTargetOffset[2],
      );
    }
  }

  protected resetCamera(): void {
    this.viewMode.set('standard');
    if (this.camera && this.controls && this.desiredTarget) {
      this.camera.position.set(2.35, 1.55, 3.35);
      this.desiredTarget.set(-0.1, -0.05, 0);
      this.controls.target.set(-0.1, -0.05, 0);
      this.controls.update();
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

    const [THREE, orbitMod] = await Promise.all([
      import('three'),
      import('three/examples/jsm/controls/OrbitControls.js'),
    ]);

    if (isDisposed) {
      return;
    }

    this.threeLib = THREE;

    let renderer: THREE_TYPES.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      this.photoFallback.set(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;

    const scene = new THREE.Scene();

    const initialW = Math.max(240, stage.clientWidth || 340);
    const initialH = Math.max(180, stage.clientHeight || 228);
    renderer.setSize(initialW, initialH, false);

    const camera = new THREE.PerspectiveCamera(36, initialW / initialH, 0.1, 50);
    camera.position.set(2.35, 1.55, 3.35);
    this.camera = camera;
    this.desiredTarget = new THREE.Vector3(-0.1, -0.05, 0);

    const controls = new orbitMod.OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 2.1;
    controls.maxDistance = 6.4;
    controls.maxPolarAngle = Math.PI * 0.54;
    controls.autoRotate = this.autoRotate();
    controls.autoRotateSpeed = 1.15;
    controls.target.copy(this.desiredTarget);
    this.controls = controls;

    // Pause auto-rotate when the user manually drags the 3D pump
    const onControlStart = (): void => {
      if (this.autoRotate()) {
        this.autoRotate.set(false);
        controls.autoRotate = false;
      }
    };
    controls.addEventListener('start', onControlStart);

    // =========================================================================
    // STUDIO + INDUSTRIAL THERMAL LIGHTING
    // =========================================================================
    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x0b1322, 1.15);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 2.3);
    keyLight.position.set(-3.5, 4.5, 4.0);
    scene.add(keyLight);

    const rimBlueLight = new THREE.DirectionalLight(0x38bdf8, 1.75);
    rimBlueLight.position.set(-4.0, 1.5, -3.5);
    scene.add(rimBlueLight);

    const thermalPointLight = new THREE.PointLight(0xff6a00, 3.2, 4.6, 1.6);
    thermalPointLight.position.set(0.35, 0.35, 0.85);
    scene.add(thermalPointLight);

    // =========================================================================
    // MATERIALS (PBR METALLIC & THERMAL SHADING)
    // =========================================================================
    const voluteMat = new THREE.MeshPhysicalMaterial({
      color: 0x1d4f80,
      metalness: 0.72,
      roughness: 0.28,
      clearcoat: 0.35,
      clearcoatRoughness: 0.25,
      transparent: true,
      opacity: 1,
    });

    const flangeSteelMat = new THREE.MeshStandardMaterial({
      color: 0x9fb2c8,
      metalness: 0.9,
      roughness: 0.2,
    });

    const darkBoreMat = new THREE.MeshBasicMaterial({ color: 0x050911 });

    const bronzeImpellerMat = new THREE.MeshStandardMaterial({
      color: 0xe39e36,
      metalness: 0.86,
      roughness: 0.22,
      emissive: 0x3b2104,
      emissiveIntensity: 0.25,
    });

    const sealBearingMat = new THREE.MeshStandardMaterial({
      color: 0x243b58,
      metalness: 0.76,
      roughness: 0.32,
      emissive: 0xff4d00,
      emissiveIntensity: 0.35,
    });

    const motorBodyMat = new THREE.MeshStandardMaterial({
      color: 0x1b3f66,
      metalness: 0.74,
      roughness: 0.3,
      emissive: 0xff5500,
      emissiveIntensity: 0.12,
    });

    const motorCowlingMat = new THREE.MeshStandardMaterial({
      color: 0x22466e,
      metalness: 0.75,
      roughness: 0.3,
      emissive: 0xff5900,
      emissiveIntensity: 0.45,
    });

    const skidDarkMat = new THREE.MeshStandardMaterial({
      color: 0x152234,
      metalness: 0.65,
      roughness: 0.45,
    });

    const couplingSpiderMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      metalness: 0.2,
      roughness: 0.4,
      emissive: 0xf97316,
      emissiveIntensity: 0.25,
    });

    // =========================================================================
    // ROOT PUMP-MOTOR ASSEMBLY
    // =========================================================================
    const rootAssembly = new THREE.Group();
    rootAssembly.position.y = 0.06;
    scene.add(rootAssembly);

    // 0. HUD RADAR FLOOR & STRUCTURAL STEEL SKID BASEPLATE
    const floorGroup = new THREE.Group();
    floorGroup.position.y = -0.96;
    rootAssembly.add(floorGroup);

    const skidDeck = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.11, 1.32), skidDarkMat);
    skidDeck.position.set(0.02, 0.04, 0);
    floorGroup.add(skidDeck);

    const railGeo = new THREE.BoxGeometry(3.92, 0.16, 0.12);
    const frontRail = new THREE.Mesh(railGeo, flangeSteelMat);
    frontRail.position.set(0.02, 0.01, 0.62);
    const backRail = new THREE.Mesh(railGeo, flangeSteelMat);
    backRail.position.set(0.02, 0.01, -0.62);
    floorGroup.add(frontRail, backRail);

    // HUD Glowing Rings on Floor
    const hudRingOuter = new THREE.Mesh(
      new THREE.RingGeometry(2.15, 2.19, 64),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.3,
        side: THREE.DoubleSide,
      }),
    );
    hudRingOuter.rotation.x = -Math.PI / 2;
    hudRingOuter.position.y = -0.07;

    const hudThermalRing = new THREE.Mesh(
      new THREE.RingGeometry(1.18, 1.48, 48),
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
      }),
    );
    hudThermalRing.rotation.x = -Math.PI / 2;
    hudThermalRing.position.set(0.35, -0.065, 0);
    floorGroup.add(hudRingOuter, hudThermalRing);

    // Helper for flange bolt circles
    const boltGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.08, 6);
    const addFlangeBolts = (
      parent: THREE_TYPES.Object3D,
      count: number,
      radius: number,
      axis: 'x' | 'y',
      offsetPos: number,
    ): void => {
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2;
        const bolt = new THREE.Mesh(boltGeo, flangeSteelMat);
        if (axis === 'x') {
          bolt.rotation.z = Math.PI / 2;
          bolt.position.set(offsetPos, Math.cos(angle) * radius, Math.sin(angle) * radius);
        } else {
          bolt.position.set(Math.cos(angle) * radius, offsetPos, Math.sin(angle) * radius);
        }
        parent.add(bolt);
      }
    };

    // =========================================================================
    // 1. CENTRIFUGAL PUMP VOLUTE CASING, SUCTION & TANGENTIAL DISCHARGE FLANGES
    // =========================================================================
    const voluteBaseX = -1.32;
    const voluteGroup = new THREE.Group();
    voluteGroup.position.set(voluteBaseX, 0, 0);
    rootAssembly.add(voluteGroup);

    // Spiral Volute Scroll Ring (Snail-shell torus in YZ plane)
    const voluteScroll = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.27, 24, 48), voluteMat);
    voluteScroll.rotation.y = Math.PI / 2;
    voluteGroup.add(voluteScroll);

    // Central Pressure Chamber Body
    const voluteChamber = new THREE.Mesh(
      new THREE.CylinderGeometry(0.58, 0.62, 0.44, 36),
      voluteMat,
    );
    voluteChamber.rotation.z = Math.PI / 2;
    voluteGroup.add(voluteChamber);

    // Back Casing Cover & 10 Bolts
    const backCover = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.68, 0.08, 36),
      voluteMat,
    );
    backCover.rotation.z = Math.PI / 2;
    backCover.position.x = 0.23;
    voluteGroup.add(backCover);
    addFlangeBolts(voluteGroup, 10, 0.6, 'x', 0.25);

    // Pump Support Pedestal Foot under Volute
    const pumpFoot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.86), voluteMat);
    pumpFoot.position.set(0.0, -0.64, 0);
    voluteGroup.add(pumpFoot);

    // Front Axial Suction Nozzle & DIN PN16 Flange (-X)
    const suctionNeck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.31, 0.42, 32),
      voluteMat,
    );
    suctionNeck.rotation.z = Math.PI / 2;
    suctionNeck.position.x = -0.38;
    voluteGroup.add(suctionNeck);

    const suctionFlange = new THREE.Mesh(
      new THREE.CylinderGeometry(0.44, 0.44, 0.08, 32),
      voluteMat,
    );
    suctionFlange.rotation.z = Math.PI / 2;
    suctionFlange.position.x = -0.6;
    voluteGroup.add(suctionFlange);

    const suctionFace = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 0.35, 0.02, 32),
      flangeSteelMat,
    );
    suctionFace.rotation.z = Math.PI / 2;
    suctionFace.position.x = -0.645;
    voluteGroup.add(suctionFace);

    const suctionBore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.21, 0.21, 0.03, 28),
      darkBoreMat,
    );
    suctionBore.rotation.z = Math.PI / 2;
    suctionBore.position.x = -0.652;
    voluteGroup.add(suctionBore);
    addFlangeBolts(voluteGroup, 8, 0.37, 'x', -0.62);

    // Tangential Vertical Discharge Nozzle & DIN PN16 Top Flange (+Y, offset +Z on scroll)
    const dischargeGroup = new THREE.Group();
    dischargeGroup.position.set(-0.02, 0.62, 0.32);
    voluteGroup.add(dischargeGroup);

    const dischargePipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.24, 0.62, 28),
      voluteMat,
    );
    dischargeGroup.add(dischargePipe);

    const dischargeFlange = new THREE.Mesh(
      new THREE.CylinderGeometry(0.39, 0.39, 0.08, 32),
      voluteMat,
    );
    dischargeFlange.position.y = 0.31;
    dischargeGroup.add(dischargeFlange);

    const dischargeFace = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.3, 0.02, 32),
      flangeSteelMat,
    );
    dischargeFace.position.y = 0.355;
    dischargeGroup.add(dischargeFace);

    const dischargeBore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.17, 0.17, 0.03, 24),
      darkBoreMat,
    );
    dischargeBore.position.y = 0.362;
    dischargeGroup.add(dischargeBore);
    addFlangeBolts(dischargeGroup, 8, 0.32, 'y', 0.33);

    // =========================================================================
    // 2. INTERNAL SPINNING CENTRIFUGAL IMPELLER (7 CURVED VANES)
    // =========================================================================
    const impellerBaseX = -1.28;
    const impellerGroup = new THREE.Group();
    impellerGroup.position.set(impellerBaseX, 0, 0);
    rootAssembly.add(impellerGroup);

    const impellerRotor = new THREE.Group();
    impellerGroup.add(impellerRotor);

    const backShroud = new THREE.Mesh(
      new THREE.CylinderGeometry(0.52, 0.52, 0.045, 36),
      bronzeImpellerMat,
    );
    backShroud.rotation.z = Math.PI / 2;
    backShroud.position.x = 0.08;
    impellerRotor.add(backShroud);

    const impellerHub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.16, 0.24, 24),
      flangeSteelMat,
    );
    impellerHub.rotation.z = Math.PI / 2;
    impellerHub.position.x = -0.02;
    impellerRotor.add(impellerHub);

    // 7 Curved Backward-Swept Impeller Vanes
    const vaneCount = 7;
    for (let i = 0; i < vaneCount; i++) {
      const baseAngle = (i / vaneCount) * Math.PI * 2;
      const vanePivot = new THREE.Group();
      vanePivot.rotation.x = baseAngle;

      const innerBlade = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.22, 0.032),
        bronzeImpellerMat,
      );
      innerBlade.position.set(0.0, 0.23, 0.03);
      innerBlade.rotation.x = 0.38;

      const outerBlade = new THREE.Mesh(
        new THREE.BoxGeometry(0.13, 0.22, 0.028),
        bronzeImpellerMat,
      );
      outerBlade.position.set(0.01, 0.4, 0.13);
      outerBlade.rotation.x = 0.72;

      vanePivot.add(innerBlade, outerBlade);
      impellerRotor.add(vanePivot);
    }

    const frontEyeRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.24, 0.03, 12, 32),
      bronzeImpellerMat,
    );
    frontEyeRing.rotation.y = Math.PI / 2;
    frontEyeRing.position.x = -0.07;
    impellerRotor.add(frontEyeRing);

    // =========================================================================
    // 3. MECHANICAL SEAL, BEARING HOUSING & FLEXIBLE SHAFT COUPLING
    // =========================================================================
    const sealBaseX = -0.36;
    const sealBearingGroup = new THREE.Group();
    sealBearingGroup.position.set(sealBaseX, 0, 0);
    rootAssembly.add(sealBearingGroup);

    const bearingBarrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.29, 0.34, 0.78, 32),
      sealBearingMat,
    );
    bearingBarrel.rotation.z = Math.PI / 2;
    bearingBarrel.position.x = -0.18;
    sealBearingGroup.add(bearingBarrel);

    // Seal Cartridge Gland Ring
    const sealCartridge = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.38, 0.12, 28),
      flangeSteelMat,
    );
    sealCartridge.rotation.z = Math.PI / 2;
    sealCartridge.position.x = -0.58;
    sealBearingGroup.add(sealCartridge);

    // Bearing Support Leg
    const bearingLeg = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.62, 0.48), sealBearingMat);
    bearingLeg.position.set(-0.15, -0.58, 0);
    sealBearingGroup.add(bearingLeg);

    // Brass Oil Sight-Glass on Bearing Side
    const sightGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 0.05, 18),
      bronzeImpellerMat,
    );
    sightGlass.rotation.x = Math.PI / 2;
    sightGlass.position.set(-0.16, -0.04, 0.32);
    sealBearingGroup.add(sightGlass);

    // Main Spinning Stainless Steel Shaft & Flexible Jaw Coupling
    const shaftSpinner = new THREE.Group();
    sealBearingGroup.add(shaftSpinner);

    const mainShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.095, 0.095, 1.85, 24),
      flangeSteelMat,
    );
    mainShaft.rotation.z = Math.PI / 2;
    mainShaft.position.x = -0.02;
    shaftSpinner.add(mainShaft);

    const couplingHubLeft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.2, 0.14, 24),
      flangeSteelMat,
    );
    couplingHubLeft.rotation.z = Math.PI / 2;
    couplingHubLeft.position.x = 0.42;

    const couplingSpider = new THREE.Mesh(
      new THREE.CylinderGeometry(0.21, 0.21, 0.08, 12),
      couplingSpiderMat,
    );
    couplingSpider.rotation.z = Math.PI / 2;
    couplingSpider.position.x = 0.53;

    const couplingHubRight = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.2, 0.14, 24),
      flangeSteelMat,
    );
    couplingHubRight.rotation.z = Math.PI / 2;
    couplingHubRight.position.x = 0.64;

    shaftSpinner.add(couplingHubLeft, couplingSpider, couplingHubRight);

    // =========================================================================
    // 4. COUPLED THREE-PHASE ELECTRIC MOTOR (20 COOLING FINS + TERMINAL BOX)
    // =========================================================================
    const motorBaseX = 1.16;
    const motorGroup = new THREE.Group();
    motorGroup.position.set(motorBaseX, 0, 0);
    rootAssembly.add(motorGroup);

    const statorBarrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.62, 1.24, 36),
      motorBodyMat,
    );
    statorBarrel.rotation.z = Math.PI / 2;
    motorGroup.add(statorBarrel);

    // 20 Radial Cooling Fins
    const finCount = 20;
    const finGeo = new THREE.BoxGeometry(1.12, 0.032, 0.09);
    for (let i = 0; i < finCount; i++) {
      const angle = (i / finCount) * Math.PI * 2;
      // Leave clean space at top for terminal box and bottom for mounting feet
      if (Math.abs(Math.sin(angle)) > 0.92 && Math.cos(angle) > 0) {
        continue;
      }
      const fin = new THREE.Mesh(finGeo, motorBodyMat);
      const r = 0.65;
      fin.position.set(0, Math.cos(angle) * r, Math.sin(angle) * r);
      fin.rotation.x = -angle;
      motorGroup.add(fin);
    }

    // Drive-End Front Shield
    const frontShield = new THREE.Mesh(
      new THREE.CylinderGeometry(0.58, 0.63, 0.14, 32),
      motorBodyMat,
    );
    frontShield.rotation.z = Math.PI / 2;
    frontShield.position.x = -0.66;
    motorGroup.add(frontShield);
    addFlangeBolts(motorGroup, 8, 0.52, 'x', -0.73);

    // Rear Thermal Fan Cowling (NDE)
    const rearCowling = new THREE.Mesh(
      new THREE.CylinderGeometry(0.54, 0.64, 0.36, 32),
      motorCowlingMat,
    );
    rearCowling.rotation.z = Math.PI / 2;
    rearCowling.position.x = 0.76;
    motorGroup.add(rearCowling);

    // Top Terminal Box + Bolted Lid + 2 Cable Glands
    const termBox = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.26, 0.44), motorBodyMat);
    termBox.position.set(-0.08, 0.74, 0);
    const termLid = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.48), flangeSteelMat);
    termLid.position.set(-0.08, 0.88, 0);
    motorGroup.add(termBox, termLid);

    const glandGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.12, 14);
    const gland1 = new THREE.Mesh(glandGeo, flangeSteelMat);
    gland1.rotation.x = Math.PI / 2;
    gland1.position.set(-0.18, 0.73, 0.25);
    const gland2 = new THREE.Mesh(glandGeo, flangeSteelMat);
    gland2.rotation.x = Math.PI / 2;
    gland2.position.set(0.02, 0.73, 0.25);
    motorGroup.add(gland1, gland2);

    // Motor Mounting Feet
    const motorFootLeft = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.24, 0.22), motorBodyMat);
    motorFootLeft.position.set(0, -0.76, 0.44);
    const motorFootRight = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.24, 0.22), motorBodyMat);
    motorFootRight.position.set(0, -0.76, -0.44);
    motorGroup.add(motorFootLeft, motorFootRight);

    // =========================================================================
    // RESIZE OBSERVER FOR RESPONSIVE CANVAS & MODAL
    // =========================================================================
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(200, Math.floor(entry.contentRect.width));
        const h = Math.max(160, Math.floor(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    });
    resizeObserver.observe(stage);

    // =========================================================================
    // ANIMATION LOOP (LIVE RPM SPIN, EXPLODED LERP, THERMAL SHADER & 3D PINS)
    // =========================================================================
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

      // 1. Spin Impeller & Main Coupling Shaft proportional to live RPM
      const spinRadPerSec = (live.rpm / 60) * 0.22;
      impellerRotor.rotation.x -= dt * spinRadPerSec;
      shaftSpinner.rotation.x -= dt * spinRadPerSec;

      // 2. Smoothly Lerp Exploded View separation along shaft X-axis
      const targetExplode = mode === 'exploded' ? 1 : 0;
      this.currentExplodeFactor += (targetExplode - this.currentExplodeFactor) * Math.min(1, dt * 7);

      voluteGroup.position.x = voluteBaseX - 0.95 * this.currentExplodeFactor;
      impellerGroup.position.x = impellerBaseX - 0.35 * this.currentExplodeFactor;
      sealBearingGroup.position.x = sealBaseX + 0.12 * this.currentExplodeFactor;
      motorGroup.position.x = motorBaseX + 0.85 * this.currentExplodeFactor;

      // 3. Smoothly Lerp X-Ray Volute Transparency
      const targetOpacity = mode === 'xray' ? 0.22 : 1.0;
      voluteMat.opacity += (targetOpacity - voluteMat.opacity) * Math.min(1, dt * 9);
      voluteMat.depthWrite = voluteMat.opacity > 0.85;

      // 4. Live Thermal Emission Shading
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.0045);
      if (mode === 'thermal') {
        voluteMat.color.setHex(0x1d4ed8);
        voluteMat.emissive.setHex(0x0ea5e9);
        voluteMat.emissiveIntensity = 0.28;

        sealBearingMat.emissive.setHex(live.isAnomaly ? 0xff3300 : 0x10b981);
        sealBearingMat.emissiveIntensity = live.isAnomaly ? 0.75 + pulse * 0.35 : 0.35;

        motorBodyMat.emissive.setHex(live.isAnomaly ? 0xf97316 : 0x0284c7);
        motorBodyMat.emissiveIntensity = live.isAnomaly ? 0.45 + pulse * 0.2 : 0.22;

        motorCowlingMat.emissive.setHex(live.isAnomaly ? 0xff2a00 : 0x0ea5e9);
        motorCowlingMat.emissiveIntensity = live.isAnomaly ? 0.85 + pulse * 0.35 : 0.25;
      } else {
        voluteMat.color.setHex(0x1d4f80);
        voluteMat.emissive.setHex(0x000000);
        voluteMat.emissiveIntensity = 0;

        sealBearingMat.emissive.setHex(live.isAnomaly ? 0xff4500 : 0x000000);
        sealBearingMat.emissiveIntensity = live.isAnomaly ? 0.32 + pulse * 0.28 : 0;

        motorBodyMat.emissive.setHex(live.isAnomaly ? 0xff5500 : 0x000000);
        motorBodyMat.emissiveIntensity = live.isAnomaly ? 0.08 + pulse * 0.08 : 0;

        motorCowlingMat.emissive.setHex(live.isAnomaly ? 0xff4d00 : 0x000000);
        motorCowlingMat.emissiveIntensity = live.isAnomaly ? 0.38 + pulse * 0.3 : 0;
      }

      thermalPointLight.intensity = live.isAnomaly ? 2.6 + pulse * 1.4 : 0.6;
      (hudThermalRing.material as THREE_TYPES.MeshBasicMaterial).color.setHex(
        live.isAnomaly ? 0xf59e0b : 0x22c55e,
      );

      // 5. Smooth Camera Target Glide
      if (this.desiredTarget) {
        controls.target.lerp(this.desiredTarget, Math.min(1, dt * 6));
      }
      controls.update();

      renderer.render(scene, camera);

      // 6. Project 3D Hotspot Coordinates onto 2D Stage Overlay (every 2 frames)
      hotspotFrameTick += 1;
      if (hotspotFrameTick % 2 === 0) {
        const w = stage.clientWidth;
        const h = stage.clientHeight;
        if (w > 0 && h > 0) {
          const configs = this.hotspotsConfig();
          const projected: PumpHotspotProjected[] = configs.map((spot) => {
            scratchVec.set(
              spot.basePosition[0] + spot.explodedOffsetX * this.currentExplodeFactor,
              spot.basePosition[1] + rootAssembly.position.y,
              spot.basePosition[2],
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
          this.projectedHotspots.set(projected);
        }
      }
    };

    animFrameId = window.requestAnimationFrame(animate);

    this.destroyRef.onDestroy(() => {
      window.cancelAnimationFrame(animFrameId);
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      resizeObserver.disconnect();
      renderer.dispose();
    });
  }
}
