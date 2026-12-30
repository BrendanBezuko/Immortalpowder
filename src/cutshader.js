// Looking down into the cuts in the snow. SnowCut (tracks.js) keeps a picture of how deep the snow round you has been dug
// and how high it is heaped. For every dot of snow on the screen this follows your line of sight on past the smooth surface
// until it meets the real one: the wall of a trench, its floor, or the heap beside it. Light then falls on what it met.
// It goes into the snow's shader where CUT is defined: only the few squares of mountain nearest to you.
export const CUT_PARS = /* glsl */ `
  uniform sampler2D uCut; uniform vec4 uCutAt;
  vec3 gP; vec3 cutN; float cutOn; float cutPack; float cutHeap; float cutDeep; float cutShade; float cutOpen; float cutDirt;
  vec4 cutRaw(vec2 p) { return textureLod(uCut, (p - uCutAt.xy) / (2.0 * uCutAt.z) + 0.5, 0.0); }
  float cutH(vec2 p) { vec4 c = cutRaw(p); return c.g * (1.0 - smoothstep(0.0, 0.03, c.r)) - c.r; }`

// before anything is coloured: where the eye really meets the snow, gP, and what is there
export const CUT_FIND = /* glsl */ `
  gP = vWPos; cutOn = cutPack = cutHeap = cutDeep = cutShade = cutDirt = 0.0; cutOpen = 1.0;
  {
    vec3 wn = inverseTransformDirection(normalize(vNormal), viewMatrix);
    cutN = wn;
    vec2 rel = abs(vWPos.xz - uCutAt.xy) / uCutAt.z;
    float amt = uCutAt.w * (1.0 - smoothstep(0.8, 0.98, max(rel.x, rel.y))) * smoothstep(0.3, 0.5, wn.y) * (1.0 - smoothstep(0.02, 0.25, -vSurf.w)); // bare rock does not give
    vec2 any = amt > 0.0 ? textureLod(uCut, (vWPos.xz - uCutAt.xy) / (2.0 * uCutAt.z) + 0.5, 5.0).rg : vec2(0.0);
    if (any.x + any.y > 0.00005) {
      cutOn = 1.0;
      vec2 sl = -wn.xz / wn.y; // how the surface rises
      vec3 rd = vWPos - cameraPosition;
      rd /= length(rd);
      float fall = min(rd.y - dot(sl, rd.xz), -0.05); // how fast the line of sight sinks below the surface
      float t0 = max(0.15 / fall, -1.4), t1 = min(-0.36 / fall, 2.2), dt = (t1 - t0) / 44.0, t = t0, hit = t1, was = t0;
      for (int i = 0; i < 44; i++) {
        t += dt;
        if (fall * t <= cutH(vWPos.xz + rd.xz * t) * amt) { hit = t; break; }
        was = t;
      }
      for (int i = 0; i < 6; i++) { float m = (was + hit) * 0.5; if (fall * m <= cutH(vWPos.xz + rd.xz * m) * amt) hit = m; else was = m; }
      gP = vWPos + rd * hit;
      vec2 p = gP.xz;
      const float E = 0.03;
      float h = cutH(p) * amt, hx = (cutH(p + vec2(E, 0.0)) - cutH(p - vec2(E, 0.0))) * amt, hz = (cutH(p + vec2(0.0, E)) - cutH(p - vec2(0.0, E))) * amt;
      cutN = normalize(vec3(-(sl.x + hx / (2.0 * E)), 1.0, -(sl.y + hz / (2.0 * E))));
      vec4 c = cutRaw(p) * amt;
      cutPack = c.a; cutDirt = c.b; cutDeep = c.r;
      cutHeap = clamp(c.g * (1.0 - smoothstep(0.0, 0.03, c.r)) * 16.0, 0.0, 1.0);
      // how much of the sky it can see, from how much higher the snow stands round about
      float round1 = 0.0;
      for (int i = 0; i < 8; i++) { float an = float(i) * 0.785 + 0.3; vec2 d = vec2(cos(an), sin(an)); round1 += max(0.0, cutH(p + d * 0.07) * amt - h) / 0.07 * 0.5 + max(0.0, cutH(p + d * 0.19) * amt - h) / 0.19 * 0.5; }
      cutOpen = 1.0 / (1.0 + round1 * 0.16);
      #if NUM_DIR_LIGHTS > 0
      { // and whether its own edge stands between it and the sun
        vec3 sd = inverseTransformDirection(directionalLights[0].direction, viewMatrix);
        float rise = sd.y - dot(sl, sd.xz);
        if (rise > 0.0) for (int i = 1; i <= 12; i++) {
          float s = float(i) * 0.012 + float(i * i) * 0.0055;
          cutShade = max(cutShade, clamp((cutH(p + sd.xz * s) * amt - h - rise * s - 0.003) / (0.006 + 0.05 * s), 0.0, 1.0));
        }
      }
      #endif
    }
  }`
export const CUT_COLOR = /* glsl */ `
  if (cutOn > 0.5) {
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.13, 0.1), cutDirt * 0.75);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.93, 0.955, 0.985), cutPack * (1.0 - cutDirt)); // pressed snow is a shade darker
    diffuseColor.rgb = mix(diffuseColor.rgb, max(diffuseColor.rgb, vec3(0.9, 0.93, 0.97)), cutHeap * 0.6); // and fresh turned snow whiter
  }`
export const CUT_NORMAL = /* glsl */ `
  if (cutOn > 0.5) {
    vec3 n = cutN;
    // the heaps are clods and crumbs
    vec2 cr = wNoiseD(gP.xz * 26.0).yz * 0.34 + wNoiseD(gP.xz * 61.0).yz * 0.2;
    n = normalize(n - vec3(cr.x, 0.0, cr.y) * cutHeap);
    normal = normalize((viewMatrix * vec4(n, 0.0)).xyz);
  }`
export const CUT_LIGHT = /* glsl */ `
  if (cutOn > 0.5) {
    outgoingLight -= reflectedLight.directDiffuse * cutShade * 0.88;
    outgoingLight -= reflectedLight.indirectDiffuse * (1.0 - cutOpen) * vec3(0.95, 0.8, 0.58); // light that gets down there has gone through snow: it is blue
  }`
