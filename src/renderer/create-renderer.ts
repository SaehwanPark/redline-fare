import type { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import * as THREE from 'three';
import type { GraphicsPreset } from '../shared/driver-settings';
import { WebGPURenderer, PMREMGenerator } from 'three/webgpu';

export interface ActiveRenderer {
  readonly domElement: HTMLCanvasElement;
  readonly backendName: string;
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void;
  setSize(width: number, height: number, viewHeight?: number): void;
  setPixelRatio(ratio: number): void;
  detectTextures(loader: KTX2Loader): void;
  filterEnvironment(source: THREE.Texture): THREE.RenderTarget;
  afterSubmission?(): Promise<void> | undefined;
  getDrawCalls(): number;
  getTriangles(): number;
  dispose(): void;
}

// Pixel ratio changes reset the viewport in both renderers. Preserve the
// full backing buffer for captures and DRS while reserving the lower strip.
function viewport(renderer: WebGPURenderer | THREE.WebGLRenderer, topOrigin: boolean) {
  let width = 0,
    height = 0,
    road = 0;
  function apply() {
    if (road && road < height) renderer.setViewport(0, topOrigin ? 0 : height - road, width, road);
  }
  return {
    setSize(w: number, h: number, viewHeight = h) {
      width = w;
      height = h;
      road = viewHeight;
      renderer.setSize(w, h, true);
      apply();
    },
    setPixelRatio(ratio: number) {
      renderer.setPixelRatio(ratio);
      apply();
    },
  };
}

/**
 * Initializes Three.js WebGPURenderer (auto-falling back to WebGL2 backend when WebGPU is absent).
 * If WebGPURenderer initialization itself throws on older browsers, falls back to WebGLRenderer.
 */
export async function createActiveRenderer(container: HTMLElement): Promise<ActiveRenderer> {
  const width = Math.max(container.clientWidth, 1);
  const height = Math.max(container.clientHeight, 1);
  const baseRatio = Math.min(window.devicePixelRatio || 1, 2);

  try {
    const gpuRenderer = new WebGPURenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    gpuRenderer.setPixelRatio(baseRatio);
    gpuRenderer.setSize(width, height, true);
    gpuRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    gpuRenderer.toneMappingExposure = 1.05;
    gpuRenderer.shadowMap.enabled = true;
    await gpuRenderer.init();

    const backendObj = gpuRenderer.backend as
      | {
          isWebGPUBackend?: boolean;
          device?: { queue: { onSubmittedWorkDone(): Promise<void> } };
        }
      | undefined;
    const backendName = backendObj?.isWebGPUBackend ? 'WebGPU' : 'WebGPU→WebGL2';
    container.appendChild(gpuRenderer.domElement);

    return {
      domElement: gpuRenderer.domElement,
      detectTextures(loader) {
        loader.detectSupport(gpuRenderer);
      },
      filterEnvironment(source) {
        const generator = new PMREMGenerator(gpuRenderer);
        try {
          return generator.fromEquirectangular(source);
        } finally {
          generator.dispose();
        }
      },
      backendName,
      afterSubmission() {
        return backendObj?.device?.queue.onSubmittedWorkDone();
      },
      render(scene, camera) {
        gpuRenderer.render(scene, camera);
      },
      ...viewport(gpuRenderer, true),
      getDrawCalls() {
        return gpuRenderer.info.render.drawCalls;
      },
      getTriangles() {
        return gpuRenderer.info.render.triangles;
      },
      dispose() {
        gpuRenderer.dispose();
        gpuRenderer.domElement.remove();
      },
    };
  } catch {
    const glRenderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    glRenderer.setPixelRatio(baseRatio);
    glRenderer.setSize(width, height, true);
    glRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    glRenderer.toneMappingExposure = 1.05;
    glRenderer.shadowMap.enabled = true;
    glRenderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(glRenderer.domElement);

    return {
      domElement: glRenderer.domElement,
      detectTextures(loader) {
        loader.detectSupport(glRenderer);
      },
      filterEnvironment(source) {
        const generator = new THREE.PMREMGenerator(glRenderer);
        try {
          return generator.fromEquirectangular(source);
        } finally {
          generator.dispose();
        }
      },
      backendName: 'WebGL2',
      render(scene, camera) {
        glRenderer.render(scene, camera);
      },
      ...viewport(glRenderer, false),
      getDrawCalls() {
        return glRenderer.info.render.calls;
      },
      getTriangles() {
        return glRenderer.info.render.triangles;
      },
      dispose() {
        glRenderer.dispose();
        glRenderer.domElement.remove();
      },
    };
  }
}

/**
 * Dynamic Resolution Scaling (DRS) controller lowering 3D canvas pixelRatio to 0.8-0.85x
 * when sustained frame time rises past 16.6ms. DOM HUD always renders at native resolution.
 */
export class DrsController {
  // Integer steps keep an exact 85% from being floored to 1087×611 at 720p.
  private preset: GraphicsPreset = 'adaptive';
  private scalePercent = 100;
  private smoothedFrameMs = 1000 / 60;
  private overBudgetTimer = 0;
  private underBudgetTimer = 0;

  setPreset(
    preset: GraphicsPreset,
    renderer: Pick<ActiveRenderer, 'setPixelRatio'>,
    nativeDpr = Math.min(window.devicePixelRatio || 1, 2),
  ): void {
    if (this.preset === preset) return;
    this.preset = preset;
    this.scalePercent = preset === 'performance' ? 80 : 100;
    this.smoothedFrameMs = 1000 / 60;
    this.overBudgetTimer = 0;
    this.underBudgetTimer = 0;
    renderer.setPixelRatio(nativeDpr * this.getScale());
  }

  getScale(): number {
    return this.scalePercent / 100;
  }

  update(
    frameMs: number,
    dt: number,
    renderer: Pick<ActiveRenderer, 'setPixelRatio'>,
    nativeDpr = Math.min(window.devicePixelRatio || 1, 2),
  ): number {
    if (this.preset !== 'adaptive') return this.getScale();
    // Interleaved 16.7 / 33.3 ms frames can miss the budget indefinitely
    // without any uninterrupted run of slow frames. Bound a single long stall
    // so a backgrounded tab does not lower resolution when focus returns.
    this.smoothedFrameMs += (Math.min(50, frameMs) - this.smoothedFrameMs) * 0.06;
    if (this.smoothedFrameMs > 18.2) {
      this.overBudgetTimer += dt;
      this.underBudgetTimer = 0;
      if (this.overBudgetTimer > 0.6 && this.scalePercent > 80) {
        this.scalePercent -= 5;
        renderer.setPixelRatio(nativeDpr * this.getScale());
        this.overBudgetTimer = 0;
      }
    } else if (this.smoothedFrameMs <= 17) {
      // A 60 Hz display cannot sustain frame intervals below 13.5 ms.
      this.underBudgetTimer += dt;
      this.overBudgetTimer = 0;
      if (this.underBudgetTimer > 1.8 && this.scalePercent < 100) {
        this.scalePercent += 5;
        renderer.setPixelRatio(nativeDpr * this.getScale());
        this.underBudgetTimer = 0;
      }
    } else {
      this.overBudgetTimer = Math.max(0, this.overBudgetTimer - dt * 0.5);
      this.underBudgetTimer = Math.max(0, this.underBudgetTimer - dt * 0.5);
    }
    return this.getScale();
  }
}
