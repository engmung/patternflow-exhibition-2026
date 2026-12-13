// @title Origin
// @knobs hue=0..359, speed=0..5, mode=0..4, freq=0.1..1000
// @matrix 128x64
// SPDX-License-Identifier: CC-BY-SA-4.0
// Origin by Seunghun LEE. Screen adaptation of preset_origin.h for Ensemble.
// Defaults in panel units: 0, 2, 0, 220.

const float TURN = 6.283185307179586;

// Keep phase continuous when the speed changes or drops to zero. The first
// two texels hold a turn fraction and a timestamp in both RGBA8 and RGBA16F.
vec4 storeUnit(float value) {
  float n = floor(fract(value)*16777216. + .5);
  return vec4(mod(floor(n/65536.),256.), mod(floor(n/256.),256.), mod(n,256.), 255.) / 255.;
}
float loadUnit(int index) {
  vec3 v = texelFetch(uState, ivec2(index,0), 0).rgb;
  return dot(floor(v*255.+.5), vec3(65536.,256.,1.)) / 16777216.;
}
void mainState(out vec4 stateOut, in vec2 p) {
  stateOut = vec4(0.);
  if (p.y > 1. || p.x > 2.) return;
  float stamp = fract(uTime*.5);
  if (p.x > 1.) {
    stateOut = storeUnit(stamp);
    return;
  }
  float dt = clamp(fract(stamp - loadUnit(1) + .25)*2. - .5, 0., .1);
  float speed = 5.*uKnobNorm.y;
  stateOut = storeUnit(uFrame == 0 ? 0. : loadUnit(0) + dt*speed*2./TURN);
}

vec3 hueColor() {
  float hue = min(359.,floor(uKnobNorm.x*360.));
  vec3 rgb = abs(mod(hue/60.+vec3(0.,4.,2.),6.)-3.)-1.;
  return floor(clamp(rgb,0.,1.)*255.+.5)/255.;
}
vec3 originRamp(float angle) {
  // Exact transition indices in the firmware's 1024-entry sine lookup for
  // the three hard ramp stops .154, .556 and .816 at 80% wave amplitude.
  float i = mod(floor(angle*162.9746617261),1024.);
  if (i >= 683. && i < 854.) return vec3(0.);
  if (i >= 149. && i < 364.) return vec3(1.);
  if (i >= 23. && i < 490.) return hueColor();
  return vec3(40./255.);
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  fragColor = vec4(0.,0.,0.,1.);
  // Keep the panel pixels square. In Full HD each is exactly 15 x 15 px.
  vec2 panel = vec2(128.,64.);
  vec2 fit = uResolution / panel;
  vec2 p = vec2(fragCoord.x, uResolution.y - fragCoord.y);
  p = floor((p-.5*uResolution)/min(fit.x,fit.y) + .5*panel);

  // Rows, inter-tile gap, tile width, cell width in panel pixels.
  int mode = min(4,int(uKnobNorm.z*5.));
  vec4 preset = vec4(1.,4.,56.,7.);
  if (mode == 1) preset = vec4(2.,3.,27.,3.);
  if (mode == 2) preset = vec4(3.,2.,18.,3.);
  if (mode == 3) preset = vec4(3.,2.,18.,2.);
  if (mode == 4) preset = vec4(6.,0.,10.,2.);
  vec2 count = vec2(2.,1.)*preset.x;
  float gap = preset.y, side = preset.z, grid = preset.w;
  float pitch = side+gap;
  vec2 offset = floor(.5*(panel-count*pitch-gap))+gap;
  vec2 tile = floor((p-offset)/pitch);
  vec2 local = p-offset-tile*pitch;
  if (any(lessThan(tile,vec2(0.))) || any(greaterThanEqual(tile,count)) ||
      any(greaterThanEqual(local,vec2(side)))) return;

  vec2 center = (floor(local/grid)+.5)*grid-.5*side;
  float freq = .1+uKnobNorm.w*999.9;
  float tileFreq = freq+(tile.y*count.x+tile.x)*(freq*.9)*.15;
  float phase = loadUnit(0)*TURN;
  // A final Newton step corrects approximate GPU square roots. At high
  // frequencies even the last bit can change the firmware's lookup index.
  float r2 = dot(center,center);
  float d = sqrt(r2);
  float dist = .5*d + .5*r2/max(d,.25);
  fragColor.rgb = originRamp(dist*tileFreq*2.+phase);
}
