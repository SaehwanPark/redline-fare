import * as THREE from 'three';
import type { LandmarkDef } from '../shared/city-pack';

export interface BuiltLandmarks {
  readonly group: THREE.Group;
  setNightGlow(factor01: number): void;
  dispose(): void;
}

/**
 * Builds recognizable multi-part silhouettes for City Data Pack landmarks with shared
 * emissive accent materials so Boathouse Row, City Hall, Chinatown Gate, 30th St Station,
 * Art Museum, and Independence Hall stay within a minimal draw-call budget.
 * Zero city names or coordinates are hardcoded here.
 */
export function buildLandmarks(landmarks: readonly LandmarkDef[]): BuiltLandmarks {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const glowMaterials: THREE.MeshStandardMaterial[] = [];

  const registerMat = (
    mat: THREE.MeshStandardMaterial,
    isGlow = false,
  ): THREE.MeshStandardMaterial => {
    disposables.push(mat);
    if (isGlow) glowMaterials.push(mat);
    return mat;
  };

  const registerGeom = <T extends THREE.BufferGeometry>(geom: T): T => {
    disposables.push(geom);
    return geom;
  };

  for (const lm of landmarks) {
    const root = new THREE.Group();
    root.position.set(lm.x, 0, lm.z);
    root.rotation.y = lm.yawRad;

    const primary = registerMat(
      new THREE.MeshStandardMaterial({
        color: lm.primaryColorHex,
        roughness: 0.72,
        metalness: 0.14,
      }),
    );
    const accent = registerMat(
      new THREE.MeshStandardMaterial({
        color: lm.accentColorHex,
        roughness: 0.52,
        metalness: 0.25,
      }),
    );
    const glow = registerMat(
      new THREE.MeshStandardMaterial({
        color: lm.nightEmissiveHex ?? 0xfef08a,
        emissive: lm.nightEmissiveHex ?? 0xfbbf24,
        emissiveIntensity: 0.18,
        roughness: 0.35,
      }),
      true,
    );

    const w = lm.halfWidthX * 2;
    const l = lm.halfLengthZ * 2;
    const h = lm.heightM;

    if (lm.kind === 'city_hall') {
      // Tiered base + central mansard block + iconic clock tower + William Penn pinnacle
      const base = new THREE.Mesh(registerGeom(new THREE.BoxGeometry(w, h * 0.28, l)), primary);
      base.position.y = h * 0.14;
      base.castShadow = true;
      base.receiveShadow = true;

      const mansard = new THREE.Mesh(
        registerGeom(new THREE.BoxGeometry(w * 0.96, h * 0.08, l * 0.96)),
        accent,
      );
      mansard.position.y = h * 0.31;

      const tower = new THREE.Mesh(
        registerGeom(new THREE.BoxGeometry(w * 0.3, h * 0.52, l * 0.3)),
        primary,
      );
      tower.position.y = h * 0.58;
      tower.castShadow = true;

      const clockBand = new THREE.Mesh(
        registerGeom(new THREE.BoxGeometry(w * 0.32, h * 0.08, l * 0.32)),
        glow,
      );
      clockBand.position.y = h * 0.74;

      const spire = new THREE.Mesh(
        registerGeom(new THREE.ConeGeometry(w * 0.18, h * 0.18, 4)),
        accent,
      );
      spire.rotation.y = Math.PI * 0.25;
      spire.position.y = h * 0.91;

      root.add(base, mansard, tower, clockBand, spire);
    } else if (lm.kind === 'art_museum') {
      // Neoclassical terrace plinth + central pediment pavilion + flanking wings
      const plinth = new THREE.Mesh(registerGeom(new THREE.BoxGeometry(w, h * 0.24, l)), accent);
      plinth.position.y = h * 0.12;
      const mainHall = new THREE.Mesh(
        registerGeom(new THREE.BoxGeometry(w * 0.9, h * 0.58, l * 0.72)),
        primary,
      );
      mainHall.position.y = h * 0.52;
      mainHall.castShadow = true;
      const pediment = new THREE.Mesh(
        registerGeom(new THREE.BoxGeometry(w * 0.34, h * 0.2, l * 0.85)),
        glow,
      );
      pediment.position.y = h * 0.82;
      root.add(plinth, mainHall, pediment);
    } else if (lm.kind === 'boathouse_row') {
      // Row of 6 gabled riverfront boathouses with iconic illuminated roofline trim at night
      const count = 6;
      const span = l;
      const houseLen = (span / count) * 0.84;
      const houseGeom = registerGeom(new THREE.BoxGeometry(w * 0.82, h * 0.68, houseLen));
      const roofGeom = registerGeom(new THREE.ConeGeometry(w * 0.6, h * 0.42, 4));
      const trimGeom = registerGeom(new THREE.BoxGeometry(w * 0.88, 0.55, houseLen * 1.02));
      // Each row repeats the same geometry and material. Keep the trim separate
      // so all six rooflines still respond to the time-of-day glow together.
      const houses = new THREE.InstancedMesh(houseGeom, primary, count);
      const roofs = new THREE.InstancedMesh(roofGeom, accent, count);
      const trims = new THREE.InstancedMesh(trimGeom, glow, count);
      const transform = new THREE.Matrix4();
      for (let i = 0; i < count; i += 1) {
        const zOff = -span * 0.5 + ((i + 0.5) / count) * span;
        houses.setMatrixAt(i, transform.makeTranslation(0, h * 0.34, zOff));
        roofs.setMatrixAt(
          i,
          transform.makeRotationY(Math.PI * 0.25).setPosition(0, h * 0.82, zOff),
        );
        trims.setMatrixAt(i, transform.makeTranslation(0, h * 0.66, zOff));
      }
      root.add(houses, roofs, trims);
      disposables.push(houses, roofs, trims);
    } else if (lm.kind === 'station_30th') {
      // Monumental limestone box + illuminated arched window colonnade band
      const body = new THREE.Mesh(registerGeom(new THREE.BoxGeometry(w, h * 0.88, l)), primary);
      body.position.y = h * 0.44;
      body.castShadow = true;
      const cornice = new THREE.Mesh(
        registerGeom(new THREE.BoxGeometry(w * 1.06, h * 0.14, l * 1.03)),
        accent,
      );
      cornice.position.y = h * 0.9;
      const windowBand = new THREE.Mesh(
        registerGeom(new THREE.BoxGeometry(w * 1.02, h * 0.36, l * 0.84)),
        glow,
      );
      windowBand.position.y = h * 0.52;
      root.add(body, cornice, windowBand);
    } else if (lm.kind === 'chinatown_gate') {
      // Two tall crimson pillars flanking the street + tiered ornate overhead arch
      const pillarOffset = Math.max(6.2, w * 0.44);
      const pillarGeom = registerGeom(new THREE.CylinderGeometry(0.65, 0.78, h * 0.72, 10));
      const leftPillar = new THREE.Mesh(pillarGeom, primary);
      leftPillar.position.set(-pillarOffset, h * 0.36, 0);
      const rightPillar = new THREE.Mesh(pillarGeom, primary);
      rightPillar.position.set(pillarOffset, h * 0.36, 0);

      const lowerBeam = new THREE.Mesh(
        registerGeom(new THREE.BoxGeometry(pillarOffset * 2 + 2.6, 1.4, l * 0.95)),
        primary,
      );
      lowerBeam.position.set(0, h * 0.64, 0);
      const upperRoof = new THREE.Mesh(
        registerGeom(new THREE.BoxGeometry(pillarOffset * 2 + 4.4, 1.15, l * 1.35)),
        accent,
      );
      upperRoof.position.set(0, h * 0.82, 0);
      const lanternBand = new THREE.Mesh(
        registerGeom(new THREE.BoxGeometry(pillarOffset * 1.6, 0.65, l * 1.1)),
        glow,
      );
      lanternBand.position.set(0, h * 0.73, 0);
      root.add(leftPillar, rightPillar, lowerBeam, upperRoof, lanternBand);
    } else {
      // Independence Hall: red-brick Georgian hall + crisp white clock steeple
      const hall = new THREE.Mesh(registerGeom(new THREE.BoxGeometry(w, h * 0.34, l)), primary);
      hall.position.y = h * 0.17;
      hall.castShadow = true;
      const steepleBase = new THREE.Mesh(
        registerGeom(new THREE.BoxGeometry(w * 0.24, h * 0.32, l * 0.36)),
        accent,
      );
      steepleBase.position.y = h * 0.48;
      const clock = new THREE.Mesh(
        registerGeom(new THREE.BoxGeometry(w * 0.26, h * 0.11, l * 0.38)),
        glow,
      );
      clock.position.y = h * 0.58;
      const spire = new THREE.Mesh(
        registerGeom(new THREE.ConeGeometry(w * 0.12, h * 0.36, 8)),
        accent,
      );
      spire.position.y = h * 0.82;
      root.add(hall, steepleBase, clock, spire);
    }

    group.add(root);
  }

  return {
    group,
    setNightGlow(factor01: number): void {
      const intensity = 0.12 + factor01 * 2.35;
      for (let i = 0; i < glowMaterials.length; i += 1) {
        glowMaterials[i]!.emissiveIntensity = intensity;
      }
    },
    dispose(): void {
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}
