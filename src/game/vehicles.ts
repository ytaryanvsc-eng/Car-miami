import * as THREE from 'three';
import { CarSpec, PaintSwatch, RimStyle, getPaintSwatch, getRimStyle } from './types';

export interface PlayerCarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheels: {
    pivot: THREE.Group;
    spin: THREE.Group;
    isFront: boolean;
  }[];
  paintMaterials: THREE.MeshPhysicalMaterial[];
  rimMaterials: THREE.MeshStandardMaterial[];
  brakeLightMaterial: THREE.MeshStandardMaterial;
  headlightMaterial: THREE.MeshStandardMaterial;
  nitroFlames: THREE.Mesh[];
  spoilerMesh: THREE.Mesh | null;
  dispose: () => void;
}

export interface TrafficCarRig {
  root: THREE.Group;
  bodyMaterial: THREE.MeshPhysicalMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  leftSignalMat: THREE.MeshStandardMaterial;
  rightSignalMat: THREE.MeshStandardMaterial;
  wheels: THREE.Object3D[];
  halfWidth: number;
  halfLength: number;
  archetype: TrafficArchetype;
}

export type TrafficArchetype = 'sedan' | 'suv' | 'convertible' | 'van' | 'coupe';

/**
 * Generates a beveled side-profile extruded chassis for a genuine sports car silhouette.
 * Oriented along -Z forward, +X right, +Y up.
 */
function createCarBodyGeometry(spec: CarSpec): THREE.ExtrudeGeometry {
  const halfL = spec.length * 0.5;
  const h = spec.height;
  const beltY = h * 0.56;
  const shape = new THREE.Shape();

  // Coordinates in 2D shape: x = car Z (-halfL front .. +halfL rear), y = height from ground
  const g = 0.2;
  if (spec.bodyStyle === 'cabrio') {
    shape.moveTo(-halfL, g + 0.14);
    shape.lineTo(-halfL + 0.08, g + 0.38);
    shape.lineTo(-halfL + 0.65, beltY - 0.02);
    shape.lineTo(-0.35, beltY + 0.03);
    shape.lineTo(0.85, beltY + 0.02);
    shape.lineTo(halfL - 0.22, beltY);
    shape.lineTo(halfL, beltY - 0.12);
    shape.lineTo(halfL - 0.04, g + 0.12);
    shape.lineTo(-halfL + 0.08, g);
  } else if (spec.bodyStyle === 'muscle') {
    shape.moveTo(-halfL, g + 0.12);
    shape.lineTo(-halfL + 0.05, g + 0.48);
    shape.lineTo(-halfL + 0.55, beltY + 0.04);
    shape.lineTo(-0.4, beltY + 0.08);
    shape.lineTo(halfL - 0.2, beltY + 0.08);
    shape.lineTo(halfL, beltY - 0.06);
    shape.lineTo(halfL - 0.05, g + 0.1);
    shape.lineTo(-halfL + 0.05, g);
  } else if (spec.bodyStyle === 'hyper' || spec.bodyStyle === 'super') {
    shape.moveTo(-halfL, g + 0.08);
    shape.lineTo(-halfL + 0.18, g + 0.32);
    shape.lineTo(-halfL + 0.92, beltY - 0.02);
    shape.lineTo(0.25, beltY + 0.04);
    shape.lineTo(halfL - 0.3, beltY + 0.08);
    shape.lineTo(halfL, beltY - 0.05);
    shape.lineTo(halfL - 0.06, g + 0.08);
    shape.lineTo(-halfL + 0.1, g);
  } else {
    shape.moveTo(-halfL, g + 0.12);
    shape.lineTo(-halfL + 0.1, g + 0.4);
    shape.lineTo(-halfL + 0.72, beltY);
    shape.lineTo(halfL - 0.25, beltY + 0.04);
    shape.lineTo(halfL, beltY - 0.08);
    shape.lineTo(halfL - 0.06, g + 0.1);
    shape.lineTo(-halfL + 0.08, g);
  }
  shape.closePath();

  const innerWidth = spec.width - 0.28;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerWidth,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.08,
    bevelSegments: 3,
    curveSegments: 6,
  });
  // Center extrusion width on X, then rotate so shape X -> world Z
  geo.translate(0, 0, -innerWidth * 0.5);
  geo.rotateY(-Math.PI / 2);
  // Wait: rotating Y by -PI/2 maps (shape.x, shape.y, extrude.z) -> (-extrude.z, shape.y, shape.x)
  // So shape x=-halfL (front) lands at world z=-halfL!
  geo.computeVertexNormals();
  return geo;
}

function createCabinGeometry(spec: CarSpec): THREE.ExtrudeGeometry {
  const beltY = spec.height * 0.56;
  const roofY = spec.height;
  const shape = new THREE.Shape();

  if (spec.bodyStyle === 'cabrio') {
    // Sleek raked windshield only + low roll hoops
    shape.moveTo(-0.98, beltY - 0.04);
    shape.lineTo(-0.32, roofY - 0.06);
    shape.lineTo(-0.18, roofY - 0.06);
    shape.lineTo(-0.72, beltY - 0.04);
    shape.closePath();
  } else if (spec.bodyStyle === 'hyper' || spec.bodyStyle === 'super') {
    shape.moveTo(-1.18, beltY - 0.03);
    shape.lineTo(-0.32, roofY);
    shape.lineTo(0.45, roofY - 0.03);
    shape.lineTo(1.25, beltY);
    shape.closePath();
  } else if (spec.bodyStyle === 'muscle') {
    shape.moveTo(-0.82, beltY + 0.02);
    shape.lineTo(-0.24, roofY);
    shape.lineTo(0.58, roofY - 0.02);
    shape.lineTo(1.48, beltY + 0.03);
    shape.closePath();
  } else {
    shape.moveTo(-0.96, beltY - 0.02);
    shape.lineTo(-0.35, roofY);
    shape.lineTo(0.62, roofY - 0.02);
    shape.lineTo(1.38, beltY);
    shape.closePath();
  }

  const w = spec.width * 0.72;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: w,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -w * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function buildDetailedWheel(
  radius: number,
  width: number,
  rimMat: THREE.MeshStandardMaterial,
  tireMat: THREE.MeshStandardMaterial,
  caliperMat: THREE.MeshStandardMaterial,
  isLeft: boolean
): THREE.Group {
  const spin = new THREE.Group();

  // Tire tread cylinder
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 20);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  tire.receiveShadow = true;
  spin.add(tire);

  // Sidewall torus lip for rounder silhouette
  const lipGeo = new THREE.TorusGeometry(radius * 0.72, 0.055, 8, 20);
  lipGeo.rotateY(Math.PI / 2);
  const sideSign = isLeft ? -1 : 1;
  const lip = new THREE.Mesh(lipGeo, tireMat);
  lip.position.x = sideSign * (width * 0.42);
  spin.add(lip);

  // Outer alloy rim barrel
  const barrelGeo = new THREE.CylinderGeometry(radius * 0.67, radius * 0.67, width * 0.88, 16);
  barrelGeo.rotateZ(Math.PI / 2);
  const barrel = new THREE.Mesh(barrelGeo, rimMat);
  spin.add(barrel);

  // 5 dual-spoke alloy pattern
  const spokeGeo = new THREE.BoxGeometry(0.035, radius * 1.24, 0.065);
  for (let i = 0; i < 5; i++) {
    const spoke = new THREE.Mesh(spokeGeo, rimMat);
    spoke.rotation.x = (i * Math.PI) / 2.5;
    spoke.position.x = sideSign * (width * 0.43);
    spin.add(spoke);
  }

  // Center cap
  const capGeo = new THREE.CylinderGeometry(radius * 0.16, radius * 0.16, 0.05, 12);
  capGeo.rotateZ(Math.PI / 2);
  const cap = new THREE.Mesh(capGeo, caliperMat);
  cap.position.x = sideSign * (width * 0.44);
  spin.add(cap);

  return spin;
}

export function buildPlayerCar(
  spec: CarSpec,
  paintId: string,
  rimId: string,
  contactShadowTex: THREE.CanvasTexture
): PlayerCarRig {
  const paint: PaintSwatch = getPaintSwatch(paintId);
  const rim: RimStyle = getRimStyle(rimId);

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // Grounded contact shadow directly underneath
  const shadowGeo = new THREE.PlaneGeometry(spec.width * 1.48, spec.length * 1.28);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.y = 0.035;
  root.add(shadowMesh);

  // Primary metallic clearcoat paint
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(paint.hex),
    metalness: paint.metalness,
    roughness: paint.roughness,
    clearcoat: paint.clearcoat,
    clearcoatRoughness: 0.08,
    reflectivity: 1.0,
  });

  // Carbon/matte dark trim
  const trimMat = new THREE.MeshStandardMaterial({
    color: '#181c24',
    metalness: 0.35,
    roughness: 0.62,
  });

  // Glossy tinted cabin glass
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#0e1824',
    metalness: 0.15,
    roughness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    reflectivity: 1.0,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: rim.color,
    metalness: rim.metalness,
    roughness: rim.roughness,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: '#17191d',
    metalness: 0.05,
    roughness: 0.88,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: '#dc2626',
    metalness: 0.55,
    roughness: 0.32,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#e6f4ff',
    emissiveIntensity: 1.4,
    roughness: 0.1,
    metalness: 0.1,
  });

  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: '#991b1b',
    emissive: '#ff1f1f',
    emissiveIntensity: 1.2,
    roughness: 0.15,
    metalness: 0.1,
  });

  const exhaustMat = new THREE.MeshStandardMaterial({
    color: '#a3adb8',
    metalness: 0.94,
    roughness: 0.22,
  });

  // 1. Extruded main body shell
  const bodyGeo = createCarBodyGeometry(spec);
  const bodyMesh = new THREE.Mesh(bodyGeo, paintMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyGroup.add(bodyMesh);

  // 2. Cabin / windshield greenhouse
  const cabinGeo = createCabinGeometry(spec);
  const cabinMesh = new THREE.Mesh(cabinGeo, glassMat);
  cabinMesh.castShadow = true;
  cabinMesh.receiveShadow = true;
  bodyGroup.add(cabinMesh);

  // Open interior seats & roll hoops for cabrio
  if (spec.bodyStyle === 'cabrio') {
    const seatGeo = new THREE.BoxGeometry(0.46, 0.44, 0.42);
    const seatMat = new THREE.MeshStandardMaterial({ color: '#4a3529', roughness: 0.72, metalness: 0.05 });
    for (const sx of [-0.4, 0.4]) {
      const seat = new THREE.Mesh(seatGeo, seatMat);
      seat.position.set(sx, spec.height * 0.62, 0.18);
      bodyGroup.add(seat);
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 8, 16, Math.PI), exhaustMat);
      hoop.position.set(sx, spec.height * 0.72, 0.56);
      bodyGroup.add(hoop);
    }
  } else {
    // Painted roof cap panel for coupe/supercar depth
    const roofCap = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width * 0.68, 0.06, spec.length * 0.22),
      paintMat
    );
    roofCap.position.set(0, spec.height + 0.01, spec.bodyStyle === 'hyper' ? 0.05 : 0.14);
    roofCap.castShadow = true;
    bodyGroup.add(roofCap);
  }

  // 3. Lower front splitter & rear diffuser
  const halfL = spec.length * 0.5;
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.98, 0.07, 0.55), trimMat);
  splitter.position.set(0, 0.2, -halfL + 0.16);
  splitter.castShadow = true;
  bodyGroup.add(splitter);

  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.92, 0.18, 0.42), trimMat);
  diffuser.position.set(0, 0.26, halfL - 0.16);
  bodyGroup.add(diffuser);

  // Side skirts
  for (const s of [-1, 1]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, spec.length * 0.54), trimMat);
    skirt.position.set(s * (spec.width * 0.49), 0.24, 0);
    bodyGroup.add(skirt);
  }

  // 4. Side mirrors
  const mirrorGeo = new THREE.BoxGeometry(0.22, 0.1, 0.16);
  for (const s of [-1, 1]) {
    const mirror = new THREE.Mesh(mirrorGeo, paintMat);
    mirror.position.set(s * (spec.width * 0.54), spec.height * 0.64, -0.58);
    bodyGroup.add(mirror);
  }

  // 5. Headlights & rear full-width/dual taillights
  const hlGeo = new THREE.BoxGeometry(0.42, 0.1, 0.12);
  for (const s of [-1, 1]) {
    const hl = new THREE.Mesh(hlGeo, headlightMat);
    hl.position.set(s * (spec.width * 0.34), 0.54, -halfL - 0.04);
    bodyGroup.add(hl);
  }

  const tlWidth = spec.bodyStyle === 'hyper' || spec.bodyStyle === 'super' ? spec.width * 0.86 : 0.46;
  if (spec.bodyStyle === 'hyper' || spec.bodyStyle === 'super') {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(tlWidth, 0.09, 0.1), brakeLightMat);
    tl.position.set(0, spec.height * 0.52, halfL + 0.04);
    bodyGroup.add(tl);
  } else {
    for (const s of [-1, 1]) {
      const tl = new THREE.Mesh(new THREE.BoxGeometry(tlWidth, 0.12, 0.1), brakeLightMat);
      tl.position.set(s * (spec.width * 0.33), spec.height * 0.52, halfL + 0.04);
      bodyGroup.add(tl);
    }
  }

  // 6. Spoiler / wing
  let spoilerMesh: THREE.Mesh | null = null;
  if (spec.spoilerStyle !== 'none') {
    const sWidth = spec.spoilerStyle === 'gt' ? spec.width * 1.02 : spec.width * 0.84;
    const sHeight = spec.spoilerStyle === 'gt' || spec.spoilerStyle === 'wing' ? 0.28 : 0.07;
    const wing = new THREE.Mesh(
      new THREE.BoxGeometry(sWidth, 0.055, spec.spoilerStyle === 'lip' ? 0.16 : 0.28),
      spec.spoilerStyle === 'gt' ? trimMat : paintMat
    );
    wing.position.set(0, spec.height * 0.58 + sHeight, halfL - 0.14);
    wing.rotation.x = 0.08;
    wing.castShadow = true;
    bodyGroup.add(wing);
    spoilerMesh = wing;

    if (spec.spoilerStyle === 'wing' || spec.spoilerStyle === 'gt' || spec.spoilerStyle === 'active') {
      const strutGeo = new THREE.BoxGeometry(0.06, sHeight, 0.18);
      for (const s of [-1, 1]) {
        const strut = new THREE.Mesh(strutGeo, trimMat);
        strut.position.set(s * (sWidth * 0.28), spec.height * 0.58 + sHeight * 0.5, halfL - 0.16);
        bodyGroup.add(strut);
      }
    }
  }

  // 7. Exhaust pipes & nitro flames
  const nitroFlames: THREE.Mesh[] = [];
  const exhaustGeo = new THREE.CylinderGeometry(0.055, 0.06, 0.22, 12);
  exhaustGeo.rotateX(Math.PI / 2);
  const flameGeo = new THREE.ConeGeometry(0.085, 0.95, 10);
  flameGeo.rotateX(Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0.9,
  });

  const exOffsets = spec.exhaustCount === 4 ? [-0.46, -0.32, 0.32, 0.46] : [-0.42, 0.42];
  for (const ox of exOffsets) {
    const pipe = new THREE.Mesh(exhaustGeo, exhaustMat);
    pipe.position.set(ox, 0.26, halfL + 0.02);
    bodyGroup.add(pipe);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(ox, 0.26, halfL + 0.54);
    flame.visible = false;
    bodyGroup.add(flame);
    nitroFlames.push(flame);
  }

  // 8. Racing license plate (Miami subtle accent)
  const plate = new THREE.Mesh(
    new THREE.BoxGeometry(0.48, 0.14, 0.04),
    new THREE.MeshStandardMaterial({ color: '#f3f4f6', roughness: 0.4, metalness: 0.2 })
  );
  plate.position.set(0, 0.42, halfL + 0.04);
  bodyGroup.add(plate);

  // 9. Four detailed steerable & spinning wheels grounded at Y = wheelRadius
  const wheelZFront = -spec.length * 0.305;
  const wheelZRear = spec.length * 0.305;
  const wheelX = spec.width * 0.485;
  const wheelWidth = 0.28;
  const wheels: PlayerCarRig['wheels'] = [];

  const configs: [number, number, boolean][] = [
    [-wheelX, wheelZFront, true],
    [wheelX, wheelZFront, true],
    [-wheelX, wheelZRear, false],
    [wheelX, wheelZRear, false],
  ];

  for (const [wx, wz, isFront] of configs) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, spec.wheelRadius, wz);
    const spin = buildDetailedWheel(spec.wheelRadius, wheelWidth, rimMat, tireMat, caliperMat, wx < 0);
    pivot.add(spin);
    root.add(pivot);
    wheels.push({ pivot, spin, isFront });
  }

  return {
    root,
    bodyGroup,
    wheels,
    paintMaterials: [paintMat],
    rimMaterials: [rimMat],
    brakeLightMaterial: brakeLightMat,
    headlightMaterial: headlightMat,
    nitroFlames,
    spoilerMesh,
    dispose() {
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mat.dispose());
          } else {
            m.material?.dispose();
          }
        }
      });
    },
  };
}

// Shared geometries/materials for lightweight, high-density traffic vehicles
let sharedTrafficAssets: {
  wheelGeo: THREE.CylinderGeometry;
  rimGeo: THREE.CylinderGeometry;
  tireMat: THREE.MeshStandardMaterial;
  rimMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshPhysicalMaterial;
  trimMat: THREE.MeshStandardMaterial;
  shadowGeo: THREE.PlaneGeometry;
} | null = null;

function ensureTrafficAssets() {
  if (sharedTrafficAssets) return sharedTrafficAssets;
  const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.255, 10);
  rimGeo.rotateZ(Math.PI / 2);
  const shadowGeo = new THREE.PlaneGeometry(2.6, 5.2);
  shadowGeo.rotateX(-Math.PI / 2);
  sharedTrafficAssets = {
    wheelGeo,
    rimGeo,
    shadowGeo,
    tireMat: new THREE.MeshStandardMaterial({ color: '#181a20', roughness: 0.9, metalness: 0.05 }),
    rimMat: new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.28, metalness: 0.85 }),
    glassMat: new THREE.MeshPhysicalMaterial({ color: '#0e1726', roughness: 0.08, metalness: 0.2, clearcoat: 0.9 }),
    trimMat: new THREE.MeshStandardMaterial({ color: '#1e2430', roughness: 0.65, metalness: 0.25 }),
  };
  return sharedTrafficAssets;
}

const TRAFFIC_COLORS = [
  '#f1f5f9', // Miami white
  '#334155', // slate
  '#94a3b8', // silver
  '#0d9488', // coastal teal
  '#b91c1c', // crimson
  '#1d4ed8', // bay blue
  '#d97706', // amber
  '#e2d4b7', // champagne
  '#1f2937', // charcoal
  '#065f46', // palm green
];

export function buildTrafficCar(
  archetype: TrafficArchetype,
  colorIndex: number,
  contactShadowTex: THREE.CanvasTexture
): TrafficCarRig {
  const assets = ensureTrafficAssets();
  const root = new THREE.Group();

  const colorHex = TRAFFIC_COLORS[colorIndex % TRAFFIC_COLORS.length];
  const bodyMaterial = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    metalness: 0.45,
    roughness: 0.3,
    clearcoat: 0.78,
    clearcoatRoughness: 0.14,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#fffef5',
    emissive: '#fff4d4',
    emissiveIntensity: 0.7,
    roughness: 0.15,
  });

  const taillightMat = new THREE.MeshStandardMaterial({
    color: '#991b1b',
    emissive: '#ef4444',
    emissiveIntensity: 0.75,
    roughness: 0.15,
  });

  const leftSignalMat = new THREE.MeshStandardMaterial({
    color: '#78350f',
    emissive: '#f59e0b',
    emissiveIntensity: 0,
    roughness: 0.2,
  });

  const rightSignalMat = new THREE.MeshStandardMaterial({
    color: '#78350f',
    emissive: '#f59e0b',
    emissiveIntensity: 0,
    roughness: 0.2,
  });

  let w = 1.9, l = 4.5, lowerH = 0.56, cabinH = 0.56, cabinL = 2.25, cabinZ = 0.1;
  if (archetype === 'suv') {
    w = 2.04; l = 4.8; lowerH = 0.7; cabinH = 0.68; cabinL = 3.1; cabinZ = 0.3;
  } else if (archetype === 'van') {
    w = 2.12; l = 5.3; lowerH = 1.65; cabinH = 0.1; cabinL = 0.1; cabinZ = 0;
  } else if (archetype === 'convertible') {
    w = 1.92; l = 4.45; lowerH = 0.52; cabinH = 0.32; cabinL = 0.5; cabinZ = -0.65;
  } else if (archetype === 'coupe') {
    w = 1.96; l = 4.4; lowerH = 0.5; cabinH = 0.48; cabinL = 2.0; cabinZ = 0.18;
  }

  // Ground shadow
  const shMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.62,
  });
  const shadow = new THREE.Mesh(assets.shadowGeo, shMat);
  shadow.position.y = 0.03;
  shadow.scale.set(w / 1.9, 1, l / 4.5);
  root.add(shadow);

  // Lower chassis
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(w, lowerH, l), bodyMaterial);
  chassis.position.y = 0.34 + lowerH * 0.5;
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  root.add(chassis);

  // Bumper trim
  const bumperF = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.2, 0.16), assets.trimMat);
  bumperF.position.set(0, 0.4, -l * 0.5 + 0.05);
  root.add(bumperF);
  const bumperR = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.2, 0.16), assets.trimMat);
  bumperR.position.set(0, 0.4, l * 0.5 - 0.05);
  root.add(bumperR);

  // Cabin glass & roof
  if (archetype === 'van') {
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(w - 0.18, 0.66, 0.14), assets.glassMat);
    windshield.position.set(0, 1.56, -l * 0.5 + 0.04);
    windshield.rotation.x = -0.18;
    root.add(windshield);
  } else {
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(w - 0.24, cabinH, cabinL), assets.glassMat);
    cabin.position.set(0, 0.34 + lowerH + cabinH * 0.46, cabinZ);
    cabin.castShadow = true;
    root.add(cabin);
    if (archetype !== 'convertible') {
      const roof = new THREE.Mesh(new THREE.BoxGeometry(w - 0.28, 0.06, cabinL - 0.3), bodyMaterial);
      roof.position.set(0, 0.34 + lowerH + cabinH * 0.94, cabinZ);
      root.add(roof);
    }
  }

  // Headlights (-Z front)
  const hlGeo = new THREE.BoxGeometry(0.36, 0.14, 0.08);
  for (const s of [-1, 1]) {
    const hl = new THREE.Mesh(hlGeo, headlightMat);
    hl.position.set(s * (w * 0.34), 0.68, -l * 0.5 - 0.01);
    root.add(hl);
  }

  // Taillights (+Z rear) + turn signals
  const tlGeo = new THREE.BoxGeometry(0.36, 0.14, 0.08);
  const sigGeo = new THREE.BoxGeometry(0.14, 0.14, 0.08);
  for (const s of [-1, 1]) {
    const tl = new THREE.Mesh(tlGeo, taillightMat);
    tl.position.set(s * (w * 0.32), 0.72, l * 0.5 + 0.01);
    root.add(tl);
    const sig = new THREE.Mesh(sigGeo, s < 0 ? leftSignalMat : rightSignalMat);
    sig.position.set(s * (w * 0.44), 0.72, l * 0.5 + 0.02);
    root.add(sig);
  }

  // 4 Wheels
  const wheels: THREE.Object3D[] = [];
  const wz = l * 0.3;
  const wx = w * 0.48;
  for (const [x, z] of [[-wx, -wz], [wx, -wz], [-wx, wz], [wx, wz]]) {
    const wg = new THREE.Group();
    wg.position.set(x, 0.34, z);
    const tire = new THREE.Mesh(assets.wheelGeo, assets.tireMat);
    const rim = new THREE.Mesh(assets.rimGeo, assets.rimMat);
    wg.add(tire, rim);
    root.add(wg);
    wheels.push(wg);
  }

  return {
    root,
    bodyMaterial,
    headlightMat,
    taillightMat,
    leftSignalMat,
    rightSignalMat,
    wheels,
    halfWidth: w * 0.5,
    halfLength: l * 0.5,
    archetype,
  };
}
