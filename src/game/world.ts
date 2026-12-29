import * as THREE from 'three';
import {
  CURB_WIDTH,
  HALF_ROAD,
  LANE_OFFSETS,
  ROAD_WIDTH,
  SIDEWALK_WIDTH,
  TUNNEL_FIRST_Z,
  TUNNEL_LENGTH,
  TUNNEL_PERIOD,
  hash1D,
  isInTunnel,
  roadCenterX,
  roadHeightY,
  roadYaw,
  tunnelFactor,
} from './trackMath';
import { TextureBundle, createOceanMaterial } from './textures';

const ROAD_SEGMENTS = 120;
const SEGMENT_LEN = 5.0; // 600m visible road window
const BACK_SEGMENTS = 14; // 70m behind player

const PALM_COUNT = 88;
const LAMP_COUNT = 44;
const DECO_PER_STYLE = 14; // 5 styles * 14 = 70 detailed buildings
const TOWER_COUNT = 26;
const CHEVRON_COUNT = 34;
const LIFEGUARD_COUNT = 8;
const SIGN_COUNT = 4;
const COIN_COUNT = 32;
const DOLLAR_COUNT = 16;
const STUD_COUNT = 96;
const RAIN_COUNT = 900;
const SPARK_COUNT = 80;
const TUNNEL_SEG_LEN = 10;
const MAX_TUNNEL_SEGS = 44;
const MAX_TUNNEL_PORTALS = 6;

// Pre-allocated scratch helpers (zero GC in loop)
const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();
const _color = new THREE.Color();

export interface CoinState {
  x: number;
  z: number;
  lane: number;
  active: boolean;
  respawnZ: number;
  kind: 'coin' | 'dollar';
  value: number;
}

interface SparkState {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

export const WATER_LEVEL = -0.85;

export class MiamiWorld {
  public readonly group = new THREE.Group();

  private roadGeo: THREE.BufferGeometry;
  private roadMat: THREE.MeshStandardMaterial;
  private roadMesh: THREE.Mesh;

  private reflectionTarget: THREE.WebGLRenderTarget | null = null;
  private reflectionCamera = new THREE.PerspectiveCamera();

  private leftSidewalkGeo: THREE.BufferGeometry;
  private rightSidewalkGeo: THREE.BufferGeometry;
  private sandGeo: THREE.BufferGeometry;
  private oceanGeo: THREE.BufferGeometry;
  private oceanMesh: THREE.Mesh;
  private oceanMat: THREE.ShaderMaterial;
  private oceanUniforms: ReturnType<typeof createOceanMaterial>['uniforms'];
  private curbLeftGeo: THREE.BufferGeometry;
  private curbRightGeo: THREE.BufferGeometry;
  private terrainLeftGeo: THREE.BufferGeometry;

  private palmTrunkInst: THREE.InstancedMesh;
  private palmFrondInst: THREE.InstancedMesh;
  private lampPoleInst: THREE.InstancedMesh;
  private lampBulbInst: THREE.InstancedMesh;
  private lampBulbMat: THREE.MeshStandardMaterial;

  private decoBuildings: THREE.InstancedMesh[] = [];
  private decoRoofs: THREE.InstancedMesh;
  private decoMaterials: THREE.MeshStandardMaterial[] = [];

  private towerInst: THREE.InstancedMesh;
  private towerMat: THREE.MeshStandardMaterial;

  private chevronInst: THREE.InstancedMesh;
  private lifeguardInst: THREE.InstancedMesh;
  private signGroups: { group: THREE.Group; mat: THREE.MeshStandardMaterial; baseZ: number }[] = [];

  private coinInst: THREE.InstancedMesh;
  private dollarInst: THREE.InstancedMesh;
  private studInst: THREE.InstancedMesh;
  public readonly coins: CoinState[] = [];
  public readonly dollars: CoinState[] = [];

  private rainGeo: THREE.BufferGeometry;
  private rainLines: THREE.LineSegments;
  private rainMat: THREE.LineBasicMaterial;
  private rainSeeds: Float32Array;

  private sparkInst: THREE.InstancedMesh;
  private sparks: SparkState[] = [];

  private tunnelShellInst: THREE.InstancedMesh;
  private tunnelLightInst: THREE.InstancedMesh;
  private tunnelGuideInst: THREE.InstancedMesh;
  private tunnelPortalInst: THREE.InstancedMesh;
  private tunnelLightMat: THREE.MeshStandardMaterial;
  private tunnelGuideMat: THREE.MeshStandardMaterial;
  private tunnelPortalMat: THREE.MeshStandardMaterial;

  private lastAnchorSlot = Number.NaN;
  private isSoftwareGl: boolean;
  private textures: TextureBundle;

  constructor(textures: TextureBundle, isSoftwareGl: boolean) {
    this.textures = textures;
    this.isSoftwareGl = isSoftwareGl;

    // 1. Dynamic scrolling road ribbon
    this.roadGeo = this.createRibbonGeometry(ROAD_SEGMENTS, 2);
    this.roadMat = new THREE.MeshStandardMaterial({
      map: textures.roadAlbedo,
      roughnessMap: textures.roadRoughness,
      normalMap: textures.roadNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.92,
      metalness: 0.08,
      envMapIntensity: 1.0,
    });
    this.roadMesh = new THREE.Mesh(this.roadGeo, this.roadMat);
    this.roadMesh.receiveShadow = true;
    this.roadMesh.frustumCulled = false;
    this.group.add(this.roadMesh);

    // 2. Real-time planar reflection target for Biscayne Bay coastal water (GPU only)
    if (!isSoftwareGl) {
      this.reflectionTarget = new THREE.WebGLRenderTarget(512, 288, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        depthBuffer: true,
      });
    }

    // 3. Curbs, sidewalks, terrain ground, sandy beach & ocean ribbon
    const curbMat = new THREE.MeshStandardMaterial({
      color: '#d8d4cc',
      roughness: 0.85,
      metalness: 0.04,
    });
    this.curbLeftGeo = this.createRibbonGeometry(ROAD_SEGMENTS, 2);
    const curbLeft = new THREE.Mesh(this.curbLeftGeo, curbMat);
    curbLeft.receiveShadow = true;
    curbLeft.frustumCulled = false;
    this.group.add(curbLeft);

    this.curbRightGeo = this.createRibbonGeometry(ROAD_SEGMENTS, 2);
    const curbRight = new THREE.Mesh(this.curbRightGeo, curbMat);
    curbRight.receiveShadow = true;
    curbRight.frustumCulled = false;
    this.group.add(curbRight);

    const sidewalkMat = new THREE.MeshStandardMaterial({
      map: textures.sidewalkAlbedo,
      roughnessMap: textures.sidewalkRoughness,
      roughness: 0.92,
      metalness: 0.03,
    });
    this.leftSidewalkGeo = this.createRibbonGeometry(ROAD_SEGMENTS, 2);
    const leftSidewalk = new THREE.Mesh(this.leftSidewalkGeo, sidewalkMat);
    leftSidewalk.receiveShadow = true;
    leftSidewalk.frustumCulled = false;
    this.group.add(leftSidewalk);

    this.rightSidewalkGeo = this.createRibbonGeometry(ROAD_SEGMENTS, 2);
    const rightSidewalk = new THREE.Mesh(this.rightSidewalkGeo, sidewalkMat);
    rightSidewalk.receiveShadow = true;
    rightSidewalk.frustumCulled = false;
    this.group.add(rightSidewalk);

    // West urban ground plane under Art Deco district & towers (prevents floating void)
    this.terrainLeftGeo = this.createRibbonGeometry(ROAD_SEGMENTS, 2);
    const terrainLeftMat = new THREE.MeshStandardMaterial({
      color: '#3c4a46',
      roughness: 0.95,
      metalness: 0.02,
    });
    const terrainLeft = new THREE.Mesh(this.terrainLeftGeo, terrainLeftMat);
    terrainLeft.receiveShadow = true;
    terrainLeft.frustumCulled = false;
    this.group.add(terrainLeft);

    // East golden Miami Beach sand strip
    this.sandGeo = this.createRibbonGeometry(ROAD_SEGMENTS, 2);
    const sandMat = new THREE.MeshStandardMaterial({
      map: textures.sandAlbedo,
      roughness: 0.95,
      metalness: 0.0,
    });
    const sandMesh = new THREE.Mesh(this.sandGeo, sandMat);
    sandMesh.receiveShadow = true;
    sandMesh.frustumCulled = false;
    this.group.add(sandMesh);

    // East animated Biscayne Bay / Atlantic ocean ribbon (receives real-time planar reflections)
    this.oceanGeo = this.createRibbonGeometry(60, 8);
    const ocean = createOceanMaterial();
    this.oceanMat = ocean.material;
    this.oceanUniforms = ocean.uniforms;
    if (this.reflectionTarget) {
      this.oceanUniforms.tReflection.value = this.reflectionTarget.texture;
    }
    this.oceanMesh = new THREE.Mesh(this.oceanGeo, this.oceanMat);
    this.oceanMesh.frustumCulled = false;
    this.group.add(this.oceanMesh);

    // 4. Instanced Palm Trees (trunk + curved 7-frond merged crown)
    const trunkGeo = this.buildCurvedPalmTrunkGeo();
    const trunkMat = new THREE.MeshStandardMaterial({
      color: '#7c6552',
      roughness: 0.92,
      metalness: 0.02,
    });
    this.palmTrunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, PALM_COUNT);
    this.palmTrunkInst.castShadow = true;
    this.palmTrunkInst.receiveShadow = true;
    this.palmTrunkInst.frustumCulled = false;
    this.group.add(this.palmTrunkInst);

    const frondGeo = this.buildPalmCrownGeo();
    const frondMat = new THREE.MeshStandardMaterial({
      color: '#3b8b4f',
      roughness: 0.72,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    this.palmFrondInst = new THREE.InstancedMesh(frondGeo, frondMat, PALM_COUNT);
    this.palmFrondInst.castShadow = true;
    this.palmFrondInst.frustumCulled = false;
    this.group.add(this.palmFrondInst);

    // 5. Instanced Streetlamps (poles + warm glowing luminaires)
    const poleGeo = this.buildStreetlampPoleGeo();
    const poleMat = new THREE.MeshStandardMaterial({
      color: '#2b3642',
      metalness: 0.78,
      roughness: 0.36,
    });
    this.lampPoleInst = new THREE.InstancedMesh(poleGeo, poleMat, LAMP_COUNT);
    this.lampPoleInst.castShadow = true;
    this.lampPoleInst.frustumCulled = false;
    this.group.add(this.lampPoleInst);

    const bulbGeo = new THREE.SphereGeometry(0.32, 10, 8);
    this.lampBulbMat = new THREE.MeshStandardMaterial({
      color: '#fff4d4',
      emissive: '#ffcf86',
      emissiveIntensity: 0.4,
      roughness: 0.2,
    });
    this.lampBulbInst = new THREE.InstancedMesh(bulbGeo, this.lampBulbMat, LAMP_COUNT);
    this.lampBulbInst.frustumCulled = false;
    this.group.add(this.lampBulbInst);

    // 6. Instanced Art Deco Buildings (5 pastel facade styles) + stepped roofs
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    boxGeo.translate(0, 0.5, 0); // Bottom-center pivot!
    for (let s = 0; s < textures.decoFacades.length; s++) {
      const f = textures.decoFacades[s];
      const mat = new THREE.MeshStandardMaterial({
        map: f.map,
        emissiveMap: f.emissiveMap,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0.12,
        roughnessMap: f.roughnessMap,
        roughness: 1.0,
        metalness: 0.08,
      });
      this.decoMaterials.push(mat);
      const inst = new THREE.InstancedMesh(boxGeo, mat, DECO_PER_STYLE);
      inst.castShadow = true;
      inst.receiveShadow = true;
      inst.frustumCulled = false;
      this.decoBuildings.push(inst);
      this.group.add(inst);
    }

    const roofMat = new THREE.MeshStandardMaterial({
      color: '#f5efe6',
      roughness: 0.85,
      metalness: 0.05,
    });
    this.decoRoofs = new THREE.InstancedMesh(boxGeo, roofMat, DECO_PER_STYLE * textures.decoFacades.length);
    this.decoRoofs.frustumCulled = false;
    this.group.add(this.decoRoofs);

    // 7. Distant Miami skyline glass high-rises
    this.towerMat = new THREE.MeshStandardMaterial({
      map: textures.towerFacade.map,
      emissiveMap: textures.towerFacade.emissiveMap,
      emissive: new THREE.Color('#ffffff'),
      emissiveIntensity: 0.18,
      roughnessMap: textures.towerFacade.roughnessMap,
      roughness: 1.0,
      metalness: 0.65,
    });
    this.towerInst = new THREE.InstancedMesh(boxGeo, this.towerMat, TOWER_COUNT);
    this.towerInst.frustumCulled = false;
    this.group.add(this.towerInst);

    // 8. Roadside curve chevron reflectors
    const chevGeo = new THREE.BoxGeometry(0.18, 1.05, 0.72);
    chevGeo.translate(0, 0.525, 0);
    const chevMat = new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      emissive: '#f59e0b',
      emissiveIntensity: 0.4,
      roughness: 0.4,
      metalness: 0.2,
    });
    this.chevronInst = new THREE.InstancedMesh(chevGeo, chevMat, CHEVRON_COUNT);
    this.chevronInst.frustumCulled = false;
    this.group.add(this.chevronInst);

    // 9. Iconic Miami Beach pastel lifeguard towers
    const lgGeo = new THREE.BoxGeometry(3.2, 4.2, 3.2);
    lgGeo.translate(0, 2.1, 0);
    const lgMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.65,
      metalness: 0.05,
    });
    this.lifeguardInst = new THREE.InstancedMesh(lgGeo, lgMat, LIFEGUARD_COUNT);
    this.lifeguardInst.castShadow = true;
    this.lifeguardInst.frustumCulled = false;
    this.group.add(this.lifeguardInst);

    // 10. Overhead coastal highway gantry signs
    const gantryPoleGeo = new THREE.CylinderGeometry(0.24, 0.28, 8.6, 8);
    gantryPoleGeo.translate(0, 4.3, 0);
    const gantryBeamGeo = new THREE.BoxGeometry(ROAD_WIDTH + 3.4, 0.42, 0.42);
    const gantryMat = new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.78, roughness: 0.38 });
    const signBoardGeo = new THREE.BoxGeometry(8.8, 2.6, 0.22);

    for (let i = 0; i < SIGN_COUNT; i++) {
      const sg = new THREE.Group();
      const leftP = new THREE.Mesh(gantryPoleGeo, gantryMat);
      leftP.position.x = -HALF_ROAD - 1.4;
      const rightP = new THREE.Mesh(gantryPoleGeo, gantryMat);
      rightP.position.x = HALF_ROAD + 1.4;
      const beam = new THREE.Mesh(gantryBeamGeo, gantryMat);
      beam.position.y = 8.4;
      const signMat = new THREE.MeshStandardMaterial({
        map: textures.signTextures[i % textures.signTextures.length],
        emissiveMap: textures.signTextures[i % textures.signTextures.length],
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0.14,
        roughness: 0.38,
        metalness: 0.15,
      });
      const board = new THREE.Mesh(signBoardGeo, signMat);
      board.position.set(1.6, 8.4, 0.16);
      sg.add(leftP, rightP, beam, board);
      this.group.add(sg);
      this.signGroups.push({ group: sg, mat: signMat, baseZ: -120 - i * 240 });
    }

    // 11. Collectible embossed gold coins ($100) arranged in sleek lane ribbons
    const coinGeo = new THREE.CylinderGeometry(0.68, 0.68, 0.16, 20);
    coinGeo.rotateX(Math.PI / 2);
    const coinEdgeMat = new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      emissive: '#d97706',
      emissiveIntensity: 0.45,
      metalness: 0.94,
      roughness: 0.18,
    });
    const coinFaceMat = new THREE.MeshStandardMaterial({
      map: textures.coinFace,
      emissiveMap: textures.coinFace,
      emissive: new THREE.Color('#fbbf24'),
      emissiveIntensity: 0.35,
      metalness: 0.85,
      roughness: 0.2,
    });
    this.coinInst = new THREE.InstancedMesh(coinGeo, [coinEdgeMat, coinFaceMat, coinFaceMat], COIN_COUNT);
    this.coinInst.frustumCulled = false;
    this.group.add(this.coinInst);
    for (let i = 0; i < COIN_COUNT; i++) {
      const groupIdx = Math.floor(i / 4);
      const inGroup = i % 4;
      const z = -34 - groupIdx * 48 - inGroup * 7.5;
      const lane = Math.floor(hash1D(groupIdx * 19.3 + 4.1) * 6);
      this.coins.push({
        x: roadCenterX(z) + LANE_OFFSETS[lane],
        z,
        lane,
        active: true,
        respawnZ: z,
        kind: 'coin',
        value: 100,
      });
    }

    // 11b. High-value bundled green $500 dollar stacks along daring lanes
    const dollarGeo = new THREE.BoxGeometry(1.38, 0.46, 0.72);
    const dollarMat = new THREE.MeshStandardMaterial({
      map: textures.dollarBill,
      emissiveMap: textures.dollarBill,
      emissive: new THREE.Color('#10b981'),
      emissiveIntensity: 0.32,
      roughness: 0.38,
      metalness: 0.12,
    });
    this.dollarInst = new THREE.InstancedMesh(dollarGeo, dollarMat, DOLLAR_COUNT);
    this.dollarInst.frustumCulled = false;
    this.group.add(this.dollarInst);
    for (let i = 0; i < DOLLAR_COUNT; i++) {
      const z = -58 - i * 44;
      // Favor oncoming lanes slightly to reward high-risk weaving
      const lane = i % 2 === 0 ? Math.floor(hash1D(i * 11.7 + 2.3) * 3) : 3 + Math.floor(hash1D(i * 7.9) * 3);
      this.dollars.push({
        x: roadCenterX(z) + LANE_OFFSETS[lane],
        z,
        lane,
        active: true,
        respawnZ: z,
        kind: 'dollar',
        value: 500,
      });
    }

    // 11c. Reflective amber cat's-eye road studs down the double-yellow 6-lane median
    const studGeo = new THREE.BoxGeometry(0.24, 0.08, 0.32);
    const studMat = new THREE.MeshStandardMaterial({
      color: '#fbbf24',
      emissive: '#f59e0b',
      emissiveIntensity: 0.9,
      roughness: 0.2,
      metalness: 0.5,
    });
    this.studInst = new THREE.InstancedMesh(studGeo, studMat, STUD_COUNT);
    this.studInst.frustumCulled = false;
    this.group.add(this.studInst);

    // 12. Dynamic rain streaks
    this.rainGeo = new THREE.BufferGeometry();
    const rainPos = new Float32Array(RAIN_COUNT * 2 * 3);
    this.rainSeeds = new Float32Array(RAIN_COUNT * 3);
    for (let i = 0; i < RAIN_COUNT; i++) {
      this.rainSeeds[i * 3] = (Math.random() - 0.5) * 76;
      this.rainSeeds[i * 3 + 1] = Math.random() * 28;
      this.rainSeeds[i * 3 + 2] = -Math.random() * 90 + 14;
    }
    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    this.rainMat = new THREE.LineBasicMaterial({
      color: '#cfe8ff',
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(this.rainGeo, this.rainMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    this.group.add(this.rainLines);

    // 13. Impact spark particle pool
    const sparkGeo = new THREE.BoxGeometry(0.11, 0.11, 0.42);
    const sparkMat = new THREE.MeshBasicMaterial({ color: '#ffcb6b' });
    this.sparkInst = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARK_COUNT);
    this.sparkInst.frustumCulled = false;
    this.sparkInst.count = SPARK_COUNT;
    this.group.add(this.sparkInst);
    for (let i = 0; i < SPARK_COUNT; i++) {
      this.sparks.push({
        pos: new THREE.Vector3(0, -100, 0),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.4,
      });
      _mat4.makeScale(0, 0, 0);
      this.sparkInst.setMatrixAt(i, _mat4);
    }

    // 14. Instanced Coastal Highway Tunnels (vaulted concrete shell, overhead LED strips, amber guide walls & portals)
    const tunnelShellGeo = this.buildTunnelShellGeo();
    const tunnelShellMat = new THREE.MeshStandardMaterial({
      color: '#2d3748',
      roughness: 0.88,
      metalness: 0.08,
      side: THREE.DoubleSide,
    });
    this.tunnelShellInst = new THREE.InstancedMesh(tunnelShellGeo, tunnelShellMat, MAX_TUNNEL_SEGS);
    this.tunnelShellInst.castShadow = true;
    this.tunnelShellInst.receiveShadow = true;
    this.tunnelShellInst.frustumCulled = false;
    this.group.add(this.tunnelShellInst);

    const tunnelLightGeo = new THREE.BoxGeometry(5.8, 0.22, 3.6);
    this.tunnelLightMat = new THREE.MeshStandardMaterial({
      color: '#fff7ed',
      emissive: '#fbbf24',
      emissiveIntensity: 2.2,
      roughness: 0.2,
    });
    this.tunnelLightInst = new THREE.InstancedMesh(tunnelLightGeo, this.tunnelLightMat, MAX_TUNNEL_SEGS);
    this.tunnelLightInst.frustumCulled = false;
    this.group.add(this.tunnelLightInst);

    const tunnelGuideGeo = new THREE.BoxGeometry(0.22, 0.28, TUNNEL_SEG_LEN + 0.4);
    this.tunnelGuideMat = new THREE.MeshStandardMaterial({
      color: '#2dd4bf',
      emissive: '#14b8a6',
      emissiveIntensity: 1.5,
      roughness: 0.3,
    });
    this.tunnelGuideInst = new THREE.InstancedMesh(tunnelGuideGeo, this.tunnelGuideMat, MAX_TUNNEL_SEGS * 2);
    this.tunnelGuideInst.frustumCulled = false;
    this.group.add(this.tunnelGuideInst);

    const tunnelPortalGeo = this.buildTunnelPortalGeo();
    this.tunnelPortalMat = new THREE.MeshStandardMaterial({
      color: '#e2e8f0',
      emissive: '#0f766e',
      emissiveIntensity: 0.28,
      roughness: 0.72,
      metalness: 0.12,
    });
    this.tunnelPortalInst = new THREE.InstancedMesh(tunnelPortalGeo, this.tunnelPortalMat, MAX_TUNNEL_PORTALS);
    this.tunnelPortalInst.castShadow = true;
    this.tunnelPortalInst.receiveShadow = true;
    this.tunnelPortalInst.frustumCulled = false;
    this.group.add(this.tunnelPortalInst);

    // Initial placement at z = 0
    this.update(0, 0, 0, 0.016, 0, 0, new THREE.Color('#b6ddf5'), new THREE.Color('#fff2cf'), new THREE.Vector3(0.45, 0.34, -0.82), 0.0018, 0);
  }

  private buildTunnelShellGeo(): THREE.BufferGeometry {
    const innerR = HALF_ROAD + 1.55; // 14.25m clear inner half-width
    const outerR = innerR + 1.4;
    const wallH = 4.6;
    const archH = 5.0;
    const shape = new THREE.Shape();
    const steps = 16;

    // Outer boundary (left base -> left wall -> outer arch -> right wall -> right base)
    shape.moveTo(-outerR, -0.6);
    shape.lineTo(-outerR, wallH);
    for (let i = 0; i <= steps; i++) {
      const a = Math.PI - (i / steps) * Math.PI;
      shape.lineTo(Math.cos(a) * outerR, wallH + Math.sin(a) * (archH + 1.2));
    }
    shape.lineTo(outerR, -0.6);

    // Inner cutout (right base -> right wall -> inner arch -> left wall -> left base)
    shape.lineTo(innerR, -0.6);
    shape.lineTo(innerR, wallH);
    for (let i = steps; i >= 0; i--) {
      const a = Math.PI - (i / steps) * Math.PI;
      shape.lineTo(Math.cos(a) * innerR, wallH + Math.sin(a) * archH);
    }
    shape.lineTo(-innerR, -0.6);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: TUNNEL_SEG_LEN + 0.8,
      bevelEnabled: false,
      curveSegments: 16,
    });
    geo.translate(0, 0, -(TUNNEL_SEG_LEN + 0.8) * 0.5);
    geo.computeVertexNormals();
    return geo;
  }

  private buildTunnelPortalGeo(): THREE.BufferGeometry {
    const innerR = HALF_ROAD + 1.45;
    const outerW = HALF_ROAD + 5.2;
    const topY = 12.6;
    const shape = new THREE.Shape();
    shape.moveTo(-outerW, -0.6);
    shape.lineTo(-outerW, topY);
    shape.lineTo(outerW, topY);
    shape.lineTo(outerW, -0.6);
    shape.lineTo(innerR, -0.6);
    shape.lineTo(innerR, 4.6);
    for (let i = 16; i >= 0; i--) {
      const a = Math.PI - (i / 16) * Math.PI;
      shape.lineTo(Math.cos(a) * innerR, 4.6 + Math.sin(a) * 5.0);
    }
    shape.lineTo(-innerR, -0.6);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 2.2,
      bevelEnabled: true,
      bevelSize: 0.25,
      bevelThickness: 0.25,
      bevelSegments: 2,
    });
    geo.translate(0, 0, -1.1);
    geo.computeVertexNormals();
    return geo;
  }

  private createRibbonGeometry(segsZ: number, segsX: number): THREE.BufferGeometry {
    const verts = (segsZ + 1) * (segsX + 1);
    const positions = new Float32Array(verts * 3);
    const uvs = new Float32Array(verts * 2);
    const indices: number[] = [];

    for (let iz = 0; iz <= segsZ; iz++) {
      for (let ix = 0; ix <= segsX; ix++) {
        const idx = iz * (segsX + 1) + ix;
        uvs[idx * 2] = ix / segsX;
        uvs[idx * 2 + 1] = iz * 0.45;
      }
    }

    for (let iz = 0; iz < segsZ; iz++) {
      for (let ix = 0; ix < segsX; ix++) {
        const a = iz * (segsX + 1) + ix;
        const b = a + 1;
        const c = a + (segsX + 1);
        const d = c + 1;
        // +ix goes right (+X), +iz goes forward (-Z): (b-a) x (c-a) = +Y (upward facing)
        indices.push(a, b, c);
        indices.push(b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  private buildCurvedPalmTrunkGeo(): THREE.BufferGeometry {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.35, 3.2, 0.1),
      new THREE.Vector3(0.8, 6.8, 0.15),
      new THREE.Vector3(1.1, 10.2, 0.0),
    ]);
    return new THREE.TubeGeometry(curve, 10, 0.24, 7, false);
  }

  private buildPalmCrownGeo(): THREE.BufferGeometry {
    // 7 arching palm fronds merged manually into one crisp BufferGeometry
    const positions: number[] = [];
    const normals: number[] = [];
    const indices: number[] = [];
    let vOff = 0;
    const frondCount = 7;
    const segs = 5;

    for (let f = 0; f < frondCount; f++) {
      const ang = (f / frondCount) * Math.PI * 2;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const perpX = -sin;
      const perpZ = cos;
      const len = 3.8 + (f % 2) * 0.6;
      const droop = 1.9 + (f % 3) * 0.35;

      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const r = t * len;
        const y = Math.sin(t * Math.PI * 0.72) * 1.4 - t * t * droop;
        const w = Math.sin(t * Math.PI) * 0.58;
        const cx = 1.1 + cos * r;
        const cz = sin * r;
        positions.push(cx - perpX * w, 10.1 + y, cz - perpZ * w);
        positions.push(cx + perpX * w, 10.1 + y, cz + perpZ * w);
        normals.push(0, 1, 0, 0, 1, 0);
      }

      for (let s = 0; s < segs; s++) {
        const a = vOff + s * 2;
        indices.push(a, a + 1, a + 2);
        indices.push(a + 1, a + 3, a + 2);
      }
      vOff += (segs + 1) * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  private buildStreetlampPoleGeo(): THREE.BufferGeometry {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 6.2, 0),
      new THREE.Vector3(0.15, 7.3, 0),
      new THREE.Vector3(1.65, 7.65, 0),
    ]);
    return new THREE.TubeGeometry(curve, 10, 0.11, 6, false);
  }

  private updateRibbons(anchorZ: number): void {
    const startZ = anchorZ + BACK_SEGMENTS * SEGMENT_LEN;
    const roadPos = this.roadGeo.attributes.position as THREE.BufferAttribute;
    const roadUv = this.roadGeo.attributes.uv as THREE.BufferAttribute;
    const curbL = this.curbLeftGeo.attributes.position as THREE.BufferAttribute;
    const curbR = this.curbRightGeo.attributes.position as THREE.BufferAttribute;
    const swL = this.leftSidewalkGeo.attributes.position as THREE.BufferAttribute;
    const swR = this.rightSidewalkGeo.attributes.position as THREE.BufferAttribute;
    const terL = this.terrainLeftGeo.attributes.position as THREE.BufferAttribute;
    const sandP = this.sandGeo.attributes.position as THREE.BufferAttribute;

    for (let iz = 0; iz <= ROAD_SEGMENTS; iz++) {
      const z = startZ - iz * SEGMENT_LEN;
      const cx = roadCenterX(z);
      const cy = roadHeightY(z);
      const vCoord = -z / 18; // World-locked UV scrolling so texture NEVER slides!

      for (let ix = 0; ix <= 2; ix++) {
        const idx = iz * 3 + ix;
        const frac = ix / 2;

        // Road surface
        const rx = cx - HALF_ROAD + frac * ROAD_WIDTH;
        roadPos.setXYZ(idx, rx, cy, z);
        roadUv.setXY(idx, frac, vCoord);

        // Left & right curbs
        curbL.setXYZ(idx, cx - HALF_ROAD - CURB_WIDTH + frac * CURB_WIDTH, cy + 0.16, z);
        curbR.setXYZ(idx, cx + HALF_ROAD + frac * CURB_WIDTH, cy + 0.16, z);

        // Sidewalks
        swL.setXYZ(idx, cx - HALF_ROAD - CURB_WIDTH - SIDEWALK_WIDTH + frac * SIDEWALK_WIDTH, cy + 0.18, z);
        swR.setXYZ(idx, cx + HALF_ROAD + CURB_WIDTH + frac * SIDEWALK_WIDTH, cy + 0.18, z);

        // West city ground extending far left to horizon
        const westStart = cx - HALF_ROAD - CURB_WIDTH - SIDEWALK_WIDTH;
        terL.setXYZ(idx, westStart - 220 + frac * 220, cy + 0.1, z);

        // East golden sandy beach sloping down into the reflective coastal water
        const eastStart = cx + HALF_ROAD + CURB_WIDTH + SIDEWALK_WIDTH;
        const beachX = eastStart + frac * 22;
        const beachY = cy + 0.1 - frac * (cy + 1.65);
        sandP.setXYZ(idx, beachX, beachY, z);
      }
    }

    roadPos.needsUpdate = true;
    roadUv.needsUpdate = true;
    this.roadGeo.computeVertexNormals();
    curbL.needsUpdate = true;
    curbR.needsUpdate = true;
    swL.needsUpdate = true;
    swR.needsUpdate = true;
    terL.needsUpdate = true;
    sandP.needsUpdate = true;
    this.curbLeftGeo.computeVertexNormals();
    this.curbRightGeo.computeVertexNormals();
    this.leftSidewalkGeo.computeVertexNormals();
    this.rightSidewalkGeo.computeVertexNormals();
    this.terrainLeftGeo.computeVertexNormals();
    this.sandGeo.computeVertexNormals();

    // Reflective Biscayne Bay ocean ribbon right beside the beach
    const oceanPos = this.oceanGeo.attributes.position as THREE.BufferAttribute;
    const oSegZ = 60;
    const oSegX = 8;
    const oStepZ = (ROAD_SEGMENTS * SEGMENT_LEN) / oSegZ;
    for (let iz = 0; iz <= oSegZ; iz++) {
      const z = startZ - iz * oStepZ;
      const cx = roadCenterX(z);
      const eastStart = cx + HALF_ROAD + CURB_WIDTH + SIDEWALK_WIDTH + 11;
      for (let ix = 0; ix <= oSegX; ix++) {
        const idx = iz * (oSegX + 1) + ix;
        const frac = ix / oSegX;
        oceanPos.setXYZ(idx, eastStart + frac * 560, WATER_LEVEL, z);
      }
    }
    oceanPos.needsUpdate = true;
    this.oceanGeo.computeVertexNormals();
  }

  private updateProps(anchorSlot: number): void {
    // Anchor slots are spaced every 16m along -Z
    const spacingPalm = 14;
    const basePalmSlot = Math.floor(anchorSlot / spacingPalm) - 5;

    for (let i = 0; i < PALM_COUNT; i++) {
      const isRight = i % 2 === 0;
      const slot = basePalmSlot + Math.floor(i / 2);
      const z = slot * spacingPalm;
      const h = hash1D(slot * 7.31 + (isRight ? 3.1 : 11.7));
      const cx = roadCenterX(z);
      const cy = roadHeightY(z);
      if (isInTunnel(z, 8)) {
        _mat4.makeScale(0, 0, 0);
        this.palmTrunkInst.setMatrixAt(i, _mat4);
        this.palmFrondInst.setMatrixAt(i, _mat4);
        continue;
      }
      const off = isRight
        ? HALF_ROAD + CURB_WIDTH + 2.4 + h * 4.5
        : -(HALF_ROAD + CURB_WIDTH + 2.3 + h * 1.4);
      const scale = 0.85 + h * 0.42;
      const rotY = (isRight ? Math.PI : 0) + (h - 0.5) * 1.2;

      _pos.set(cx + off, cy + 0.14, z);
      _euler.set((h - 0.5) * 0.08, rotY, (h - 0.5) * 0.06);
      _quat.setFromEuler(_euler);
      _scale.set(scale, scale, scale);
      _mat4.compose(_pos, _quat, _scale);
      this.palmTrunkInst.setMatrixAt(i, _mat4);
      this.palmFrondInst.setMatrixAt(i, _mat4);

      _color.setHSL(0.35 + (h - 0.5) * 0.05, 0.48, 0.34 + h * 0.1);
      this.palmFrondInst.setColorAt(i, _color);
    }
    this.palmTrunkInst.instanceMatrix.needsUpdate = true;
    this.palmFrondInst.instanceMatrix.needsUpdate = true;
    if (this.palmFrondInst.instanceColor) this.palmFrondInst.instanceColor.needsUpdate = true;

    // Streetlamps alternating both sides
    const spacingLamp = 26;
    const baseLampSlot = Math.floor(anchorSlot / spacingLamp) - 3;
    for (let i = 0; i < LAMP_COUNT; i++) {
      const isRight = i % 2 === 0;
      const slot = baseLampSlot + Math.floor(i / 2);
      const z = slot * spacingLamp;
      if (isInTunnel(z, 6)) {
        _mat4.makeScale(0, 0, 0);
        this.lampPoleInst.setMatrixAt(i, _mat4);
        this.lampBulbInst.setMatrixAt(i, _mat4);
        continue;
      }
      const cx = roadCenterX(z);
      const cy = roadHeightY(z);
      const yaw = roadYaw(z);
      const x = cx + (isRight ? HALF_ROAD + 1.05 : -(HALF_ROAD + 1.05));
      _pos.set(x, cy + 0.14, z);
      _euler.set(0, yaw + (isRight ? Math.PI : 0), 0);
      _quat.setFromEuler(_euler);
      _scale.set(1, 1, 1);
      _mat4.compose(_pos, _quat, _scale);
      this.lampPoleInst.setMatrixAt(i, _mat4);

      // Luminaire bulb at arm tip
      const armOffset = isRight ? -1.65 : 1.65;
      _pos.set(x + Math.cos(yaw) * armOffset, cy + 7.72, z - Math.sin(yaw) * armOffset);
      _quat.identity();
      _mat4.compose(_pos, _quat, _scale);
      this.lampBulbInst.setMatrixAt(i, _mat4);
    }
    this.lampPoleInst.instanceMatrix.needsUpdate = true;
    this.lampBulbInst.instanceMatrix.needsUpdate = true;

    // Art Deco buildings lining Ocean Drive (left side, grounded & rotated with road)
    const decoSpacing = 34;
    const totalDeco = DECO_PER_STYLE * this.decoBuildings.length;
    const baseDecoSlot = Math.floor(anchorSlot / decoSpacing) - 3;
    const counts = new Array(this.decoBuildings.length).fill(0);
    let roofIdx = 0;

    for (let i = 0; i < totalDeco; i++) {
      const slot = baseDecoSlot + i;
      const z = slot * decoSpacing;
      const h1 = hash1D(slot * 13.7 + 1.9);
      const h2 = hash1D(slot * 29.3 + 5.1);
      const style = Math.abs(Math.floor(h1 * this.decoBuildings.length)) % this.decoBuildings.length;
      const idx = counts[style]++;
      if (idx >= DECO_PER_STYLE) continue;

      const bw = 18 + h1 * 12; // depth perpendicular to road
      const bl = 22 + h2 * 8;  // length along road
      const bh = 18 + h1 * 24 + (slot % 3 === 0 ? 12 : 0);
      const cx = roadCenterX(z);
      const cy = roadHeightY(z);
      const yaw = roadYaw(z);
      const distFromRoad = HALF_ROAD + SIDEWALK_WIDTH + 4.5 + bw * 0.5;

      _pos.set(cx - distFromRoad, cy + 0.08, z);
      _euler.set(0, yaw, 0);
      _quat.setFromEuler(_euler);
      _scale.set(bw, bh, bl);
      _mat4.compose(_pos, _quat, _scale);
      this.decoBuildings[style].setMatrixAt(idx, _mat4);

      // Stepped Art Deco ziggurat parapet rooftop
      _pos.set(cx - distFromRoad, cy + 0.08 + bh, z);
      _scale.set(bw * 0.62, 2.8 + h2 * 3.8, bl * 0.56);
      _mat4.compose(_pos, _quat, _scale);
      this.decoRoofs.setMatrixAt(roofIdx++, _mat4);
    }
    _mat4.makeScale(0, 0, 0);
    for (let s = 0; s < this.decoBuildings.length; s++) {
      for (let k = counts[s]; k < DECO_PER_STYLE; k++) {
        this.decoBuildings[s].setMatrixAt(k, _mat4);
      }
      this.decoBuildings[s].instanceMatrix.needsUpdate = true;
    }
    for (; roofIdx < totalDeco; roofIdx++) {
      this.decoRoofs.setMatrixAt(roofIdx, _mat4);
    }
    this.decoRoofs.instanceMatrix.needsUpdate = true;

    // Distant Miami Skyline Glass Towers behind Ocean Drive
    const towerSpacing = 62;
    const baseTowerSlot = Math.floor(anchorSlot / towerSpacing) - 4;
    for (let i = 0; i < TOWER_COUNT; i++) {
      const slot = baseTowerSlot + i;
      const z = slot * towerSpacing;
      const h1 = hash1D(slot * 31.1 + 9.2);
      const h2 = hash1D(slot * 17.7 + 4.4);
      const cx = roadCenterX(z);
      const tw = 24 + h1 * 22;
      const td = 24 + h2 * 18;
      const th = 58 + h1 * 110;
      const distX = HALF_ROAD + 72 + h2 * 64;

      _pos.set(cx - distX, 0, z);
      _euler.set(0, h1 * 0.25, 0);
      _quat.setFromEuler(_euler);
      _scale.set(tw, th, td);
      _mat4.compose(_pos, _quat, _scale);
      this.towerInst.setMatrixAt(i, _mat4);
    }
    this.towerInst.instanceMatrix.needsUpdate = true;

    // Curve chevron markers on the outer right shoulder
    const chevSpacing = 18;
    const baseChevSlot = Math.floor(anchorSlot / chevSpacing) - 3;
    for (let i = 0; i < CHEVRON_COUNT; i++) {
      const slot = baseChevSlot + i;
      const z = slot * chevSpacing;
      if (isInTunnel(z, 4)) {
        _mat4.makeScale(0, 0, 0);
        this.chevronInst.setMatrixAt(i, _mat4);
        continue;
      }
      const cx = roadCenterX(z);
      const cy = roadHeightY(z);
      const yaw = roadYaw(z);
      _pos.set(cx + HALF_ROAD + 0.35, cy + 0.14, z);
      _euler.set(0, yaw, 0);
      _quat.setFromEuler(_euler);
      _scale.set(1, 1, 1);
      _mat4.compose(_pos, _quat, _scale);
      this.chevronInst.setMatrixAt(i, _mat4);
    }
    this.chevronInst.instanceMatrix.needsUpdate = true;

    // Iconic pastel Miami Beach lifeguard towers out on the sand
    const lgSpacing = 95;
    const baseLgSlot = Math.floor(anchorSlot / lgSpacing) - 2;
    const lgPalette = ['#fb7185', '#2dd4bf', '#fbbf24', '#38bdf8', '#f97316'];
    for (let i = 0; i < LIFEGUARD_COUNT; i++) {
      const slot = baseLgSlot + i;
      const z = slot * lgSpacing;
      const h = hash1D(slot * 41.3);
      const cx = roadCenterX(z);
      const cy = roadHeightY(z);
      _pos.set(cx + HALF_ROAD + CURB_WIDTH + SIDEWALK_WIDTH + 4.2 + h * 5.2, cy * 0.55 - 0.12, z);
      _euler.set(0, -0.15 + h * 0.3, 0);
      _quat.setFromEuler(_euler);
      _scale.set(1, 1, 1);
      _mat4.compose(_pos, _quat, _scale);
      this.lifeguardInst.setMatrixAt(i, _mat4);
      _color.set(lgPalette[Math.abs(slot) % lgPalette.length]);
      this.lifeguardInst.setColorAt(i, _color);
    }
    this.lifeguardInst.instanceMatrix.needsUpdate = true;
    if (this.lifeguardInst.instanceColor) this.lifeguardInst.instanceColor.needsUpdate = true;

    // Overhead highway gantry signs recycle seamlessly ahead (skip inside tunnels)
    const span = SIGN_COUNT * 240;
    for (const s of this.signGroups) {
      while (s.baseZ > anchorSlot + 60) s.baseZ -= span;
      while (s.baseZ < anchorSlot - span + 60) s.baseZ += span;
      s.group.visible = !isInTunnel(s.baseZ, 18);
      const cx = roadCenterX(s.baseZ);
      const cy = roadHeightY(s.baseZ);
      const yaw = roadYaw(s.baseZ);
      s.group.position.set(cx, cy, s.baseZ);
      s.group.rotation.y = yaw;
    }

    // Coastal Highway Tunnels (instanced arches hugging road spline + LED lights + glowing guide strips + Art Deco portals)
    let segIdx = 0;
    let guideIdx = 0;
    let portalIdx = 0;
    const minVisibleZ = anchorSlot - 620;
    const maxVisibleZ = anchorSlot + 95;
    const firstTunnelIdx = Math.max(0, Math.floor((TUNNEL_FIRST_Z - maxVisibleZ) / TUNNEL_PERIOD));

    for (let t = firstTunnelIdx; t < firstTunnelIdx + 3; t++) {
      const startZ = TUNNEL_FIRST_Z - t * TUNNEL_PERIOD;
      const endZ = startZ - TUNNEL_LENGTH;
      if (startZ < minVisibleZ) break;
      if (endZ > maxVisibleZ) continue;

      // Entrance & exit portal facades
      for (const pz of [startZ, endZ]) {
        if (portalIdx >= MAX_TUNNEL_PORTALS || pz < minVisibleZ || pz > maxVisibleZ) continue;
        const cx = roadCenterX(pz);
        const cy = roadHeightY(pz);
        const yaw = roadYaw(pz);
        _pos.set(cx, cy, pz);
        _euler.set(0, yaw, 0);
        _quat.setFromEuler(_euler);
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat, _scale);
        this.tunnelPortalInst.setMatrixAt(portalIdx++, _mat4);
      }

      const numSegs = Math.ceil(TUNNEL_LENGTH / TUNNEL_SEG_LEN);
      for (let s = 0; s < numSegs; s++) {
        if (segIdx >= MAX_TUNNEL_SEGS) break;
        const z = startZ - (s + 0.5) * TUNNEL_SEG_LEN;
        if (z < minVisibleZ - TUNNEL_SEG_LEN || z > maxVisibleZ + TUNNEL_SEG_LEN) continue;
        const cx = roadCenterX(z);
        const cy = roadHeightY(z);
        const yaw = roadYaw(z);
        const cosY = Math.cos(yaw);
        const sinY = Math.sin(yaw);

        // Vaulted concrete tunnel arch
        _pos.set(cx, cy, z);
        _euler.set(0, yaw, 0);
        _quat.setFromEuler(_euler);
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat, _scale);
        this.tunnelShellInst.setMatrixAt(segIdx, _mat4);

        // Overhead warm LED light bar under arch crown
        _pos.set(cx, cy + 9.2, z);
        _mat4.compose(_pos, _quat, _scale);
        this.tunnelLightInst.setMatrixAt(segIdx, _mat4);
        segIdx++;

        // Low glowing coastal teal guide rails on both inner tunnel walls
        for (const side of [-1, 1]) {
          if (guideIdx >= MAX_TUNNEL_SEGS * 2) break;
          const off = side * (HALF_ROAD + 1.15);
          _pos.set(cx + cosY * off, cy + 1.35, z - sinY * off);
          _mat4.compose(_pos, _quat, _scale);
          this.tunnelGuideInst.setMatrixAt(guideIdx++, _mat4);
        }
      }
    }

    _mat4.makeScale(0, 0, 0);
    for (let i = segIdx; i < MAX_TUNNEL_SEGS; i++) {
      this.tunnelShellInst.setMatrixAt(i, _mat4);
      this.tunnelLightInst.setMatrixAt(i, _mat4);
    }
    for (let i = guideIdx; i < MAX_TUNNEL_SEGS * 2; i++) {
      this.tunnelGuideInst.setMatrixAt(i, _mat4);
    }
    for (let i = portalIdx; i < MAX_TUNNEL_PORTALS; i++) {
      this.tunnelPortalInst.setMatrixAt(i, _mat4);
    }
    this.tunnelShellInst.instanceMatrix.needsUpdate = true;
    this.tunnelLightInst.instanceMatrix.needsUpdate = true;
    this.tunnelGuideInst.instanceMatrix.needsUpdate = true;
    this.tunnelPortalInst.instanceMatrix.needsUpdate = true;

    // Reflective amber cat's-eye road studs along the center double-yellow divider
    const studSpacing = 8;
    const baseStudSlot = Math.floor(anchorSlot / studSpacing) - 6;
    for (let i = 0; i < STUD_COUNT; i++) {
      const slot = baseStudSlot + i;
      const z = slot * studSpacing;
      const cx = roadCenterX(z);
      const cy = roadHeightY(z);
      const yaw = roadYaw(z);
      _pos.set(cx, cy + 0.04, z);
      _euler.set(0, yaw, 0);
      _quat.setFromEuler(_euler);
      _scale.set(1, 1, 1);
      _mat4.compose(_pos, _quat, _scale);
      this.studInst.setMatrixAt(i, _mat4);
    }
    this.studInst.instanceMatrix.needsUpdate = true;
  }

  public spawnSparks(x: number, y: number, z: number, count = 14): void {
    let spawned = 0;
    for (let i = 0; i < this.sparks.length && spawned < count; i++) {
      const s = this.sparks[i];
      if (s.life <= 0) {
        s.pos.set(x, y, z);
        s.vel.set(
          (Math.random() - 0.5) * 14,
          2.5 + Math.random() * 8,
          (Math.random() - 0.5) * 14
        );
        s.maxLife = 0.25 + Math.random() * 0.28;
        s.life = s.maxLife;
        spawned++;
      }
    }
  }

  public update(
    playerZ: number,
    playerX: number,
    playerSpeedMs: number,
    dt: number,
    elapsed: number,
    wetness: number,
    fogColor: THREE.Color,
    sunColor: THREE.Color,
    sunDir: THREE.Vector3,
    fogDensity: number,
    rainIntensity: number
  ): void {
    // Snap scrolling road ribbon in 5m increments to keep geometry steady
    const anchorZ = Math.round(playerZ / SEGMENT_LEN) * SEGMENT_LEN;
    if (anchorZ !== this.lastAnchorSlot) {
      this.lastAnchorSlot = anchorZ;
      this.updateRibbons(anchorZ);
      this.updateProps(anchorZ);
    }

    // Wet road PBR roughness/envMap modulation (clean asphalt without planar reflection overlay)
    this.roadMat.roughness = THREE.MathUtils.lerp(0.92, 0.30, wetness);
    this.roadMat.envMapIntensity = THREE.MathUtils.lerp(0.75, 1.45, wetness);

    // Night/dusk/storm emissive glow on Miami buildings & streetlamps
    const nightFactor = THREE.MathUtils.clamp(wetness * 0.75 + (1 - sunDir.y * 2.1) * 0.9, 0, 1);
    const decoEmissive = 0.1 + nightFactor * 1.15;
    for (const m of this.decoMaterials) {
      m.emissiveIntensity = decoEmissive;
    }
    this.towerMat.emissiveIntensity = 0.14 + nightFactor * 1.2;
    this.lampBulbMat.emissiveIntensity = 0.25 + nightFactor * 2.8;
    for (const s of this.signGroups) {
      s.mat.emissiveIntensity = 0.1 + nightFactor * 0.75;
    }

    // Update ocean shader
    this.oceanUniforms.uTime.value = elapsed;
    this.oceanUniforms.uFogColor.value.copy(fogColor);
    this.oceanUniforms.uSunColor.value.copy(sunColor);
    this.oceanUniforms.uSunDir.value.copy(sunDir);
    this.oceanUniforms.uFogDensity.value = fogDensity;
    this.oceanUniforms.uSkyColor.value.copy(fogColor).lerp(sunColor, 0.2);

    // Update collectible embossed gold coins ($100)
    for (let i = 0; i < this.coins.length; i++) {
      const c = this.coins[i];
      if (c.z > playerZ + 22) {
        c.z -= Math.floor(COIN_COUNT / 4) * 48;
        const seed = Math.floor(Math.abs(c.z) / 30);
        c.lane = Math.floor(hash1D(seed * 17.3 + 1.1) * 6);
        c.x = roadCenterX(c.z) + LANE_OFFSETS[c.lane];
        c.active = true;
      }
      if (c.active) {
        const y = roadHeightY(c.z) + 1.05 + Math.sin(elapsed * 3.4 + i) * 0.2;
        _pos.set(c.x, y, c.z);
        _euler.set(0, elapsed * 2.8 + i * 0.5, 0);
        _quat.setFromEuler(_euler);
        _scale.set(1, 1, 1);
      } else {
        _pos.set(0, -100, 0);
        _quat.identity();
        _scale.set(0, 0, 0);
      }
      _mat4.compose(_pos, _quat, _scale);
      this.coinInst.setMatrixAt(i, _mat4);
    }
    this.coinInst.instanceMatrix.needsUpdate = true;

    // Update collectible green $500 dollar stacks
    for (let i = 0; i < this.dollars.length; i++) {
      const d = this.dollars[i];
      if (d.z > playerZ + 22) {
        d.z -= DOLLAR_COUNT * 44;
        d.lane = i % 2 === 0
          ? Math.floor(hash1D(Math.abs(d.z) * 0.29) * 3)
          : 3 + Math.floor(hash1D(Math.abs(d.z) * 0.43) * 3);
        d.x = roadCenterX(d.z) + LANE_OFFSETS[d.lane];
        d.active = true;
      }
      if (d.active) {
        const y = roadHeightY(d.z) + 1.2 + Math.sin(elapsed * 3.0 + i * 1.1) * 0.24;
        _pos.set(d.x, y, d.z);
        _euler.set(0.18, elapsed * 2.1 + i * 0.9, Math.sin(elapsed * 2 + i) * 0.14);
        _quat.setFromEuler(_euler);
        _scale.set(1, 1, 1);
      } else {
        _pos.set(0, -100, 0);
        _quat.identity();
        _scale.set(0, 0, 0);
      }
      _mat4.compose(_pos, _quat, _scale);
      this.dollarInst.setMatrixAt(i, _mat4);
    }
    this.dollarInst.instanceMatrix.needsUpdate = true;

    // Tunnel ceiling lights & guide strips brighten dynamically inside the bore
    const inTunnel = tunnelFactor(playerZ);
    this.tunnelLightMat.emissiveIntensity = 1.65 + inTunnel * 1.45 + nightFactor * 0.65;
    this.tunnelGuideMat.emissiveIntensity = 1.1 + inTunnel * 1.35 + nightFactor * 0.55;

    // Rain streaks (sheltered cleanly when bypassing through a tunnel)
    const shelteredRain = rainIntensity * (1 - inTunnel * 0.96);
    if (shelteredRain > 0.02) {
      this.rainLines.visible = true;
      this.rainMat.opacity = shelteredRain * 0.52;
      const posAttr = this.rainGeo.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const fallSpeed = 32;
      const windX = -3.8 * rainIntensity;
      const streakLen = 1.6 + rainIntensity * 1.1;
      for (let i = 0; i < RAIN_COUNT; i++) {
        let rx = this.rainSeeds[i * 3];
        let ry = this.rainSeeds[i * 3 + 1] - fallSpeed * dt;
        let rz = this.rainSeeds[i * 3 + 2] + playerSpeedMs * dt * 0.65;
        rx += windX * dt;
        if (ry < 0) ry += 28;
        if (rx < -38) rx += 76;
        if (rz > 16) rz -= 104;
        this.rainSeeds[i * 3] = rx;
        this.rainSeeds[i * 3 + 1] = ry;
        this.rainSeeds[i * 3 + 2] = rz;
        const wx = playerX + rx;
        const wy = roadHeightY(playerZ + rz) + ry;
        const wz = playerZ + rz;
        const idx = i * 6;
        arr[idx] = wx;
        arr[idx + 1] = wy;
        arr[idx + 2] = wz;
        arr[idx + 3] = wx - windX * 0.04;
        arr[idx + 4] = wy + streakLen;
        arr[idx + 5] = wz + Math.min(2.2, playerSpeedMs * 0.03);
      }
      posAttr.needsUpdate = true;
    } else {
      this.rainLines.visible = false;
    }

    // Impact sparks pool update
    let sparksDirty = false;
    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i];
      if (s.life > 0) {
        s.life -= dt;
        s.vel.y -= 24 * dt;
        s.pos.addScaledVector(s.vel, dt);
        const sc = Math.max(0, s.life / s.maxLife);
        _euler.set(0, Math.atan2(s.vel.x, s.vel.z), 0);
        _quat.setFromEuler(_euler);
        _scale.set(sc, sc, sc * 1.6);
        _mat4.compose(s.pos, _quat, _scale);
        this.sparkInst.setMatrixAt(i, _mat4);
        sparksDirty = true;
      } else if (s.life !== -999) {
        s.life = -999;
        _mat4.makeScale(0, 0, 0);
        this.sparkInst.setMatrixAt(i, _mat4);
        sparksDirty = true;
      }
    }
    if (sparksDirty) {
      this.sparkInst.instanceMatrix.needsUpdate = true;
    }
  }

  /**
   * Renders true planar reflection across the coastal Biscayne Bay water plane into a WebGLRenderTarget.
   * Skipped cleanly on software WebGL for speed while keeping sky/sun sheen via the ocean shader.
   */
  public renderPlanarReflection(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    mainCamera: THREE.PerspectiveCamera,
    planeY = WATER_LEVEL
  ): void {
    if (this.isSoftwareGl || !this.reflectionTarget) {
      this.oceanUniforms.uHasReflection.value = 0;
      return;
    }

    this.oceanMesh.visible = false;

    const cam = this.reflectionCamera;
    cam.copy(mainCamera);
    cam.position.y = 2 * planeY - mainCamera.position.y;

    // Reflect forward look direction vertically around the water surface
    _pos.set(0, 0, -1).applyQuaternion(mainCamera.quaternion).add(mainCamera.position);
    _pos.y = 2 * planeY - _pos.y;
    cam.up.set(0, 1, 0);
    cam.lookAt(_pos);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();

    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(this.reflectionTarget);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.setRenderTarget(prevTarget);

    this.oceanMesh.visible = true;
    this.oceanUniforms.uHasReflection.value = 1;
  }

  public dispose(): void {
    this.reflectionTarget?.dispose();
    this.roadGeo.dispose();
    this.roadMat.dispose();
    this.leftSidewalkGeo.dispose();
    this.rightSidewalkGeo.dispose();
    this.sandGeo.dispose();
    this.oceanGeo.dispose();
    this.oceanMat.dispose();
    this.curbLeftGeo.dispose();
    this.curbRightGeo.dispose();
    this.terrainLeftGeo.dispose();
    this.rainGeo.dispose();
    this.rainMat.dispose();
    this.dollarInst.geometry.dispose();
    this.studInst.geometry.dispose();
    this.tunnelShellInst.geometry.dispose();
    this.tunnelLightInst.geometry.dispose();
    this.tunnelGuideInst.geometry.dispose();
    this.tunnelPortalInst.geometry.dispose();
    (this.tunnelShellInst.material as THREE.Material).dispose();
    this.tunnelLightMat.dispose();
    this.tunnelGuideMat.dispose();
    this.tunnelPortalMat.dispose();
  }
}
