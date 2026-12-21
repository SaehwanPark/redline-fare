import * as THREE from 'three';
import type { RendererController } from '../../src/renderer/renderer-controller';

// Replace just the protected object on a frozen frame. Keep the depth
// test, projection, body, roads, structures and the HUD in both passes.
export function maskPass(renderer: RendererController) {
  const { scene } = renderer['built'];
  const camera = renderer['cameraRig'].camera;
  const mask = new THREE.MeshBasicMaterial({
    color: 0xff00ff,
    side: THREE.DoubleSide,
    fog: false,
    toneMapped: false,
  });
  const signs = scene.children.filter(
    (o) =>
      o instanceof THREE.Mesh &&
      o.material instanceof THREE.MeshBasicMaterial &&
      o.material.map?.image instanceof HTMLCanvasElement &&
      o.material.map.image.width === 1024 &&
      o.material.map.image.height === 1024 &&
      o.geometry.getAttribute('uv').getX(1) > 0.98,
  );
  return (target: 'sign' | 'exit' | 'ghost', bare: boolean) => {
    if (target === 'sign' && signs.length !== 1) throw Error('Sign atlas count ' + signs.length);
    const mesh =
      target === 'sign'
        ? signs[0]
        : target === 'exit'
          ? renderer['marks']?.['mesh']
          : renderer['ghostCar']?.mesh;
    if (!(mesh instanceof THREE.Mesh) || !mesh.visible) throw Error('No visible ' + target);
    const trees = scene.children.filter(
      (o) => o instanceof THREE.InstancedMesh && o.visible && o.count > 0,
    );
    const mat = mesh.material;
    mesh.material = mask;
    for (const tree of trees) tree.visible = !bare;
    try {
      renderer['renderer'].render(scene, camera);
    } finally {
      mesh.material = mat;
      for (const tree of trees) tree.visible = true;
    }
    return trees.length;
  };
}
