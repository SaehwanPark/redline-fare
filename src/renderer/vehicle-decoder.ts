import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import basisCode from 'three/addons/libs/basis/basis_transcoder.js?url';
import basisWasm from 'three/addons/libs/basis/basis_transcoder.wasm?url';
import type { ActiveRenderer } from './create-renderer';

export type SurfaceMaps = { grain: THREE.Texture; finish: THREE.Texture };

export async function decodeModel(data: ArrayBuffer) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene } = await loader.parseAsync(data, '');
  return scene;
}

export function releaseModel(root: THREE.Object3D) {
  const owned = new Set<THREE.Material | THREE.BufferGeometry>();
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      owned.add(o.geometry);
      if (Array.isArray(o.material)) for (const m of o.material) owned.add(m);
      else owned.add(o.material);
    }
  });
  for (const item of owned) item.dispose();
}

export async function decodeMaps(
  renderer: ActiveRenderer,
  grain: ArrayBuffer,
  finish: ArrayBuffer,
  signal: AbortSignal,
) {
  // Vite emits both transcoder files relative to the current build. Its
  // optimized dependency URLs differ between the dev server and a static ZIP.
  const manager = new THREE.LoadingManager().setURLModifier((url) =>
    url.endsWith('.wasm') ? basisWasm : basisCode,
  );
  const loader = new KTX2Loader(manager).setTranscoderPath('basis/').setWorkerLimit(1);
  renderer.detectTextures(loader);
  function parse(bytes: ArrayBuffer) {
    return new Promise<THREE.CompressedTexture>((resolve, reject) =>
      loader.parse(bytes, resolve, reject),
    );
  }
  let color: THREE.Texture | undefined, data: THREE.Texture | undefined;
  try {
    color = await parse(grain);
    signal.throwIfAborted();
    data = await parse(finish);
    signal.throwIfAborted();
    if (
      color.colorSpace !== THREE.SRGBColorSpace ||
      data.colorSpace === THREE.SRGBColorSpace ||
      !color.mipmaps?.length ||
      !data.mipmaps?.length
    )
      throw Error('Wrong surface data');
    color.flipY = data.flipY = false;
    data.colorSpace = THREE.NoColorSpace;
    return { grain: color, finish: data };
  } catch (error) {
    color?.dispose();
    data?.dispose();
    throw error;
  } finally {
    loader.dispose();
  }
}
