// Glossy stylized river water: per-pixel depth shading, organic white shoreline
// meniscus, flow-aligned hand-painted current ribbons, sunlit glints, and a
// thick sculpted water cross-section wherever the river meets the board rim.
//
// Performance architecture:
// - Precomputed 256x256 tileable RGBA noise/FBM LUT replaces ~178 sin() calls/px.
// - GPU vertex shader handles gentle wave motion (0 CPU work, 0 buffer uploads).
// - Split field rebuilds: depth (R), flow level (G), and flow vector (BA) update
//   independently with precomputed bank-warped coordinates (~70x faster fill tick).

import * as THREE from 'three';
import { LEVEL, NIGHT, PALETTE } from './look.ts';

const WATER_SUBDIV = 4;
const FIELD_RES = 128;
const NOISE_RES = 256;
const NOISE_PERIOD = 16; // world-noise cells per LUT repeat
const FILTER = 0.34;
const BANK_WARP = 0.068;
/** Ripple normal map: cells per repeat, steepness, drift per second. */
const WATER_RIPPLE = { cells: 1.5, slope: 0.22, drift: 0.025 };

export type ChannelSampler = (
  field: ArrayLike<number>,
  n: number,
  x: number,
  z: number
) => number;

export type GroundHeightSampler = (x: number, z: number) => number;
export type CornerRounder = (x: number, z: number, half: number) => [number, number];

type WaterUniforms = {
  uFieldTex: { value: THREE.DataTexture };
  uNoiseTex: { value: THREE.DataTexture };
  uTime: { value: number };
  uBoardSize: { value: number };
  uShallow: { value: THREE.Color };
  uMid: { value: THREE.Color };
  uDeep: { value: THREE.Color };
  uFoam: { value: THREE.Color };
};

let sharedRipples: THREE.DataTexture | null = null;
let sharedNoiseLut: THREE.DataTexture | null = null;

function hash2(ix: number, iz: number): number {
  const s = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/** Smooth periodic value noise with integer period `period` (0..1). */
function periodicNoise(x: number, z: number, period: number): number {
  const fx = ((x % period) + period) % period;
  const fz = ((z % period) + period) % period;
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const ux = fx - ix;
  const uz = fz - iz;
  const sx = ux * ux * (3 - 2 * ux);
  const sz = uz * uz * (3 - 2 * uz);
  const ix1 = (ix + 1) % period;
  const iz1 = (iz + 1) % period;
  const a = hash2(ix, iz);
  const b = hash2(ix1, iz);
  const c = hash2(ix, iz1);
  const d = hash2(ix1, iz1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

/** Shared tileable RGBA noise LUT (R = noise, G = 2-octave FBM, B = shifted FBM, A = high-freq). */
function noiseLut(): THREE.DataTexture {
  if (sharedNoiseLut) return sharedNoiseLut;
  const data = new Uint8Array(NOISE_RES * NOISE_RES * 4);
  const P = NOISE_PERIOD;
  for (let j = 0; j < NOISE_RES; j++) {
    const z = (j / NOISE_RES) * P;
    for (let i = 0; i < NOISE_RES; i++) {
      const x = (i / NOISE_RES) * P;
      const n1 = periodicNoise(x, z, P);
      const n2 = periodicNoise(x * 2 + 7.3, z * 2 + 11.7, P * 2);
      const fbm = n1 * 0.65 + n2 * 0.35;
      const n3 = periodicNoise(x + 5.3, z + 3.1, P);
      const n4 = periodicNoise(x * 2 + 12.6, z * 2 + 14.8, P * 2);
      const fbmShift = n3 * 0.65 + n4 * 0.35;
      const hi = periodicNoise(x * 2 + 3.7, z * 2 + 9.1, P * 2);
      const o = (j * NOISE_RES + i) * 4;
      data[o] = Math.round(n1 * 255);
      data[o + 1] = Math.round(fbm * 255);
      data[o + 2] = Math.round(fbmShift * 255);
      data[o + 3] = Math.round(hi * 255);
    }
  }
  const tex = new THREE.DataTexture(data, NOISE_RES, NOISE_RES, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  sharedNoiseLut = tex;
  return tex;
}

/** Tileable ripple normals: elongated crests for glossy morning-sun highlights. */
function rippleNormals(): THREE.DataTexture {
  if (sharedRipples) return sharedRipples;
  const N = 128;
  const waves: [number, number, number, number][] = [
    [1, 2, 0.0, 1.0],
    [-1, 3, 1.7, 0.8],
    [2, 5, 0.6, 0.48],
    [0, 7, 2.9, 0.32],
    [-3, 9, 4.1, 0.22],
  ];
  const height = (u: number, v: number) =>
    waves.reduce(
      (h, [fx, fz, ph, amp]) =>
        h + amp * Math.sin((fx * u + fz * v) * Math.PI * 2 + ph),
      0
    );
  const data = new Uint8Array(N * N * 4);
  const e = 1 / N;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const u = i / N;
      const v = j / N;
      const dx = (height(u + e, v) - height(u - e, v)) * WATER_RIPPLE.slope;
      const dz = (height(u, v + e) - height(u, v - e)) * WATER_RIPPLE.slope;
      const len = Math.hypot(dx, dz, 1);
      const o = (j * N + i) * 4;
      data[o] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      data[o + 1] = Math.round(((-dz / len) * 0.5 + 0.5) * 255);
      data[o + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
      data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, N, N);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1 / WATER_RIPPLE.cells, 1 / WATER_RIPPLE.cells);
  tex.needsUpdate = true;
  sharedRipples = tex;
  return tex;
}

function blotch(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

/** Fast box-filtered lookup at pre-warped board point (wx, wz). */
function filteredAt(
  field: ArrayLike<number>,
  n: number,
  half: number,
  wx: number,
  wz: number
): number {
  let sum = 0;
  const xMin = wx - FILTER;
  const xMax = wx + FILTER;
  const zMin = wz - FILTER;
  const zMax = wz + FILTER;
  const c0 = Math.floor(xMin + half);
  const c1 = Math.floor(xMax + half);
  const r0 = Math.floor(zMin + half);
  const r1 = Math.floor(zMax + half);
  for (let r = r0; r <= r1; r++) {
    const zLo = r - half > zMin ? r - half : zMin;
    const zHi = r + 1 - half < zMax ? r + 1 - half : zMax;
    if (zHi <= zLo) continue;
    const rr = r < 0 ? 0 : r >= n ? n - 1 : r;
    const rowOff = rr * n;
    const dz = zHi - zLo;
    for (let c = c0; c <= c1; c++) {
      const xLo = c - half > xMin ? c - half : xMin;
      const xHi = c + 1 - half < xMax ? c + 1 - half : xMax;
      if (xHi <= xLo) continue;
      const cc = c < 0 ? 0 : c >= n ? n - 1 : c;
      sum += (field[rowOff + cc] ?? 0) * (xHi - xLo) * dz;
    }
  }
  return sum * (1 / (4 * FILTER * FILTER));
}

function makeWaterGrid(
  n: number,
  roundCorner: CornerRounder
): THREE.BufferGeometry {
  const side = n * WATER_SUBDIV + 1;
  const count = side * side;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const half = n / 2;
  for (let iz = 0; iz < side; iz++) {
    for (let ix = 0; ix < side; ix++) {
      const i = iz * side + ix;
      const [x, z] = roundCorner(
        -half + ix / WATER_SUBDIV,
        -half + iz / WATER_SUBDIV,
        half
      );
      positions[i * 3] = x;
      positions[i * 3 + 1] = LEVEL.water;
      positions[i * 3 + 2] = z;
      normals[i * 3 + 1] = 1;
      uvs[i * 2] = x;
      uvs[i * 2 + 1] = z;
    }
  }
  const index: number[] = [];
  for (let iz = 0; iz < side - 1; iz++) {
    for (let ix = 0; ix < side - 1; ix++) {
      const a = iz * side + ix;
      const b = a + 1;
      const c = a + side;
      const d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(index);
  return geo;
}

/** GLSL helpers injected into MeshPhysicalMaterial for painted toy-village water. */
const WATER_GLSL_HELPERS = /* glsl */ `
uniform sampler2D uFieldTex;
uniform sampler2D uNoiseTex;
uniform float uTime;
uniform float uBoardSize;
uniform vec3 uShallow;
uniform vec3 uMid;
uniform vec3 uDeep;
uniform vec3 uFoam;
varying vec2 vWaterXZ;
varying vec2 vBoardUv;

const float INV_NOISE_P = ${1 / NOISE_PERIOD};

float wNoise(vec2 p) {
  return texture2D(uNoiseTex, p * INV_NOISE_P).r;
}

float wFbm(vec2 p) {
  return texture2D(uNoiseTex, p * INV_NOISE_P).g;
}

// Soft elongated current wisp aligned along unit flow direction dir (3 LUT taps).
float flowWisp(vec2 p, vec2 dir, vec2 perp, float phase) {
  vec2 q = p - dir * phase;
  float sway = (wNoise(p * 1.6) - 0.5) * 0.06;
  vec2 stepDir = dir * 0.24;
  float s0 = wNoise((q - stepDir + perp * sway) * 3.8);
  float s1 = wNoise((q - perp * sway * 0.5) * 3.8);
  float s2 = wNoise((q + stepDir + perp * sway) * 3.8);
  return s0 * 0.28 + s1 * 0.44 + s2 * 0.28;
}
`;

export class WaterSurface {
  readonly group = new THREE.Group();
  readonly surfaceMesh: THREE.Mesh;
  private readonly n: number;
  private readonly surfaceGeo: THREE.BufferGeometry;
  private readonly surfaceMat: THREE.MeshPhysicalMaterial;
  private readonly rimGeo: THREE.BufferGeometry;
  private readonly rimMat: THREE.MeshPhysicalMaterial;
  private readonly fieldData: Uint8Array;
  private readonly fieldTex: THREE.DataTexture;
  private readonly ripples: THREE.DataTexture;
  private readonly uniforms: WaterUniforms;
  private readonly flowX: Float32Array;
  private readonly flowZ: Float32Array;
  private readonly flow: Float32Array;
  private readonly fieldX: Float32Array;
  private readonly fieldZ: Float32Array;
  private readonly warpedX: Float32Array;
  private readonly warpedZ: Float32Array;
  private readonly sampleChannel: ChannelSampler;
  private readonly groundHeight: GroundHeightSampler;
  private time = 0;

  constructor(
    n: number,
    rimCount: number,
    roundCorner: CornerRounder,
    sampleChannel: ChannelSampler,
    groundHeight: GroundHeightSampler
  ) {
    this.n = n;
    this.sampleChannel = sampleChannel;
    this.groundHeight = groundHeight;
    this.flow = new Float32Array(n * n);
    this.flowX = new Float32Array(n * n);
    this.flowZ = new Float32Array(n * n);
    this.flowX.fill(0.707);
    this.flowZ.fill(0.707);

    // Precompute field grid coordinates & bank-warp offsets once per board size.
    const total = FIELD_RES * FIELD_RES;
    this.fieldX = new Float32Array(total);
    this.fieldZ = new Float32Array(total);
    this.warpedX = new Float32Array(total);
    this.warpedZ = new Float32Array(total);
    const half = n / 2;
    for (let j = 0; j < FIELD_RES; j++) {
      const z = -half + ((j + 0.5) / FIELD_RES) * n;
      for (let i = 0; i < FIELD_RES; i++) {
        const x = -half + ((i + 0.5) / FIELD_RES) * n;
        const idx = j * FIELD_RES + i;
        this.fieldX[idx] = x;
        this.fieldZ[idx] = z;
        this.warpedX[idx] =
          x + (blotch(x * 1.45 + 3.7, z * 1.45 + 9.2) - 0.5) * 2 * BANK_WARP;
        this.warpedZ[idx] =
          z + (blotch(x * 1.45 + 14.1, z * 1.45 + 2.5) - 0.5) * 2 * BANK_WARP;
      }
    }

    this.surfaceGeo = makeWaterGrid(n, roundCorner);

    this.fieldData = new Uint8Array(total * 4);
    this.fieldTex = new THREE.DataTexture(
      this.fieldData,
      FIELD_RES,
      FIELD_RES,
      THREE.RGBAFormat
    );
    this.fieldTex.minFilter = THREE.LinearFilter;
    this.fieldTex.magFilter = THREE.LinearFilter;
    this.fieldTex.wrapS = THREE.ClampToEdgeWrapping;
    this.fieldTex.wrapT = THREE.ClampToEdgeWrapping;
    this.fieldTex.needsUpdate = true;

    this.ripples = rippleNormals();
    this.uniforms = {
      uFieldTex: { value: this.fieldTex },
      uNoiseTex: { value: noiseLut() },
      uTime: { value: 0 },
      uBoardSize: { value: n },
      uShallow: { value: new THREE.Color(PALETTE.waterShallow) },
      uMid: { value: new THREE.Color(PALETTE.water) },
      uDeep: { value: new THREE.Color(PALETTE.waterDeep) },
      uFoam: { value: new THREE.Color(PALETTE.waterFoam) },
    };

    const mat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      clearcoat: 0.72,
      clearcoatRoughness: 0.18,
      clearcoatNormalMap: this.ripples,
      clearcoatNormalScale: new THREE.Vector2(1.2, 1.2),
      normalMap: this.ripples,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.22,
      metalness: 0,
      transparent: true,
      depthWrite: false,
    });
    this.surfaceMat = mat;

    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uTime;
uniform float uBoardSize;
varying vec2 vWaterXZ;
varying vec2 vBoardUv;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
transformed.y += 0.008 * sin(uTime * 1.9 + position.x * 3.1 + position.z * 1.7)
               + 0.004 * sin(uTime * 3.3 - position.z * 4.3);`
        )
        .replace(
          '#include <project_vertex>',
          `vWaterXZ = position.xz;
vBoardUv = (position.xz + vec2(uBoardSize * 0.5)) / uBoardSize;
#include <project_vertex>`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${WATER_GLSL_HELPERS}`)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
vec4 wf = texture2D(uFieldTex, clamp(vBoardUv, 0.002, 0.998));
float wDepth = wf.r;
float wFlow = wf.g;
vec2 wRawDir = wf.ba * 2.0 - 1.0;
float wDirLen = length(wRawDir);
vec2 wDir = wDirLen > 0.05 ? wRawDir / wDirLen : vec2(0.7071, 0.7071);
vec2 wPerp = vec2(-wDir.y, wDir.x);

float wEdgeNoise = wFbm(vWaterXZ * 4.2 + vec2(1.7, 4.3));
float wFlowAlpha = smoothstep(0.42, 0.56, wFlow);
float wShoreAlpha = smoothstep(0.004, 0.052, wDepth + (wEdgeNoise - 0.5) * 0.025);
float wAlpha = wFlowAlpha * wShoreAlpha;
if (wAlpha < 0.01) discard;

// Vibrant luminous turquoise depth gradient with soft glazed underwater variation.
vec3 wCol = mix(uShallow, uMid, smoothstep(0.02, 0.36, wDepth));
wCol = mix(wCol, uDeep, smoothstep(0.32, 0.90, wDepth));

float wCaustic = wFbm(vWaterXZ * 2.3 - wDir * (uTime * 0.14));
wCol *= 0.94 + 0.12 * wCaustic;

// Organic delicate shoreline meniscus hugging every bend (crisp & hand-painted).
float wShoreN = wFbm(vWaterXZ * 5.2 - wDir * (uTime * 0.18));
float wBreak = texture2D(uNoiseTex, (vWaterXZ * 4.4 + vec2(3.1, 7.4)) * INV_NOISE_P).a;
float wMeniscusBand = 1.0 - smoothstep(0.012, 0.105 + 0.075 * wShoreN, wDepth);
float wMeniscus = wMeniscusBand * smoothstep(0.20, 0.64, wShoreN * 0.72 + wBreak * 0.45);

// Stream-hugging painted current ribbons: iso-depth contours naturally bend
// parallel to both banks around every 90-degree corner with zero shear.
float wT1 = fract(uTime * 0.16);
float wT2 = fract(uTime * 0.16 + 0.5);
float wBlend = abs(2.0 * wT1 - 1.0);
float wWave1 = wFbm(vWaterXZ * 2.4 - wDir * (wT1 * 1.25));
float wWave2 = texture2D(uNoiseTex, (vWaterXZ * 2.4 - wDir * (wT2 * 1.25)) * INV_NOISE_P).b;
float wWave = mix(wWave1, wWave2, wBlend);

// Broken dash mask along the flow so ribbons read as elegant brushstrokes.
float wDash1 = flowWisp(vWaterXZ * 0.9, wDir, wPerp, wT1 * 1.35);
float wDash2 = flowWisp(vWaterXZ * 0.9 + vec2(4.1, 7.7), wDir, wPerp, wT2 * 1.35);
float wDash = mix(wDash1, wDash2, wBlend);

// Gently undulating painterly current ribbons down the middle of the stream.
float wWarpDepth = wDepth + (wWave - 0.5) * 0.42 + (wDash - 0.5) * 0.26;
float wLinesA = pow(0.5 + 0.5 * sin(wWarpDepth * 14.5 + wDash * 3.8), 3.6);
float wLinesB = pow(0.5 + 0.5 * sin(wWarpDepth * 23.0 - wWave * 4.5 + 1.4), 5.5);
float wCenterMask = smoothstep(0.18, 0.46, wDepth);
float wDashMask = smoothstep(0.38, 0.70, wDash);
float wAquaRibbon = (wLinesA * 0.44 + wLinesB * 0.28) * wCenterMask * wDashMask;

// Subtle luminous pale-aqua current wash down the channel spine.
float wSpine = smoothstep(0.50, 0.80, wDash) * smoothstep(0.28, 0.62, wDepth) * 0.18;

// Subtle glossy aqua highlight where the river meets the board edge.
float wRimDist = min(
  min(vBoardUv.x, 1.0 - vBoardUv.x),
  min(vBoardUv.y, 1.0 - vBoardUv.y)
) * uBoardSize;
float wBoardLip = (1.0 - smoothstep(0.0, 0.045, wRimDist)) * 0.22;

vec3 wPaleAqua = mix(uShallow, uFoam, 0.58);
wCol = mix(wCol, wPaleAqua, clamp(wAquaRibbon + wSpine + wBoardLip, 0.0, 0.66));
wCol = mix(wCol, uFoam, clamp(wMeniscus * 0.82 + wLinesB * wDashMask * wCenterMask * 0.22, 0.0, 0.85));

// Sparse, delicate sunlit sparkles along the channel center (never glitter).
float wSpA = wNoise(vWaterXZ * 24.0 - wDir * (uTime * 0.55));
float wSpB = wNoise(vWaterXZ * 29.0 + wPerp * (uTime * 0.28) + vec2(6.3, 2.9));
float wSparkle = smoothstep(0.84, 0.94, wSpA * wSpB * 1.24) * smoothstep(0.26, 0.55, wDepth);

diffuseColor.rgb = wCol;
diffuseColor.a = wAlpha;`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
// Keep delicate highlights and sparse glints luminous in soft morning light.
totalEmissiveRadiance += wPaleAqua * (wAquaRibbon * 0.12 + wMeniscus * 0.11) + uFoam * (wSparkle * 0.85);`
        );
    };
    mat.customProgramCacheKey = () => 'diorama-water-v2';

    const surfaceMesh = new THREE.Mesh(this.surfaceGeo, mat);
    surfaceMesh.receiveShadow = true;
    surfaceMesh.renderOrder = 1;
    this.surfaceMesh = surfaceMesh;

    // Thick glossy turquoise water cross-section along perimeter water cells.
    this.rimGeo = new THREE.BufferGeometry();
    const rimRows = 3;
    const rimVerts = (rimCount + 1) * rimRows;
    this.rimGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(rimVerts * 3), 3)
    );
    this.rimGeo.setAttribute(
      'color',
      new THREE.BufferAttribute(new Float32Array(rimVerts * 3), 3)
    );
    const rimIdx: number[] = [];
    for (let k = 0; k < rimCount; k++) {
      for (let r = 0; r < rimRows - 1; r++) {
        const a = k * rimRows + r;
        const b = (k + 1) * rimRows + r;
        rimIdx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    this.rimGeo.setIndex(rimIdx);
    this.rimMat = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.18,
      metalness: 0,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
    });
    const rimMesh = new THREE.Mesh(this.rimGeo, this.rimMat);
    rimMesh.receiveShadow = true;
    rimMesh.renderOrder = 1;

    this.group.add(surfaceMesh, rimMesh);
  }

  /** Computes smooth per-cell downstream flow vectors from BFS flow distances. */
  setFlowDirections(dist: ReadonlyMap<number, number>): void {
    const n = this.n;
    const rawX = new Float32Array(n * n);
    const rawZ = new Float32Array(n * n);
    const dirs: readonly [number, number][] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const i = r * n + c;
        const d = dist.get(i);
        if (d === undefined) continue;
        let vx = 0;
        let vz = 0;
        for (const [dc, dr] of dirs) {
          const nc = c + dc;
          const nr = r + dr;
          if (nc < 0 || nc >= n || nr < 0 || nr >= n) continue;
          const nd = dist.get(nr * n + nc);
          if (nd === undefined) continue;
          if (nd > d) {
            vx += dc;
            vz += dr;
          } else if (nd < d) {
            vx -= dc;
            vz -= dr;
          }
        }
        const len = Math.hypot(vx, vz);
        if (len > 1e-3) {
          rawX[i] = vx / len;
          rawZ[i] = vz / len;
        } else {
          // Single-cell spring pool: gentle diagonal drift toward board centre.
          const cx = n / 2 - 0.5 - c;
          const cz = n / 2 - 0.5 - r;
          const cl = Math.hypot(cx, cz) || 1;
          rawX[i] = cx / cl;
          rawZ[i] = cz / cl;
        }
      }
    }
    // Smooth flow vectors across immediate neighbours so bends curve organically.
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const i = r * n + c;
        let sx = rawX[i]! * 2.0;
        let sz = rawZ[i]! * 2.0;
        for (const [dc, dr] of dirs) {
          const nc = c + dc;
          const nr = r + dr;
          if (nc < 0 || nc >= n || nr < 0 || nr >= n) continue;
          const ni = nr * n + nc;
          sx += rawX[ni]!;
          sz += rawZ[ni]!;
        }
        const len = Math.hypot(sx, sz);
        if (len > 1e-3) {
          this.flowX[i] = sx / len;
          this.flowZ[i] = sz / len;
        } else {
          this.flowX[i] = 0.707;
          this.flowZ[i] = 0.707;
        }
      }
    }
    this.rebuildFlowDirs();
  }

  /** Updates displayed water levels (0..1 per cell) and perimeter rim wall. */
  setFlow(
    levels: ArrayLike<number>,
    topPositions: Float32Array,
    rimIndices: readonly number[]
  ): void {
    for (let i = 0; i < this.flow.length; i++) this.flow[i] = levels[i] ?? 0;
    this.rebuildFlowLevel();
    this.rebuildRim(topPositions, rimIndices);
  }

  /** Rebuilds depth channel and rim wall after terrain channels change. */
  rebuild(topPositions: Float32Array, rimIndices: readonly number[]): void {
    this.rebuildDepth();
    this.rebuildRim(topPositions, rimIndices);
  }

  /** Switches water surface and rim tint between sunlit day and moonlit night. */
  setNight(on: boolean): void {
    this.uniforms.uShallow.value.setHex(on ? NIGHT.water.shallow : PALETTE.waterShallow);
    this.uniforms.uMid.value.setHex(on ? NIGHT.water.mid : PALETTE.water);
    this.uniforms.uDeep.value.setHex(on ? NIGHT.water.deep : PALETTE.waterDeep);
    this.uniforms.uFoam.value.setHex(on ? NIGHT.water.foam : PALETTE.waterFoam);
    this.rimMat.color.setHex(on ? 0x7a9ad6 : 0xffffff);
  }

  tick(dt: number): void {
    this.time += dt;
    this.uniforms.uTime.value = this.time;
    this.ripples.offset.set(
      this.time * WATER_RIPPLE.drift,
      -this.time * WATER_RIPPLE.drift * 0.6
    );
  }

  dispose(): void {
    this.surfaceGeo.dispose();
    this.surfaceMat.dispose();
    this.rimGeo.dispose();
    this.rimMat.dispose();
    this.fieldTex.dispose();
  }

  private sampleDir(field: Float32Array, x: number, z: number): number {
    const n = this.n;
    const u = Math.min(n - 1.001, Math.max(0, x + n / 2 - 0.5));
    const v = Math.min(n - 1.001, Math.max(0, z + n / 2 - 0.5));
    const c0 = Math.floor(u);
    const r0 = Math.floor(v);
    const c1 = Math.min(n - 1, c0 + 1);
    const r1 = Math.min(n - 1, r0 + 1);
    const fu = u - c0;
    const fv = v - r0;
    const a = field[r0 * n + c0]!;
    const b = field[r0 * n + c1]!;
    const c = field[r1 * n + c0]!;
    const d = field[r1 * n + c1]!;
    return a + (b - a) * fu + (c - a) * fv + (a - b - c + d) * fu * fv;
  }

  /** Updates only channel R (water depth) when terrain channels change. */
  private rebuildDepth(): void {
    const maxDepth = LEVEL.water - LEVEL.bed;
    const invMaxDepth = 1 / maxDepth;
    const data = this.fieldData;
    const fx = this.fieldX;
    const fz = this.fieldZ;
    const total = fx.length;
    for (let idx = 0; idx < total; idx++) {
      const gy = this.groundHeight(fx[idx]!, fz[idx]!);
      const raw = (LEVEL.water - gy) * invMaxDepth;
      const depth = raw <= 0 ? 0 : raw >= 1 ? 1 : raw;
      data[idx * 4] = Math.round(depth * 255);
    }
    this.fieldTex.needsUpdate = true;
  }

  /** Updates only channel G (animated fill level) — ~70x faster than full rebuild. */
  private rebuildFlowLevel(): void {
    const n = this.n;
    const half = n / 2;
    const data = this.fieldData;
    const wx = this.warpedX;
    const wz = this.warpedZ;
    const flow = this.flow;
    const total = wx.length;
    for (let idx = 0; idx < total; idx++) {
      // Skip completely dry pixels (depth === 0) unless near a channel edge.
      const f = filteredAt(flow, n, half, wx[idx]!, wz[idx]!);
      const clamped = f <= 0 ? 0 : f >= 1 ? 1 : f;
      data[idx * 4 + 1] = Math.round(clamped * 255);
    }
    this.fieldTex.needsUpdate = true;
  }

  /** Updates only channels BA (downstream flow direction) when river layout changes. */
  private rebuildFlowDirs(): void {
    const data = this.fieldData;
    const fx = this.fieldX;
    const fz = this.fieldZ;
    const total = fx.length;
    for (let idx = 0; idx < total; idx++) {
      const x = fx[idx]!;
      const z = fz[idx]!;
      const vx = this.sampleDir(this.flowX, x, z);
      const vz = this.sampleDir(this.flowZ, x, z);
      const len = Math.hypot(vx, vz) || 1;
      const o = idx * 4;
      data[o + 2] = Math.round(((vx / len) * 0.5 + 0.5) * 255);
      data[o + 3] = Math.round(((vz / len) * 0.5 + 0.5) * 255);
    }
    this.fieldTex.needsUpdate = true;
  }

  private rebuildRim(
    top: Float32Array,
    rim: readonly number[]
  ): void {
    const pos = this.rimGeo.getAttribute('position') as THREE.BufferAttribute;
    const col = this.rimGeo.getAttribute('color') as THREE.BufferAttribute;
    const p = pos.array as Float32Array;
    const c = col.array as Float32Array;
    const rows = 3;
    const lipCol = new THREE.Color(0x9ce2ea);
    const midCol = new THREE.Color(PALETTE.water);
    const botCol = new THREE.Color(PALETTE.waterDeep);
    const rowCols = [lipCol, midCol, botCol];
    for (let k = 0; k <= rim.length; k++) {
      const v = rim[k % rim.length]!;
      const x = top[v * 3]!;
      const gy = top[v * 3 + 1]!;
      const z = top[v * 3 + 2]!;
      const f = this.sampleChannel(this.flow, this.n, x, z);
      const wet = f > 0.48 && gy < LEVEL.water - 0.008;
      const yTop = wet ? LEVEL.water : gy;
      const yBot = wet ? gy - 0.015 : gy;
      const len = Math.hypot(x, z) || 1;
      const ys = [yTop, yTop - (yTop - yBot) * 0.22, yBot];
      // Slight rounded lip bulge at the top of the glossy water rim.
      const insets = [-0.002, -0.014, -0.008];
      for (let r = 0; r < rows; r++) {
        const o = (k * rows + r) * 3;
        const inset = wet ? insets[r]! : 0;
        p[o] = x - (x / len) * inset;
        p[o + 1] = ys[r]!;
        p[o + 2] = z - (z / len) * inset;
        const rc = rowCols[r]!;
        c[o] = rc.r;
        c[o + 1] = rc.g;
        c[o + 2] = rc.b;
      }
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
    this.rimGeo.computeVertexNormals();
    this.rimGeo.computeBoundingSphere();
  }
}
