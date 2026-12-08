// Glossy stylized river water: per-pixel depth shading, organic white shoreline
// meniscus, flow-aligned hand-painted current ribbons, sunlit glints, and a
// thick sculpted water cross-section wherever the river meets the board rim.

import * as THREE from 'three';
import { LEVEL, PALETTE } from './look.ts';

const WATER_SUBDIV = 10;
const FIELD_RES = 256;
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
  uTime: { value: number };
  uBoardSize: { value: number };
  uShallow: { value: THREE.Color };
  uMid: { value: THREE.Color };
  uDeep: { value: THREE.Color };
  uFoam: { value: THREE.Color };
};

/** Tileable ripple normals: elongated crests for glossy morning-sun highlights. */
function rippleNormals(): THREE.Texture {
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
  return tex;
}

function makeWaterGrid(
  n: number,
  roundCorner: CornerRounder
): { geo: THREE.BufferGeometry; xs: Float32Array; zs: Float32Array } {
  const side = n * WATER_SUBDIV + 1;
  const count = side * side;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const xs = new Float32Array(count);
  const zs = new Float32Array(count);
  const half = n / 2;
  for (let iz = 0; iz < side; iz++) {
    for (let ix = 0; ix < side; ix++) {
      const i = iz * side + ix;
      const [x, z] = roundCorner(
        -half + ix / WATER_SUBDIV,
        -half + iz / WATER_SUBDIV,
        half
      );
      xs[i] = x;
      zs[i] = z;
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
  return { geo, xs, zs };
}

/** GLSL helpers injected into MeshPhysicalMaterial for painted toy-village water. */
const WATER_GLSL_HELPERS = /* glsl */ `
uniform sampler2D uFieldTex;
uniform float uTime;
uniform float uBoardSize;
uniform vec3 uShallow;
uniform vec3 uMid;
uniform vec3 uDeep;
uniform vec3 uFoam;
varying vec2 vWaterXZ;
varying vec2 vBoardUv;

float wHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float wNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(wHash(i), wHash(i + vec2(1.0, 0.0)), u.x),
    mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float wFbm(vec2 p) {
  return wNoise(p) * 0.65 + wNoise(p * 2.13 + vec2(7.3, 11.7)) * 0.35;
}

// Soft elongated current wisp aligned along unit flow direction dir.
float flowWisp(vec2 p, vec2 dir, vec2 perp, float phase) {
  vec2 q = p - dir * phase;
  float s = 0.0;
  float wSum = 0.0;
  for (int k = -3; k <= 3; k++) {
    float fk = float(k);
    float w = 1.0 - abs(fk) * 0.22;
    float sway = sin(fk * 0.9 + wNoise(p * 1.6) * 6.2831) * 0.032;
    vec2 sp = q + dir * (fk * 0.12) + perp * sway;
    s += wNoise(sp * 3.8) * w;
    wSum += w;
  }
  return s / wSum;
}
`;

export class WaterSurface {
  readonly group = new THREE.Group();
  private readonly n: number;
  private readonly surfaceGeo: THREE.BufferGeometry;
  private readonly xs: Float32Array;
  private readonly zs: Float32Array;
  private readonly rimGeo: THREE.BufferGeometry;
  private readonly fieldData: Uint8Array;
  private readonly fieldTex: THREE.DataTexture;
  private readonly ripples: THREE.Texture;
  private readonly uniforms: WaterUniforms;
  private readonly flowX: Float32Array;
  private readonly flowZ: Float32Array;
  private readonly flow: Float32Array;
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

    const grid = makeWaterGrid(n, roundCorner);
    this.surfaceGeo = grid.geo;
    this.xs = grid.xs;
    this.zs = grid.zs;

    this.fieldData = new Uint8Array(FIELD_RES * FIELD_RES * 4);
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

    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uBoardSize;
varying vec2 vWaterXZ;
varying vec2 vBoardUv;`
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
float wBreak = wNoise(vWaterXZ * 8.8 + vec2(3.1, 7.4));
float wMeniscusBand = 1.0 - smoothstep(0.012, 0.105 + 0.075 * wShoreN, wDepth);
float wMeniscus = wMeniscusBand * smoothstep(0.20, 0.64, wShoreN * 0.72 + wBreak * 0.45);

// Stream-hugging painted current ribbons: iso-depth contours naturally bend
// parallel to both banks around every 90-degree corner with zero shear.
float wT1 = fract(uTime * 0.16);
float wT2 = fract(uTime * 0.16 + 0.5);
float wBlend = abs(2.0 * wT1 - 1.0);
float wWave1 = wFbm(vWaterXZ * 2.4 - wDir * (wT1 * 1.25));
float wWave2 = wFbm(vWaterXZ * 2.4 - wDir * (wT2 * 1.25) + vec2(5.3, 3.1));
float wWave = mix(wWave1, wWave2, wBlend);

// Broken dash mask along the flow so ribbons read as elegant brushstrokes.
float wDash1 = flowWisp(vWaterXZ * 0.9, wDir, wPerp, wT1 * 1.35);
float wDash2 = flowWisp(vWaterXZ * 0.9 + vec2(4.1, 7.7), wDir, wPerp, wT2 * 1.35);
float wDash = mix(wDash1, wDash2, wBlend);

// Gently undulating painterly current ribbons down the middle of the stream
// (strong organic warp so they never read as parallel topographic lines).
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
    mat.customProgramCacheKey = () => 'diorama-water-v1';

    const surfaceMesh = new THREE.Mesh(this.surfaceGeo, mat);
    surfaceMesh.receiveShadow = true;
    surfaceMesh.renderOrder = 1;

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
    const rimMat = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.18,
      metalness: 0,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
    });
    const rimMesh = new THREE.Mesh(this.rimGeo, rimMat);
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
    this.rebuildField();
  }

  /** Updates displayed water levels (0..1 per cell) and perimeter rim wall. */
  setFlow(
    levels: ArrayLike<number>,
    topPositions: Float32Array,
    rimIndices: readonly number[]
  ): void {
    for (let i = 0; i < this.flow.length; i++) this.flow[i] = levels[i] ?? 0;
    this.rebuildField();
    this.rebuildRim(topPositions, rimIndices);
  }

  /** Rebuilds depth texture and rim wall after terrain channels change. */
  rebuild(topPositions: Float32Array, rimIndices: readonly number[]): void {
    this.rebuildField();
    this.rebuildRim(topPositions, rimIndices);
  }

  tick(dt: number): void {
    this.time += dt;
    this.uniforms.uTime.value = this.time;
    this.ripples.offset.set(
      this.time * WATER_RIPPLE.drift,
      -this.time * WATER_RIPPLE.drift * 0.6
    );
    const pos = this.surfaceGeo.getAttribute('position') as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const { xs, zs } = this;
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i]!;
      const z = zs[i]!;
      arr[i * 3 + 1] =
        LEVEL.water +
        0.008 * Math.sin(this.time * 1.9 + x * 3.1 + z * 1.7) +
        0.004 * Math.sin(this.time * 3.3 - z * 4.3);
    }
    pos.needsUpdate = true;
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

  private rebuildField(): void {
    const n = this.n;
    const half = n / 2;
    const maxDepth = LEVEL.water - LEVEL.bed;
    const data = this.fieldData;
    for (let j = 0; j < FIELD_RES; j++) {
      const z = -half + ((j + 0.5) / FIELD_RES) * n;
      for (let i = 0; i < FIELD_RES; i++) {
        const x = -half + ((i + 0.5) / FIELD_RES) * n;
        const gy = this.groundHeight(x, z);
        const depth = Math.min(1, Math.max(0, (LEVEL.water - gy) / maxDepth));
        const flow = Math.min(1, Math.max(0, this.sampleChannel(this.flow, n, x, z)));
        const vx = this.sampleDir(this.flowX, x, z);
        const vz = this.sampleDir(this.flowZ, x, z);
        const len = Math.hypot(vx, vz) || 1;
        const o = (j * FIELD_RES + i) * 4;
        data[o] = Math.round(depth * 255);
        data[o + 1] = Math.round(flow * 255);
        data[o + 2] = Math.round(((vx / len) * 0.5 + 0.5) * 255);
        data[o + 3] = Math.round(((vz / len) * 0.5 + 0.5) * 255);
      }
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
