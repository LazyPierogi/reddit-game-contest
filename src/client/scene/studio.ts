// Miniature studio rendering pipeline:
// 1. Procedural warm softbox IBL (PMREMGenerator, 0 KB external assets).
// 2. Single-pass MSAA HDR render with resolved 24-bit depth texture.
// 3. Dual-scale horizon AO + depth-aware separable bilateral denoise.
// 4. Warm clay multi-bounce AO + micro-cavity/ridge + macro tilt-shift composite
//    preserving clean alpha for game.css and transparent capture('still') stills.

import * as THREE from 'three';
import { LIGHT, STUDIO } from './look.ts';
import {
  AO_FRAG,
  BLUR_FRAG,
  COMPOSITE_FRAG,
  FULLSCREEN_VERT,
} from './studio-shaders.ts';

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
 * Full miniature studio rendering pipeline attached to a Diorama's renderer.
 * Renders scene once (with 4x MSAA + resolved depth), runs scaled horizon AO
 * + depth-preserving blur, and composites with warm clay bounce & macro polish.
 */
export class StudioPipeline {
  readonly environment: THREE.Texture;
  /** Draw calls & triangles from the main 3D scene pass (for perf HUD). */
  readonly stats = { calls: 0, triangles: 0 };
  private readonly renderer: THREE.WebGLRenderer;
  private readonly quadScene = new THREE.Scene();
  private readonly quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quadMesh: THREE.Mesh;

  private sceneTarget: THREE.WebGLRenderTarget;
  private aoTargetA: THREE.WebGLRenderTarget;
  private aoTargetB: THREE.WebGLRenderTarget;

  private readonly aoMat: THREE.ShaderMaterial;
  private readonly blurMat: THREE.ShaderMaterial;
  private readonly compositeMat: THREE.ShaderMaterial;

  private width = 1;
  private height = 1;
  private readonly invProj = new THREE.Matrix4();
  private readonly projScale = new THREE.Vector2(1, 1);
  private readonly centerView = new THREE.Vector3();

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    this.environment = buildStudioEnvironment(renderer);

    this.sceneTarget = this.makeSceneTarget(2, 2);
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
        uInvProj: { value: this.invProj },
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
        uInvProj: { value: this.invProj },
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
      samples: 4,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture: depthTex,
      resolveDepthBuffer: true,
      storeMultisampledDepthBuffer: true,
    });
  }

  private makeAoTarget(w: number, h: number): THREE.WebGLRenderTarget {
    return new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });
  }

  /** Gentle golden-hour glow swell during victory celebration (0 = normal, 1 = peak). */
  setCelebrationGlow(amount: number): void {
    const k = THREE.MathUtils.clamp(amount, 0, 1);
    this.compositeMat.uniforms.uWarmth!.value = STUDIO.warmth + k * 0.036;
    this.compositeMat.uniforms.uBloomStrength!.value = STUDIO.bloomStrength + k * 0.085;
    this.compositeMat.uniforms.uVibrance!.value = STUDIO.vibrance + k * 0.06;
  }

  /** Resizes offscreen targets to match the renderer drawing buffer. */
  setSize(cssWidth: number, cssHeight: number): void {
    const pr = this.renderer.getPixelRatio();
    const w = Math.max(2, Math.floor(cssWidth * pr));
    const h = Math.max(2, Math.floor(cssHeight * pr));
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;

    // Rebuild scene target so MSAA + resolved depth texture stay in sync.
    this.sceneTarget.depthTexture?.dispose();
    this.sceneTarget.dispose();
    this.sceneTarget = this.makeSceneTarget(w, h);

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

  /** Renders `scene` through the miniature studio pipeline to the canvas. */
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, boardSize: number): void {
    const r = this.renderer;

    // 1. Main MSAA HDR pass (+ resolved depth texture).
    r.setRenderTarget(this.sceneTarget);
    r.clear();
    r.render(scene, camera);
    this.stats.calls = r.info.render.calls;
    this.stats.triangles = r.info.render.triangles;

    // Camera projection uniforms (handles setViewOffset seamlessly).
    this.invProj.copy(camera.projectionMatrixInverse);
    this.projScale.set(
      camera.projectionMatrix.elements[0]!,
      camera.projectionMatrix.elements[5]!
    );

    // Board center depth in view space for macro tilt-shift focus plane.
    this.centerView.set(0, 0.1, 0).applyMatrix4(camera.matrixWorldInverse);
    this.compositeMat.uniforms.uFocusDepth!.value = -this.centerView.z;
    this.compositeMat.uniforms.uDofSpan!.value = Math.max(2.5, boardSize * 0.65);

    const prevAutoClear = r.autoClear;
    r.autoClear = false;

    // 2. Scaled dual-scale horizon AO.
    this.quadMesh.material = this.aoMat;
    r.setRenderTarget(this.aoTargetA);
    r.render(this.quadScene, this.quadCam);

    // 3. Depth-preserving separable bilateral blur (H then V).
    const aoW = this.aoTargetA.width;
    const aoH = this.aoTargetA.height;
    this.quadMesh.material = this.blurMat;

    this.blurMat.uniforms.tInput!.value = this.aoTargetA.texture;
    this.blurMat.uniforms.uDir!.value.set(1 / aoW, 0);
    r.setRenderTarget(this.aoTargetB);
    r.render(this.quadScene, this.quadCam);

    this.blurMat.uniforms.tInput!.value = this.aoTargetB.texture;
    this.blurMat.uniforms.uDir!.value.set(0, 1 / aoH);
    r.setRenderTarget(this.aoTargetA);
    r.render(this.quadScene, this.quadCam);

    // 4. Final warm clay multi-bounce composite to screen (alpha preserved).
    this.quadMesh.material = this.compositeMat;
    r.setRenderTarget(null);
    r.clear();
    r.render(this.quadScene, this.quadCam);

    r.autoClear = prevAutoClear;
  }

  dispose(): void {
    this.environment.dispose();
    this.sceneTarget.depthTexture?.dispose();
    this.sceneTarget.dispose();
    this.aoTargetA.dispose();
    this.aoTargetB.dispose();
    this.aoMat.dispose();
    this.blurMat.dispose();
    this.compositeMat.dispose();
    this.quadMesh.geometry.dispose();
  }
}
