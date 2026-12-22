import type { Mesh } from 'three';
import type {} from './tyre-view';

type Vertex = {
  input: number;
  storage: number;
  integer: boolean;
  submitted: number;
  failed: number;
  errors: number[];
};
declare global {
  interface Window {
    skylineDraw?: Vertex;
  }
}

// A rejected WebGL draw still contributes to the renderer's call count.
// Check the real shader input and its binding, then read the WebGL status.
export function observeSkylineGL(bindingControl: boolean) {
  Object.defineProperty(navigator, 'gpu', { value: undefined });
  const proto = WebGL2RenderingContext.prototype;
  const original = proto.drawArrays;
  const known = new WeakMap<WebGLProgram, boolean>();
  proto.drawArrays = function (mode, offset, count) {
    const program = this.getParameter(this.CURRENT_PROGRAM) as WebGLProgram;
    if (!known.has(program)) {
      const slot = this.getAttribLocation(program, 'building');
      known.set(program, slot !== -1);
      if (slot !== -1) {
        const n = this.getProgramParameter(program, this.ACTIVE_ATTRIBUTES);
        const attrs = Array.from({ length: n }, (_, i) => this.getActiveAttrib(program, i)!);
        const input = attrs.find((a) => a.name === 'building')!.type;
        const storage = this.getVertexAttrib(slot, this.VERTEX_ATTRIB_ARRAY_TYPE);
        const integer = this.getVertexAttrib(slot, this.VERTEX_ATTRIB_ARRAY_INTEGER);
        if (window.skylineDraw) throw Error('Multiple skyline programs');
        window.skylineDraw = { input, storage, integer, submitted: 0, failed: 0, errors: [] };
      }
    }
    if (!known.get(program)) return original.call(this, mode, offset, count);
    if (this.getError() !== this.NO_ERROR) throw Error('Error before skyline draw');
    const probe = window.skylineDraw!;
    if (bindingControl) {
      // Positive control on 1.36.1 only. Reuse its bytes and its signed
      // int shader. The only attribute values are 0 and 1. Restore the VAO
      // immediately after the draw. No production build uses this override.
      const slot = this.getAttribLocation(program, 'building');
      const old = this.getParameter(this.ARRAY_BUFFER_BINDING);
      if (
        probe.input !== this.INT ||
        probe.storage !== this.UNSIGNED_BYTE ||
        probe.integer ||
        this.getVertexAttrib(slot, this.VERTEX_ATTRIB_ARRAY_SIZE) !== 1 ||
        this.getVertexAttrib(slot, this.VERTEX_ATTRIB_ARRAY_STRIDE) !== 0 ||
        this.getVertexAttribOffset(slot, this.VERTEX_ATTRIB_ARRAY_POINTER) !== 0
      )
        throw Error('Unexpected legacy binding');
      this.bindBuffer(
        this.ARRAY_BUFFER,
        this.getVertexAttrib(slot, this.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING),
      );
      this.vertexAttribIPointer(slot, 1, this.BYTE, 0, 0);
      try {
        original.call(this, mode, offset, count);
      } finally {
        this.vertexAttribPointer(slot, 1, this.UNSIGNED_BYTE, false, 0, 0);
        this.bindBuffer(this.ARRAY_BUFFER, old);
      }
    } else original.call(this, mode, offset, count);
    probe.submitted++;
    const code = this.getError();
    if (code !== this.NO_ERROR) {
      probe.failed++;
      if (!probe.errors.includes(code)) probe.errors.push(code);
    }
  };
}

// Capture the normal HUD with Playwright first. Never advance physics or the
// camera between disabling the steel, disabling the buildings and restoring.
export function skylineLayers() {
  const ctrl = window.zipRenderer!;
  const sim = window.stanceCity!.sim;
  const rd = ctrl['renderer'];
  const scene = ctrl['built'].scene;
  const camera = ctrl['cameraRig'].camera;
  const found: Mesh[] = [];
  scene.traverseVisible((o) => {
    const m = o as Mesh;
    if (m.isMesh && m.geometry.hasAttribute('building')) found.push(m);
  });
  if (found.length !== 1) throw Error('Missing skyline draw');
  const sky = found[0]!;
  const geo = sky.geometry;
  const weights = geo.getAttribute('building');
  const split = weights.array.indexOf(0);
  const count = weights.count;
  if (split <= 0 || split % 3 || split >= count || count !== geo.getAttribute('position').count)
    throw Error('Missing steel or facade triangles');
  if (!weights.array.every((n, i) => n === Number(i < split)))
    throw Error('Unexpected skyline layer');
  const v = sim.getSnapshot();
  const state = {
    car: sim.getPreset().id,
    tick: v.tick,
    pos: { ...v.position },
    rotation: { ...v.rotation },
    speed: v.speedKmh,
    impacts: v.totalCollisions,
    view: camera.matrixWorld.toArray(),
    fov: camera.fov,
  };
  const backend = rd.backendName;
  const calls = rd.getDrawCalls();
  const scale = ctrl['drs'].getScale();
  const canvas = document.createElement('canvas');
  canvas.width = rd.domElement.width;
  canvas.height = rd.domElement.height;
  if (canvas.width !== 1280 || canvas.height !== 720) throw Error('Unexpected skyline dimensions');
  const ctx = canvas.getContext('2d')!;
  const { start, count: end } = geo.drawRange;
  const probe = {
    snap(visible: boolean, offset: number, size: number) {
      sky.visible = visible;
      geo.setDrawRange(offset, size);
      rd.render(scene, camera);
      ctx.drawImage(rd.domElement, 0, 0);
      return canvas.toDataURL().split(',')[1]!;
    },
  };
  try {
    const png = {
      full: probe.snap(true, start, end),
      noSteel: probe.snap(true, 0, split),
      noCity: probe.snap(true, split, count - split),
      hidden: probe.snap(false, start, end),
      again: probe.snap(true, start, end),
    };
    if (sim.getSnapshot().tick !== state.tick) throw Error('Skyline clock advanced');
    return { state, backend, calls, scale, split, count, png, gl: window.skylineDraw };
  } finally {
    sky.visible = true;
    geo.setDrawRange(start, end);
  }
}
