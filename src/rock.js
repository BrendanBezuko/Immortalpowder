// Rock, computed from position in the world: beds of strata bent by folding, sets of straight
// joints that split the rock into blocks, grain, iron stains and lichen. Shared by boulders and cliff faces, so both are the same mountain.
export const ROCK_GLSL = /* glsl */ `
  float rN(vec3 p){
    vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    vec4 a = vec4(wHash3(i), wHash3(i+vec3(1,0,0)), wHash3(i+vec3(0,1,0)), wHash3(i+vec3(1,1,0)));
    vec4 b = vec4(wHash3(i+vec3(0,0,1)), wHash3(i+vec3(1,0,1)), wHash3(i+vec3(0,1,1)), wHash3(i+vec3(1,1,1)));
    vec4 m = mix(a, b, f.z); vec2 n = mix(m.xz, m.yw, f.x); return mix(n.x, n.y, f.y);
  }
  // One set of joints: parallel, nearly flat breaks through the rock, unevenly spaced, some of them closed.
  // x: how much of a crack is here, y: which slab this is. Lines keep at least a pixel's width, and fade instead of shimmering.
  vec2 rJoint(vec3 p, vec3 n, float f, float wob, float w, float dist){
    float t = dot(p, n) * f + wob;
    float i = floor(t), at = 0.5 + (wHash(vec2(i, f)) - 0.5) * 0.5, d = abs(t - i - at);
    float px = dist * f * 0.0016;
    return vec2((1.0 - smoothstep(w * 0.3, w + px, d)) * w / (w + px) * step(0.3, wHash(vec2(i, f + 3.0))), wHash(vec2(i + step(at, t - i), f + 5.0)));
  }
  // rgb: colour (linear), a: height, for the bumps
  vec4 rockAt(vec3 p, float up, float dist){
    float fold = rN(p * 0.33);
    float rough = rN(p * 1.9 + 7.0);
    float bed = p.y * 2.3 + p.x * 0.5 + fold * 3.0;
    float strata = rN(vec3(p.x * 0.35, bed, p.z * 0.35));
    float grain = rN(p * 9.0);
    float wob = fold * 0.9 + rough * 0.16 + grain * 0.03;
    vec2 j1 = rJoint(p, vec3(0.86, 0.22, 0.46), 0.75, wob, 0.03, dist);
    vec2 j2 = rJoint(p, vec3(-0.42, 0.18, 0.89), 0.6, wob * 1.2, 0.028, dist);
    vec2 j3 = rJoint(p, vec3(0.16, 0.97, 0.1), 1.15, wob, 0.04, dist); // bedding planes
    float cr = max(max(j1.x, j2.x), j3.x) * smoothstep(0.28, 0.5, rough + 0.12);
    float slab = (j1.y + j2.y + j3.y) / 3.0; // every block weathers a little differently
    float fine = 0.5, near = 0.0;
    #ifndef LITE
      near = 1.0 - smoothstep(10.0, 40.0, dist);
      fine = mix(0.5, rN(p * 34.0) * 0.6 + rN(p * 71.0) * 0.4, near);
      cr = max(cr, 0.6 * near * rJoint(p, vec3(0.6, 0.62, -0.5), 2.6, wob * 2.0, 0.035, dist).x * smoothstep(0.5, 0.62, rough));
    #endif
    vec3 c = mix(vec3(0.095, 0.098, 0.105), vec3(0.27, 0.258, 0.24), smoothstep(0.2, 0.8, slab * 0.6 + strata * 0.4));
    c = mix(c, vec3(0.25, 0.165, 0.1), 0.5 * smoothstep(0.62, 0.9, rN(vec3(p.x * 0.9, p.y * 0.22, p.z * 0.9) + 19.0))); // iron, washed down the face
    c *= 0.5 + 0.35 * grain + 0.3 * rough + 0.5 * fine;
    #ifndef LITE
      float li = smoothstep(0.6, 0.68, rN(p * 2.6 + 31.0) * 0.55 + rN(p * 14.0) * 0.45) * smoothstep(-0.2, 0.5, up);
      c = mix(c, vec3(0.21, 0.215, 0.15), li * 0.5);
    #endif
    c *= 1.0 - 0.72 * cr;
    return vec4(c, strata * 0.07 + rough * 0.07 + (grain * 0.03 + fine * 0.012) * (0.4 + 0.6 * near) - cr * 0.035);
  }
  // tilts the normal by the slope of a height, from how it changes between neighbouring pixels
  vec3 rockBump(vec3 n, vec3 vp, float h, float k){
    vec3 sx = dFdx(vp), sy = dFdy(vp);
    vec3 r1 = cross(sy, n), r2 = cross(n, sx);
    float det = dot(sx, r1);
    vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
    return normalize(abs(det) * n - g * k);
  }`
