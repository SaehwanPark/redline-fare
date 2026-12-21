import * as THREE from 'three';
import type { CurbZoneVisual } from '../shared/phase2-types';
import { createStopIcon, createStopPad } from './textures';

/** The pad follows the actual stop rectangle. The upright sign never inherits
 * its length, so a long stop cannot turn the marker into a wall. */
export class CurbMarker {
  private anchor?: Readonly<CurbZoneVisual>;
  private readonly pickup = createStopIcon(true);
  private readonly drop = createStopIcon(false);
  private readonly pad = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: createStopPad(),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  private readonly sign = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: this.pickup,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );

  constructor(group: THREE.Group) {
    this.sign.center.set(0.5, 0);
    this.pad.visible = this.sign.visible = false;
    this.pad.renderOrder = 1;
    this.sign.renderOrder = 2;
    group.add(this.pad, this.sign);
  }

  update(zone: Readonly<CurbZoneVisual>, x: number, z: number, time: number) {
    this.pad.visible = this.sign.visible = zone.active;
    if (!zone.active) return;
    // Dispatch retains the zone for the full approach. Only the pulse
    // and apparent size change while driving towards that anchor.
    if (this.anchor !== zone) {
      this.anchor = zone;
      const pickup = zone.purpose === 'pickup';
      this.pad.position.set(zone.x, 0.063, zone.z);
      this.pad.rotation.y = zone.yawRad;
      this.pad.scale.set(zone.widthM, 1, zone.lengthM);
      this.pad.material.color.setHex(pickup ? 0x4acfff : 0x47f7ae);
      const side = zone.widthM * 0.453;
      this.sign.position.x = zone.x + Math.cos(zone.yawRad) * side;
      this.sign.position.z = zone.z - Math.sin(zone.yawRad) * side;
      this.sign.material.map = pickup ? this.pickup : this.drop;
    }
    this.pad.material.opacity = 0.915 + 0.072 * Math.sin(time * 3);
    const dx = zone.x - x,
      dz = zone.z - z;
    const size = Math.max(1.52, Math.min(5.6, Math.sqrt(dx * dx + dz * dz) * 0.085));
    if (size === this.sign.scale.x) return;
    this.sign.position.y = 0.94 + size * 0.24;
    this.sign.scale.set(size, size, 1);
  }

  dispose() {
    this.pad.material.map?.dispose();
    this.pad.material.dispose();
    this.pad.geometry.dispose();
    this.pickup.dispose();
    this.drop.dispose();
    this.sign.material.dispose();
  }
}
