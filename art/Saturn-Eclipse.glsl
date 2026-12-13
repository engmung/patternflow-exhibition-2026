// @title Saturn Eclipse
// @knobs Tilt=-1..1, Phase=0..4, Density=-1..1, Roll=-1..1
// @matrix 64x128
// Original Saturn Eclipse by @engmung
// https://community.patternflow.work/community/p/cfa1b10a603e4284
// CC BY-SA 4.0 | https://creativecommons.org/licenses/by-sa/4.0/
// Ensemble adaptation, 2026. Projection, optical filtering and musical light.
// Screen controls start at Tilt 0, Phase 2, Density 0, Roll 0.

const float PI = 3.14159265359;
const float TAU_ANGLE = 6.28318530718;
const int RSEED = 4417;

uint uhash(uint x, uint y, uint s) {
  uint h = x * 0x27d4eb2du ^ y * 0x165667b1u ^ s * 0x9e3779b1u;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

float hash1(int x, int y, int s) {
  return float(uhash(uint(x), uint(y), uint(s)) & 0xFFFFu) / 65536.0;
}

float hash255(int x, int y, int s) {
  return float(uhash(uint(x), uint(y), uint(s)) & 0xFFu) / 255.0;
}

float vn1(float x, float sp, int seed) {
  float fx = x / sp;
  int i = int(floor(fx));
  float f = fract(fx);
  float s = f * f * (3.0 - 2.0 * f);
  float a = hash255(i, 5, seed);
  float b = hash255(i + 1, 5, seed);
  return mix(a, b, s);
}

float octg(int nx, int ny, int seed, vec2 uv) {
  vec2 p = uv * vec2(float(nx), float(ny));
  vec2 ip = floor(p);
  vec2 f = fract(p);
  vec2 s = f * f * (3.0 - 2.0 * f);
  int ix = int(ip.x) & (nx - 1);
  int iy = int(ip.y) & (ny - 1);
  int jx = (ix + 1) & (nx - 1);
  int jy = (iy + 1) & (ny - 1);
  float a = hash255(ix, iy, seed);
  float b = hash255(jx, iy, seed);
  float c = hash255(ix, jy, seed);
  float d = hash255(jx, jy, seed);
  return mix(mix(a, b, s.x), mix(c, d, s.x), s.y);
}

float tauBase(float rm) {
  if (rm <= 1100.0 || rm >= 3080.0) return 0.0;
  if (rm < 1236.0) {
    if (rm < 1140.0) return mix(0.0, 12.0, (rm - 1100.0) / 40.0);
    return mix(12.0, 26.0, (rm - 1140.0) / 96.0);
  }
  if (rm < 1458.0) {
    if (rm < 1238.0) return mix(26.0, 40.0, (rm - 1236.0) / 2.0);
    if (rm < 1288.0) return mix(40.0, 80.0, (rm - 1238.0) / 50.0);
    if (rm < 1296.0) return mix(80.0, 260.0, (rm - 1288.0) / 8.0);
    if (rm < 1304.0) return mix(260.0, 90.0, (rm - 1296.0) / 8.0);
    if (rm < 1400.0) return mix(90.0, 100.0, (rm - 1304.0) / 96.0);
    if (rm < 1447.0) return mix(100.0, 110.0, (rm - 1400.0) / 47.0);
    if (rm < 1452.0) return mix(110.0, 12.0, (rm - 1447.0) / 5.0);
    return mix(12.0, 115.0, (rm - 1452.0) / 6.0);
  }
  if (rm < 1951.0) {
    if (rm < 1527.0) return mix(115.0, 150.0, (rm - 1458.0) / 69.0);
    if (rm < 1528.0) return mix(150.0, 420.0, (rm - 1527.0) / 1.0);
    if (rm < 1600.0) return mix(420.0, 650.0, (rm - 1528.0) / 72.0);
    if (rm < 1640.0) return mix(650.0, 1000.0, (rm - 1600.0) / 40.0);
    if (rm < 1700.0) return mix(1000.0, 1700.0, (rm - 1640.0) / 60.0);
    if (rm < 1760.0) return mix(1700.0, 2300.0, (rm - 1700.0) / 60.0);
    if (rm < 1830.0) return mix(2300.0, 2800.0, (rm - 1760.0) / 70.0);
    return mix(2800.0, 3300.0, (rm - 1830.0) / 121.0);
  }
  if (rm < 2212.0) {
    if (rm < 1953.0) return mix(3300.0, 300.0, (rm - 1951.0) / 2.0);
    if (rm < 1960.0) return mix(300.0, 120.0, (rm - 1953.0) / 7.0);
    if (rm < 2000.0) return mix(120.0, 100.0, (rm - 1960.0) / 40.0);
    if (rm < 2020.0) return mix(100.0, 160.0, (rm - 2000.0) / 20.0);
    if (rm < 2027.0) return mix(160.0, 480.0, (rm - 2020.0) / 7.0);
    if (rm < 2100.0) return mix(480.0, 520.0, (rm - 2027.0) / 73.0);
    if (rm < 2150.0) return mix(520.0, 600.0, (rm - 2100.0) / 50.0);
    return mix(600.0, 700.0, (rm - 2150.0) / 62.0);
  }
  if (rm < 2342.0) {
    if (rm < 2214.0) return mix(700.0, 20.0, (rm - 2212.0) / 2.0);
    if (rm < 2220.0) return 20.0;
    if (rm < 2222.0) return mix(20.0, 700.0, (rm - 2220.0) / 2.0);
    if (rm < 2262.0) return mix(700.0, 820.0, (rm - 2222.0) / 40.0);
    if (rm < 2268.0) return mix(820.0, 780.0, (rm - 2262.0) / 6.0);
    if (rm < 2270.0) return mix(780.0, 4.0, (rm - 2268.0) / 2.0);
    if (rm < 2300.0) return mix(4.0, 6.0, (rm - 2270.0) / 30.0);
    if (rm < 2310.0) return mix(6.0, 150.0, (rm - 2300.0) / 10.0);
    if (rm < 2326.0) return mix(150.0, 380.0, (rm - 2310.0) / 16.0);
    return mix(380.0, 150.0, (rm - 2326.0) / 16.0);
  }
  if (rm < 2352.0) return mix(150.0, 30.0, (rm - 2342.0) / 10.0);
  if (rm < 2480.0) return mix(30.0, 16.0, (rm - 2352.0) / 128.0);
  if (rm < 2700.0) return mix(16.0, 8.0, (rm - 2480.0) / 220.0);
  if (rm < 2740.0) return 8.0;
  if (rm < 2760.0) return mix(8.0, 34.0, (rm - 2740.0) / 20.0);
  if (rm < 2860.0) return 34.0;
  if (rm < 2890.0) return mix(34.0, 8.0, (rm - 2860.0) / 30.0);
  if (rm < 3000.0) return mix(8.0, 4.0, (rm - 2890.0) / 110.0);
  return mix(4.0, 0.0, (rm - 3000.0) / 80.0);
}

float tauAt(float rm) {
  float t = tauBase(rm);
  if (t <= 0.0) return 0.0;
  float n1 = (vn1(rm, 61.0, RSEED) - 0.5) * 2.0 * (70.0 / 128.0);
  float n2 = (vn1(rm, 23.0, RSEED + 1) - 0.5) * 2.0 * (40.0 / 128.0);
  float m = 1.0 + n1 + n2;
  return clamp(t * m / 1024.0, 0.0, 8.0);
}

// Integrate the light crossing a pixel, not just the density at its centre.
// Averaging the transmission first keeps the hairline gaps in the bright rings.
vec2 ringLight(float rm, float footprint, float depth) {
  vec2 result = vec2(0.);
  float width = max(2.8, footprint);
  for (int i = 0; i < 13; i++) {
    float n = float(i - 6) / 6.5;
    float sampleR = rm + 0.71 * width * n;
    float optical = min(18., tauAt(sampleR) * depth);
    float trans = exp(-optical);
    float light = optical * trans * 2.025;
    result += (1. - n*n) * vec2(light, 1. - trans);
  }
  // Reciprocal of the sum of the 13 parabolic weights.
  return result * (169. / 1469.);
}

vec3 ringTint(float rm) {
  vec3 c0 = vec3(270.0, 250.0, 330.0) / 256.0;
  vec3 c1 = vec3(250.0, 250.0, 300.0) / 256.0;
  vec3 c2 = vec3(256.0, 215.0, 150.0) / 256.0;
  vec3 c3 = vec3(256.0, 200.0, 120.0) / 256.0;
  vec3 c4 = vec3(256.0, 235.0, 190.0) / 256.0;
  vec3 c5 = vec3(256.0, 235.0, 200.0) / 256.0;
  vec3 c6 = vec3(256.0, 246.0, 210.0) / 256.0;
  vec3 c7 = vec3(256.0, 250.0, 220.0) / 256.0;
  vec3 c8 = vec3(1.0);
  if (rm <= 1100.0) return c0;
  if (rm < 1500.0) return mix(c0, c1, (rm - 1100.0) / 400.0);
  if (rm < 1530.0) return mix(c1, c2, (rm - 1500.0) / 30.0);
  if (rm < 1900.0) return mix(c2, c3, (rm - 1530.0) / 370.0);
  if (rm < 1950.0) return mix(c3, c4, (rm - 1900.0) / 50.0);
  if (rm < 2030.0) return mix(c4, c5, (rm - 1950.0) / 80.0);
  if (rm < 2100.0) return mix(c5, c6, (rm - 2030.0) / 70.0);
  if (rm < 2270.0) return mix(c6, c7, (rm - 2100.0) / 170.0);
  if (rm < 2330.0) return mix(c7, c8, (rm - 2270.0) / 60.0);
  return c8;
}

vec3 ringRamp(float v) {
  v = clamp(v, 0.0, 1.0) * 255.0;
  vec3 c0 = vec3(0.0, 0.0, 0.0);
  vec3 c1 = vec3(46.0, 10.0, 0.0);
  vec3 c2 = vec3(135.0, 64.0, 12.0);
  vec3 c3 = vec3(205.0, 140.0, 58.0);
  vec3 c4 = vec3(244.0, 196.0, 118.0);
  vec3 c5 = vec3(255.0, 226.0, 170.0);
  vec3 c6 = vec3(255.0, 244.0, 214.0);
  vec3 col;
  if (v < 28.0) col = mix(c0, c1, v / 28.0);
  else if (v < 70.0) col = mix(c1, c2, (v - 28.0) / 42.0);
  else if (v < 120.0) col = mix(c2, c3, (v - 70.0) / 50.0);
  else if (v < 170.0) col = mix(c3, c4, (v - 120.0) / 50.0);
  else if (v < 215.0) col = mix(c4, c5, (v - 170.0) / 45.0);
  else col = mix(c5, c6, (v - 215.0) / 40.0);
  return col / 255.0;
}

vec3 planetRamp(float v) {
  v = clamp(v, 0.0, 1.0) * 255.0;
  vec3 c0 = vec3(0.0, 0.0, 0.0);
  vec3 c1 = vec3(70.0, 40.0, 8.0);
  vec3 c2 = vec3(200.0, 150.0, 50.0);
  vec3 c3 = vec3(255.0, 230.0, 150.0);
  vec3 c4 = vec3(255.0, 250.0, 215.0);
  vec3 col;
  if (v < 40.0) col = mix(c0, c1, v / 40.0);
  else if (v < 110.0) col = mix(c1, c2, (v - 40.0) / 70.0);
  else if (v < 190.0) col = mix(c2, c3, (v - 110.0) / 80.0);
  else col = mix(c3, c4, (v - 190.0) / 65.0);
  return col / 255.0;
}

float evalStreaks(vec2 uv) {
  float v = octg(4, 64, RSEED + 10, uv) * (110.0 / 256.0)
          + octg(8, 32, RSEED + 11, uv) * (90.0 / 256.0)
          + octg(32, 64, RSEED + 12, uv) * (56.0 / 256.0);
  return clamp(0.5 + (v - 0.5) * (380.0 / 256.0), 0.0, 1.0);
}

float evalBlotches(vec2 uv) {
  float v = octg(4, 8, RSEED + 20, uv) * (170.0 / 256.0)
          + octg(8, 16, RSEED + 21, uv) * (86.0 / 256.0);
  return clamp(0.5 + (v - 0.5) * (420.0 / 256.0), 0.0, 1.0);
}

// Independent slow oscillations give the camera a continuous drift without a
// ten-minute reset or a variable-length search through previous camera keys.
float square(float x) { return x*x; }
float softMin(float a, float b, float width) {
  return min(a,b) - .25*width*square(max(0.,1.-abs(a-b)/width));
}

float shadow(float a, float v, float radius, float aS, float bS) {
  float projection = aS*a + bS*v;
  float limb = projection + sqrt(max(0.,radius*radius - 1.));
  return .049 + .951*smoothstep(-.044,.057,limb);
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  vec2 p = vec2(fragCoord.x, uResolution.y - fragCoord.y);
  float aspect = uResolution.x/uResolution.y;
  float wide = smoothstep(.70, 1.54, aspect);
  float t = uTime + 32.;
  vec4 k = clamp(uKnobNorm, 0., 1.);

  // Ensemble pulses are optional. A bar accent catches in the atmosphere
  // and one sun glint circles the rings over the course of a performance cue.
  vec3 music = clamp(uBtnHeld.xyz,0.,1.) * step(.5,uBtnHeld.w);
  float cue = square(sin(PI * music.z));

  float tiltDrift = .050*sin(.141*uTime-.9) + .021*sin(.205*uTime);
  float rollDrift = .133*sin(.103*uTime) + .072*sin(.211*uTime+.2);
  float lightDrift = .075*cos(.146*uTime) + .036*sin(.069*uTime);
  float psi = 2.088 - .077*uTime - .79*sin(.122*uTime) + .19*sin(.264*uTime);
  float tA = .05273 + .41946*k.x + tiltDrift*(.24+2.4*k.x*(1.-k.x));
  float aA = .03595 + .7854*k.y + lightDrift*(.2+3.2*k.y*(1.-k.y));
  // Portrait follows the original LED orientation. On the stage the camera
  // rolls with the whole system so the rings follow the long axis again.
  float cameraRoll = PI*.5 - wide*1.16 + rollDrift;
  float rA = cameraRoll + (k.w-.5)*1.91748;
  float sT = sin(tA), cT = cos(tA);
  float sR = sin(rA), cR = cos(rA);
  float sA = sin(aA), cA = cos(aA);
  float sP = sin(psi), cP = cos(psi);
  float ob = 256. / (231. + sT*sT*27.);
  float aS = sA*cP, bS = sA*sP*sT - cT*cA;

  // Frame at neutral Roll. K4 rotates the system in place, so the rings
  // travel off the top and bottom without pulling the camera back.
  float cF = cos(cameraRoll), sF = sin(cameraRoll);
  vec2 extent = vec2(length(vec2(cF,sF*sT)), length(vec2(sF,cF*sT)));
  vec2 outer = max(vec2(1.10), 2.47*extent);
  float breath = .033*sin(uTime*.177+.51) + .024*sin(uTime*.094);
  float radius = mix(.174,.273,wide)*(1.+breath);
  float marginX = mix(.57,.475,wide);
  radius = softMin(radius, min(marginX*aspect/outer.x,.477/outer.y),.022);
  vec2 dc = vec2(-.081*cos(uTime*.151) + .036*sin(uTime*.084),
                  .063*sin(uTime*.139-.32) + .019*sin(uTime*.237));
  vec2 room = max(vec2(.003),.49*vec2(aspect,1.) - radius*outer);
  vec2 centre = .5*uResolution + uResolution.y * dc * min(vec2(.65),room*8.);
  float pixel = 1./(radius*uResolution.y);
  vec2 rel = (p - centre)*pixel;
  float a = dot(rel,vec2(cR,sR)), b = dot(rel,vec2(-sR,cR));
  float bp = b*ob, pr2 = a*a + bp*bp;
  float pr = sqrt(pr2);
  float aa = .74*pixel;
  float diskMask = 1. - smoothstep(1.-aa,1.+aa,pr);
  float sun = (a*cP + bp*sP)/max(.001,pr);
  float day = smoothstep(-.72,1.,sun);

  // A near-black night side, a narrow sunlit sliver and refracted light.
  vec3 col = vec3(0.);
  if (pr < 2.02) {
    float z = sqrt(max(0.,1. - pr2));
    float illumination = max(0.,sA*sun*pr - cA*z);
    float band = b*cT + z*sT;
    float stripe = 1. + .235*(vn1(band,.066,RSEED+55)-.5)
                     + .116*(vn1(band,.022,RSEED+56)-.5)*(1.-smoothstep(.006,.029,pixel));
    float value = 1. - exp(-4.88*illumination*stripe);
    float rimWidth = max(.0078, pixel*.8);
    float rim = exp2(-square((pr-1.)/rimWidth)) * min(1.,.012/rimWidth);
    float arc = (.33 + .61*day)*rim;
    float skin = value + arc*(1.-value);
    col = planetRamp(skin) * diskMask;

    float altitude = max(0.,pr-1.);
    float haze = (.39+.54*day)*( .79/(1.+square(altitude/.035)) +
                                .21*exp(-altitude*9.5));
    col += planetRamp(haze) * (1.-diskMask);
    float flare = pow(max(0.,sun),11.) * (1.+.065*music.y);
    col += vec3(.93,.58,.21)*flare*(.096*exp(-abs(pr-1.)*7.)+.10*rim);
  }

  // Preserve the original four octaves of optical density and ring profile.
  float depth = exp2(4.*k.z-2.)/sT;
  float gain = (1.246 - .941*aA) * (1. + .11*cos(.193*uTime));
  float visible = b < 0. ? 1.-diskMask : 1.;
  if (abs(b) <= 3.08*sT + pixel && visible > .0001) {
    float v = b / sT;
    float r = length(vec2(a,v));
    float rm = 1000.*r;
    float footprint = 1000.*pixel*length(vec2(a,v/sT))/max(.01,r);
    if (abs(rm-2090.) <= 990.+footprint) {
      vec2 optics = ringLight(rm,footprint,depth);
      float gv = optics.x;
      if (optics.y > .00001) {
        float sh = shadow(a,v,r,aS,bS);
        float idxApprox = 121.*r*r;
        float th = atan(v,a);
        float L = gv;

        // Reduce detail below its projected wavelength. Both rotating noise
        // fields crossfade at the seams, including a wrap at the top of an orbit.
        float grit = smoothstep(.07,.33,gv) * smoothstep(.06,.33,sh)
                   * (1.-smoothstep(626.,698.,idxApprox));
        if (grit > 0.) {
          float th01 = fract(th / TAU_ANGLE);
          float radNorm = clamp((idxApprox - 140.0) / 512.0, 0.0, 0.999);

          float rSafe = max(1.1, r);
          float om = 1.478 / pow(rSafe, 2.5);

          const float LAYT = 24.0;
          float a0 = mod(t, LAYT);
          float a1 = mod(t + LAYT * 0.5, LAYT);
          int n0 = int(floor(t / LAYT));
          int n1 = int(floor((t + LAYT * 0.5) / LAYT));
          float w0 = 0.5 - 0.5 * cos(a0 * TAU_ANGLE / LAYT);
          float w1 = 1.0 - w0;

          uint h0 = uhash(uint(n0), 3u, uint(RSEED));
          uint h1 = uhash(uint(n1), 4u, uint(RSEED));
          float to0 = float(h0 & 0x3FFu) / 1024.0;
          float ro0 = float((h0 >> 10) & 0x3Fu) / 64.0;
          float to1 = float(h1 & 0x3FFu) / 1024.0;
          float ro1 = float((h1 >> 10) & 0x3Fu) / 64.0;

          float s0 = fract(th01 - (om * a0 / TAU_ANGLE) - to0);
          float s1 = fract(th01 - (om * a1 / TAU_ANGLE) - to1);
          float tv = mix(
            evalStreaks(vec2(s0, fract(radNorm + ro0))),
            evalStreaks(vec2(s1, fract(radNorm + ro1))),
            w1
          );

          float b0 = fract(th01 - (om * a0 * 0.125 / TAU_ANGLE) - to0);
          float b1 = fract(th01 - (om * a1 * 0.125 / TAU_ANGLE) - to1);
          float lv = mix(
            evalBlotches(vec2(b0, fract(radNorm + ro0))),
            evalBlotches(vec2(b1, fract(radNorm + ro1))),
            w1
          );

          float fine = 1. - smoothstep(4.,27.,footprint);
          float broad = 1. - smoothstep(24.,127.,footprint);
          float mt = 1. + (tv-.5)*1.38*fine;
          float ml = 1. + (lv-.5)*1.45*broad;
          L = gv * mt * ml;
          float cloudAdd = 0.0;
          for (int c = 0; c < 6; c++) {
            float period = 18.0 + float(c) * 3.7;
            float phase = float(c) * 4.1;
            float cyc = floor((t + phase) / period);
            float age = (t + phase) - cyc * period;
            uint ch = uhash(uint(cyc), uint(c * 13 + 5), uint(RSEED));
            bool isImpact = (ch & 7u) == 0u;
            float life = isImpact ? (16.0 + float((ch >> 12) % 9u)) : (14.0 + float((ch >> 12) % 12u));
            life = min(life, period);
            if (age < life) {
              float env = age < 0.4 ? (age / 0.4) : ((life - age) / (life - 0.4));
              env = env * env;
              float amp = isImpact ? 1.0 : (110.0 + float((ch >> 5) & 63u)) / 255.0;
              float clIc = isImpact ? (500.0 + float(ch % 110u)) : (310.0 + float(ch % 120u));
              float clWi = isImpact ? (3.0 + float((ch >> 8) % 4u)) : (18.0 + float((ch >> 8) % 26u));
              float clTh = (float((ch >> 14) & 1023u) / 1024.0) * TAU_ANGLE;
              float clWt = (isImpact ? (2.0 + float((ch >> 24) % 3u)) : (3.0 + float((ch >> 24) % 4u))) * (TAU_ANGLE / 1024.0);

              float dIdx = abs(idxApprox - clIc);
              if (dIdx < clWi) {
                float dTh = mod(th - om * age - clTh + PI, TAU_ANGLE) - PI;
                float adTh = abs(dTh);
                if (adTh < clWt) {
                  float br = 0.5 + 0.5 * cos((dIdx / clWi) * PI);
                  float bt = 0.5 + 0.5 * cos((adTh / clWt) * PI);
                  cloudAdd += amp * env * br * bt;
                }
              }
            }
          }
          L += .57*cloudAdd*broad;

          float ph1 = t * (20260.0 * 1000.0 / 1048576.0) * (TAU_ANGLE / 1024.0);
          float ph2 = t * (12960.0 * 1000.0 / 1048576.0) * (TAU_ANGLE / 1024.0);
          float ph3 = t * (8200.0 * 1000.0 / 1048576.0) * (TAU_ANGLE / 1024.0);
          float az = 1.0 + (
            sin(th * 2.0 - idxApprox * 0.5 * (TAU_ANGLE / 1024.0) - ph1) * 56.0 +
            sin(th * 3.0 + idxApprox * 0.25 * (TAU_ANGLE / 1024.0) - ph2) * 40.0 +
            sin(th - ph3) * 30.0
          ) / 256.0;

          // A second layer drifts across the braids. Filter out subpixel
          // grains at grazing angles and at the smaller preview resolutions.
          float dust = 1. - smoothstep(4.,20.,footprint);
          if (dust > 0.) {
            float ice = octg(1024,128,RSEED+34,vec2(fract(th01-.0042*t),.73*r));
            float laces = vn1(rm,6.3,RSEED+35);
            float glint = smoothstep(.73,1.,ice);
            L *= 1. + dust*(.23*(laces-.5)+.21*(ice-.5)+.215*glint);
          }
          L = mix(gv,L*az,grit);
        }
        float catchLight = pow(max(0.,cos(th - TAU_ANGLE*music.z)),18.);
        L *= 1. + .041*music.x + .49*cue*catchLight;
        float luminance = max(0.,L * gain * sh);
        float light = luminance * pow(1. + luminance*square(luminance), -1./3.);
        // Near-side particles intercept the sunlit limb before scattering it.
        col *= 1. - .77 * optics.y * step(0.,b);
        col += ringRamp(light) * ringTint(rm) * visible;
      }
    }
  }

  // The three shepherd moons coast through a soft penumbra. Mask their
  // actual pixels behind the planet so a transit never switches off in one frame.
  const float MRM[3] = float[3](2.318, 2.352, 2.510);
  for (int m = 0; m < 3; m++) {
    float mq = MRM[m];
    float om = 1.478 / pow(mq, 2.5);
    float th = hash1(m,9,RSEED)*TAU_ANGLE + om*t;
    float mu = mq*cos(th), mv = mq*sin(th);
    vec2 offset = vec2(a-mu,b-mv*sT);
    float r2 = dot(offset,offset);
    if (r2 < .085) {
      float size = .019 - .003*float(m);
      float width = max(size,.72*pixel);
      float cover = min(1.,size/width);
      float flux = exp2(-r2/square(width))*cover + .21/(1.+r2/square(.034));
      float transit = mv < 0. ? 1.-diskMask : 1.;
      float sunlit = smoothstep(.05,.92,shadow(mu,mv,mq,aS,bS));
      col += ringRamp(flux * (1.+.05*music.x)) * (transit*sunlit);
    }
  }
  // A soft shoulder keeps the original hue as highlights overlap.
  float top = max(col.r,max(col.g,col.b));
  if (top > .86) col *= (.86 + .14*(1.-exp(-7.14286*(top-.86)))) / top;
  fragColor = vec4(col,1.);
}
