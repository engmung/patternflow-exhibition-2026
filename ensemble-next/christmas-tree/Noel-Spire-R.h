#pragma once
// Title: NOEL SPIRE R
// Author: @engmung
// SPDX-License-Identifier: MIT
// 64 x 128 portrait on the standard 128 x 64 Patternflow panel, knobs on the right.
// Spin 50%, Bloom 15%, Palette 50%, Spark 56%. Turn Bloom up to open the galaxy.

#include <math.h>
#include "../src/core_display.h"
#include "../src/core_math.h"
#include "../src/core_canvas.h"
#include "../src/core_params.h"

namespace NoelSpire {
const char *NAME = "NOEL SPIRE R";
const char *KNOB_LABELS[4] = {"Spin", "Bloom", "Palette", "Spark"};
constexpr bool ABSOLUTE_READY = true;
static_assert(PANEL_RES_W == 128 && PANEL_RES_H == 64, "Requires a 128x64 panel");
using PFMath::fastSin;
using PFMath::fastCos;
using PFMath::fastSinCos;
using PFMath::fract;
constexpr float TAU = 6.28318530718f;
constexpr float MX = 31.5f;
struct Color { float r, g, b; };
struct Point { float x, y; };
struct Paint { Color needle, sea, ruby, gold, snow; };
struct Anim {
  float raw[4], k[4], hit[4], t, rotation, starTurn, spin, swell, wave;
  float loosen, release, launch, galaxy, lights, radius;
  float meter;
  int last;
  bool first;
};
static Anim f;
static Paint ink;
static inline float sat(float x) { return PFMath::clamp(x,0.0f,1.0f); }
static inline float ease(float lo, float hi, float x) {
  float a = sat((x-lo)/(hi-lo)); return a*a*(3.0f-2.0f*a);
}
static inline float lerp(float a, float b, float x) { return a+(b-a)*x; }
static inline Color blend(Color a, Color b, float v) {
  return {lerp(a.r,b.r,v),lerp(a.g,b.g,v),lerp(a.b,b.b,v)};
}
static inline float dot(uint32_t i) {
  i = (i^61u) ^ (i>>16); i *= 9u; i ^= i>>4; i *= 0x27d4eb2du; i ^= i>>15;
  return (i & 65535u)*(1.0f/65536.0f);
}
static inline uint8_t *cell(int x, int y) {
  int index = x*128 + (127-y);
#ifdef PF_MODULE_BUILD
  return PFHost::api->framebuffer + 3*index;
#else
  return PFCanvas::buffer + 3*index;
#endif
}
static inline uint8_t light(uint8_t a, float x) {
  int q = int(x+.5f) + a; return q > 255 ? 255 : (uint8_t)q;
}
static inline void add(int x, int y, const Color& c, float gain) {
  if ((unsigned)x>=64u || (unsigned)y>=128u || gain<=.002f) return;
  uint8_t *p=cell(x,y);
  p[0]=light(p[0],c.r*gain);p[1]=light(p[1],c.g*gain);p[2]=light(p[2],c.b*gain);
}
static inline void dust(float x, float y, const Color& c, float gain) {
  if (x<=-1.f || y<=-1.f || x>=64.f || y>=128.f || gain<=.002f) return;
  int i=PFMath::ifloor(x), j=PFMath::ifloor(y);
  float a=x-i,b=y-j;
  add(i,j,c,gain*(1.f-a)*(1.f-b));add(i+1,j,c,gain*a*(1.f-b));
  add(i,j+1,c,gain*(1.f-a)*b);add(i+1,j+1,c,gain*a*b);
}
static void halo(float x, float y, int rad, const Color& c, float gain) {
  if(gain<=.001f) return;
  int u=int(x+.5f),v=int(y+.5f);
  float mult=1.f/float(rad*rad);
  for(int j=-rad;j<=rad;++j) {
    float dy=v+j-y;
    for(int i=-rad;i<=rad;++i) {
      float dx=u+i-x; float r=1.f-(dx*dx+dy*dy)*mult;
      if (r>0.f) add(u+i,v+j,c,gain*r*r*r);
    }
  }
}
static void shine(float x,float y,float scale,float power) {
  dust(x,y,ink.snow,1.6f*power);
  for(int i=1;i<=int(scale);++i) {
    float r=1.f-i/(scale+.25f);
    dust(x+i,y,ink.snow,power*r*r*.68f);dust(x-i,y,ink.snow,power*r*r*.68f);
    dust(x,y-i,ink.snow,power*r*r);dust(x,y+i,ink.snow,power*r*r);
  }
}
static void palette(float v) {
  constexpr Paint ice={{15,94,170},{60,208,251},{57,108,255},{126,192,255},{218,248,255}};
  constexpr Paint brass={{3,90,53},{31,193,132},{255,21,34},{255,135,30},{255,227,148}};
  constexpr Paint rose={{85,15,136},{154,64,238},{255,24,94},{255,100,170},{255,214,214}};
  const Paint &a=v<.5f?ice:brass,&b=v<.5f?brass:rose;
  float u=v<.5f?v*2.f:v*2.f-1.f;
  ink.needle=blend(a.needle,b.needle,u);ink.sea=blend(a.sea,b.sea,u);
  ink.gold=blend(a.gold,b.gold,u);ink.ruby=blend(a.ruby,b.ruby,u);ink.snow=blend(a.snow,b.snow,u);
}
void setup() {
  PFMath::buildSinLUT();
  f=Anim{};
  f.raw[0]=.5f; f.raw[1]=.15f; f.raw[2]=.5f; f.raw[3]=.56f;
  f.first=true; f.swell=1.f;
}
void update(float dt,const InputFrame &input) {
  dt=PFMath::clamp(dt,0.f,.08f);
  f.t+=dt;
  if (f.t>=1024.f) f.t-=1024.f;
  float shift=0.f;
  for (int i=0;i<4;++i) {
    float prev=f.raw[i];
    PFParams::apply(input,i,&f.raw[i],0.f,1.f,1.f/32.f);
    float change=f.first?0.f:f.raw[i]-prev;
    float drag=i==1?.145f:i==0?.065f:.092f;
    f.k[i]=f.first?f.raw[i]:lerp(f.k[i],f.raw[i],dt/(dt+drag));
    f.hit[i]=sat(f.hit[i]*(1.f-3.65f*dt)+fabsf(change)*6.f);
    if (fabsf(change)>.001f) {
      f.last=i; f.meter=1.6f;
      if (i==0) shift=change;
      if ((i==1 || i==3) && f.swell>.82f) f.swell=0.f;
    }
  }
  f.first=false;
  f.meter=PFMath::clamp(f.meter-dt,0.f,1.6f);
  f.swell=sat(f.swell+dt*.97f);
  f.loosen=ease(.12f,.48f,f.k[1]);
  f.release=ease(.26f,.69f,f.k[1]);
  f.galaxy=ease(.50f,.83f,f.k[1]);
  f.launch=ease(.805f,1.f,f.k[1]);
  f.spin=PFMath::clamp(f.spin*(1.f-4.1f*dt)+shift*2.0f,-.85f,.85f);
  float turns=dt*(.034f+.154f*f.release);
  f.rotation+=turns;
  if (f.rotation>=10.f) f.rotation-=10.f;
  f.starTurn=fract(f.starTurn+turns*f.release/3.f);
  if(f.release<.01f) {
    // Settle at the nearest upright point as the star reaches the treetop.
    float offset=fract(f.starTurn*5.f+.5f)-.5f;
    f.starTurn=fract(f.starTurn-offset*dt*1.6f);
  }
  f.wave=fract(f.wave+dt*(.115f+.123f*f.k[3]));
  f.lights=f.k[3];
  f.radius= .7f + .3f*ease(0.f,.15f,f.k[1]) + .27f*f.loosen;
  palette(f.k[2]);
}
static void snowfall() {
  for (int j=0;j<126;j++) {
    float a=dot(13*j+6),b=dot(13*j+1),c=dot(13*j+2);
    float y=fract(b + f.t*(.03125f+float(j%8)*.0078125f)+f.k[0]*.085f);
    float x=fract(a+.052f*fastSin(TAU*(y+.5f*c))+.21f*f.k[0]+f.spin*.078f*(1.f+c));
    float intensity= (.18f+.67f*c*c)*sat(.50f+2.f*f.lights-c*.53f);
    intensity*=.78f+.22f*fastCos(TAU*a*5.f+f.t*(2.f+a));
    if (j%21==0 && f.lights>.44f) shine(x*64.f,y*128.f,2.8f,intensity*.62f);
    else dust(x*64.f,y*128.f,j%3==0?ink.gold:ink.snow,intensity);
  }
}
static void pine(float phase) {
  float cover=1.f-ease(.18f,.53f,f.k[1]);
  if (cover<.001f) return;
  for(int tier=0;tier<7;++tier) {
    float h=tier/6.f;
    int rows=15+tier*2;
    float bottom=32.f+11.55f*tier;
    float width=(7.5f+19.2f*h)*f.radius;
    for(int j=0;j<rows;j++) {
      float u=(j+1.f)/rows;
      float r=width*(.18f+.82f*u*u);
      float y=bottom-rows+j;
      float gleam=.43f+.32f*fastSin(phase*1.7f+u*.7f+tier*.9f);
      float lean=f.spin*4.f*(1.f-h);
      float slope=1.f/r;
      for(int i=-int(r+.5f);i<=int(r+.5f);i++) {
        float dx=i*slope;
        float grain=dot((j+1)*43u+(i+45)*179u+tier*21u);
        float shade=.41f+.48f*grain+.14f*fastSin(dx*8.f+phase*2.f+tier);
        float ridge=sat(1.f-fabsf(dx-(gleam-.5f)*1.5f)*1.84f);
        float rim=sat((u-.83f)*6.f)*(.28f+.72f*grain);
        float edge=y-2.f*dx*dx+grain*.7f-3.f*f.loosen*tier*.13f;
        int px=int(MX+.5f+i+lean);
        int py=int(edge+.5f);
        add(px,py,ink.needle,cover*(.36f+.52f*ridge+.3f*u)*shade);
        if(rim>.03f) add(px,py,ink.sea,cover*rim*(.17f+.35f*ridge));
      }
    }
  }
  for(int i=0;i<8;i++) {
    for(int x=-2;x<=1;x++) add(32+x,98+i,ink.gold,cover*(x==0?.6f:.24f));
  }
  for(int j=0;j<12;++j) {
    float y=109.f+j*1.44f;
    float r=(29.f-j*1.78f)*(.74f+.2f*fastSin(.5f*j+f.t));
    for(int i=-int(r);i<int(r);++i) {
      float bias=fastSin(f.t*1.3f+.68f*i+.78f*j);
      float gain=(1.f-j*.083f)*(.10f+.42f*dot(173*j+i+49))*(.65f+.35f*bias);
      dust(MX+i+2.f*fastSin(.76f*j+f.t),y,j%3==0?ink.gold:ink.sea,gain*cover);
    }
  }
}
// The garland's pieces keep their identity through the transition. Front and
// back trade depth on the tree. Higher bloom pulls the same points into arms.
static Point orbit(float h,float a,float seed,float phase,int band,float& front) {
  float sy,cx; fastSinCos(a+phase+f.spin*(.5f+1.9f*h),sy,cx);
  float width=(2.f+25.f*h)*f.radius;
  float tx=MX+cx*width;
  float ty=19.f+h*80.f+sy*width*.135f;
  front=.5f+.5f*sy;
  if (f.loosen<.001f) return {tx,ty};
  float burst=f.loosen*(1.f-f.galaxy);
  ty+=(seed-.5f)*burst*14.f+f.loosen*fastSin(f.t*(1.5f+seed)+11.f*a)*1.85f;
  tx+=(seed-.5f)*burst*8.f;
  if (f.release<.001f) return {tx,ty};
  float spiral=phase+7.70f*h+band*(TAU/3.f)+f.spin*1.6f+seed*.19f;
  float gs,gc; fastSinCos(spiral,gs,gc);
  float reach=(3.f+39.5f*h)*(1.f+.44f*f.launch);
  float x=gc*reach, y=gs*reach*(.67f-.28f*f.launch);
  float gx=MX+.46f*x-.888f*y;
  float gy=61.f+.888f*x+.46f*y;
  front=lerp(front,.72f+.28f*gs,f.release);
  return {lerp(tx,gx,f.release),lerp(ty,gy,f.release)};
}
static void bauble(float x,float y,const Color& c,float pulse) {
  halo(x,y,4,c,pulse*.28f);
  dust(x,y,c,pulse*1.6f);dust(x-.9f,y,c,pulse*.73f);dust(x+.9f,y,c,pulse*.73f);
  dust(x,y+1.f,c,pulse*.91f);dust(x-.35f,y-.8f,ink.snow,pulse*1.4f);
  dust(x+.15f,y-1.85f,ink.gold,pulse*.56f);
}
static void ribbons(float phase) {
  for (int band=0;band<3;band++) {
    for (int i=0;i<270;++i) {
      float h=i*(1.f/269.f);
      float a=TAU*(band/3.f+(band==0?4.4f:3.3f)*h);
      float z;
      Point q=orbit(h,a,dot(1287*band+i+912),phase,band,z);
      float wave=1.f-sat(fabsf(f.swell-(1.f-h))*13.f);
      float gleam=sat(1.f-fabsf(fract(h-f.wave)-.5f)*13.f);
      float br=.33f+.31f*f.lights+.3f*gleam+.45f*wave+.26f*f.hit[0];
      if(band==0) {
        dust(q.x,q.y,ink.gold,br*(.12f+1.4f*z));
        dust(q.x,q.y-.73f,ink.snow,br*(.07f+.47f*z));
      } else {
        float r=dot(i*81+band*712);
        dust(q.x,q.y,band==1?ink.sea:ink.gold,br*(.10f+.68f*z)*(.28f+r));
      }
      if(i%24==9 && band!=1) {
        float strength=(.45f+.79f*z)*(.78f+.43f*f.lights);
        bauble(q.x,q.y,((i/24+band)&1)?ink.ruby:ink.gold,strength);
      }
    }
  }
}
static void sparks(float phase) {
  for (int i=0;i<325;++i) {
    float seed=dot(i*6+13);
    float h=dot(i*6+14),a=TAU*dot(i*6+15),z;
    Point q=orbit(h,a,seed,phase,i%3,z);
    float amount=sat(.15f+f.lights*1.43f-seed);
    float twinkle=sat((fastSin(f.t*(2.5f+seed*2.f)+float(i)*.62f)-.57f)*2.4f);
    float wave=sat(1.f-fabsf(1.f-f.swell-h)*10.f);
    float scatter=1.f+f.loosen*(3.f+3.4f*f.lights)+f.hit[3]*6.f;
    float x=q.x+(dot(6*i+16)-.5f)*scatter;
    float y=q.y+(dot(6*i+17)-.5f)*scatter;
    float power=(.18f+.7f*f.lights+.38f*f.hit[3]+wave*.36f)*(.27f+z*.67f);
    Color tint=i%3==0?ink.ruby:i%3==1?ink.snow:ink.sea;
    dust(x,y,tint,power*(.33f+amount+twinkle*.76f));
    if (i%9==4 && twinkle>.13f) shine(x,y,2.1f+2.7f*amount,twinkle*amount*power*1.6f);
  }
}
static void corona(float phase) {
  float intro=ease(.14f,.56f,f.k[1]), sky=ease(.56f,.86f,f.k[1]);
  float energy=intro*(1.f-sky*.68f);
  if (energy<.002f) return;
  float turn=phase*.5f;
  for(int ring=0;ring<3;++ring) {
    float s,c;fastSinCos(turn+ring*TAU/3.f,s,c);
    float w=(17.f+ring*6.f+4.f*fastSin(f.t*.94f+ring))*(.84f+.4f*f.launch);
    for(int i=0;i<142;i++) {
      float a=i*(TAU/142.f);
      float dx,dy;fastSinCos(a,dy,dx);
      float x=MX+w*(dx*c-dy*.52f*s);
      float y=61.f+w*(dx*s+dy*.52f*c);
      float v=energy*(.22f+.28f*fastSin(phase+2.f*a+ring));
      dust(x,y,ring==1?ink.gold:ink.sea,v);
      if (i%39==0) dust(x,y,ink.snow,.95f*energy);
    }
  }
}
// Faceted star with a brighter ridge from each tip to the centre.
static void star(float x,float y,float r) {
  halo(x,y,14,ink.gold,.19f+.15f*f.hit[3]);
  halo(x,y,7,ink.gold,.25f);
  float turn=.09f*fastSin(f.t*.79f)+f.spin*.48f+TAU*(f.starTurn+f.release*f.k[0]*.38f);
  for(int j=0;j<10;++j) {
    float u,v,x2,y2; fastSinCos(turn+TAU*.1f*j,u,v);fastSinCos(turn+TAU*.1f*(j+1),x2,y2);
    float r1=(j&1)?.434f*r:r, r2=(j&1)?r:.434f*r;
    for(int d=0;d<=9;++d) {
      float fx=lerp(u*r1,x2*r2,d/9.f),fy=-lerp(v*r1,y2*r2,d/9.f);
      for(int n=2;n<=8;++n) {
        float a=n*.125f;
        dust(x+fx*a,y+fy*a,(j&1)?ink.gold:ink.snow,((j&1)?.36f:.64f)*a);
      }
    }
  }
  shine(x,y,5.3f+f.lights*3.f,1.14f);
}
static void meter() {
  if (f.meter<=0.f) return;
  float fade=sat(f.meter*3.4f);
  for (int i=0;i<4;++i) {
    float focus=(i==f.last?1.f:.38f)*fade;
    Color tint=i==0?ink.snow:i==1?ink.sea:i==2?ink.gold:ink.ruby;
    int x=5+14*i;
    for(int j=0;j<12;++j) {
      float portion=sat(f.raw[i]*12.f-j);
      add(x+j,124,tint,focus*(.14f+.81f*portion));
      if(i==f.last) add(x+j,123,tint,focus*portion*.46f);
    }
    dust(float(x)+11.f*f.raw[i],124.f,ink.snow,focus*1.5f);
  }
}
void draw() {
  PFCanvas::clear();
  float phase=TAU*(f.rotation+1.16f*f.k[0])+.34f*f.spin;
  snowfall();
  pine(phase);
  corona(phase);
  ribbons(phase);
  sparks(phase);
  float y=lerp(12.f,61.f,ease(.28f,.66f,f.k[1]));
  star(MX,y,7.72f+.52f*fastSin(f.t*3.14f)+f.hit[3]*1.36f+1.2f*f.release);
  meter();
  PFCanvas::present();
}
} // namespace NoelSpire
