import type * as THREE_TYPES from 'three';
import { PumpLiveTelemetryInput, PumpViewMode } from './pump-3d-viewer.models';

export interface BuiltAssetScene {
  readonly root: THREE_TYPES.Group;
  update(
    dt: number,
    now: number,
    explodeFactor: number,
    mode: PumpViewMode,
    live: PumpLiveTelemetryInput,
  ): void;
  dispose(): void;
}

interface ScenePalette {
  readonly THREE: typeof THREE_TYPES;
  readonly primaryMat: THREE_TYPES.MeshPhysicalMaterial;
  readonly secondaryMat: THREE_TYPES.MeshStandardMaterial;
  readonly thermalZoneMat: THREE_TYPES.MeshStandardMaterial;
  readonly motorBodyMat: THREE_TYPES.MeshStandardMaterial;
  readonly motorCowlingMat: THREE_TYPES.MeshStandardMaterial;
  readonly steelMat: THREE_TYPES.MeshStandardMaterial;
  readonly bronzeMat: THREE_TYPES.MeshStandardMaterial;
  readonly darkBoreMat: THREE_TYPES.MeshBasicMaterial;
  readonly skidDarkMat: THREE_TYPES.MeshStandardMaterial;
  readonly accentMat: THREE_TYPES.MeshStandardMaterial;
  readonly primaryHex: number;
  readonly hudThermalRing: THREE_TYPES.Mesh;
}

function createPalette(
  THREE: typeof THREE_TYPES,
  primaryHex: number,
  motorHex: number,
  accentHex: number,
): ScenePalette {
  const primaryMat = new THREE.MeshPhysicalMaterial({
    color: primaryHex,
    metalness: 0.72,
    roughness: 0.27,
    clearcoat: 0.35,
    clearcoatRoughness: 0.24,
    transparent: true,
    opacity: 1,
  });

  const secondaryMat = new THREE.MeshStandardMaterial({
    color: primaryHex,
    metalness: 0.74,
    roughness: 0.3,
  });

  const thermalZoneMat = new THREE.MeshStandardMaterial({
    color: 0x243b58,
    metalness: 0.76,
    roughness: 0.32,
    emissive: 0xff4d00,
    emissiveIntensity: 0,
  });

  const motorBodyMat = new THREE.MeshStandardMaterial({
    color: motorHex,
    metalness: 0.74,
    roughness: 0.3,
    emissive: 0xff5500,
    emissiveIntensity: 0,
  });

  const motorCowlingMat = new THREE.MeshStandardMaterial({
    color: motorHex,
    metalness: 0.76,
    roughness: 0.28,
    emissive: 0xff5900,
    emissiveIntensity: 0,
  });

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xa6b8ce,
    metalness: 0.9,
    roughness: 0.2,
  });

  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0xe39e36,
    metalness: 0.86,
    roughness: 0.22,
    emissive: 0x3b2104,
    emissiveIntensity: 0.25,
  });

  const darkBoreMat = new THREE.MeshBasicMaterial({ color: 0x050911 });

  const skidDarkMat = new THREE.MeshStandardMaterial({
    color: 0x152234,
    metalness: 0.65,
    roughness: 0.45,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    metalness: 0.28,
    roughness: 0.38,
    emissive: accentHex,
    emissiveIntensity: 0.25,
  });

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
  hudThermalRing.position.set(0.2, -0.065, 0);

  return {
    THREE,
    primaryMat,
    secondaryMat,
    thermalZoneMat,
    motorBodyMat,
    motorCowlingMat,
    steelMat,
    bronzeMat,
    darkBoreMat,
    skidDarkMat,
    accentMat,
    primaryHex,
    hudThermalRing,
  };
}

function addBaseSkidAndRings(
  root: THREE_TYPES.Group,
  p: ScenePalette,
  deckWidth = 3.85,
  deckDepth = 1.32,
): THREE_TYPES.Group {
  const { THREE } = p;
  const floorGroup = new THREE.Group();
  floorGroup.position.y = -0.96;
  root.add(floorGroup);

  const skidDeck = new THREE.Mesh(new THREE.BoxGeometry(deckWidth, 0.11, deckDepth), p.skidDarkMat);
  skidDeck.position.set(0.02, 0.04, 0);
  floorGroup.add(skidDeck);

  const railGeo = new THREE.BoxGeometry(deckWidth + 0.07, 0.16, 0.12);
  const frontRail = new THREE.Mesh(railGeo, p.steelMat);
  frontRail.position.set(0.02, 0.01, deckDepth * 0.47);
  const backRail = new THREE.Mesh(railGeo, p.steelMat);
  backRail.position.set(0.02, 0.01, -deckDepth * 0.47);
  floorGroup.add(frontRail, backRail);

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

  floorGroup.add(hudRingOuter, p.hudThermalRing);
  return floorGroup;
}

function addFlangeBolts(
  THREE: typeof THREE_TYPES,
  steelMat: THREE_TYPES.Material,
  parent: THREE_TYPES.Object3D,
  count: number,
  radius: number,
  axis: 'x' | 'y' | 'z',
  offsetPos: number,
): void {
  const boltGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.08, 6);
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const bolt = new THREE.Mesh(boltGeo, steelMat);
    if (axis === 'x') {
      bolt.rotation.z = Math.PI / 2;
      bolt.position.set(offsetPos, Math.cos(angle) * radius, Math.sin(angle) * radius);
    } else if (axis === 'y') {
      bolt.position.set(Math.cos(angle) * radius, offsetPos, Math.sin(angle) * radius);
    } else {
      bolt.rotation.x = Math.PI / 2;
      bolt.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, offsetPos);
    }
    parent.add(bolt);
  }
}

function buildFinnedMotor(
  p: ScenePalette,
  radius = 0.62,
  length = 1.24,
  vertical = false,
  detailed = false,
): THREE_TYPES.Group {
  const { THREE } = p;
  const motorGroup = new THREE.Group();

  const statorBarrel = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, length, 36),
    p.motorBodyMat,
  );
  statorBarrel.rotation.z = Math.PI / 2;
  motorGroup.add(statorBarrel);

  const finCount = detailed ? 40 : 20;
  const finGeo = detailed
    ? new THREE.BoxGeometry(length * 0.92, 0.085, 0.018)
    : new THREE.BoxGeometry(length * 0.9, 0.032, 0.085);
  for (let i = 0; i < finCount; i++) {
    const angle = (i / finCount) * Math.PI * 2;
    if (
      !vertical &&
      (detailed ? Math.cos(angle) > 0.92 : Math.abs(Math.sin(angle)) > 0.92 && Math.cos(angle) > 0)
    ) {
      continue;
    }
    const fin = new THREE.Mesh(finGeo, p.motorBodyMat);
    const r = radius + 0.03;
    fin.position.set(0, Math.cos(angle) * r, Math.sin(angle) * r);
    fin.rotation.x = detailed ? angle : -angle;
    motorGroup.add(fin);
  }

  const frontShield = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.93, radius * 1.01, 0.14, 32),
    p.motorBodyMat,
  );
  frontShield.rotation.z = Math.PI / 2;
  frontShield.position.x = -length * 0.53;
  motorGroup.add(frontShield);
  addFlangeBolts(THREE, p.steelMat, motorGroup, 8, radius * 0.84, 'x', -length * 0.59);

  const rearCowling = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.87, radius * 1.03, 0.34, 32),
    p.motorCowlingMat,
  );
  rearCowling.rotation.z = Math.PI / 2;
  rearCowling.position.x = length * 0.61;
  motorGroup.add(rearCowling);

  const termBox = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.25, 0.42), p.motorBodyMat);
  termBox.position.set(-0.08, radius + 0.12, 0);
  const termLid = new THREE.Mesh(
    new THREE.BoxGeometry(0.48, 0.05, 0.46),
    detailed ? p.primaryMat : p.steelMat,
  );
  termLid.position.set(-0.08, radius + 0.25, 0);
  motorGroup.add(termBox, termLid);

  if (!vertical) {
    const footGeo = new THREE.BoxGeometry(length * 0.76, 0.24, 0.22);
    const footL = new THREE.Mesh(footGeo, p.motorBodyMat);
    footL.position.set(0, -radius - 0.14, radius * 0.7);
    const footR = new THREE.Mesh(footGeo, p.motorBodyMat);
    footR.position.set(0, -radius - 0.14, -radius * 0.7);
    motorGroup.add(footL, footR);
  } else {
    motorGroup.rotation.z = -Math.PI / 2;
  }

  return motorGroup;
}

function buildImpellerWheel(
  p: ScenePalette,
  radius = 0.52,
  vaneCount = 7,
  mat?: THREE_TYPES.Material,
): THREE_TYPES.Group {
  const { THREE } = p;
  const wheelMat = mat ?? p.bronzeMat;
  const rotor = new THREE.Group();

  const backShroud = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, 0.045, 36),
    wheelMat,
  );
  backShroud.rotation.z = Math.PI / 2;
  backShroud.position.x = 0.07;
  rotor.add(backShroud);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 0.22, 24), p.steelMat);
  hub.rotation.z = Math.PI / 2;
  rotor.add(hub);

  for (let i = 0; i < vaneCount; i++) {
    const angle = (i / vaneCount) * Math.PI * 2;
    const pivot = new THREE.Group();
    pivot.rotation.x = angle;

    const innerBlade = new THREE.Mesh(new THREE.BoxGeometry(0.13, radius * 0.42, 0.03), wheelMat);
    innerBlade.position.set(0, radius * 0.44, 0.03);
    innerBlade.rotation.x = 0.38;

    const outerBlade = new THREE.Mesh(new THREE.BoxGeometry(0.12, radius * 0.42, 0.026), wheelMat);
    outerBlade.position.set(0.01, radius * 0.77, 0.12);
    outerBlade.rotation.x = 0.72;

    pivot.add(innerBlade, outerBlade);
    rotor.add(pivot);
  }

  const eyeRing = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.46, 0.028, 12, 32), wheelMat);
  eyeRing.rotation.y = Math.PI / 2;
  eyeRing.position.x = -0.06;
  rotor.add(eyeRing);

  return rotor;
}

function applyStandardThermalAndXray(
  p: ScenePalette,
  dt: number,
  now: number,
  mode: PumpViewMode,
  live: PumpLiveTelemetryInput,
): void {
  const targetOpacity = mode === 'xray' ? 0.22 : 1.0;
  p.primaryMat.opacity += (targetOpacity - p.primaryMat.opacity) * Math.min(1, dt * 9);
  p.primaryMat.depthWrite = p.primaryMat.opacity > 0.85;

  const pulse = 0.5 + 0.5 * Math.sin(now * 0.0045);
  if (mode === 'thermal') {
    p.primaryMat.color.setHex(0x1d4ed8);
    p.primaryMat.emissive.setHex(0x0ea5e9);
    p.primaryMat.emissiveIntensity = 0.28;

    p.thermalZoneMat.emissive.setHex(live.isAnomaly ? 0xff3300 : 0x10b981);
    p.thermalZoneMat.emissiveIntensity = live.isAnomaly ? 0.42 + pulse * 0.08 : 0.18;

    p.motorBodyMat.emissive.setHex(live.isAnomaly ? 0xf97316 : 0x0284c7);
    p.motorBodyMat.emissiveIntensity = live.isAnomaly ? 0.24 + pulse * 0.06 : 0.13;

    p.motorCowlingMat.emissive.setHex(live.isAnomaly ? 0xff2a00 : 0x0ea5e9);
    p.motorCowlingMat.emissiveIntensity = live.isAnomaly ? 0.47 + pulse * 0.1 : 0.14;
  } else {
    p.primaryMat.color.setHex(p.primaryHex);
    p.primaryMat.emissive.setHex(0x000000);
    p.primaryMat.emissiveIntensity = 0;

    p.thermalZoneMat.emissive.setHex(live.isAnomaly ? 0xff4500 : 0x000000);
    p.thermalZoneMat.emissiveIntensity = live.isAnomaly ? 0.13 : 0;

    p.motorBodyMat.emissive.setHex(live.isAnomaly ? 0xff5500 : 0x000000);
    p.motorBodyMat.emissiveIntensity = live.isAnomaly ? 0.04 : 0;

    p.motorCowlingMat.emissive.setHex(live.isAnomaly ? 0xff4d00 : 0x000000);
    p.motorCowlingMat.emissiveIntensity = live.isAnomaly ? 0.15 : 0;
  }

  (p.hudThermalRing.material as THREE_TYPES.MeshBasicMaterial).color.setHex(
    live.isAnomaly ? 0xbd925e : 0x83b399,
  );
}

function disposeGroup(root: THREE_TYPES.Group): void {
  const geometries = new Set<THREE_TYPES.BufferGeometry>();
  const materials = new Set<THREE_TYPES.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE_TYPES.Mesh;
    if (mesh.geometry) {
      geometries.add(mesh.geometry);
    }
    if (Array.isArray(mesh.material)) {
      mesh.material.forEach((m) => materials.add(m));
    } else if (mesh.material) {
      materials.add(mesh.material);
    }
  });
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
}

export function buildAsset3dScene(
  THREE: typeof THREE_TYPES,
  assetId: string,
  monitoring = false,
): BuiltAssetScene {
  switch (assetId) {
    case 'eq-003':
      return buildMultistageHydraulicPump(THREE);
    case 'eq-008':
      return buildVerticalCoolingTowerPump(THREE);
    case 'eq-007':
      return buildRollingMillMotor(THREE);
    case 'eq-001':
      return buildRotaryScrewCompressor(THREE);
    case 'eq-004':
      return buildSteamCogenerationTurbine(THREE);
    case 'eq-009':
      return buildCentrifugalExhaustBlower(THREE);
    case 'eq-002':
      return buildIndustrialBeltConveyor(THREE);
    case 'eq-005':
      return buildPlanetaryMillGearbox(THREE);
    case 'eq-010':
      return buildSynchronousGenerator(THREE);
    case 'eq-006':
      return buildHydraulicStampingPress(THREE);
    case 'eq-011':
      return buildStainlessMixingReactor(THREE);
    default:
      return buildStandardCentrifugalPump102(THREE, monitoring);
  }
}

// ============================================================================
// 1. eq-102: EXACT EXISTING MOTOBOMBA #102 (KSB MegaCPK 100-250)
// ============================================================================
function buildStandardCentrifugalPump102(
  THREE: typeof THREE_TYPES,
  monitoring: boolean,
): BuiltAssetScene {
  const p = createPalette(THREE, 0x1d4f80, 0x1b3f66, 0xf97316);
  p.motorCowlingMat.color.setHex(0x22466e);
  p.hudThermalRing.position.set(0.35, -0.065, 0);

  const root = new THREE.Group();
  root.position.y = 0.06;
  const skid = addBaseSkidAndRings(root, p, 3.85, 1.32);
  if (monitoring) {
    p.thermalZoneMat.color.setHex(0x184987);
    p.motorBodyMat.color.setHex(0x164e93);
    p.motorCowlingMat.color.setHex(0x14427b);
    p.skidDarkMat.color.setHex(0x123d71);
    for (const rail of skid.children) {
      if (rail instanceof THREE.Mesh && rail.material === p.steelMat) rail.material = p.primaryMat;
    }
    for (const z of [-0.62, 0.62]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(3.99, 0.2, 0.12), p.skidDarkMat);
      beam.position.set(0.02, -0.04, z);
      skid.add(beam);
      const lip = new THREE.Mesh(new THREE.BoxGeometry(4.02, 0.035, 0.22), p.primaryMat);
      lip.position.set(0.02, -0.145, z);
      skid.add(lip);
    }
  }

  // 1. Volute Casing
  const voluteBaseX = -1.32;
  const voluteGroup = new THREE.Group();
  voluteGroup.position.set(voluteBaseX, 0, 0);
  root.add(voluteGroup);

  const voluteScroll = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.27, 24, 48), p.primaryMat);
  voluteScroll.rotation.y = Math.PI / 2;
  voluteGroup.add(voluteScroll);

  const voluteChamber = new THREE.Mesh(
    new THREE.CylinderGeometry(0.58, 0.62, 0.44, 36),
    p.primaryMat,
  );
  voluteChamber.rotation.z = Math.PI / 2;
  voluteGroup.add(voluteChamber);

  const backCover = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.08, 36), p.primaryMat);
  backCover.rotation.z = Math.PI / 2;
  backCover.position.x = 0.23;
  voluteGroup.add(backCover);
  addFlangeBolts(THREE, p.steelMat, voluteGroup, 10, 0.6, 'x', 0.25);

  const pumpFoot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.86), p.primaryMat);
  pumpFoot.position.set(0, -0.64, 0);
  voluteGroup.add(pumpFoot);

  const suctionNeck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.31, 0.42, 32),
    p.primaryMat,
  );
  suctionNeck.rotation.z = Math.PI / 2;
  suctionNeck.position.x = -0.38;
  voluteGroup.add(suctionNeck);

  const suctionFlange = new THREE.Mesh(
    new THREE.CylinderGeometry(0.44, 0.44, 0.08, 32),
    monitoring ? p.steelMat : p.primaryMat,
  );
  suctionFlange.rotation.z = Math.PI / 2;
  suctionFlange.position.x = -0.6;
  voluteGroup.add(suctionFlange);

  const suctionFace = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.02, 32), p.steelMat);
  suctionFace.rotation.z = Math.PI / 2;
  suctionFace.position.x = -0.645;
  voluteGroup.add(suctionFace);

  const suctionBore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.21, 0.21, 0.03, 28),
    p.darkBoreMat,
  );
  suctionBore.rotation.z = Math.PI / 2;
  suctionBore.position.x = -0.652;
  voluteGroup.add(suctionBore);
  addFlangeBolts(THREE, p.steelMat, voluteGroup, 8, 0.37, 'x', -0.62);

  const dischargeGroup = new THREE.Group();
  dischargeGroup.position.set(-0.02, 0.62, 0.32);
  voluteGroup.add(dischargeGroup);

  dischargeGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.62, 28), p.primaryMat));

  const dischargeFlange = new THREE.Mesh(
    new THREE.CylinderGeometry(0.39, 0.39, 0.08, 32),
    monitoring ? p.steelMat : p.primaryMat,
  );
  dischargeFlange.position.y = 0.31;
  dischargeGroup.add(dischargeFlange);

  const dischargeFace = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.02, 32), p.steelMat);
  dischargeFace.position.y = 0.355;
  dischargeGroup.add(dischargeFace);

  const dischargeBore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.17, 0.17, 0.03, 24),
    p.darkBoreMat,
  );
  dischargeBore.position.y = 0.362;
  dischargeGroup.add(dischargeBore);
  addFlangeBolts(THREE, p.steelMat, dischargeGroup, 8, 0.32, 'y', 0.33);
  if (monitoring) {
    const hole = new THREE.CylinderGeometry(0.034, 0.034, 0.012, 16);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const inlet = new THREE.Mesh(hole, p.darkBoreMat);
      inlet.rotation.z = Math.PI / 2;
      inlet.position.set(-0.66, 0.36 * Math.cos(a), 0.36 * Math.sin(a));
      voluteGroup.add(inlet);
      const outlet = new THREE.Mesh(hole, p.darkBoreMat);
      outlet.position.set(0.32 * Math.cos(a), 0.371, 0.32 * Math.sin(a));
      dischargeGroup.add(outlet);
    }
  }

  // 2. Impeller
  const impellerBaseX = -1.28;
  const impellerGroup = new THREE.Group();
  impellerGroup.position.set(impellerBaseX, 0, 0);
  root.add(impellerGroup);

  const impellerRotor = buildImpellerWheel(p, 0.52, 7);
  impellerGroup.add(impellerRotor);

  // 3. Seal & Bearing
  const sealBaseX = -0.36;
  const sealBearingGroup = new THREE.Group();
  sealBearingGroup.position.set(sealBaseX, 0, 0);
  root.add(sealBearingGroup);

  const bearingBarrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.29, 0.34, 0.78, 32),
    p.thermalZoneMat,
  );
  bearingBarrel.rotation.z = Math.PI / 2;
  bearingBarrel.position.x = -0.18;
  sealBearingGroup.add(bearingBarrel);

  const sealCartridge = new THREE.Mesh(
    new THREE.CylinderGeometry(0.38, 0.38, 0.12, 28),
    p.steelMat,
  );
  sealCartridge.rotation.z = Math.PI / 2;
  sealCartridge.position.x = -0.58;
  sealBearingGroup.add(sealCartridge);

  const bearingLeg = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.62, 0.48), p.thermalZoneMat);
  bearingLeg.position.set(-0.15, -0.58, 0);
  sealBearingGroup.add(bearingLeg);

  const sightGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 18), p.bronzeMat);
  sightGlass.rotation.x = Math.PI / 2;
  sightGlass.position.set(-0.16, -0.04, 0.32);
  sealBearingGroup.add(sightGlass);

  const shaftSpinner = new THREE.Group();
  sealBearingGroup.add(shaftSpinner);

  const mainShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 1.85, 24), p.steelMat);
  mainShaft.rotation.z = Math.PI / 2;
  mainShaft.position.x = -0.02;
  shaftSpinner.add(mainShaft);

  const couplingHubLeft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.2, 0.14, 24),
    p.steelMat,
  );
  couplingHubLeft.rotation.z = Math.PI / 2;
  couplingHubLeft.position.x = 0.42;

  const couplingSpider = new THREE.Mesh(
    new THREE.CylinderGeometry(0.21, 0.21, 0.08, 12),
    p.accentMat,
  );
  couplingSpider.rotation.z = Math.PI / 2;
  couplingSpider.position.x = 0.53;

  const couplingHubRight = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.2, 0.14, 24),
    p.steelMat,
  );
  couplingHubRight.rotation.z = Math.PI / 2;
  couplingHubRight.position.x = 0.64;

  shaftSpinner.add(couplingHubLeft, couplingSpider, couplingHubRight);

  // Stationary coupling guard, removed for the internal views.
  const guard = new THREE.Group();
  if (monitoring) {
    const paint = new THREE.MeshStandardMaterial({
      color: 0xffb300,
      metalness: 0.28,
      roughness: 0.3,
    });
    const cover = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.56, 48), paint);
    cover.rotation.z = Math.PI / 2;
    const support = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.87, 0.8), paint);
    support.position.y = -0.435;
    guard.position.x = 0.11;
    guard.add(cover, support);
    root.add(guard);
  }

  // 4. Motor
  const motorBaseX = 1.16;
  const motorGroup = buildFinnedMotor(p, 0.62, 1.24, false, monitoring);
  motorGroup.position.set(motorBaseX, 0, 0);

  const glandGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.12, 14);
  const gland1 = new THREE.Mesh(glandGeo, p.steelMat);
  gland1.rotation.x = Math.PI / 2;
  gland1.position.set(-0.18, 0.73, 0.25);
  const gland2 = new THREE.Mesh(glandGeo, p.steelMat);
  gland2.rotation.x = Math.PI / 2;
  gland2.position.set(0.02, 0.73, 0.25);
  motorGroup.add(gland1, gland2);
  root.add(motorGroup);

  return {
    root,
    update(dt, now, explodeFactor, mode, live) {
      guard.visible = mode !== 'xray' && mode !== 'exploded';
      const spin = (live.rpm / 60) * 0.22;
      impellerRotor.rotation.x -= dt * spin;
      shaftSpinner.rotation.x -= dt * spin;

      voluteGroup.position.x = voluteBaseX - 0.95 * explodeFactor;
      impellerGroup.position.x = impellerBaseX - 0.35 * explodeFactor;
      sealBearingGroup.position.x = sealBaseX + 0.12 * explodeFactor;
      motorGroup.position.x = motorBaseX + 0.85 * explodeFactor;

      applyStandardThermalAndXray(p, dt, now, mode, live);
      if (monitoring && mode !== 'thermal') {
        p.thermalZoneMat.emissiveIntensity = 0;
        p.motorBodyMat.emissiveIntensity = 0;
        p.motorCowlingMat.emissiveIntensity = 0;
      }
    },
    dispose: () => disposeGroup(root),
  };
}

// ============================================================================
// 2. eq-003: BOMBA #03 — Multistage High-Pressure Hydraulic Centrifugal Pump
// ============================================================================
function buildMultistageHydraulicPump(THREE: typeof THREE_TYPES): BuiltAssetScene {
  const p = createPalette(THREE, 0x0e6b7c, 0x134e5e, 0x22d3ee);
  const root = new THREE.Group();
  root.position.y = 0.06;
  addBaseSkidAndRings(root, p, 3.9, 1.32);

  // 1. High-Pressure Flanged Suction Collector + Pressure Gauge
  const suctionBaseX = -1.42;
  const suctionGroup = new THREE.Group();
  suctionGroup.position.set(suctionBaseX, 0, 0);
  root.add(suctionGroup);

  const inletBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.54, 0.54, 0.26, 32),
    p.secondaryMat,
  );
  inletBody.rotation.z = Math.PI / 2;
  suctionGroup.add(inletBody);

  const foot1 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.58, 0.88), p.secondaryMat);
  foot1.position.set(0, -0.64, 0);
  suctionGroup.add(foot1);

  // Axial Suction Nozzle (-X)
  const sucPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.36, 28), p.secondaryMat);
  sucPipe.rotation.z = Math.PI / 2;
  sucPipe.position.x = -0.26;
  const sucFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.08, 28), p.steelMat);
  sucFlange.rotation.z = Math.PI / 2;
  sucFlange.position.x = -0.45;
  const sucBore = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.03, 24), p.darkBoreMat);
  sucBore.rotation.z = Math.PI / 2;
  sucBore.position.x = -0.48;
  suctionGroup.add(sucPipe, sucFlange, sucBore);
  addFlangeBolts(THREE, p.steelMat, suctionGroup, 8, 0.33, 'x', -0.46);

  // Top Suction Glycerin Manometer Dial
  const gaugeStem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 12), p.steelMat);
  gaugeStem.position.set(-0.02, 0.62, 0.12);
  const gaugeDial = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 24), p.steelMat);
  gaugeDial.rotation.x = Math.PI / 2;
  gaugeDial.position.set(-0.02, 0.77, 0.12);
  const gaugeFace = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.065, 24), p.accentMat);
  gaugeFace.rotation.x = Math.PI / 2;
  gaugeFace.position.set(-0.02, 0.77, 0.125);
  suctionGroup.add(gaugeStem, gaugeDial, gaugeFace);

  // 2. 4 Stacked Multistage Diffuser Chambers + 4 Internal Spinning Impellers + Tie-Rods
  const stagesBaseX = -0.82;
  const stagesOuterGroup = new THREE.Group();
  stagesOuterGroup.position.set(stagesBaseX, 0, 0);
  root.add(stagesOuterGroup);

  const stageWheels: THREE_TYPES.Group[] = [];
  for (let s = 0; s < 4; s++) {
    const sx = -0.36 + s * 0.24;
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.49, 0.49, 0.21, 32), p.primaryMat);
    sleeve.rotation.z = Math.PI / 2;
    sleeve.position.x = sx;

    const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.525, 0.525, 0.03, 32), p.steelMat);
    rib.rotation.z = Math.PI / 2;
    rib.position.x = sx + 0.105;
    stagesOuterGroup.add(sleeve, rib);

    const wheel = buildImpellerWheel(p, 0.41, 6);
    wheel.position.x = sx;
    stagesOuterGroup.add(wheel);
    stageWheels.push(wheel);
  }

  // 4 External Stainless Tie-Rods clamping the 4 stages
  const tieRodGeo = new THREE.CylinderGeometry(0.028, 0.028, 1.15, 12);
  for (const [ty, tz] of [
    [0.44, 0.36],
    [0.44, -0.36],
    [-0.44, 0.36],
    [-0.44, -0.36],
  ]) {
    const rod = new THREE.Mesh(tieRodGeo, p.steelMat);
    rod.rotation.z = Math.PI / 2;
    rod.position.set(0, ty, tz);
    stagesOuterGroup.add(rod);
  }

  // High-Pressure Vertical Discharge Nozzle on Stage 4
  const disPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.48, 24), p.primaryMat);
  disPipe.position.set(0.36, 0.62, 0);
  const disFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.08, 28), p.steelMat);
  disFlange.position.set(0.36, 0.88, 0);
  stagesOuterGroup.add(disPipe, disFlange);
  addFlangeBolts(THREE, p.steelMat, stagesOuterGroup, 8, 0.27, 'y', 0.9);

  // 3. High-Pressure Cartridge Seal & Spacer Coupling
  const sealBaseX = 0.02;
  const sealGroup = new THREE.Group();
  sealGroup.position.set(sealBaseX, 0, 0);
  root.add(sealGroup);

  const sealHousing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.36, 0.52, 28),
    p.thermalZoneMat,
  );
  sealHousing.rotation.z = Math.PI / 2;
  sealHousing.position.x = -0.08;
  const sealLeg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.6, 0.56), p.thermalZoneMat);
  sealLeg.position.set(-0.08, -0.62, 0);
  sealGroup.add(sealHousing, sealLeg);

  const shaftSpinner = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 2.2, 20), p.steelMat);
  shaft.rotation.z = Math.PI / 2;
  shaft.position.x = -0.35;
  const spider = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.1, 12), p.accentMat);
  spider.rotation.z = Math.PI / 2;
  spider.position.x = 0.34;
  const hubA = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.12, 20), p.steelMat);
  hubA.rotation.z = Math.PI / 2;
  hubA.position.x = 0.23;
  const hubB = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.12, 20), p.steelMat);
  hubB.rotation.z = Math.PI / 2;
  hubB.position.x = 0.45;
  shaftSpinner.add(shaft, spider, hubA, hubB);
  sealGroup.add(shaftSpinner);

  // 4. IE3 Hydraulic Drive Motor
  const motorBaseX = 1.22;
  const motorGroup = buildFinnedMotor(p, 0.57, 1.16, false);
  motorGroup.position.set(motorBaseX, -0.04, 0);
  root.add(motorGroup);

  return {
    root,
    update(dt, now, explodeFactor, mode, live) {
      const spin = (live.rpm / 60) * 0.24;
      stageWheels.forEach((w) => (w.rotation.x -= dt * spin));
      shaftSpinner.rotation.x -= dt * spin;

      suctionGroup.position.x = suctionBaseX - 0.92 * explodeFactor;
      stagesOuterGroup.position.x = stagesBaseX - 0.35 * explodeFactor;
      sealGroup.position.x = sealBaseX + 0.22 * explodeFactor;
      motorGroup.position.x = motorBaseX + 0.85 * explodeFactor;

      applyStandardThermalAndXray(p, dt, now, mode, live);
    },
    dispose: () => disposeGroup(root),
  };
}

// ============================================================================
// 3. eq-008: BOMBA #08 — Vertical In-Line Cooling Tower Centrifugal Pump
// ============================================================================
function buildVerticalCoolingTowerPump(THREE: typeof THREE_TYPES): BuiltAssetScene {
  const p = createPalette(THREE, 0x0284c7, 0x1e3a5f, 0x38bdf8);
  p.hudThermalRing.position.set(0, -0.065, 0);

  const root = new THREE.Group();
  root.position.y = 0.04;
  addBaseSkidAndRings(root, p, 3.1, 1.5);

  // 1. Bottom Twin-Flange In-Line Spiral Volute (DN150 opposing left/right flanges)
  const voluteBaseY = -0.54;
  const voluteGroup = new THREE.Group();
  voluteGroup.position.set(0, voluteBaseY, 0);
  root.add(voluteGroup);

  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.58, 0.24, 32), p.skidDarkMat);
  pedestal.position.y = -0.26;
  voluteGroup.add(pedestal);

  const scrollTorus = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.23, 22, 42), p.primaryMat);
  scrollTorus.rotation.x = Math.PI / 2;
  voluteGroup.add(scrollTorus);

  const centerBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.52, 0.38, 32), p.primaryMat);
  voluteGroup.add(centerBowl);

  // Opposing Horizontal In-Line Cooling Water Nozzles (-X Suction, +X Discharge)
  for (const dir of [-1, 1]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 0.72, 28), p.primaryMat);
    pipe.rotation.z = Math.PI / 2;
    pipe.position.x = dir * 0.74;

    const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 28), p.steelMat);
    flange.rotation.z = Math.PI / 2;
    flange.position.x = dir * 1.12;

    const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.03, 24), p.darkBoreMat);
    bore.rotation.z = Math.PI / 2;
    bore.position.x = dir * 1.15;

    voluteGroup.add(pipe, flange, bore);
    addFlangeBolts(THREE, p.steelMat, voluteGroup, 8, 0.34, 'x', dir * 1.13);
  }

  // 2. Vertical-Axis Internal Spinning Centrifugal Impeller
  const impellerBaseY = -0.52;
  const impellerGroup = new THREE.Group();
  impellerGroup.position.set(0, impellerBaseY, 0);
  root.add(impellerGroup);

  const vertWheel = buildImpellerWheel(p, 0.46, 7);
  vertWheel.rotation.z = Math.PI / 2;
  impellerGroup.add(vertWheel);

  // 3. Intermediate Lantern Bracket & Vertical Rigid Split Coupling
  const lanternBaseY = 0.02;
  const lanternGroup = new THREE.Group();
  lanternGroup.position.set(0, lanternBaseY, 0);
  root.add(lanternGroup);

  const lowerFlange = new THREE.Mesh(
    new THREE.CylinderGeometry(0.54, 0.54, 0.09, 32),
    p.thermalZoneMat,
  );
  lowerFlange.position.y = -0.3;
  const upperFlange = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.46, 0.09, 32),
    p.thermalZoneMat,
  );
  upperFlange.position.y = 0.24;
  lanternGroup.add(lowerFlange, upperFlange);
  addFlangeBolts(THREE, p.steelMat, lanternGroup, 8, 0.46, 'y', -0.26);

  for (let c = 0; c < 4; c++) {
    const a = (c / 4) * Math.PI * 2 + Math.PI / 4;
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.5, 0.1), p.thermalZoneMat);
    pillar.position.set(Math.cos(a) * 0.34, -0.03, Math.sin(a) * 0.34);
    lanternGroup.add(pillar);
  }

  const vertSpinner = new THREE.Group();
  const vShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 1.35, 20), p.steelMat);
  vShaft.position.y = -0.15;
  const splitCoupling = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.18, 0.24, 16),
    p.accentMat,
  );
  splitCoupling.position.y = -0.02;
  vertSpinner.add(vShaft, splitCoupling);
  lanternGroup.add(vertSpinner);

  // 4. Top-Mounted Vertical B5 Finned Electric Motor + Rain Canopy
  const motorBaseY = 0.84;
  const vertMotorWrap = new THREE.Group();
  vertMotorWrap.position.set(0, motorBaseY, 0);
  const vertMotor = buildFinnedMotor(p, 0.48, 0.96, true);
  const rainCanopy = new THREE.Mesh(new THREE.ConeGeometry(0.56, 0.18, 32), p.motorCowlingMat);
  rainCanopy.position.y = 0.72;
  vertMotorWrap.add(vertMotor, rainCanopy);
  root.add(vertMotorWrap);

  return {
    root,
    update(dt, now, explodeFactor, mode, live) {
      const spin = (live.rpm / 60) * 0.22;
      impellerGroup.rotation.y -= dt * spin;
      vertSpinner.rotation.y -= dt * spin;

      voluteGroup.position.y = voluteBaseY - 0.42 * explodeFactor;
      impellerGroup.position.y = impellerBaseY - 0.08 * explodeFactor;
      lanternGroup.position.y = lanternBaseY + 0.3 * explodeFactor;
      vertMotorWrap.position.y = motorBaseY + 0.75 * explodeFactor;

      applyStandardThermalAndXray(p, dt, now, mode, live);
    },
    dispose: () => disposeGroup(root),
  };
}

// ============================================================================
// 4. eq-007: MOTOR #07 — Heavy-Duty Rolling Mill Electric Motor
// ============================================================================
function buildRollingMillMotor(THREE: typeof THREE_TYPES): BuiltAssetScene {
  const p = createPalette(THREE, 0x1e40af, 0x172554, 0xf59e0b);
  const root = new THREE.Group();
  root.position.y = 0.05;
  addBaseSkidAndRings(root, p, 3.6, 1.4);

  // 1. Drive-End Shaft & Heavy Flanged Bearing Shield (-X)
  const deBaseX = -1.12;
  const deGroup = new THREE.Group();
  deGroup.position.set(deBaseX, 0, 0);
  const endShield = new THREE.Mesh(
    new THREE.CylinderGeometry(0.72, 0.76, 0.22, 36),
    p.thermalZoneMat,
  );
  endShield.rotation.z = Math.PI / 2;
  const bearingCap = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.28, 28), p.steelMat);
  bearingCap.rotation.z = Math.PI / 2;
  bearingCap.position.x = -0.2;
  deGroup.add(endShield, bearingCap);
  addFlangeBolts(THREE, p.steelMat, deGroup, 10, 0.62, 'x', -0.12);
  root.add(deGroup);

  // 2. Internal Squirrel-Cage Copper-Bar Spinning Rotor
  const rotorBaseX = -0.08;
  const rotorGroup = new THREE.Group();
  rotorGroup.position.set(rotorBaseX, 0, 0);
  const rotorSpinner = new THREE.Group();
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 1.35, 32), p.steelMat);
  core.rotation.z = Math.PI / 2;
  const heavyShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 2.95, 24), p.steelMat);
  heavyShaft.rotation.z = Math.PI / 2;
  heavyShaft.position.x = -0.25;
  const endRingL = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.05, 14, 32), p.bronzeMat);
  endRingL.rotation.y = Math.PI / 2;
  endRingL.position.x = -0.7;
  const endRingR = endRingL.clone();
  endRingR.position.x = 0.7;
  rotorSpinner.add(core, heavyShaft, endRingL, endRingR);
  for (let b = 0; b < 14; b++) {
    const a = (b / 14) * Math.PI * 2;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.035, 0.035), p.bronzeMat);
    bar.position.set(0, Math.cos(a) * 0.53, Math.sin(a) * 0.53);
    rotorSpinner.add(bar);
  }
  rotorGroup.add(rotorSpinner);
  root.add(rotorGroup);

  // 3. Outer Finned Stator Frame (Translucent in X-Ray!)
  const statorBaseX = -0.05;
  const statorGroup = new THREE.Group();
  statorGroup.position.set(statorBaseX, 0, 0);
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 1.78, 36), p.primaryMat);
  shell.rotation.z = Math.PI / 2;
  statorGroup.add(shell);
  for (let f = 0; f < 24; f++) {
    const a = (f / 24) * Math.PI * 2;
    if (Math.cos(a) > 0.78) continue;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.035, 0.1), p.primaryMat);
    fin.position.set(0, Math.cos(a) * 0.8, Math.sin(a) * 0.8);
    fin.rotation.x = -a;
    statorGroup.add(fin);
  }
  const footL = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.22, 0.26), p.secondaryMat);
  footL.position.set(0, -0.82, 0.56);
  const footR = footL.clone();
  footR.position.z = -0.56;
  statorGroup.add(footL, footR);
  root.add(statorGroup);

  // 4. Top IC416 Forced-Cooling Heat Exchanger & Rear Cowling
  const coolerBaseX = 0.85;
  const coolerGroup = new THREE.Group();
  coolerGroup.position.set(coolerBaseX, 0, 0);
  const topHood = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.36, 0.82), p.motorBodyMat);
  topHood.position.set(-0.65, 0.92, 0);
  const rearFan = new THREE.Mesh(
    new THREE.CylinderGeometry(0.66, 0.76, 0.44, 32),
    p.motorCowlingMat,
  );
  rearFan.rotation.z = Math.PI / 2;
  rearFan.position.x = 0.26;
  coolerGroup.add(topHood, rearFan);
  root.add(coolerGroup);

  return {
    root,
    update(dt, now, explodeFactor, mode, live) {
      rotorSpinner.rotation.x -= dt * ((live.rpm / 60) * 0.2);
      deGroup.position.x = deBaseX - 0.82 * explodeFactor;
      rotorGroup.position.x = rotorBaseX - 0.25 * explodeFactor;
      statorGroup.position.x = statorBaseX + 0.2 * explodeFactor;
      coolerGroup.position.x = coolerBaseX + 0.82 * explodeFactor;
      applyStandardThermalAndXray(p, dt, now, mode, live);
    },
    dispose: () => disposeGroup(root),
  };
}

// ============================================================================
// 5. eq-001: COMPRESSOR #01 — Twin-Screw Rotary Air Compressor + Tank
// ============================================================================
function buildRotaryScrewCompressor(THREE: typeof THREE_TYPES): BuiltAssetScene {
  const p = createPalette(THREE, 0x0369a1, 0x1e293b, 0x38bdf8);
  const root = new THREE.Group();
  root.position.y = 0.06;
  addBaseSkidAndRings(root, p, 3.8, 1.42);

  // 1. Horizontal ASME Compressed Air Receiver Tank (Bottom)
  const tankBaseY = -0.46;
  const tankGroup = new THREE.Group();
  tankGroup.position.set(0, tankBaseY, 0);
  const vessel = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 2.5, 32), p.secondaryMat);
  vessel.rotation.z = Math.PI / 2;
  const capL = new THREE.Mesh(new THREE.SphereGeometry(0.38, 24, 16), p.secondaryMat);
  capL.position.x = -1.25;
  const capR = capL.clone();
  capR.position.x = 1.25;
  const saddleL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.72), p.skidDarkMat);
  saddleL.position.set(-0.85, -0.35, 0);
  const saddleR = saddleL.clone();
  saddleR.position.x = 0.85;
  tankGroup.add(vessel, capL, capR, saddleL, saddleR);
  root.add(tankGroup);

  // 2. Twin Helical Screw Air-End Housing + Dual Intermeshing Spinning Rotors
  const airEndBaseX = -0.85;
  const airEndGroup = new THREE.Group();
  airEndGroup.position.set(airEndBaseX, 0.34, 0);
  const airCasing = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.56, 0.78), p.primaryMat);
  airEndGroup.add(airCasing);

  const screwA = new THREE.Group();
  screwA.position.set(0, 0, 0.16);
  const screwB = new THREE.Group();
  screwB.position.set(0, 0, -0.16);
  for (let t = 0; t < 8; t++) {
    const lobeA = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.045, 10, 20), p.bronzeMat);
    lobeA.rotation.y = Math.PI / 2 + 0.35;
    lobeA.position.x = -0.34 + t * 0.095;
    screwA.add(lobeA);
    const lobeB = lobeA.clone();
    lobeB.rotation.y = Math.PI / 2 - 0.35;
    screwB.add(lobeB);
  }
  airEndGroup.add(screwA, screwB);
  root.add(airEndGroup);

  // 3. Vertical Air/Oil Coalescing Separator Vessel + Discharge Pipe
  const sepBaseY = 0.42;
  const sepGroup = new THREE.Group();
  sepGroup.position.set(0.05, sepBaseY, 0);
  const sepDrum = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.32, 0.86, 28),
    p.thermalZoneMat,
  );
  const sepLid = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.08, 28), p.steelMat);
  sepLid.position.y = 0.44;
  const pipeBridge = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.65, 16), p.steelMat);
  pipeBridge.rotation.z = Math.PI / 2;
  pipeBridge.position.set(-0.35, 0.15, 0);
  sepGroup.add(sepDrum, sepLid, pipeBridge);
  root.add(sepGroup);

  // 4. VSD Permanent-Magnet Drive Motor
  const motorBaseX = 1.05;
  const motorGroup = buildFinnedMotor(p, 0.44, 0.92, false);
  motorGroup.position.set(motorBaseX, 0.34, 0);
  root.add(motorGroup);

  return {
    root,
    update(dt, now, explodeFactor, mode, live) {
      const spin = (live.rpm / 60) * 0.25;
      screwA.rotation.x -= dt * spin;
      screwB.rotation.x += dt * spin;

      tankGroup.position.y = tankBaseY - 0.42 * explodeFactor;
      airEndGroup.position.set(airEndBaseX - 0.68 * explodeFactor, 0.34 + 0.15 * explodeFactor, 0);
      sepGroup.position.y = sepBaseY + 0.42 * explodeFactor;
      motorGroup.position.set(motorBaseX + 0.75 * explodeFactor, 0.34 + 0.15 * explodeFactor, 0);

      applyStandardThermalAndXray(p, dt, now, mode, live);
    },
    dispose: () => disposeGroup(root),
  };
}

// ============================================================================
// 6. eq-004: TURBINA #04 — Multi-Stage Steam Cogeneration Turbine
// ============================================================================
function buildSteamCogenerationTurbine(THREE: typeof THREE_TYPES): BuiltAssetScene {
  const p = createPalette(THREE, 0x334155, 0x1e3a5f, 0xf59e0b);
  const root = new THREE.Group();
  root.position.y = 0.05;
  addBaseSkidAndRings(root, p, 3.9, 1.4);

  // 1. High-Pressure Steam Admission Chest & Governor Valve (-X)
  const inletBaseX = -1.25;
  const inletGroup = new THREE.Group();
  inletGroup.position.set(inletBaseX, 0, 0);
  const hpChest = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 0.48, 32), p.secondaryMat);
  hpChest.rotation.z = Math.PI / 2;
  const govStem = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.56, 24), p.steelMat);
  govStem.position.y = 0.52;
  const govActuator = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.22, 24), p.accentMat);
  govActuator.position.y = 0.86;
  const pedL = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.6, 0.86), p.skidDarkMat);
  pedL.position.y = -0.62;
  inletGroup.add(hpChest, govStem, govActuator, pedL);
  root.add(inletGroup);

  // 2. Outer Split Turbine Casing + 5-Stage Bladed Spinning Rotor Discs
  const casingGroup = new THREE.Group();
  casingGroup.position.set(-0.15, 0, 0);
  const coneShell = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.48, 1.55, 36), p.primaryMat);
  coneShell.rotation.z = -Math.PI / 2;
  const splitFlange = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.08, 1.62), p.primaryMat);
  casingGroup.add(coneShell, splitFlange);
  root.add(casingGroup);

  const rotorGroup = new THREE.Group();
  rotorGroup.position.set(-0.15, 0, 0);
  const turbineSpinner = new THREE.Group();
  const tShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.8, 24), p.steelMat);
  tShaft.rotation.z = Math.PI / 2;
  turbineSpinner.add(tShaft);
  for (let d = 0; d < 5; d++) {
    const r = 0.34 + d * 0.075;
    const disc = buildImpellerWheel(p, r, 12, p.steelMat);
    disc.position.x = -0.56 + d * 0.28;
    turbineSpinner.add(disc);
  }
  rotorGroup.add(turbineSpinner);
  root.add(rotorGroup);

  // 3. Tilting-Pad Thrust Bearing Pedestal
  const brgBaseX = 0.78;
  const brgGroup = new THREE.Group();
  brgGroup.position.set(brgBaseX, 0, 0);
  const brgBlock = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.68, 0.72), p.thermalZoneMat);
  brgBlock.position.y = -0.15;
  const pedM = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.5, 0.86), p.skidDarkMat);
  pedM.position.y = -0.66;
  brgGroup.add(brgBlock, pedM);
  root.add(brgGroup);

  // 4. Exhaust Hood & Output Gear Coupling (+X)
  const exhBaseX = 1.35;
  const exhGroup = new THREE.Group();
  exhGroup.position.set(exhBaseX, 0, 0);
  const diffuser = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.64, 0.56, 32), p.motorBodyMat);
  diffuser.rotation.z = Math.PI / 2;
  const topStack = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.28, 0.55, 24),
    p.motorCowlingMat,
  );
  topStack.position.y = 0.58;
  const stackFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.07, 24), p.steelMat);
  stackFlange.position.y = 0.86;
  exhGroup.add(diffuser, topStack, stackFlange);
  root.add(exhGroup);

  return {
    root,
    update(dt, now, explodeFactor, mode, live) {
      turbineSpinner.rotation.x -= dt * ((live.rpm / 60) * 0.24);
      inletGroup.position.set(inletBaseX - 0.85 * explodeFactor, 0.18 * explodeFactor, 0);
      casingGroup.position.y = 0.52 * explodeFactor;
      brgGroup.position.x = brgBaseX + 0.35 * explodeFactor;
      exhGroup.position.x = exhBaseX + 0.85 * explodeFactor;
      applyStandardThermalAndXray(p, dt, now, mode, live);
    },
    dispose: () => disposeGroup(root),
  };
}

// ============================================================================
// 7. eq-009: EXAUSTOR #09 — Industrial Centrifugal Snail Exhaust Blower
// ============================================================================
function buildCentrifugalExhaustBlower(THREE: typeof THREE_TYPES): BuiltAssetScene {
  const p = createPalette(THREE, 0x0f766e, 0x1e3a5f, 0x38bdf8);
  const root = new THREE.Group();
  root.position.y = 0.05;
  addBaseSkidAndRings(root, p, 3.7, 1.4);

  // 1. Oversized Snail Scroll Sheet-Steel Housing + Rectangular Duct Outlet
  const scrollBaseX = -0.95;
  const scrollGroup = new THREE.Group();
  scrollGroup.position.set(scrollBaseX, 0.08, 0);
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, 0.52, 36), p.primaryMat);
  drum.rotation.z = Math.PI / 2;
  const duct = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.58), p.primaryMat);
  duct.position.set(0, 0.66, 0.42);
  const ductFlange = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.07, 0.7), p.steelMat);
  ductFlange.position.set(0, 0.98, 0.42);
  const inletCone = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.48, 0.22, 32), p.steelMat);
  inletCone.rotation.z = Math.PI / 2;
  inletCone.position.x = -0.35;
  const legFrame = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.78, 1.12), p.skidDarkMat);
  legFrame.position.y = -0.62;
  scrollGroup.add(drum, duct, ductFlange, inletCone, legFrame);
  root.add(scrollGroup);

  // 2. Internal 12-Blade Squirrel-Cage Centrifugal Fan Wheel
  const wheelBaseX = -0.95;
  const wheelGroup = new THREE.Group();
  wheelGroup.position.set(wheelBaseX, 0.08, 0);
  const cageSpinner = buildImpellerWheel(p, 0.68, 12);
  wheelGroup.add(cageSpinner);
  root.add(wheelGroup);

  // 3. Dual SNL Pillow-Block Bearing Pedestal
  const brgBaseX = 0.06;
  const brgGroup = new THREE.Group();
  brgGroup.position.set(brgBaseX, 0, 0);
  const pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.58, 0.68), p.skidDarkMat);
  pedestal.position.y = -0.6;
  const snl1 = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.2, 24), p.thermalZoneMat);
  snl1.rotation.z = Math.PI / 2;
  snl1.position.set(-0.2, 0.08, 0);
  const snl2 = snl1.clone();
  snl2.position.x = 0.2;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 1.9, 20), p.steelMat);
  shaft.rotation.z = Math.PI / 2;
  shaft.position.set(-0.2, 0.08, 0);
  brgGroup.add(pedestal, snl1, snl2, shaft);
  root.add(brgGroup);

  // 4. Drive Motor
  const motorBaseX = 1.18;
  const motorGroup = buildFinnedMotor(p, 0.5, 1.04, false);
  motorGroup.position.set(motorBaseX, -0.02, 0);
  root.add(motorGroup);

  return {
    root,
    update(dt, now, explodeFactor, mode, live) {
      const spin = (live.rpm / 60) * 0.22;
      cageSpinner.rotation.x -= dt * spin;
      shaft.rotation.x -= dt * spin;
      scrollGroup.position.x = scrollBaseX - 0.82 * explodeFactor;
      wheelGroup.position.x = wheelBaseX - 0.3 * explodeFactor;
      brgGroup.position.x = brgBaseX + 0.22 * explodeFactor;
      motorGroup.position.x = motorBaseX + 0.85 * explodeFactor;
      applyStandardThermalAndXray(p, dt, now, mode, live);
    },
    dispose: () => disposeGroup(root),
  };
}

// ============================================================================
// 8. eq-002: ESTEIRA #02 — Industrial Metallic Belt/Roller Conveyor
// ============================================================================
function buildIndustrialBeltConveyor(THREE: typeof THREE_TYPES): BuiltAssetScene {
  const p = createPalette(THREE, 0x1e40af, 0x0f766e, 0xf59e0b);
  const root = new THREE.Group();
  root.position.y = 0.02;
  addBaseSkidAndRings(root, p, 3.9, 1.5);

  // 1. Tail Tension Drum (-X)
  const tailBaseX = -1.42;
  const tailGroup = new THREE.Group();
  tailGroup.position.set(tailBaseX, 0.14, 0);
  const tailDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.96, 28), p.steelMat);
  tailDrum.rotation.x = Math.PI / 2;
  tailGroup.add(tailDrum);
  root.add(tailGroup);

  // 2. Structural Side Rails, 8 Spinning Idler Rollers & Translucent Belt
  const frameGroup = new THREE.Group();
  const railGeo = new THREE.BoxGeometry(2.9, 0.18, 0.08);
  const railF = new THREE.Mesh(railGeo, p.secondaryMat);
  railF.position.set(-0.12, 0.14, 0.54);
  const railB = railF.clone();
  railB.position.z = -0.54;
  frameGroup.add(railF, railB);

  for (const lx of [-1.25, 1.02]) {
    for (const lz of [-0.52, 0.52]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.98, 0.1), p.skidDarkMat);
      leg.position.set(lx, -0.4, lz);
      frameGroup.add(leg);
    }
  }

  const rollers: THREE_TYPES.Mesh[] = [];
  for (let r = 0; r < 8; r++) {
    const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.96, 18), p.steelMat);
    roller.rotation.x = Math.PI / 2;
    roller.position.set(-1.1 + r * 0.31, 0.22, 0);
    frameGroup.add(roller);
    rollers.push(roller);
  }

  const topBelt = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.04, 0.92), p.primaryMat);
  topBelt.position.set(-0.12, 0.36, 0);
  const botBelt = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.03, 0.92), p.primaryMat);
  botBelt.position.set(-0.12, -0.08, 0);
  frameGroup.add(topBelt, botBelt);
  root.add(frameGroup);

  // 3. Rubber-Lagged Head Drive Drum (+X)
  const headBaseX = 1.18;
  const headGroup = new THREE.Group();
  headGroup.position.set(headBaseX, 0.14, 0);
  const headDrum = new THREE.Mesh(
    new THREE.CylinderGeometry(0.27, 0.27, 0.98, 28),
    p.thermalZoneMat,
  );
  headDrum.rotation.x = Math.PI / 2;
  headGroup.add(headDrum);
  root.add(headGroup);

  // 4. Shaft-Mounted Orthogonal Helical Gearmotor
  const gmBasePos: [number, number, number] = [1.22, 0.32, -0.72];
  const gmGroup = new THREE.Group();
  gmGroup.position.set(...gmBasePos);
  const gearbox = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.34), p.accentMat);
  const subMotor = buildFinnedMotor(p, 0.26, 0.58, false);
  subMotor.position.set(-0.42, 0.08, 0);
  gmGroup.add(gearbox, subMotor);
  root.add(gmGroup);

  return {
    root,
    update(dt, now, explodeFactor, mode, live) {
      const spin = (live.rpm / 60) * 1.4;
      tailDrum.rotation.y += dt * spin;
      headDrum.rotation.y += dt * spin;
      rollers.forEach((r) => (r.rotation.y += dt * spin * 2.2));

      tailGroup.position.x = tailBaseX - 0.65 * explodeFactor;
      topBelt.position.y = 0.36 + 0.38 * explodeFactor;
      headGroup.position.x = headBaseX + 0.45 * explodeFactor;
      gmGroup.position.set(
        gmBasePos[0] + 0.65 * explodeFactor,
        gmBasePos[1] + 0.2 * explodeFactor,
        gmBasePos[2] - 0.3 * explodeFactor,
      );
      applyStandardThermalAndXray(p, dt, now, mode, live);
    },
    dispose: () => disposeGroup(root),
  };
}

// ============================================================================
// 9. eq-005: REDUTOR #05 — Heavy Planetary Mill Gearbox Reducer
// ============================================================================
function buildPlanetaryMillGearbox(THREE: typeof THREE_TYPES): BuiltAssetScene {
  const p = createPalette(THREE, 0x1d4f80, 0x334155, 0xf59e0b);
  const root = new THREE.Group();
  root.position.y = 0.05;
  addBaseSkidAndRings(root, p, 3.7, 1.4);

  // 1. Low-Speed Output Flange & Torque Arm (-X)
  const outBaseX = -1.25;
  const outGroup = new THREE.Group();
  outGroup.position.set(outBaseX, 0, 0);
  const outHub = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, 0.45, 32), p.secondaryMat);
  outHub.rotation.z = Math.PI / 2;
  const outShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.46, 28), p.steelMat);
  outShaft.rotation.z = Math.PI / 2;
  outShaft.position.x = -0.36;
  const torqueArm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.85, 0.32), p.accentMat);
  torqueArm.position.set(0.05, -0.52, 0.46);
  outGroup.add(outHub, outShaft, torqueArm);
  addFlangeBolts(THREE, p.steelMat, outGroup, 12, 0.48, 'x', -0.22);
  root.add(outGroup);

  // 2. Internal Sun Gear + 3 Orbiting Planet Gears on Carrier Cage
  const carrierBaseX = -0.18;
  const carrierGroup = new THREE.Group();
  carrierGroup.position.set(carrierBaseX, 0, 0);
  const sunGear = buildImpellerWheel(p, 0.24, 10, p.bronzeMat);
  const planetCarrier = new THREE.Group();
  const planets: THREE_TYPES.Group[] = [];
  for (let g = 0; g < 3; g++) {
    const a = (g / 3) * Math.PI * 2;
    const planet = buildImpellerWheel(p, 0.26, 9, p.steelMat);
    planet.position.set(0, Math.cos(a) * 0.44, Math.sin(a) * 0.44);
    planetCarrier.add(planet);
    planets.push(planet);
  }
  carrierGroup.add(sunGear, planetCarrier);
  root.add(carrierGroup);

  // 3. Outer Nodular-Iron Ribbed Ring-Gear Casing (Translucent in X-Ray!)
  const ringBaseX = -0.12;
  const ringGroup = new THREE.Group();
  ringGroup.position.set(ringBaseX, 0, 0);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 1.18, 36), p.primaryMat);
  barrel.rotation.z = Math.PI / 2;
  const rib1 = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.84, 0.1, 36), p.thermalZoneMat);
  rib1.rotation.z = Math.PI / 2;
  rib1.position.x = -0.36;
  const rib2 = rib1.clone();
  rib2.position.x = 0.36;
  const ped = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.35, 1.15), p.skidDarkMat);
  ped.position.y = -0.76;
  ringGroup.add(barrel, rib1, rib2, ped);
  root.add(ringGroup);

  // 4. High-Speed Bellhousing & Primary Input Motor (+X)
  const motorBaseX = 1.15;
  const motorGroup = buildFinnedMotor(p, 0.46, 0.96, false);
  motorGroup.position.set(motorBaseX, 0, 0);
  root.add(motorGroup);

  return {
    root,
    update(dt, now, explodeFactor, mode, live) {
      const fast = (live.rpm / 60) * 0.25;
      sunGear.rotation.x -= dt * fast * 2.5;
      planetCarrier.rotation.x -= dt * fast * 0.55;
      planets.forEach((pl) => (pl.rotation.x += dt * fast * 1.6));

      outGroup.position.x = outBaseX - 0.85 * explodeFactor;
      carrierGroup.position.x = carrierBaseX - 0.22 * explodeFactor;
      ringGroup.position.x = ringBaseX + 0.22 * explodeFactor;
      motorGroup.position.x = motorBaseX + 0.85 * explodeFactor;
      applyStandardThermalAndXray(p, dt, now, mode, live);
    },
    dispose: () => disposeGroup(root),
  };
}

// ============================================================================
// 10. eq-010: GERADOR #01 — Brushless Synchronous AC Alternator
// ============================================================================
function buildSynchronousGenerator(THREE: typeof THREE_TYPES): BuiltAssetScene {
  const p = createPalette(THREE, 0x0f5c6e, 0x1e293b, 0x22c55e);
  const root = new THREE.Group();
  root.position.y = 0.05;
  addBaseSkidAndRings(root, p, 3.7, 1.4);

  // 1. SAE #1 Flywheel Bellhousing & Flexible Coupling Disc (-X)
  const saeBaseX = -1.22;
  const saeGroup = new THREE.Group();
  saeGroup.position.set(saeBaseX, 0, 0);
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.7, 0.34, 36), p.secondaryMat);
  bell.rotation.z = Math.PI / 2;
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.06, 32), p.steelMat);
  disc.rotation.z = Math.PI / 2;
  disc.position.x = -0.22;
  saeGroup.add(bell, disc);
  addFlangeBolts(THREE, p.steelMat, saeGroup, 12, 0.68, 'x', -0.18);
  root.add(saeGroup);

  // 2. 4-Pole Copper-Wound Salient Spinning Rotor + Brushless Exciter
  const rotorBaseX = -0.05;
  const rotorGroup = new THREE.Group();
  rotorGroup.position.set(rotorBaseX, 0, 0);
  const genSpinner = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 2.5, 24), p.steelMat);
  shaft.rotation.z = Math.PI / 2;
  genSpinner.add(shaft);
  for (let pole = 0; pole < 4; pole++) {
    const a = (pole / 4) * Math.PI * 2;
    const winding = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.24, 0.32), p.bronzeMat);
    winding.position.set(-0.1, Math.cos(a) * 0.34, Math.sin(a) * 0.34);
    winding.rotation.x = -a;
    genSpinner.add(winding);
  }
  const exciter = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.26, 24), p.bronzeMat);
  exciter.rotation.z = Math.PI / 2;
  exciter.position.x = 0.85;
  genSpinner.add(exciter);
  rotorGroup.add(genSpinner);
  root.add(rotorGroup);

  // 3. Ventilated Stator Frame & Rear PMG Exciter Cover
  const statorBaseX = 0.05;
  const statorGroup = new THREE.Group();
  statorGroup.position.set(statorBaseX, 0, 0);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 1.65, 36), p.primaryMat);
  barrel.rotation.z = Math.PI / 2;
  const rearPmg = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.68, 0.42, 32), p.thermalZoneMat);
  rearPmg.rotation.z = Math.PI / 2;
  rearPmg.position.x = 1.02;
  const footL = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.24, 0.24), p.skidDarkMat);
  footL.position.set(0, -0.78, 0.54);
  const footR = footL.clone();
  footR.position.z = -0.54;
  statorGroup.add(barrel, rearPmg, footL, footR);
  root.add(statorGroup);

  // 4. Top AVR Switchgear Cabinet & Busbar Insulators
  const avrBasePos: [number, number, number] = [0.15, 0.92, 0];
  const avrGroup = new THREE.Group();
  avrGroup.position.set(...avrBasePos);
  const cabinet = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.42, 0.74), p.motorBodyMat);
  const statusStrip = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.08, 0.76), p.accentMat);
  statusStrip.position.set(0.2, 0.08, 0);
  avrGroup.add(cabinet, statusStrip);
  root.add(avrGroup);

  return {
    root,
    update(dt, now, explodeFactor, mode, live) {
      genSpinner.rotation.x -= dt * 5.8;
      saeGroup.position.x = saeBaseX - 0.82 * explodeFactor;
      rotorGroup.position.x = rotorBaseX - 0.24 * explodeFactor;
      statorGroup.position.x = statorBaseX + 0.22 * explodeFactor;
      avrGroup.position.set(
        avrBasePos[0] + 0.55 * explodeFactor,
        avrBasePos[1] + 0.35 * explodeFactor,
        0,
      );
      applyStandardThermalAndXray(p, dt, now, mode, live);
    },
    dispose: () => disposeGroup(root),
  };
}

// ============================================================================
// 11. eq-006: PRENSA #06 — 400-Ton 4-Column Hydraulic Stamping Press
// ============================================================================
function buildHydraulicStampingPress(THREE: typeof THREE_TYPES): BuiltAssetScene {
  const p = createPalette(THREE, 0x1e3a8a, 0x0f766e, 0xf59e0b);
  p.hudThermalRing.position.set(0, -0.065, 0);

  const root = new THREE.Group();
  root.position.y = 0.04;
  addBaseSkidAndRings(root, p, 3.4, 1.5);

  // 1. Lower Bolster Bed & Die Block
  const bedBaseY = -0.68;
  const bedGroup = new THREE.Group();
  bedGroup.position.set(-0.22, bedBaseY, 0);
  const bolster = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.34, 1.15), p.secondaryMat);
  const lowerDie = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.14, 0.72), p.steelMat);
  lowerDie.position.y = 0.24;
  bedGroup.add(bolster, lowerDie);
  root.add(bedGroup);

  // 2. 4 Chrome Tie-Rod Guide Columns & Reciprocating Press Ram
  const ramGroup = new THREE.Group();
  ramGroup.position.set(-0.22, 0, 0);
  for (const cx of [-0.62, 0.62]) {
    for (const cz of [-0.44, 0.44]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 1.72, 20), p.steelMat);
      col.position.set(cx, 0.08, cz);
      ramGroup.add(col);
    }
  }
  const movingSlide = new THREE.Group();
  const ramPlate = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.24, 1.05), p.accentMat);
  const pistonRod = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.75, 24), p.steelMat);
  pistonRod.position.y = 0.45;
  movingSlide.add(ramPlate, pistonRod);
  ramGroup.add(movingSlide);
  root.add(ramGroup);

  // 3. Upper Crown Beam & 400T Main Hydraulic Cylinder (Translucent in X-Ray)
  const crownBaseY = 0.82;
  const crownGroup = new THREE.Group();
  crownGroup.position.set(-0.22, crownBaseY, 0);
  const crownBeam = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.28, 1.16), p.thermalZoneMat);
  const mainCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.56, 28), p.primaryMat);
  mainCyl.position.y = 0.25;
  const innerPiston = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.16, 24), p.bronzeMat);
  innerPiston.position.y = 0.2;
  crownGroup.add(crownBeam, mainCyl, innerPiston);
  root.add(crownGroup);

  // 4. Side Hydraulic Power-Pack Tank & Pump Motor
  const hpuBaseX = 1.08;
  const hpuGroup = new THREE.Group();
  hpuGroup.position.set(hpuBaseX, -0.35, 0);
  const oilTank = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.62, 0.88), p.motorBodyMat);
  const hpuMotor = buildFinnedMotor(p, 0.24, 0.54, true);
  hpuMotor.position.set(0, 0.62, 0);
  hpuGroup.add(oilTank, hpuMotor);
  root.add(hpuGroup);

  return {
    root,
    update(dt, now, explodeFactor, mode, live) {
      const stroke = Math.sin(now * 0.0028) * 0.22;
      movingSlide.position.y = stroke;
      innerPiston.position.y = 0.2 + stroke * 0.5;

      bedGroup.position.y = bedBaseY - 0.35 * explodeFactor;
      crownGroup.position.y = crownBaseY + 0.52 * explodeFactor;
      hpuGroup.position.x = hpuBaseX + 0.65 * explodeFactor;
      applyStandardThermalAndXray(p, dt, now, mode, live);
    },
    dispose: () => disposeGroup(root),
  };
}

// ============================================================================
// 12. eq-011: MISTURADOR #11 — Jacketed Stainless-Steel Process Mixing Reactor
// ============================================================================
function buildStainlessMixingReactor(THREE: typeof THREE_TYPES): BuiltAssetScene {
  const p = createPalette(THREE, 0x475569, 0x0f766e, 0x38bdf8);
  p.primaryMat.metalness = 0.88;
  p.primaryMat.roughness = 0.18;
  p.hudThermalRing.position.set(0, -0.065, 0);

  const root = new THREE.Group();
  root.position.y = 0.02;
  addBaseSkidAndRings(root, p, 3.1, 1.5);

  // 1. Jacketed Stainless Cylindrical Reactor Vessel on 4 Tubular Legs
  const vesselBaseY = -0.18;
  const vesselGroup = new THREE.Group();
  vesselGroup.position.set(0, vesselBaseY, 0);
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 1.05, 36), p.primaryMat);
  const bottomDish = new THREE.Mesh(
    new THREE.SphereGeometry(0.72, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    p.primaryMat,
  );
  bottomDish.scale.y = 0.42;
  bottomDish.position.y = -0.52;
  const topFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.08, 36), p.steelMat);
  topFlange.position.y = 0.54;
  vesselGroup.add(shell, bottomDish, topFlange);
  addFlangeBolts(THREE, p.steelMat, vesselGroup, 14, 0.74, 'y', 0.58);

  for (let l = 0; l < 4; l++) {
    const a = (l / 4) * Math.PI * 2 + Math.PI / 4;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.68, 14), p.steelMat);
    leg.position.set(Math.cos(a) * 0.62, -0.46, Math.sin(a) * 0.62);
    vesselGroup.add(leg);
  }
  root.add(vesselGroup);

  // 2. Internal Vertical Agitator Shaft + 2 Tiers of Pitched Rushton Blades
  const agitatorBaseY = -0.15;
  const agitatorGroup = new THREE.Group();
  agitatorGroup.position.set(0, agitatorBaseY, 0);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.45, 20), p.steelMat);
  shaft.position.y = 0.25;
  agitatorGroup.add(shaft);

  for (const tierY of [-0.36, 0.06]) {
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.1, 20), p.accentMat);
    hub.position.y = tierY;
    agitatorGroup.add(hub);
    for (let b = 0; b < 4; b++) {
      const a = (b / 4) * Math.PI * 2;
      const pivot = new THREE.Group();
      pivot.position.y = tierY;
      pivot.rotation.y = a;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.13, 0.025), p.bronzeMat);
      blade.position.x = 0.28;
      blade.rotation.x = 0.68;
      pivot.add(blade);
      agitatorGroup.add(pivot);
    }
  }
  root.add(agitatorGroup);

  // 3. Top Dished Cover & Sanitary Double Mechanical Seal Lantern
  const towerBaseY = 0.52;
  const towerGroup = new THREE.Group();
  towerGroup.position.set(0, towerBaseY, 0);
  const topDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.72, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2),
    p.secondaryMat,
  );
  topDome.scale.y = 0.34;
  topDome.position.y = -0.14;
  const sealLantern = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.28, 0.36, 24),
    p.thermalZoneMat,
  );
  sealLantern.position.y = 0.22;
  towerGroup.add(topDome, sealLantern);
  root.add(towerGroup);

  // 4. Top Vertical Coaxial Gearmotor
  const driveBaseY = 1.02;
  const driveGroup = new THREE.Group();
  driveGroup.position.set(0, driveBaseY, 0);
  const driveMotor = buildFinnedMotor(p, 0.28, 0.62, true);
  driveGroup.add(driveMotor);
  root.add(driveGroup);

  return {
    root,
    update(dt, now, explodeFactor, mode, live) {
      agitatorGroup.rotation.y -= dt * ((live.rpm / 60) * 1.4);
      vesselGroup.position.y = vesselBaseY - 0.35 * explodeFactor;
      agitatorGroup.position.y = agitatorBaseY + 0.12 * explodeFactor;
      towerGroup.position.y = towerBaseY + 0.42 * explodeFactor;
      driveGroup.position.y = driveBaseY + 0.78 * explodeFactor;
      applyStandardThermalAndXray(p, dt, now, mode, live);
    },
    dispose: () => disposeGroup(root),
  };
}
