// GLSL shaders for the miniature studio pipeline (`src/client/scene/studio.ts`):
// - Dual-scale horizon AO (micro crevices + macro contact) from resolved depth.
// - Separable 7-tap depth-preserving bilateral denoiser.
// - Warm multi-bounce clay AO + full-res micro cavity/ridge + macro tilt-shift
//   + delicate sunlit highlight bloom + NeutralToneMapping with alpha preserved.

export const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/**
 * Dual-scale horizon ambient occlusion from resolved depth buffer.
 * Uses exact algebraic unprojection from perspective projectionMatrixInverse
 * (handles asymmetric camera.setViewOffset 1:1 with 5x less ALU than mat4*vec4).
 * Minimum-difference 3-tap normal reconstruction eliminates silhouette halos.
 */
export const AO_FRAG = /* glsl */ `
precision highp float;

uniform sampler2D tDepth;
uniform vec2 uDepthParams;
uniform vec2 uUnprojScale;
uniform vec2 uUnprojOffset;
uniform vec2 uProjScale;
uniform vec2 uTexelSize;
uniform float uRadiusMicro;
uniform float uRadiusMacro;
uniform float uBias;
uniform float uStrength;

varying vec2 vUv;

float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

vec3 viewPos(vec2 uv, float depth) {
  float vz = 1.0 / (depth * uDepthParams.x + uDepthParams.y);
  return vec3((uv * uUnprojScale + uUnprojOffset) * vz, -vz);
}

float sampleDepth(vec2 uv) {
  return texture2D(tDepth, clamp(uv, vec2(0.001), vec2(0.999))).r;
}

void main() {
  float d0 = sampleDepth(vUv);
  if (d0 >= 0.9999) {
    gl_FragColor = vec4(1.0, 0.0, 0.0, 1.0);
    return;
  }

  vec3 P = viewPos(vUv, d0);
  float vz = max(0.1, -P.z);

  // 3-tap minimum-difference normal reconstruction (crisp at object edges).
  vec2 uvL = vUv - vec2(uTexelSize.x, 0.0);
  vec2 uvR = vUv + vec2(uTexelSize.x, 0.0);
  vec2 uvD = vUv - vec2(0.0, uTexelSize.y);
  vec2 uvU = vUv + vec2(0.0, uTexelSize.y);

  vec3 pL = viewPos(uvL, sampleDepth(uvL));
  vec3 pR = viewPos(uvR, sampleDepth(uvR));
  vec3 pD = viewPos(uvD, sampleDepth(uvD));
  vec3 pU = viewPos(uvU, sampleDepth(uvU));

  vec3 dxL = P - pL;
  vec3 dxR = pR - P;
  vec3 dX = abs(dxL.z) < abs(dxR.z) ? dxL : dxR;

  vec3 dyD = P - pD;
  vec3 dyU = pU - P;
  vec3 dY = abs(dyD.z) < abs(dyU.z) ? dyD : dyU;

  vec3 N = normalize(cross(dX, dY));
  if (dot(N, -P) < 0.0) N = -N;

  // Project world radii into UV space at current view depth.
  vec2 invTwoVz = uProjScale / (2.0 * vz);
  vec2 uvRadMicro = uRadiusMicro * invTwoVz;
  vec2 uvRadMacro = uRadiusMacro * invTwoVz;

  float jitterA = ign(gl_FragCoord.xy) * 6.2831853;
  float jitterR = ign(gl_FragCoord.xy + vec2(17.0, 31.0));

  float occMicro = 0.0;
  float occMacro = 0.0;

  // Rotate initial unit direction by 60 deg each step (1 sin/cos instead of 12).
  vec2 dir = vec2(cos(jitterA), sin(jitterA));
  const float COS60 = 0.5;
  const float SIN60 = 0.8660254;
  float invRadMicro = 1.0 / (uRadiusMicro * 1.15);
  float invRadMacro = 1.0 / (uRadiusMacro * 1.10);
  float maxDistMicro = uRadiusMicro * 1.35;
  float maxDistMacro = uRadiusMacro * 1.35;
  float biasMacro = uBias * 1.15;

  const int DIRS = 6;
  for (int i = 0; i < DIRS; i++) {
    // Micro crevice pass: 2 taps for tiles, stone mortar, bush leaves, seams.
    float maxMicro = 0.0;
    for (int s = 1; s <= 2; s++) {
      float frac = (float(s) - 0.35 + 0.35 * jitterR) * 0.5;
      vec2 suv = vUv + dir * uvRadMicro * frac;
      if (suv.x >= 0.0 && suv.x <= 1.0 && suv.y >= 0.0 && suv.y <= 1.0) {
        float sd = sampleDepth(suv);
        if (sd < 0.9999) {
          vec3 v = viewPos(suv, sd) - P;
          float distSq = dot(v, v);
          if (distSq > 1e-8 && distSq < maxDistMicro * maxDistMicro) {
            float dist = sqrt(distSq);
            float h = dot(N, v) / dist - uBias;
            float t = clamp((dist - uRadiusMicro * 0.2) * invRadMicro, 0.0, 1.0);
            float atten = 1.0 - t * t * (3.0 - 2.0 * t);
            maxMicro = max(maxMicro, max(0.0, h) * atten);
          }
        }
      }
    }
    occMicro += maxMicro;

    // Macro contact pass: 2 taps for eaves, wall bases, banks, and grid grooves.
    float maxMacro = 0.0;
    for (int s = 1; s <= 2; s++) {
      float frac = (float(s) - 0.3 + 0.3 * jitterR) * 0.5;
      vec2 suv = vUv + dir * uvRadMacro * frac;
      if (suv.x >= 0.0 && suv.x <= 1.0 && suv.y >= 0.0 && suv.y <= 1.0) {
        float sd = sampleDepth(suv);
        if (sd < 0.9999) {
          vec3 v = viewPos(suv, sd) - P;
          float distSq = dot(v, v);
          if (distSq > 1e-8 && distSq < maxDistMacro * maxDistMacro) {
            float dist = sqrt(distSq);
            float h = dot(N, v) / dist - biasMacro;
            float t = clamp((dist - uRadiusMacro * 0.25) * invRadMacro, 0.0, 1.0);
            float atten = 1.0 - t * t * (3.0 - 2.0 * t);
            maxMacro = max(maxMacro, max(0.0, h) * atten);
          }
        }
      }
    }
    occMacro += maxMacro;

    dir = vec2(dir.x * COS60 - dir.y * SIN60, dir.x * SIN60 + dir.y * COS60);
  }

  float occ = (occMicro * 0.56 + occMacro * 0.44) * (1.0 / float(DIRS));
  float ao = clamp(1.0 - occ * uStrength, 0.16, 1.0);
  // Store AO in R, normalized view depth in G for depth-aware blur.
  gl_FragColor = vec4(ao, clamp(vz * 0.0125, 0.0, 1.0), 0.0, 1.0);
}
`;

/** Separable 7-tap depth-preserving bilateral blur: noise-free yet crisp in crevices. */
export const BLUR_FRAG = /* glsl */ `
precision highp float;

uniform sampler2D tInput;
uniform vec2 uDir;
uniform float uDepthSharpness;

varying vec2 vUv;

void main() {
  vec4 center = texture2D(tInput, vUv);
  float d0 = center.g;
  if (d0 <= 0.0001) {
    gl_FragColor = center;
    return;
  }

  float sum = center.r * 0.294;
  float wSum = 0.294;

  // Unrolled 3 symmetric pairs for zero loop overhead on mobile GPUs.
  vec2 off0 = uDir * 1.0;
  vec4 sA0 = texture2D(tInput, clamp(vUv + off0, vec2(0.001), vec2(0.999)));
  vec4 sB0 = texture2D(tInput, clamp(vUv - off0, vec2(0.001), vec2(0.999)));
  float wA0 = 0.238 * exp(-abs(sA0.g - d0) * uDepthSharpness) * step(0.0001, sA0.g);
  float wB0 = 0.238 * exp(-abs(sB0.g - d0) * uDepthSharpness) * step(0.0001, sB0.g);
  sum += sA0.r * wA0 + sB0.r * wB0;
  wSum += wA0 + wB0;

  vec2 off1 = uDir * 2.15;
  vec4 sA1 = texture2D(tInput, clamp(vUv + off1, vec2(0.001), vec2(0.999)));
  vec4 sB1 = texture2D(tInput, clamp(vUv - off1, vec2(0.001), vec2(0.999)));
  float wA1 = 0.092 * exp(-abs(sA1.g - d0) * uDepthSharpness) * step(0.0001, sA1.g);
  float wB1 = 0.092 * exp(-abs(sB1.g - d0) * uDepthSharpness) * step(0.0001, sB1.g);
  sum += sA1.r * wA1 + sB1.r * wB1;
  wSum += wA1 + wB1;

  vec2 off2 = uDir * 3.45;
  vec4 sA2 = texture2D(tInput, clamp(vUv + off2, vec2(0.001), vec2(0.999)));
  vec4 sB2 = texture2D(tInput, clamp(vUv - off2, vec2(0.001), vec2(0.999)));
  float wA2 = 0.023 * exp(-abs(sA2.g - d0) * uDepthSharpness) * step(0.0001, sA2.g);
  float wB2 = 0.023 * exp(-abs(sB2.g - d0) * uDepthSharpness) * step(0.0001, sB2.g);
  sum += sA2.r * wA2 + sB2.r * wB2;
  wSum += wA2 + wB2;

  gl_FragColor = vec4(sum / max(wSum, 1e-4), d0, 0.0, 1.0);
}
`;

/**
 * Final miniature studio composite:
 * - Unpremultiplies linear HDR scene color cleanly.
 * - Combines denoised macro GTAO + full-res razor-sharp depth cavity AO through
 *   Jimenez multi-bounce warm clay occlusion (rich warm crevices, never grey).
 * - Adds subtle convex ridge softbox catchlight so clay tiles, stones & seams pop.
 * - Whisper-soft macro tilt-shift depth blur at far/near board corners.
 * - Gentle sunlit highlight bloom + photographic clay vibrance/contrast.
 * - Neutral tone mapping + sRGB output + premultiplied alpha for WebGL canvas.
 */
export const COMPOSITE_FRAG = /* glsl */ `
precision highp float;

uniform sampler2D tColor;
uniform sampler2D tAO;
uniform sampler2D tDepth;
uniform vec2 uDepthParams;
uniform vec2 uTexelSize;
uniform float uFocusDepth;
uniform float uDofSpan;
uniform float uDofBlurPx;
uniform float uCavityStrength;
uniform float uRidgeLift;
uniform float uBloomStrength;
uniform float uWarmth;
uniform float uVibrance;
uniform float uContrast;
uniform float uNight;
uniform float uPremultiply;

varying vec2 vUv;

float linearViewZ(vec2 uv) {
  float d = texture2D(tDepth, clamp(uv, vec2(0.001), vec2(0.999))).r;
  if (d >= 0.9999) return 0.0;
  return 1.0 / (d * uDepthParams.x + uDepthParams.y);
}

vec3 multiBounceClayAO(float vis, vec3 col, float night) {
  vec3 albedo = clamp(col, vec3(0.04), vec3(0.96));
  vec3 a =  2.0404 * albedo - 0.3324;
  vec3 b = -4.7951 * albedo + 0.6417;
  vec3 c =  2.7552 * albedo + 0.6903;
  vec3 x = vec3(vis);
  vec3 bounce = max(x, ((x * a + b) * x + c) * x);
  // Warm terracotta bounce in day crevices; cool velvety indigo in night crevices.
  vec3 creviceTint = mix(vec3(1.10, 0.94, 0.78), vec3(0.74, 0.84, 1.20), night);
  vec3 bounceShift = mix(creviceTint, vec3(1.0), vis);
  return clamp(bounce * bounceShift, vec3(0.0), vec3(1.0));
}

void main() {
  vec4 base = texture2D(tColor, vUv);
  float alpha = base.a;
  if (alpha < 0.001) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float vz = linearViewZ(vUv);

  // Subtle macro tilt-shift depth softness only at the very far/near edges.
  vec4 accum = base;
  if (uDofBlurPx > 0.01 && vz > 0.01) {
    float dof = smoothstep(0.45, 1.22, abs(vz - uFocusDepth) / max(0.5, uDofSpan));
    float rad = dof * uDofBlurPx;
    if (rad > 0.08) {
      float wSum = 1.0;
      vec2 stepDof = uTexelSize * rad;
      vec2 taps[6];
      taps[0] = vec2( 1.0,  0.0);
      taps[1] = vec2(-1.0,  0.0);
      taps[2] = vec2( 0.5,  0.866);
      taps[3] = vec2(-0.5,  0.866);
      taps[4] = vec2( 0.5, -0.866);
      taps[5] = vec2(-0.5, -0.866);
      for (int i = 0; i < 6; i++) {
        vec2 suv = clamp(vUv + taps[i] * stepDof, vec2(0.001), vec2(0.999));
        vec4 s = texture2D(tColor, suv);
        float svz = linearViewZ(suv);
        // Never bleed sharp foreground roofs or transparent background into blur.
        float w = s.a * step(0.01, svz) * exp(-abs(svz - vz) * 0.45);
        accum += s * w;
        wSum += w;
      }
      accum /= wSum;
    }
  }

  float outAlpha = clamp(accum.a, 0.0, 1.0);
  vec3 col = outAlpha > 1e-4 ? accum.rgb / outAlpha : vec3(0.0);

  // Apply warm multi-bounce clay AO + full-res micro cavity/ridge sculpting.
  if (vz > 0.01) {
    float macroAO = texture2D(tAO, vUv).r;

    // Full-res 4-tap depth curvature: isolates sub-pixel tile gaps, stone joints & clay rims.
    vec2 stepUv = uTexelSize * 1.4;
    float zL = linearViewZ(vUv - vec2(stepUv.x, 0.0));
    float zR = linearViewZ(vUv + vec2(stepUv.x, 0.0));
    float zD = linearViewZ(vUv - vec2(0.0, stepUv.y));
    float zU = linearViewZ(vUv + vec2(0.0, stepUv.y));

    float curv = 0.0;
    float cCount = 0.0;
    if (zL > 0.01 && zR > 0.01 && abs(zL - vz) < 0.22 && abs(zR - vz) < 0.22) {
      curv += ((zL + zR) * 0.5 - vz);
      cCount += 1.0;
    }
    if (zD > 0.01 && zU > 0.01 && abs(zD - vz) < 0.22 && abs(zU - vz) < 0.22) {
      curv += ((zD + zU) * 0.5 - vz);
      cCount += 1.0;
    }
    float cNorm = cCount > 0.5 ? curv / cCount : 0.0;
    // Negative cNorm = pixel is recessed behind neighbors (concave crevice/groove).
    // Positive cNorm = pixel protrudes ahead of neighbors (convex clay ridge/shoulder).
    float cavity = clamp(-cNorm * 22.0, 0.0, 1.0);
    float ridge = clamp(cNorm * 16.0, 0.0, 1.0);

    float combinedVis = clamp(macroAO * (1.0 - cavity * uCavityStrength), 0.14, 1.0);
    col *= multiBounceClayAO(combinedVis, col, uNight);
    vec3 ridgeTint = mix(vec3(1.04, 1.01, 0.94), vec3(0.92, 1.00, 1.24), uNight);
    col *= 1.0 + ridge * uRidgeLift * (1.0 + uNight * 0.65) * ridgeTint;
    // Subtle silvery moonlight rim on convex silhouettes (roof ridges, tiles, chimneys, wheel).
    col += ridge * uNight * vec3(0.036, 0.044, 0.068);

    // Delicate sunlit bloom by day; cozy golden hearth/lantern halation by night.
    if (uBloomStrength > 0.001) {
      vec3 glow = vec3(0.0);
      float bSpread = mix(1.0, 1.45, uNight);
      vec2 b0 = vec2(2.2, 1.2) * bSpread * uTexelSize;
      vec2 b1 = vec2(-1.2, 2.2) * bSpread * uTexelSize;
      vec4 bs0 = texture2D(tColor, clamp(vUv + b0, vec2(0.001), vec2(0.999)));
      vec4 bs1 = texture2D(tColor, clamp(vUv - b0, vec2(0.001), vec2(0.999)));
      vec4 bs2 = texture2D(tColor, clamp(vUv + b1, vec2(0.001), vec2(0.999)));
      vec4 bs3 = texture2D(tColor, clamp(vUv - b1, vec2(0.001), vec2(0.999)));
      vec3 bc0 = bs0.a > 1e-4 ? bs0.rgb / bs0.a : vec3(0.0);
      vec3 bc1 = bs1.a > 1e-4 ? bs1.rgb / bs1.a : vec3(0.0);
      vec3 bc2 = bs2.a > 1e-4 ? bs2.rgb / bs2.a : vec3(0.0);
      vec3 bc3 = bs3.a > 1e-4 ? bs3.rgb / bs3.a : vec3(0.0);
      const vec3 LUM = vec3(0.299, 0.587, 0.114);
      float lo = mix(1.02, 0.58, uNight);
      float hi = mix(1.65, 1.32, uNight);
      glow += bc0 * smoothstep(lo, hi, dot(bc0, LUM));
      glow += bc1 * smoothstep(lo, hi, dot(bc1, LUM));
      glow += bc2 * smoothstep(lo, hi, dot(bc2, LUM));
      glow += bc3 * smoothstep(lo, hi, dot(bc3, LUM));
      vec3 bloomTint = mix(vec3(1.06, 0.99, 0.90), vec3(1.18, 0.94, 0.68), uNight);
      col += (glow * 0.25) * uBloomStrength * bloomTint;
    }

    // Photographic warm clay vibrance & gentle tonal contrast (solid board only).
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float maxC = max(col.r, max(col.g, col.b));
    float minC = min(col.r, min(col.g, col.b));
    float sat = (maxC - minC) / max(maxC, 1e-4);
    col = mix(vec3(luma), col, 1.0 + uVibrance * (1.0 - sat * 0.55));
    // Gentle midtone sculptural contrast around linear 0.18 middle-grey.
    col = max(vec3(0.0), pow(max(col, vec3(1e-5)) * 5.5555556, vec3(1.0 + uContrast)) * 0.18);
    col *= vec3(1.0 + uWarmth, 1.0 + uWarmth * 0.35, 1.0 - uWarmth * 0.5);
  }

  gl_FragColor = vec4(col, outAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // Canvas uses premultipliedAlpha: true; premultiply only on final screen output.
  gl_FragColor.rgb *= mix(1.0, gl_FragColor.a, uPremultiply);
}
`;
