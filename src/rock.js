// Noise shared by every shader that draws stone or snow.
export const NOISE_GLSL = /* glsl */ `
  float wHash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
  float wHash3(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7)))*43758.5453); }
  // value noise that also returns its slope, so bumps can tilt the normal without a texture
  vec3 wNoiseD(vec2 p){
    vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f), du=6.0*f*(1.0-f);
    float a=wHash(i), b=wHash(i+vec2(1.0,0.0)), c=wHash(i+vec2(0.0,1.0)), d=wHash(i+vec2(1.0,1.0));
    return vec3(a+(b-a)*u.x+(c-a)*u.y+(a-b-c+d)*u.x*u.y, du*vec2(b-a+(a-b-c+d)*u.y, c-a+(a-b-c+d)*u.x));
  }`

// Rock: photographs of real rock faces (Poly Haven, CC0; see docs/references.md) laid on from the three sides, so nothing
// stretches on a cliff. Two of them, a fractured face and a bedded, blocky one, and the mountain goes from one to the
// other. Colour is ours: cold alpine grey, iron stains, lichen. Shared by cliffs, boulders and river stones.
// uRockA: r fractured tone, g its height, b bedded tone. uRockB: rg fractured normal, b bedded height. uRockC: rg bedded normal.
export const ROCK_GLSL = /* glsl */ `
  uniform sampler2D uRockA; uniform sampler2D uRockB; uniform sampler2D uRockC;
  vec3 rockN; // which way the photographed surface tilts, in the world: add it to the normal
  float rN(vec3 p){
    vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    vec4 a = vec4(wHash3(i), wHash3(i+vec3(1,0,0)), wHash3(i+vec3(0,1,0)), wHash3(i+vec3(1,1,0)));
    vec4 b = vec4(wHash3(i+vec3(0,0,1)), wHash3(i+vec3(1,0,1)), wHash3(i+vec3(0,1,1)), wHash3(i+vec3(1,1,1)));
    vec4 m = mix(a, b, f.z); vec2 n = mix(m.xz, m.yw, f.x); return mix(n.x, n.y, f.y);
  }
  // one side of it at one size. xy: tilt, z: tone, w: height
  vec4 rSide(vec2 uv, float bedded){
    vec3 a = texture2D(uRockA, uv).rgb, b = texture2D(uRockB, uv).rgb; vec2 c = texture2D(uRockC, uv).rg;
    return vec4(mix(b.rg, c, bedded) - 0.5, mix(a.r, a.b, bedded), mix(a.g, b.b, bedded));
  }
  vec4 rTri(vec3 p, vec3 w, float s, float bedded, out vec3 tilt){
    vec4 x = vec4(0.0), y = vec4(0.0), z = vec4(0.0); tilt = vec3(0.0);
    float lean = p.y + 0.22 * p.x - 0.15 * p.z; // the beds dip
    x = rSide(vec2(p.z, lean) * s + 0.31, bedded); y = rSide(p.xz * s, 0.0); z = rSide(vec2(p.x, lean) * s + 0.67, bedded);
    tilt = w.x * vec3(0.0, x.y, x.x) + w.y * vec3(y.x, 0.0, y.y) + w.z * vec3(z.x, z.y, 0.0);
    return x * w.x + y * w.y + z * w.z;
  }
  // rgb: colour (linear), a: height, about 0 to 0.18. n: the way the ground faces, in the world
  vec4 rockAt(vec3 p, vec3 n, float dist){
    vec3 w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z;
    float bedded = smoothstep(0.42, 0.58, rN(p * 0.045 + 3.0));
    vec3 t1, t2, t3;
    vec4 big = rTri(p, w, 0.021, bedded, t1); // what you see from across the valley
    vec4 mid = rTri(p, w, 0.115, bedded, t2);
    float far = smoothstep(40.0, 220.0, dist);
    float tone = mix(mid.z * 0.65 + big.z * 0.35, big.z, far), h = mix(mid.w * 0.7 + big.w * 0.3, big.w, far);
    rockN = t2 * (1.0 - far) * 1.5 + t1 * (0.9 + 0.5 * far);
    #ifndef LITE
      float near = 1.0 - smoothstep(8.0, 34.0, dist);
      if (near > 0.0) {
        vec4 fine = rTri(p + 3.7, w, 0.63, 0.0, t3);
        tone += (fine.z - 0.41) * 0.55 * near; h += (fine.w - 0.57) * 0.2 * near; rockN += t3 * 0.8 * near;
      }
    #endif
    #ifdef ULTRA_DETAIL
      float microNear = 1.0 - smoothstep(45.0, 180.0, dist);
      if (microNear > 0.0) {
        vec3 t4;
        vec4 micro = rTri(p + 11.3, w, 2.1, 0.0, t4);
        rockN += t4 * 0.55 * microNear;
        h += (micro.w - 0.57) * 0.055 * microNear;
      }
    #endif
    float broad = rN(p * 0.16 + 11.0);
    vec3 c = mix(vec3(0.028, 0.03, 0.035), vec3(0.36, 0.35, 0.335), smoothstep(0.08, 0.85, tone) * (0.75 + 0.5 * broad));
    c = mix(c, c * vec3(1.2, 0.97, 0.78), smoothstep(0.58, 0.85, rN(vec3(p.x * 0.5, p.y * 0.12, p.z * 0.5) + 19.0))); // iron, washed down the face
    c = mix(c, vec3(0.2, 0.205, 0.14) * (0.5 + tone), 0.45 * smoothstep(0.62, 0.72, rN(p * 2.6 + 31.0) * 0.55 + rN(p * 11.0) * 0.45) * smoothstep(-0.2, 0.5, n.y)); // lichen
    c *= 0.55 + 0.45 * smoothstep(0.1, 0.5, h); // dark down in the cracks
    return vec4(c, h * 0.18);
  }
  // tilts the normal by the slope of a height, from how it changes between neighbouring pixels
  vec3 rockBump(vec3 n, vec3 vp, float h, float k){
    vec3 sx = dFdx(vp), sy = dFdy(vp);
    vec3 r1 = cross(sy, n), r2 = cross(n, sx);
    float det = dot(sx, r1);
    vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
    return normalize(abs(det) * n - g * k);
  }`
