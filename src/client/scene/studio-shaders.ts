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
 * Uses uInvProj so asymmetric camera frustums (camera.setViewOffset) match 1:1.
 * Minimum-difference 3-tap normal reconstruction eliminates silhouette halos.
 */
export const AO_FRAG = /* glsl */ `
precision highp float;

uniform sampler2D tDepth;
uniform mat4 uInvProj;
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
  vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 view = uInvProj * clip;
  return view.xyz / view.w;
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
  float dL = sampleDepth(vUv - vec2(uTexelSize.x, 0.0));
  float dR = sampleDepth(vUv + vec2(uTexelSize.x, 0.0));
  float dD = sampleDepth(vUv - vec2(0.0, uTexelSize.y));
  float dU = sampleDepth(vUv + vec2(0.0, uTexelSize.y));

  vec3 pL = viewPos(vUv - vec2(uTexelSize.x, 0.0), dL);
  vec3 pR = viewPos(vUv + vec2(uTexelSize.x, 0.0), dR);
  vec3 pD = viewPos(vUv - vec2(0.0, uTexelSize.y), dD);
  vec3 pU = viewPos(vUv + vec2(0.0, uTexelSize.y), dU);

  vec3 dxL = P - pL;
  vec3 dxR = pR - P;
  vec3 dX = abs(dxL.z) < abs(dxR.z) ? dxL : dxR;

  vec3 dyD = P - pD;
  vec3 dyU = pU - P;
  vec3 dY = abs(dyD.z) < abs(dyU.z) ? dyD : dyU;

  vec3 N = normalize(cross(dX, dY));
  if (dot(N, -P) < 0.0) N = -N;

  // Project world radii into UV space at current view depth.
  vec2 uvRadMicro = (uRadiusMicro * uProjScale) / (2.0 * vz);
  vec2 uvRadMacro = (uRadiusMacro * uProjScale) / (2.0 * vz);

  float jitterA = ign(gl_FragCoord.xy) * 6.2831853;
  float jitterR = ign(gl_FragCoord.xy + vec2(17.0, 31.0));

  float occMicro = 0.0;
  float occMacro = 0.0;

  const int DIRS = 6;
  for (int i = 0; i < DIRS; i++) {
    float a = jitterA + (float(i) / float(DIRS)) * 6.2831853;
    vec2 dir = vec2(cos(a), sin(a));

    // Micro crevice pass: 2 taps for tiles, stone mortar, bush leaves, seams.
    float maxMicro = 0.0;
    for (int s = 1; s <= 2; s++) {
      float frac = (float(s) - 0.35 + 0.35 * jitterR) / 2.0;
      vec2 suv = vUv + dir * uvRadMicro * frac;
      if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;
      float sd = sampleDepth(suv);
      if (sd >= 0.9999) continue;
      vec3 v = viewPos(suv, sd) - P;
      float dist = length(v);
      if (dist < 1e-4 || dist > uRadiusMicro * 1.35) continue;
      float h = dot(N, v) / dist - uBias;
      float atten = 1.0 - smoothstep(uRadiusMicro * 0.2, uRadiusMicro * 1.35, dist);
      maxMicro = max(maxMicro, max(0.0, h) * atten);
    }
    occMicro += maxMicro;

    // Macro contact pass: 2 taps for eaves, wall bases, banks, and grid grooves.
    float maxMacro = 0.0;
    for (int s = 1; s <= 2; s++) {
      float frac = (float(s) - 0.3 + 0.3 * jitterR) / 2.0;
      vec2 suv = vUv + dir * uvRadMacro * frac;
      if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;
      float sd = sampleDepth(suv);
      if (sd >= 0.9999) continue;
      vec3 v = viewPos(suv, sd) - P;
      float dist = length(v);
      if (dist < 1e-4 || dist > uRadiusMacro * 1.35) continue;
      float h = dot(N, v) / dist - uBias * 1.15;
      float atten = 1.0 - smoothstep(uRadiusMacro * 0.25, uRadiusMacro * 1.35, dist);
      maxMacro = max(maxMacro, max(0.0, h) * atten);
    }
    occMacro += maxMacro;
  }

  float occ = (occMicro * 0.56 + occMacro * 0.44) / float(DIRS);
  float ao = clamp(1.0 - occ * uStrength, 0.16, 1.0);
  // Store AO in R, normalized view depth in G for depth-aware blur.
  gl_FragColor = vec4(ao, clamp(vz / 80.0, 0.0, 1.0), 0.0, 1.0);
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

  float offsets[3];
  offsets[0] = 1.0;
  offsets[1] = 2.15;
  offsets[2] = 3.45;

  float weights[3];
  weights[0] = 0.238;
  weights[1] = 0.092;
  weights[2] = 0.023;

  for (int i = 0; i < 3; i++) {
    vec2 off = uDir * offsets[i];
    vec4 sA = texture2D(tInput, clamp(vUv + off, vec2(0.001), vec2(0.999)));
    vec4 sB = texture2D(tInput, clamp(vUv - off, vec2(0.001), vec2(0.999)));

    float wA = weights[i] * exp(-abs(sA.g - d0) * uDepthSharpness) * step(0.0001, sA.g);
    float wB = weights[i] * exp(-abs(sB.g - d0) * uDepthSharpness) * step(0.0001, sB.g);

    sum += sA.r * wA + sB.r * wB;
    wSum += wA + wB;
  }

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
uniform mat4 uInvProj;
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

varying vec2 vUv;

float linearViewZ(vec2 uv) {
  float d = texture2D(tDepth, clamp(uv, vec2(0.001), vec2(0.999))).r;
  if (d >= 0.9999) return 0.0;
  vec4 clip = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec4 view = uInvProj * clip;
  return -(view.z / view.w);
}

vec3 multiBounceClayAO(float vis, vec3 col) {
  vec3 albedo = clamp(col, vec3(0.04), vec3(0.96));
  vec3 a =  2.0404 * albedo - 0.3324;
  vec3 b = -4.7951 * albedo + 0.6417;
  vec3 c =  2.7552 * albedo + 0.6903;
  vec3 x = vec3(vis);
  vec3 bounce = max(x, ((x * a + b) * x + c) * x);
  // Rich warm studio bounce in deep crevices so clay shadows stay cozy & saturated.
  vec3 warmShift = mix(vec3(1.10, 0.94, 0.78), vec3(1.0), vis);
  return clamp(bounce * warmShift, vec3(0.0), vec3(1.0));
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
      vec2 taps[6];
      taps[0] = vec2( 1.0,  0.0);
      taps[1] = vec2(-1.0,  0.0);
      taps[2] = vec2( 0.5,  0.866);
      taps[3] = vec2(-0.5,  0.866);
      taps[4] = vec2( 0.5, -0.866);
      taps[5] = vec2(-0.5, -0.866);
      for (int i = 0; i < 6; i++) {
        vec2 suv = clamp(vUv + taps[i] * uTexelSize * rad, vec2(0.001), vec2(0.999));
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
    col *= multiBounceClayAO(combinedVis, col);
    col *= 1.0 + ridge * uRidgeLift * vec3(1.04, 1.01, 0.94);
  }

  // Delicate sunlit bloom on bright linear crests (water sparkles, thatch, glaze).
  if (uBloomStrength > 0.001 && vz > 0.01) {
    vec3 glow = vec3(0.0);
    vec2 bOff[4];
    bOff[0] = vec2( 2.2,  1.2);
    bOff[1] = vec2(-2.2, -1.2);
    bOff[2] = vec2(-1.2,  2.2);
    bOff[3] = vec2( 1.2, -2.2);
    for (int i = 0; i < 4; i++) {
      vec4 bs = texture2D(tColor, clamp(vUv + bOff[i] * uTexelSize, vec2(0.001), vec2(0.999)));
      vec3 bc = bs.a > 1e-4 ? bs.rgb / bs.a : vec3(0.0);
      float lum = dot(bc, vec3(0.299, 0.587, 0.114));
      glow += bc * smoothstep(1.02, 1.65, lum);
    }
    col += (glow * 0.25) * uBloomStrength * vec3(1.06, 0.99, 0.90);
  }

  // Photographic warm clay vibrance & gentle tonal contrast (solid board only).
  if (vz > 0.01) {
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float maxC = max(col.r, max(col.g, col.b));
    float minC = min(col.r, min(col.g, col.b));
    float sat = (maxC - minC) / max(maxC, 1e-4);
    col = mix(vec3(luma), col, 1.0 + uVibrance * (1.0 - sat * 0.55));
    // Gentle midtone sculptural contrast around linear 0.18 middle-grey.
    col = max(vec3(0.0), pow(max(col, vec3(1e-5)) / 0.18, vec3(1.0 + uContrast)) * 0.18);
    col *= vec3(1.0 + uWarmth, 1.0 + uWarmth * 0.35, 1.0 - uWarmth * 0.5);
  }

  gl_FragColor = vec4(col, outAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // Canvas uses premultipliedAlpha: true; premultiply after sRGB encoding.
  gl_FragColor.rgb *= gl_FragColor.a;
}
`;
