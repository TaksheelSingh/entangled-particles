import * as THREE from 'three';

// Common GLSL header with shared uniforms and helpers
const COMMON_GLSL = `
  uniform vec4 uBlob[4];        // x, y (screen px), radius, on (1.0 or 0.0)
  uniform vec3 uColor[4];       // Orb colors
  uniform vec2 uOrigin, uView;  // Current window top-left and dimensions in screen px
  uniform float uTime, uDpr;
  varying vec3 vCol;
  varying float vAlpha;

  vec4 toClip(vec2 s) {
    vec2 q = (s - uOrigin) / uView;
    return vec4(q.x * 2.0 - 1.0, 1.0 - q.y * 2.0, 0.0, 1.0);
  }
`;

// 1. Orb Particle Vertex Shader (Volumetric Shell, Dipole Loops, Core, Magnetic Bulge)
export const ORB_VERTEX_SHADER = `
  ${COMMON_GLSL}
  attribute float aBlob;
  attribute vec4 aSeed;
  float hash(float n) { return fract(sin(n) * 43758.5453); }

  void main() {
    int ib = int(aBlob + 0.5);
    vec4 B = uBlob[ib];
    float R = B.z;

    if (B.w < 0.01) {
      gl_Position = vec4(-9999.0, -9999.0, -9999.0, 1.0);
      return;
    }

    // Each orb is a magnet: axis points at nearest other orb; alone, it stands up and precesses
    vec2 ax = vec2(sin(uTime * 0.21) * 0.35, -1.0);
    float best = 1e9;
    for (int j = 0; j < 4; j++) {
      if (j == ib) continue;
      vec4 O = uBlob[j];
      if (O.w < 0.01) continue;
      vec2 d = O.xy - B.xy;
      float L = length(d);
      if (L < best) { best = L; ax = d; }
    }

    vec3 a = normalize(vec3(normalize(ax + vec2(1e-4)), 0.3));
    vec3 b = normalize(cross(a, vec3(0.0, 0.0, 1.0)));
    vec3 c = cross(a, b);

    float kind = aSeed.w;
    vec3 p;
    vec3 col = uColor[ib];
    float alpha, size;

    if (kind < 0.42) {
      // The shell: a sphere spinning on the magnet's axis, lit brighter at the rim so it reads as round
      float z = aSeed.x * 2.0 - 1.0;
      float t = aSeed.y * 6.2831853 + uTime * (0.22 + 0.1 * aSeed.z);
      float s = sqrt(max(0.0, 1.0 - z * z));
      vec3 v = a * z + (b * cos(t) + c * sin(t)) * s;
      p = v * R * (0.94 + 0.06 * aSeed.z) * (1.0 + 0.03 * sin(uTime * 1.6 + aSeed.x * 30.0));
      float rim = 1.0 - abs(normalize(p).z);
      col = mix(col, vec3(1.0), 0.12 + 0.45 * pow(rim, 3.0));
      alpha = 0.25 + 0.75 * pow(rim, 2.0);
      size = 1.6 + 1.9 * aSeed.z;
    } else if (kind < 0.76) {
      // Field lines: dipole loops (r = L sin² θ) from pole to pole, particles flowing along them
      float loop = floor(aSeed.z * 30.0);
      float h = hash(loop + float(ib) * 31.0);
      float h2 = hash(loop * 7.13 + 2.0);
      float Lr = R * (1.35 + 1.25 * h);
      float ph = h2 * 6.2831853 + uTime * 0.1;
      float th = fract(aSeed.x + uTime * (0.05 + 0.05 * h2)) * 3.14159;
      float r = Lr * sin(th) * sin(th);
      p = a * (r * cos(th)) + (b * cos(ph) + c * sin(ph)) * (r * sin(th));
      p += (b * sin(aSeed.y * 40.0) + c * cos(aSeed.y * 33.0)) * 2.5;
      col = mix(col, vec3(1.0), 0.3);
      alpha = smoothstep(R * 0.95, R * 1.15, r) * (0.6 + 0.5 * (1.0 - h));
      size = 1.5 + 1.6 * aSeed.y;
    } else {
      // The core: a small, hot, fast swirl
      float z = aSeed.x * 2.0 - 1.0;
      float t = aSeed.y * 6.2831853 + uTime * (0.9 - 0.5 * aSeed.z);
      float s = sqrt(max(0.0, 1.0 - z * z));
      p = (a * z + (b * cos(t) + c * sin(t)) * s) * R * 0.42 * pow(aSeed.z, 0.7);
      col = mix(col, vec3(1.0), 0.55);
      alpha = 0.5;
      size = 1.2 + 1.2 * aSeed.y;
    }

    // Magnetised bulge toward the other orb
    if (best < 1e8 && kind < 0.42) {
      vec2 n = normalize(ax);
      float face = max(dot(normalize(p.xy + vec2(1e-4)), n), 0.0);
      float pull = 1.0 - smoothstep(R * 1.5, 1900.0, best);
      p.xy += n * pow(face, 4.0) * R * 0.5 * pull * (0.65 + 0.35 * sin(uTime * 2.2 + aSeed.y * 20.0));
    }

    // Perspective divide
    float f = 900.0 / (900.0 - p.z);
    gl_Position = toClip(B.xy + p.xy * f);
    float front = clamp(p.z / (R * 2.0) + 0.5, 0.0, 1.0);
    gl_PointSize = uDpr * size * f * (0.7 + 0.6 * front);
    vCol = col;
    vAlpha = B.w * alpha * (0.4 + 0.6 * front);
  }
`;

// 2. Stream Particle Vertex Shader (40 Magnetic Conduit Lines + Comets)
export const STREAM_VERTEX_SHADER = `
  ${COMMON_GLSL}
  attribute vec2 aPair;
  attribute vec4 aSeed;
  attribute vec2 aLane;
  uniform float uSpeed;

  vec3 bez(vec3 a, vec3 b, vec3 c, vec3 d, float t) {
    float s = 1.0 - t;
    return s * s * s * a + 3.0 * s * s * t * b + 3.0 * s * t * t * c + t * t * t * d;
  }

  void main() {
    int ia = int(aPair.x + 0.5);
    int ib = int(aPair.y + 0.5);
    if (aSeed.w > 0.5) { int t = ia; ia = ib; ib = t; }

    vec4 A = uBlob[ia];
    vec4 B = uBlob[ib];
    float on = A.w * B.w;

    if (on < 0.01) {
      gl_Position = vec4(-9999.0, -9999.0, -9999.0, 1.0);
      return;
    }

    vec2 D = B.xy - A.xy;
    float L = max(length(D), 1.0);
    vec2 dir = D / L;
    vec2 perp = vec2(-dir.y, dir.x);

    float lane = floor(aLane.x * 40.0);
    float h1 = fract(sin(lane * 12.9898) * 43758.5453);
    float h2 = fract(sin(lane * 78.233) * 12345.678);
    float th = pow(h1, 1.8) * 1.45 + (aSeed.z - 0.5) * 0.05;
    float ph = h2 * 6.2831853;
    vec3 side = vec3(perp * sin(th) * cos(ph), sin(th) * sin(ph));
    vec3 e0 = vec3(dir * cos(th), 0.0) + side;
    vec3 e1 = vec3(-dir * cos(th), 0.0) + side;
    float reach = L * (0.3 + 0.3 * h1) + 30.0;
    vec3 p0 = vec3(A.xy, 0.0) + e0 * A.z * 0.85;
    vec3 p3 = vec3(B.xy, 0.0) + e1 * B.z * 0.85;
    float u = fract(aSeed.x + uTime * uSpeed * (0.55 + 0.9 * aSeed.y));
    vec3 p = bez(p0, p0 + e0 * reach, p3 + e1 * reach, p3, u);
    p.xy += perp * sin(u * 18.0 + uTime * 2.4 + aSeed.z * 50.0) * (1.0 + 2.5 * aLane.y) * sin(u * 3.14159);

    gl_Position = toClip(p.xy);
    float strength = clamp(1100.0 / L, 0.35, 1.3);
    float front = clamp(p.z / max(A.z, 1.0) * 0.5 + 0.5, 0.0, 1.0);
    float comet = step(0.95, aLane.y);

    gl_PointSize = uDpr * (1.6 + 2.0 * aLane.y * (0.5 + front)) * (1.0 + 0.45 * comet);
    vCol = mix(mix(uColor[ia], uColor[ib], smoothstep(0.15, 0.85, u)), vec3(1.0), 0.25);
    vAlpha = on * strength * smoothstep(0.0, 0.06, u) * smoothstep(1.0, 0.94, u) * (0.55 + 0.45 * front) * (1.0 - 0.5 * h1) * (1.0 + 1.8 * comet);
  }
`;

// 3. Volumetric Glow Fragment Shader (Full Screen Quad)
export const GLOW_FRAGMENT_SHADER = `
  uniform vec4 uBlob[4];
  uniform vec3 uColor[4];
  uniform vec2 uOrigin, uView;
  uniform float uTime, uDpr;

  void main() {
    vec2 s = uOrigin + vec2(gl_FragCoord.x, uView.y * uDpr - gl_FragCoord.y) / uDpr;
    vec3 c = vec3(0.0);

    for (int i = 0; i < 4; i++) {
      vec4 A = uBlob[i];
      if (A.w < 0.01) continue;
      float d = length(s - A.xy) / A.z;
      c += uColor[i] * A.w * (0.22 * exp(-d * d * 1.4) + 0.07 * exp(-d * 0.7));

      for (int j = 0; j < 4; j++) {
        if (j <= i) continue;
        vec4 B = uBlob[j];
        if (B.w < 0.01) continue;
        vec2 ab = B.xy - A.xy;
        float t = clamp(dot(s - A.xy, ab) / max(dot(ab, ab), 1.0), 0.0, 1.0);
        float e = length(s - A.xy - ab * t);
        float flick = 0.85 + 0.15 * sin(uTime * 3.0 + t * 12.0);
        c += mix(uColor[i], uColor[j], t) * A.w * B.w * flick * (0.1 * exp(-e / 22.0) + 0.04 * exp(-e / 120.0)) * clamp(900.0 / length(ab), 0.4, 1.2);
      }
    }

    // Subtle dithering to eliminate gradient banding
    c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
    gl_FragColor = vec4(c, 1.0);
  }
`;

// 4. Fixed Starfield Vertex Shader
export const STAR_VERTEX_SHADER = `
  ${COMMON_GLSL}
  attribute vec4 aSeed;

  void main() {
    vec2 s = vec2(-2000.0 + aSeed.x * 9000.0, -1500.0 + aSeed.y * 5500.0);
    gl_Position = toClip(s);
    gl_PointSize = uDpr * (1.0 + 1.8 * aSeed.z * aSeed.z);
    vCol = vec3(0.85, 0.88, 1.0);
    vAlpha = (0.18 + 0.5 * aSeed.z) * (0.55 + 0.45 * sin(uTime * (0.6 + 2.0 * aSeed.w) + aSeed.w * 90.0));
  }
`;

// 5. Gaussian Particle Fragment Shader
export const PARTICLE_FRAGMENT_SHADER = `
  precision highp float;
  varying vec3 vCol;
  varying float vAlpha;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r2 = dot(c, c);
    if (r2 > 0.25) discard;
    gl_FragColor = vec4(vCol, exp(-r2 * 14.0) * vAlpha);
  }
`;
