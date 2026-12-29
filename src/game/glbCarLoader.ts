import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { CarSpec } from './types';

export interface LoadedGlbCar {
  group: THREE.Group;
  paintMaterials: THREE.MeshPhysicalMaterial[];
  rimMaterials: THREE.MeshStandardMaterial[];
  wheelNodes: { node: THREE.Object3D; isFront: boolean }[];
}

const modelCache = new Map<string, Promise<THREE.Group>>();
let sharedLoader: GLTFLoader | null = null;

function getLoader(): GLTFLoader {
  if (sharedLoader) return sharedLoader;
  const loader = new GLTFLoader();
  loader.setCrossOrigin('anonymous');
  const draco = new DRACOLoader();
  draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');
  draco.preload();
  loader.setDRACOLoader(draco);
  sharedLoader = loader;
  return loader;
}

function fetchRawGlb(url: string): Promise<THREE.Group> {
  const existing = modelCache.get(url);
  if (existing) return existing;

  const p = new Promise<THREE.Group>((resolve, reject) => {
    const loader = getLoader();
    const timer = window.setTimeout(() => {
      reject(new Error('GLB load timed out'));
    }, 15000);

    loader.load(
      url,
      (gltf) => {
        window.clearTimeout(timer);
        resolve(gltf.scene);
      },
      undefined,
      (err) => {
        window.clearTimeout(timer);
        modelCache.delete(url);
        reject(err);
      }
    );
  });

  modelCache.set(url, p);
  return p;
}

/**
 * Loads an external .glb car model from the internet, normalizes scale/orientation
 * so wheels sit flush at Y = 0 facing -Z, and extracts paint/wheel hooks.
 */
export async function loadNormalizedGlbCar(
  url: string,
  spec: CarSpec
): Promise<LoadedGlbCar> {
  const rawTemplate = await fetchRawGlb(url);
  const clone = rawTemplate.clone(true);

  const wrapper = new THREE.Group();
  const paintMaterials: THREE.MeshPhysicalMaterial[] = [];
  const rimMaterials: THREE.MeshStandardMaterial[] = [];
  const wheelNodes: { node: THREE.Object3D; isFront: boolean }[] = [];

  // Normalize scale to match CarSpec target length
  const rawBox = new THREE.Box3().setFromObject(clone);
  const rawSize = new THREE.Vector3();
  const rawCenter = new THREE.Vector3();
  rawBox.getSize(rawSize);
  rawBox.getCenter(rawCenter);

  const horizLongest = Math.max(rawSize.x, rawSize.z);
  const scale = horizLongest > 0.01 ? spec.length / horizLongest : 1;

  // Rotate +90° if model length is along X instead of Z
  if (rawSize.x > rawSize.z * 1.2) {
    clone.rotation.y = Math.PI / 2;
  }

  clone.scale.setScalar(scale);
  clone.updateMatrixWorld(true);

  // Recompute box after rotation/scale so bottom sits exactly at Y = 0 and centered on XZ
  const normBox = new THREE.Box3().setFromObject(clone);
  const normCenter = new THREE.Vector3();
  normBox.getCenter(normCenter);
  clone.position.set(-normCenter.x, -normBox.min.y, -normCenter.z);
  wrapper.add(clone);

  // Clone & tag materials so paint/rim swatches work live on real GLB models
  clone.traverse((child) => {
    const lowerName = (child.name || '').toLowerCase();

    // Common wheel naming conventions (e.g. Three.js ferrari.glb uses wheel_fl, wheel_fr, wheel_rl, wheel_rr)
    if (
      (lowerName.includes('wheel_fl') ||
        lowerName.includes('wheel_fr') ||
        lowerName.includes('wheel_rl') ||
        lowerName.includes('wheel_rr') ||
        lowerName === 'fl' ||
        lowerName === 'fr' ||
        lowerName === 'rl' ||
        lowerName === 'rr') &&
      !child.name.toLowerCase().includes('brake')
    ) {
      const isFront = lowerName.includes('f');
      wheelNodes.push({ node: child, isFront });
    }

    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const matName = Array.isArray(mesh.material)
        ? ''
        : ((mesh.material?.name || '') as string).toLowerCase();

      if (
        !Array.isArray(mesh.material) &&
        (matName.includes('body') ||
          matName.includes('paint') ||
          matName.includes('carpaint') ||
          lowerName === 'body')
      ) {
        const clonedMat = new THREE.MeshPhysicalMaterial({
          color: (mesh.material as THREE.MeshStandardMaterial).color?.clone() ?? new THREE.Color(spec.defaultColor),
          metalness: 0.72,
          roughness: 0.2,
          clearcoat: 1.0,
          clearcoatRoughness: 0.06,
          reflectivity: 1.0,
        });
        mesh.material = clonedMat;
        paintMaterials.push(clonedMat);
      } else if (
        !Array.isArray(mesh.material) &&
        (matName.includes('rim') || matName.includes('alloy') || lowerName.includes('rim'))
      ) {
        const m = (mesh.material as THREE.MeshStandardMaterial).clone();
        mesh.material = m;
        rimMaterials.push(m);
      } else if (!Array.isArray(mesh.material) && matName.includes('glass')) {
        mesh.material = new THREE.MeshPhysicalMaterial({
          color: '#0e1824',
          metalness: 0.1,
          roughness: 0.05,
          transparent: true,
          opacity: 0.72,
          clearcoat: 1.0,
        });
      }
    }
  });

  return { group: wrapper, paintMaterials, rimMaterials, wheelNodes };
}
