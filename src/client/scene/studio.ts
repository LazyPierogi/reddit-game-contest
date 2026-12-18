// Miniature studio rendering pipeline:
// 1. Procedural warm softbox IBL (PMREMGenerator, 0 KB external assets).
// 2. Single-pass MSAA HDR render with resolved 24-bit depth texture (mobile TBDR
//    friendly: storeMultisampledDepthBuffer disabled to avoid DRAM writeback,
//    2x MSAA at DPR >= 1.75 giving 8 subpixels/CSS-px at half MSAA bandwidth).
// 3. Cached dual-scale horizon AO + depth-aware separable bilateral denoise
//    (skipped automatically when scene depth has not changed, scissored to the
//    diorama bounding box when active).
// 4. Static-backdrop + live 60 FPS water overlay fast path: when the board and
//    camera are at rest, opaque geometry, shadows, AO, and composite are cached
//    and ONLY the animated water overlay (~5-15% of pixels) is re-shaded with
//    hardware depth-testing against the cached 24-bit depth buffer.
// 5. Warm clay multi-bounce AO + micro-cavity/ridge + macro tilt-shift composite
//    preserving clean alpha for game.css and transparent capture('still') stills.

import * as THREE from 'three';
import { LIGHT, NIGHT, STUDIO } from './look.ts';
import {
  AO_FRAG,
  BLUR_FRAG,
  COMPOSITE_FRAG,
  FULLSCREEN_VERT,
} from './studio-shaders.ts';

export type ScreenRect = { x: number; y: number; w: number; h: number };

export type StudioRenderOpts = {
  /** True whenever camera, board geometry, or animated opaque meshes moved. */
  depthDirty?: boolean;
  /** Optional tight board bounds in CSS px (y from top) to scissor post-FX. */
  scissorCss?: ScreenRect | null;
  /**
   * When provided and `depthDirty === false`, enables the zero-degradation
   * static-opaque + live-water fast path: opaque board is cached once and only
   * `overlayMeshes` inside `overlayScissorCss` are re-rendered at 60 FPS.
   */
  overlayMeshes?: readonly THREE.Object3D[] | undefined;
  overlayScissorCss?: ScreenRect | null | undefined;
  /**
   * Optional screen-space transparent overlays (e.g. night fireflies) drawn
   * directly onto the canvas after `presentMat` in the static-cache path so
   * they never widen `overlayScissorCss` or trigger full-board re-compositing.
   */
  postOverlays?: readonly THREE.Object3D[] | undefined;
  /** Disable static caching (e.g., capture(), highlight pulses, spinning mills). */
  allowStaticCache?: boolean | undefined;
};

const COPY_FRAG = /* glsl */ `
precision mediump float;
uniform sampler2D tInput;
varying vec2 vUv;
void main() {
  gl_FragColor = texture2D(tInput, vUv);
}
`;

const PRESENT_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tInput;
varying vec2 vUv;
void main() {
  gl_FragColor = texture2D(tInput, vUv);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb *= gl_FragColor.a;
}
`;

/**
 * Builds a warm tabletop-miniature photography studio environment map via
 * PMREMGenerator: overhead warm-cream softbox (aligned with upper-left morning
 * sun), peach-apricot tabletop bounce from below, and subtle sky fill.
 */
export function buildStudioEnvironment(
  renderer: THREE.WebGLRenderer
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0xf6dfd0);

  // Soft studio cyclorama dome: warm cream zenith -> peach horizon -> apricot floor.
  const domeGeo = new THREE.SphereGeometry(28, 24, 16);
  const pos = domeGeo.getAttribute('position') as THREE.BufferAttribute;
  const cols = new Float32Array(pos.count * 3);
  const topCol = new THREE.Color(0xfff4e8);
  const midCol = new THREE.Color(0xf8dcc8);
  const botCol = new THREE.Color(0xd99b72);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const ny = pos.getY(i) / 28;
    if (ny >= 0) {
      tmp.copy(midCol).lerp(topCol, Math.pow(ny, 0.7));
    } else {
      tmp.copy(midCol).lerp(botCol, Math.pow(-ny, 0.65));
    }
    cols[i * 3] = tmp.r;
    cols[i * 3 + 1] = tmp.g;
    cols[i * 3 + 2] = tmp.b;
  }
  domeGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const domeMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));

  const addPanel = (
    w: number,
    h: number,
    color: number,
    intensity: number,
    position: [number, number, number]
  ) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const c = new THREE.Color(color).multiplyScalar(intensity);
    const mat = new THREE.MeshBasicMaterial({
      color: c,
      side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(position[0], position[1], position[2]);
    m.lookAt(0, 0, 0);
    envScene.add(m);
  };

  // Upper-left key softbox (oriented for azimuth = 0; rotated live with camera).
  const sunDir = new THREE.Vector3(-LIGHT.sunLeft, LIGHT.sunUp, -LIGHT.sunBack)
    .normalize()
    .multiplyScalar(14);
  addPanel(11, 9, 0xfff5e4, 3.1, [sunDir.x, sunDir.y, sunDir.z]);

  // Overhead diffused daylight scrim so rounded roofs & water catch clean sheen.
  addPanel(16, 16, 0xfff8f0, 1.35, [0, 16, 1]);

  // Warm peach tabletop bounce reflector on the shadow side (lower-right).
  addPanel(18, 12, 0xf2b588, 1.55, [10, -6.5, 9]);

  // Gentle cool-ivory fill card opposite key for subtle sculptural depth.
  addPanel(10, 8, 0xeaf2f8, 0.9, [13, 6, 4]);

  const rt = pmrem.fromScene(envScene, 0.045);
  envScene.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  pmrem.dispose();
  return rt.texture;
}

/**
 * Cool moonlit twilight PMREM for night puzzles (built lazily once): silvery-blue
 * moonlight key on the upper-right (matching the CSS moon), indigo-violet sky
 * dome, and a whisper of warm village bounce from below so shadows stay cozy.
 */
function buildNightEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x1e2450);

  const domeGeo = new THREE.SphereGeometry(28, 24, 16);
  const pos = domeGeo.getAttribute('position') as THREE.BufferAttribute;
  const cols = new Float32Array(pos.count * 3);
  const topCol = new THREE.Color(0x28346e);
  const midCol = new THREE.Color(0x373c76);
  const botCol = new THREE.Color(0x1f1938);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const ny = pos.getY(i) / 28;
    if (ny >= 0) {
      tmp.copy(midCol).lerp(topCol, Math.pow(ny, 0.7));
    } else {
      tmp.copy(midCol).lerp(botCol, Math.pow(-ny, 0.65));
    }
    cols[i * 3] = tmp.r;
    cols[i * 3 + 1] = tmp.g;
    cols[i * 3 + 2] = tmp.b;
  }
  domeGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const domeMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));

  const addPanel = (
    w: number,
    h: number,
    color: number,
    intensity: number,
    position: [number, number, number]
  ) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const c = new THREE.Color(color).multiplyScalar(intensity);
    const mat = new THREE.MeshBasicMaterial({
      color: c,
      side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(position[0], position[1], position[2]);
    m.lookAt(0, 0, 0);
    envScene.add(m);
  };

  // Upper-right silvery-blue moonlight softbox (matches CSS moon at 78% 15%).
  const moonDir = new THREE.Vector3(LIGHT.sunLeft, LIGHT.sunUp, -LIGHT.sunBack)
    .normalize()
    .multiplyScalar(14);
  addPanel(10, 8, 0xc8dcff, 3.0, [moonDir.x, moonDir.y, moonDir.z]);

  // Overhead twilight sky scrim for subtle cool sheen on curved roofs & water.
  addPanel(16, 16, 0x8aa2eb, 1.15, [0, 16, 1]);

  // Warm amber hearth bounce from below so building silhouettes & eaves stay legible.
  addPanel(18, 14, 0xe89c58, 0.92, [-8, -7, 8]);

  const rt = pmrem.fromScene(envScene, 0.045);
  envScene.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  pmrem.dispose();
  return rt.texture;
}

/**
 * Full miniature studio rendering pipeline attached to a Diorama's renderer.
 */
export class StudioPipeline {
  readonly environment: THREE.Texture;
  private nightEnvironment: THREE.Texture | null = null;
  private night = false;
  private celebrationGlow = 0;
  /** Draw calls & triangles from the main 3D scene pass (for perf HUD). */
  readonly stats = { calls: 0, triangles: 0 };
  private readonly renderer: THREE.WebGLRenderer;
  private readonly quadScene = new THREE.Scene();
  private readonly quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quadMesh: THREE.Mesh;
  private readonly overlayScene = new THREE.Scene();

  private sceneTarget: THREE.WebGLRenderTarget;
  private opaqueTarget: THREE.WebGLRenderTarget;
  private waterTarget: THREE.WebGLRenderTarget;
  private finalTarget: THREE.WebGLRenderTarget;
  private aoTargetA: THREE.WebGLRenderTarget;
  private aoTargetB: THREE.WebGLRenderTarget;
  private readonly aoFormat: THREE.PixelFormat;
  private readonly isWebGL2: boolean;

  private readonly aoMat: THREE.ShaderMaterial;
  private readonly blurMat: THREE.ShaderMaterial;
  private readonly compositeMat: THREE.ShaderMaterial;
  private readonly copyMat: THREE.ShaderMaterial;
  private readonly presentMat: THREE.ShaderMaterial;

  private width = 1;
  private height = 1;
  private cssWidth = 1;
  private cssHeight = 1;
  private aoValid = false;
  private staticCacheValid = false;
  private staticCacheNeedsRefresh = false;
  private readonly depthParams = new THREE.Vector2(1, 1);
  private readonly unprojScale = new THREE.Vector2(1, 1);
  private readonly unprojOffset = new THREE.Vector2(0, 0);
  private readonly projScale = new THREE.Vector2(1, 1);
  private readonly centerView = new THREE.Vector3();

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    this.environment = buildStudioEnvironment(renderer);
    this.isWebGL2 = renderer.capabilities.isWebGL2;

    // RG16F halves AO & blur memory bandwidth on WebGL2 when supported.
    const gl = renderer.getContext();
    const canRG =
      this.isWebGL2 &&
      (gl.getExtension('EXT_color_buffer_float') !== null ||
        gl.getExtension('EXT_color_buffer_half_float') !== null);
    this.aoFormat = canRG ? THREE.RGFormat : THREE.RGBAFormat;

    this.sceneTarget = this.makeSceneTarget(2, 2);
    this.opaqueTarget = this.makeColorTarget(2, 2, THREE.HalfFloatType);
    this.waterTarget = this.makeWaterTarget(2, 2, this.sceneTarget.depthTexture!);
    this.finalTarget = this.makeColorTarget(2, 2, THREE.HalfFloatType);
    this.aoTargetA = this.makeAoTarget(1, 1);
    this.aoTargetB = this.makeAoTarget(1, 1);

    this.aoMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: AO_FRAG,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      uniforms: {
        tDepth: { value: this.sceneTarget.depthTexture },
        uDepthParams: { value: this.depthParams },
        uUnprojScale: { value: this.unprojScale },
        uUnprojOffset: { value: this.unprojOffset },
        uProjScale: { value: this.projScale },
        uTexelSize: { value: new THREE.Vector2(1, 1) },
        uRadiusMicro: { value: STUDIO.aoRadiusMicro },
        uRadiusMacro: { value: STUDIO.aoRadiusMacro },
        uBias: { value: STUDIO.aoBias },
        uStrength: { value: STUDIO.aoStrength },
      },
    });

    this.blurMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BLUR_FRAG,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      uniforms: {
        tInput: { value: null },
        uDir: { value: new THREE.Vector2(1, 0) },
        uDepthSharpness: { value: STUDIO.aoDepthSharpness },
      },
    });

    this.compositeMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: COMPOSITE_FRAG,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      toneMapped: true,
      uniforms: {
        tColor: { value: this.sceneTarget.texture },
        tAO: { value: this.aoTargetA.texture },
        tDepth: { value: this.sceneTarget.depthTexture },
        uDepthParams: { value: this.depthParams },
        uTexelSize: { value: new THREE.Vector2(1, 1) },
        uFocusDepth: { value: 22 },
        uDofSpan: { value: 4.5 },
        uDofBlurPx: { value: STUDIO.dofBlurPx },
        uCavityStrength: { value: STUDIO.cavityStrength },
        uRidgeLift: { value: STUDIO.ridgeLift },
        uBloomStrength: { value: STUDIO.bloomStrength },
        uWarmth: { value: STUDIO.warmth },
        uVibrance: { value: STUDIO.vibrance },
        uContrast: { value: STUDIO.contrast },
        uNight: { value: 0 },
        uPremultiply: { value: 1 },
      },
    });

    this.copyMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: COPY_FRAG,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      uniforms: {
        tInput: { value: null },
      },
    });

    this.presentMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: PRESENT_FRAG,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      toneMapped: true,
      uniforms: {
        tInput: { value: this.finalTarget.texture },
      },
    });

    // Oversized single triangle covers NDC [-1, 1] with zero diagonal seam.
    const tri = new THREE.BufferGeometry();
    tri.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)
    );
    tri.setAttribute(
      'uv',
      new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2)
    );
    this.quadMesh = new THREE.Mesh(tri, this.compositeMat);
    this.quadMesh.frustumCulled = false;
    this.quadScene.add(this.quadMesh);
  }

  private msaaSamples(): number {
    // At DPR >= 1.75 (phones & retina), 2x MSAA gives 8 subpixels/CSS-px at half
    // MSAA tile bandwidth; at DPR 1 keep 4x MSAA for crisp silhouettes.
    return this.renderer.getPixelRatio() >= 1.75 ? 2 : 4;
  }

  private makeSceneTarget(w: number, h: number): THREE.WebGLRenderTarget {
    const depthTex = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    depthTex.format = THREE.DepthFormat;
    depthTex.minFilter = THREE.NearestFilter;
    depthTex.magFilter = THREE.NearestFilter;

    return new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      samples: this.msaaSamples(),
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture: depthTex,
      resolveDepthBuffer: true,
      // Keep resolved depthTexture only; let mobile TBDR GPUs discard MSAA depth on-chip.
      storeMultisampledDepthBuffer: false,
    });
  }

  private makeColorTarget(
    w: number,
    h: number,
    type: THREE.TextureDataType
  ): THREE.WebGLRenderTarget {
    return new THREE.WebGLRenderTarget(w, h, {
      type,
      format: THREE.RGBAFormat,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });
  }

  private makeWaterTarget(
    w: number,
    h: number,
    sharedDepth: THREE.DepthTexture
  ): THREE.WebGLRenderTarget {
    return new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      samples: 0,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture: sharedDepth,
    });
  }

  private makeAoTarget(w: number, h: number): THREE.WebGLRenderTarget {
    return new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      format: this.aoFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });
  }

  /** Marks cached AO & static backdrop stale so the next render refreshes them. */
  invalidateAO(): void {
    this.aoValid = false;
    this.staticCacheValid = false;
    this.staticCacheNeedsRefresh = true;
  }

  /** Switches studio PMREM and composite grading between day and night. */
  setNight(on: boolean): THREE.Texture {
    this.night = on;
    if (on && !this.nightEnvironment) {
      this.nightEnvironment = buildNightEnvironment(this.renderer);
    }
    this.compositeMat.uniforms.uNight!.value = on ? 1 : 0;
    this.applyGrading();
    this.invalidateAO();
    return on && this.nightEnvironment ? this.nightEnvironment : this.environment;
  }

  /** Gentle golden-hour glow swell during victory celebration (0 = normal, 1 = peak). */
  setCelebrationGlow(amount: number): void {
    this.celebrationGlow = THREE.MathUtils.clamp(amount, 0, 1);
    this.applyGrading();
    this.staticCacheValid = false;
    this.staticCacheNeedsRefresh = true;
  }

  private applyGrading(): void {
    const k = this.celebrationGlow;
    const baseWarmth = this.night ? NIGHT.warmth : STUDIO.warmth;
    const baseBloom = this.night ? NIGHT.bloomStrength : STUDIO.bloomStrength;
    const baseVibrance = this.night ? NIGHT.vibrance : STUDIO.vibrance;
    const baseContrast = this.night ? NIGHT.contrast : STUDIO.contrast;
    this.compositeMat.uniforms.uWarmth!.value = baseWarmth + k * 0.036;
    this.compositeMat.uniforms.uBloomStrength!.value = baseBloom + k * 0.085;
    this.compositeMat.uniforms.uVibrance!.value = baseVibrance + k * 0.06;
    this.compositeMat.uniforms.uContrast!.value = baseContrast;
  }

  /** Resizes offscreen targets to match the renderer drawing buffer. */
  setSize(cssWidth: number, cssHeight: number): void {
    const pr = this.renderer.getPixelRatio();
    const w = Math.max(2, Math.floor(cssWidth * pr));
    const h = Math.max(2, Math.floor(cssHeight * pr));
    this.cssWidth = Math.max(1, cssWidth);
    this.cssHeight = Math.max(1, cssHeight);
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.aoValid = false;
    this.staticCacheValid = false;

    // Detach shared depthTexture from waterTarget before disposing sceneTarget.
    this.waterTarget.depthTexture = null;
    this.waterTarget.dispose();
    this.sceneTarget.depthTexture?.dispose();
    this.sceneTarget.dispose();

    this.sceneTarget = this.makeSceneTarget(w, h);
    this.opaqueTarget.setSize(w, h);
    this.waterTarget = this.makeWaterTarget(w, h, this.sceneTarget.depthTexture!);
    this.finalTarget.setSize(w, h);

    const aoW = Math.max(2, Math.floor(w * STUDIO.aoScale));
    const aoH = Math.max(2, Math.floor(h * STUDIO.aoScale));
    this.aoTargetA.setSize(aoW, aoH);
    this.aoTargetB.setSize(aoW, aoH);

    this.aoMat.uniforms.tDepth!.value = this.sceneTarget.depthTexture;
    this.aoMat.uniforms.uTexelSize!.value.set(1 / w, 1 / h);
    this.compositeMat.uniforms.tColor!.value = this.sceneTarget.texture;
    this.compositeMat.uniforms.tDepth!.value = this.sceneTarget.depthTexture;
    this.compositeMat.uniforms.uTexelSize!.value.set(1 / w, 1 / h);
  }

  private updateCameraUniforms(
    camera: THREE.PerspectiveCamera,
    boardSize: number
  ): void {
    const inv = camera.projectionMatrixInverse.elements;
    const negInv14 = -inv[14]!;
    const invScale = negInv14 !== 0 ? 1 / negInv14 : 1;
    this.depthParams.set(
      2 * inv[11]! * invScale,
      (inv[15]! - inv[11]!) * invScale
    );
    this.unprojScale.set(2 * inv[0]! * invScale, 2 * inv[5]! * invScale);
    this.unprojOffset.set(
      (inv[12]! - inv[0]!) * invScale,
      (inv[13]! - inv[5]!) * invScale
    );
    this.projScale.set(
      camera.projectionMatrix.elements[0]!,
      camera.projectionMatrix.elements[5]!
    );
    this.centerView.set(0, 0.1, 0).applyMatrix4(camera.matrixWorldInverse);
    this.compositeMat.uniforms.uFocusDepth!.value = -this.centerView.z;
    this.compositeMat.uniforms.uDofSpan!.value = Math.max(2.5, boardSize * 0.65);
  }

  private setTargetScissorPx(
    target: THREE.WebGLRenderTarget,
    css: ScreenRect,
    padCss: number
  ): void {
    const sx = target.width / this.cssWidth;
    const sy = target.height / this.cssHeight;
    const x = Math.max(0, Math.floor((css.x - padCss) * sx));
    const yTop = Math.max(0, Math.floor((css.y - padCss) * sy));
    const w = Math.max(1, Math.min(target.width - x, Math.ceil((css.w + padCss * 2) * sx)));
    const h = Math.max(1, Math.min(target.height - yTop, Math.ceil((css.h + padCss * 2) * sy)));
    const y = Math.max(0, target.height - yTop - h);
    target.scissor.set(x, y, w, h);
    target.scissorTest = true;
  }

  private runAoAndBlur(sc: ScreenRect | null): void {
    const r = this.renderer;
    const aoW = this.aoTargetA.width;
    const aoH = this.aoTargetA.height;
    const gl = r.getContext();

    if (sc) {
      r.setRenderTarget(this.aoTargetA);
      gl.clearColor(1, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      r.setRenderTarget(this.aoTargetB);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.clearColor(0, 0, 0, 0);
      this.setTargetScissorPx(this.aoTargetA, sc, 6);
      this.setTargetScissorPx(this.aoTargetB, sc, 6);
    } else {
      this.aoTargetA.scissorTest = false;
      this.aoTargetB.scissorTest = false;
    }

    this.quadMesh.material = this.aoMat;
    r.setRenderTarget(this.aoTargetA);
    r.render(this.quadScene, this.quadCam);

    this.quadMesh.material = this.blurMat;
    this.blurMat.uniforms.tInput!.value = this.aoTargetA.texture;
    this.blurMat.uniforms.uDir!.value.set(1 / aoW, 0);
    r.setRenderTarget(this.aoTargetB);
    r.render(this.quadScene, this.quadCam);

    this.blurMat.uniforms.tInput!.value = this.aoTargetB.texture;
    this.blurMat.uniforms.uDir!.value.set(0, 1 / aoH);
    r.setRenderTarget(this.aoTargetA);
    r.render(this.quadScene, this.quadCam);

    this.aoTargetA.scissorTest = false;
    this.aoTargetB.scissorTest = false;
    this.aoValid = true;
  }

  /** Renders ONLY the live water overlay meshes with lighting & hardware depth test. */
  private renderWaterOverlay(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    overlays: readonly THREE.Object3D[],
    waterSc: ScreenRect | null
  ): void {
    const r = this.renderer;
    const prevAutoClear = r.autoClear;
    r.autoClear = false;

    // 1. Restore cached linear HDR opaque pixels inside waterScissor (depth untouched!).
    if (waterSc) this.setTargetScissorPx(this.waterTarget, waterSc, 8);
    else this.waterTarget.scissorTest = false;
    this.copyMat.uniforms.tInput!.value = this.opaqueTarget.texture;
    this.quadMesh.material = this.copyMat;
    r.setRenderTarget(this.waterTarget);
    r.render(this.quadScene, this.quadCam);

    // 2. Render only the animated water + waterline rings with scene lights & env,
    //    hardware depth-tested against sceneTarget.depthTexture.
    this.overlayScene.environment = scene.environment;
    this.overlayScene.environmentIntensity = scene.environmentIntensity;
    this.overlayScene.environmentRotation.copy(scene.environmentRotation);
    // Temporarily borrow scene lights (HemisphereLight + DirectionalLight + target)
    // and overlay meshes with zero allocations/matrix rebuilds (parents stay untouched).
    for (const c of scene.children) {
      if ((c as THREE.Light).isLight || c.type === 'Object3D') {
        this.overlayScene.children.push(c);
      }
    }
    for (const m of overlays) {
      this.overlayScene.children.push(m);
    }
    const prevAutoUpdate = this.overlayScene.matrixWorldAutoUpdate;
    this.overlayScene.matrixWorldAutoUpdate = false;
    r.render(this.overlayScene, camera);
    this.stats.calls = r.info.render.calls;
    this.stats.triangles = r.info.render.triangles;
    this.overlayScene.matrixWorldAutoUpdate = prevAutoUpdate;
    this.overlayScene.children.length = 0;

    this.waterTarget.scissorTest = false;
    r.autoClear = prevAutoClear;
  }

  /**
   * Renders lightweight transparent overlays (such as night fireflies) directly
   * onto the presented canvas with manual `sceneTarget.depthTexture` occlusion.
   */
  private renderPostOverlays(
    camera: THREE.PerspectiveCamera,
    postOverlays: readonly THREE.Object3D[] | undefined
  ): void {
    if (!postOverlays || postOverlays.length === 0) return;
    const r = this.renderer;
    const depthTex = this.sceneTarget.depthTexture;
    const invW = 1 / this.width;
    const invH = 1 / this.height;
    const mats: THREE.ShaderMaterial[] = [];

    for (const o of postOverlays) {
      this.overlayScene.children.push(o);
      const mat = (o as THREE.Points).material;
      if (mat instanceof THREE.ShaderMaterial && mat.uniforms.uUseDepthTex) {
        mat.uniforms.uUseDepthTex.value = 1;
        if (mat.uniforms.tDepth) mat.uniforms.tDepth.value = depthTex;
        if (mat.uniforms.uInvResolution) {
          (mat.uniforms.uInvResolution.value as THREE.Vector2).set(invW, invH);
        }
        mats.push(mat);
      }
    }

    const prevAutoUpdate = this.overlayScene.matrixWorldAutoUpdate;
    this.overlayScene.matrixWorldAutoUpdate = false;
    r.render(this.overlayScene, camera);
    this.stats.calls += r.info.render.calls;
    this.stats.triangles += r.info.render.triangles;
    this.overlayScene.matrixWorldAutoUpdate = prevAutoUpdate;
    this.overlayScene.children.length = 0;

    for (const mat of mats) {
      mat.uniforms.uUseDepthTex!.value = 0;
    }
  }

  /** Renders `scene` through the miniature studio pipeline to the canvas. */
  render(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    boardSize: number,
    opts?: StudioRenderOpts
  ): void {
    const r = this.renderer;
    const depthDirty = opts?.depthDirty ?? true;
    const sc = opts?.scissorCss ?? null;
    const overlays = opts?.overlayMeshes;
    const postOverlays = opts?.postOverlays;
    const waterSc = opts?.overlayScissorCss ?? sc;
    const canStatic =
      this.isWebGL2 &&
      (opts?.allowStaticCache ?? false) &&
      overlays !== undefined &&
      overlays.length > 0;

    if (depthDirty) {
      this.staticCacheValid = false;
      this.staticCacheNeedsRefresh = true;
    }

    // FAST PATH: board & camera are at rest — reuse cached opaque HDR + AO + final
    // composite, and ONLY re-render the tiny animated water overlay (~5-15% px)!
    if (canStatic && !depthDirty && this.staticCacheValid) {
      const prevAutoClear = r.autoClear;
      r.autoClear = false;

      // 1. Update water overlay into waterTarget (inside tiny waterScissor).
      this.renderWaterOverlay(scene, camera, overlays, waterSc);

      // 2. Re-composite ONLY the water region into linear HDR finalTarget.
      this.compositeMat.uniforms.tColor!.value = this.waterTarget.texture;
      this.compositeMat.uniforms.uPremultiply!.value = 0;
      this.quadMesh.material = this.compositeMat;
      if (waterSc) this.setTargetScissorPx(this.finalTarget, waterSc, 6);
      else this.finalTarget.scissorTest = false;
      r.setRenderTarget(this.finalTarget);
      r.render(this.quadScene, this.quadCam);
      this.finalTarget.scissorTest = false;

      // 3. Present cached HDR finalTarget to screen with tone mapping + sRGB.
      this.presentMat.uniforms.tInput!.value = this.finalTarget.texture;
      this.quadMesh.material = this.presentMat;
      r.setRenderTarget(null);
      r.setScissorTest(false);
      r.clear();
      if (sc) {
        const cx = Math.max(0, Math.floor(sc.x) - 10);
        const cyTop = Math.max(0, Math.floor(sc.y) - 10);
        const cw = Math.min(this.cssWidth - cx, Math.ceil(sc.w) + 20);
        const ch = Math.min(this.cssHeight - cyTop, Math.ceil(sc.h) + 20);
        const cy = Math.max(0, this.cssHeight - cyTop - ch);
        r.setScissor(cx, cy, cw, ch);
        r.setScissorTest(true);
      }
      r.render(this.quadScene, this.quadCam);
      this.renderPostOverlays(camera, postOverlays);
      if (sc) r.setScissorTest(false);
      r.autoClear = prevAutoClear;
      return;
    }

    // BAKE STATIC CACHE on the first settled frame after motion stops.
    if (canStatic && !depthDirty && !this.staticCacheValid && this.staticCacheNeedsRefresh) {
      const prevAutoClear = r.autoClear;
      // 1. Render opaque-only scene into MSAA sceneTarget (populates color + resolved depth).
      const prevVis = overlays.map((o) => o.visible);
      const prevPostVis = postOverlays?.map((o) => o.visible);
      for (const o of overlays) o.visible = false;
      if (postOverlays) {
        for (const o of postOverlays) o.visible = false;
      }
      r.setRenderTarget(this.sceneTarget);
      r.clear();
      r.render(scene, camera);
      for (let i = 0; i < overlays.length; i++) overlays[i]!.visible = prevVis[i]!;
      if (postOverlays && prevPostVis) {
        for (let i = 0; i < postOverlays.length; i++) postOverlays[i]!.visible = prevPostVis[i]!;
      }

      this.updateCameraUniforms(camera, boardSize);
      r.autoClear = false;

      // 2. Snapshot resolved opaque HDR color into opaqueTarget.
      this.copyMat.uniforms.tInput!.value = this.sceneTarget.texture;
      this.quadMesh.material = this.copyMat;
      this.opaqueTarget.scissorTest = false;
      r.setRenderTarget(this.opaqueTarget);
      r.render(this.quadScene, this.quadCam);

      // 3. Refresh AO if needed.
      if (!this.aoValid) this.runAoAndBlur(sc);

      // 4. Composite static opaque base into linear HDR finalTarget, then overlay live water.
      this.compositeMat.uniforms.tColor!.value = this.opaqueTarget.texture;
      this.compositeMat.uniforms.uPremultiply!.value = 0;
      this.quadMesh.material = this.compositeMat;
      this.finalTarget.scissorTest = false;
      r.setRenderTarget(this.finalTarget);
      r.clear();
      if (sc) this.setTargetScissorPx(this.finalTarget, sc, 10);
      r.render(this.quadScene, this.quadCam);
      this.finalTarget.scissorTest = false;

      this.renderWaterOverlay(scene, camera, overlays, waterSc);
      this.compositeMat.uniforms.tColor!.value = this.waterTarget.texture;
      this.quadMesh.material = this.compositeMat;
      if (waterSc) this.setTargetScissorPx(this.finalTarget, waterSc, 6);
      r.setRenderTarget(this.finalTarget);
      r.render(this.quadScene, this.quadCam);
      this.finalTarget.scissorTest = false;

      // 5. Present linear HDR finalTarget to screen with tone mapping + sRGB.
      this.presentMat.uniforms.tInput!.value = this.finalTarget.texture;
      this.quadMesh.material = this.presentMat;
      r.setRenderTarget(null);
      r.setScissorTest(false);
      r.clear();
      if (sc) {
        const cx = Math.max(0, Math.floor(sc.x) - 10);
        const cyTop = Math.max(0, Math.floor(sc.y) - 10);
        const cw = Math.min(this.cssWidth - cx, Math.ceil(sc.w) + 20);
        const ch = Math.min(this.cssHeight - cyTop, Math.ceil(sc.h) + 20);
        const cy = Math.max(0, this.cssHeight - cyTop - ch);
        r.setScissor(cx, cy, cw, ch);
        r.setScissorTest(true);
      }
      r.render(this.quadScene, this.quadCam);
      this.renderPostOverlays(camera, postOverlays);
      if (sc) r.setScissorTest(false);
      r.autoClear = prevAutoClear;

      this.staticCacheValid = true;
      this.staticCacheNeedsRefresh = false;
      return;
    }

    // FULL DYNAMIC PATH (orbiting, animations, celebration, capture, highlights).
    const runAO = depthDirty || !this.aoValid;

    r.setRenderTarget(this.sceneTarget);
    r.clear();
    r.render(scene, camera);
    this.stats.calls = r.info.render.calls;
    this.stats.triangles = r.info.render.triangles;

    this.updateCameraUniforms(camera, boardSize);

    const prevAutoClear = r.autoClear;
    r.autoClear = false;

    if (runAO) this.runAoAndBlur(sc);

    this.compositeMat.uniforms.tColor!.value = this.sceneTarget.texture;
    this.compositeMat.uniforms.uPremultiply!.value = 1;
    this.quadMesh.material = this.compositeMat;
    r.setRenderTarget(null);
    r.setScissorTest(false);
    r.clear();
    if (sc) {
      const cx = Math.max(0, Math.floor(sc.x) - 10);
      const cyTop = Math.max(0, Math.floor(sc.y) - 10);
      const cw = Math.min(this.cssWidth - cx, Math.ceil(sc.w) + 20);
      const ch = Math.min(this.cssHeight - cyTop, Math.ceil(sc.h) + 20);
      const cy = Math.max(0, this.cssHeight - cyTop - ch);
      r.setScissor(cx, cy, cw, ch);
      r.setScissorTest(true);
    }
    r.render(this.quadScene, this.quadCam);
    if (sc) r.setScissorTest(false);

    r.autoClear = prevAutoClear;
  }

  dispose(): void {
    this.environment.dispose();
    this.nightEnvironment?.dispose();
    this.waterTarget.depthTexture = null;
    this.waterTarget.dispose();
    this.opaqueTarget.dispose();
    this.finalTarget.dispose();
    this.sceneTarget.depthTexture?.dispose();
    this.sceneTarget.dispose();
    this.aoTargetA.dispose();
    this.aoTargetB.dispose();
    this.aoMat.dispose();
    this.blurMat.dispose();
    this.compositeMat.dispose();
    this.copyMat.dispose();
    this.presentMat.dispose();
    this.quadMesh.geometry.dispose();
  }
}
