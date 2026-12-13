// SPDX-License-Identifier: MIT
// Neon Shift · Patternflow
// A wet elevated railway, looking forward. Portrait panel with knobs on the right.
#include "pf_module.h"

namespace NeonShift {
const char* NAME = "Neon Shift";
const char* KNOB_LABELS[4] = {"Speed", "Spectrum", "Traffic", "Boost"};
constexpr bool ABSOLUTE_READY = true;
static_assert(PANEL_RES_W == 128 && PANEL_RES_H == 64, "Use a standard 128 x 64 panel");
using PFMath::fastSin;
using PFMath::fract;
using PFMath::ifloor;
using PFMath::clamp01;
constexpr int H = 60;
constexpr float PI2 = 6.28318530718f;

struct Color { float r,g,b; };
struct Camera {
  float raw[4], k[4], travel, rain, speed, center, curve, power, density, axis[68];
  bool first;
  Color cyan, pink, ivory, fog, shade;
};
static Camera f;

static inline Color mix(Color a,Color b,float t) {
  return {a.r+(b.r-a.r)*t,a.g+(b.g-a.g)*t,a.b+(b.b-a.b)*t};
}
static inline Color scale(Color c,float t) { return {c.r*t,c.g*t,c.b*t}; }
static inline uint32_t bits(uint32_t n) {
  n ^= n >> 16; n *= 0x7feb352du; n ^= n >> 15; n *= 0x846ca68bu;
  return n^(n>>16);
}
static inline float noise(uint32_t n) { return float(bits(n)&65535u)*(1.f/65536.f); }
static inline uint8_t* cell(int x,int y) {
  return PFHost::api->framebuffer + 3*(128*x+127-y);
}
static inline uint8_t byteAt(float x) { return x>=255.f ? 255 : uint8_t(x+.5f); }
static inline void put(int x,int y,Color c) {
  uint8_t* p=cell(x,y);
  p[0]=byteAt(c.r);p[1]=byteAt(c.g);p[2]=byteAt(c.b);
}
static inline void add(int x,int y,Color c,float a) {
  if((unsigned)x>=64u||(unsigned)y>=128u||a<.002f)return;
  uint8_t* p=cell(x,y);
  p[0]=byteAt(p[0]+a*c.r);p[1]=byteAt(p[1]+a*c.g);p[2]=byteAt(p[2]+a*c.b);
}
static inline void line(float x,int y,Color c,float a) {
  int i=ifloor(x); float t=x-i;
  add(i,y,c,a*(1.f-t));add(i+1,y,c,a*t);
}
static void point(float x,float y,Color c,float a) {
  int j=ifloor(y); float v=y-j;
  line(x,j,c,a*(1.f-v));line(x,j+1,c,a*v);
}
static void bloom(float x,float y,int radius,Color c,float gain) {
  if(x<-radius||x>64+radius||y<-radius||y>128+radius)return;
  int u=ifloor(x),v=ifloor(y);
  float norm=1.f/(radius*radius);
  for(int j=v-radius;j<=v+radius;++j){
    float dy=j-y;
    for(int i=u-radius;i<=u+radius;++i){
      float dx=i-x;
      float a=1.f-(dx*dx+dy*dy)*norm;
      if(a>0.f)add(i,j,c,gain*a*a);
    }
  }
}
void setup() {
  PFMath::buildSinLUT();
  f=Camera{};
  f.first=true;
  for(int i=0;i<4;++i)f.raw[i]=.5f;
}
void update(float dt,const InputFrame& input) {
  dt=PFMath::clamp(dt,0.f,.08f);
  for(int i=0;i<4;++i){
    PFParams::apply(input,i,&f.raw[i],0.f,1.f,.03125f);
    f.k[i]=f.first?f.raw[i]:f.k[i]+(f.raw[i]-f.k[i])*dt/(dt+.105f);
  }
  f.first=false;
  float speed=f.k[0], t=f.k[1], boost=f.k[3];
  f.density=f.k[2];
  f.speed=(.20f+2.6f*speed*speed)*(1.f+1.15f*boost*boost);
  f.travel+=dt*f.speed;
  if(f.travel>=256.f)f.travel-=256.f;
  f.rain=fract(f.rain+dt*(.25f+.085f*f.speed));
  float turn=f.travel*(PI2/256.f);
  f.center=31.5f+3.7f*fastSin(5.f*turn)+2.3f*fastSin(11.f*turn+.48f);
  f.curve=5.1f*fastSin(8.f*turn+1.2f);
  f.power=.53f+.76f*boost;
  for(int i=0;i<68;++i){
    float w=i*(1.f/68.f);
    f.axis[i]=f.center+(31.5f-f.center)*w+4.f*w*(1.f-w)*f.curve;
  }
  const Color c0={32,92,255},c1={14,213,253},c2={247,30,159};
  const Color p0={62,240,251},p1={255,29,127},p2={255,128,26};
  const Color indigo={94,94,255};
  f.cyan=t<.5f?mix(c0,c1,2*t):t<.75f?mix(c1,indigo,4*t-2):mix(indigo,c2,4*t-3);
  f.pink=t<.25f?mix(p0,indigo,4*t):t<.5f?mix(indigo,p1,4*t-1):mix(p1,p2,2*t-1);
  f.ivory=mix({188,244,255},{255,208,128},t);
  f.fog=mix({14,82,171},{210,42,85},t);
  f.shade=mix({3,9,29},{17,5,19},t);
}
static void sky() {
  // Haze gathers at the end of the line. The moon moves only with the horizon.
  float moon=f.center+1.4f;
  for(int y=0;y<128;++y){
    float a=clamp01(1.f-fabsf(float(y-H))*.017f);
    float haze=.035f+.86f*a*a+.055f*noise(y+62);
    Color row=mix(f.shade,f.fog,haze);
    for(int x=0;x<64;++x)put(x,y,row);
  }
  for(int n=0;n<52;++n)add(int(noise(n+9)*64),int(noise(n+162)*36),f.ivory,.17f+.4f*noise(n+51));
  bloom(moon,24,21,f.pink,.3f);
  bloom(moon,24,13,f.ivory,.16f);
  for(int y=16;y<=32;++y){
    float v=float(y-24);
    Color c=mix(mix(f.ivory,{255,180,93},.45f),f.pink,(v+8.f)*.044f);
    float w=(y==26||y==29||y==31)?.28f:1.f;
    for(int x=int(moon)-8;x<=int(moon)+9;++x){
      float u=x-moon;
      add(x,y,c,w*clamp01((60.f-v*v-u*u)*.068f));
    }
  }
  // Staggered distant towers. Avoid regular window grids in the fog.
  for(int n=0;n<18;++n){
    int x=int(f.center)-27+3*n;
    int top=H-7-int(22*noise(n+395));
    for(int i=x;i<=x+3;++i)if((unsigned)i<64u){
      for(int y=top;y<H;++y){
        float mist=.23f+(y-top)*.009f;
        put(i,y,mix(f.shade,f.fog,mist));
        if((y&1)&&noise(i*671+y*73)>.79f)add(i,y,n&1?f.cyan:f.ivory,.46f);
      }
    }
    for(int y=top-5;y<top;++y)add(x+1,y,f.cyan,.23f);
    add(x+1,top-5,f.pink,.75f);
  }
}
// Buildings pass the camera at a common speed. A building's number survives
// every crossing of a depth cell, keeping the same windows, antenna and sign.
static void avenue(int side) {
  int block=int(f.travel);float part=fract(f.travel);
  for(int n=20;n>=0;--n){
    int id=(block+n+(side<0?113:0))&255;
    uint32_t seed=bits(id+934u);
    float z=3.55f+n-part;
    float q=139.f/z;
    float near=f.center+side*q,far=f.center+side*(139.f/(z+.93f));
    float mid=near*.5f+far*.5f;
    float height=(1.35f+1.72f*noise(seed+1))*q;
    int bottom=H+int(q*.70f);
    int top=H-int(height);
    float fog=clamp01((16.f-q)*.055f);
    Color dark=mix(f.shade,f.fog,fog*.81f);
    Color beam=(seed&7)==0?f.ivory:(side<0?f.cyan:f.pink);
    Color lit=(seed&8)?f.ivory:((seed&4)?f.pink:f.cyan);
    int left=ifloor((side>0?far:near)+.5f),right=ifloor((side>0?near:far)+.5f);
    if(right<0||left>=64||left==right)continue;
    if(left<0)left=0;
    if(right>64)right=64;
    int row=(top<0?0:top);
    for(int x=left;x<right;++x){
      Color paint=scale(dark,.74f+.32f*noise(seed+x));
      for(int y=row;y<bottom;++y){
        put(x,y,paint);
      }
      add(x,top,beam,.66f);
    }
    // A fixed floor height keeps the horizontal bands stable even on a
    // fast approach. Interpolate sub-pixel window movement across columns.
    float span=fabsf(near-far);
    for(int col=1;col<span;col+=2){
      float x=far+side*col;
      float a=.72f*clamp01(span-col);
      for(int y=2+(id%3);y<bottom;y+=3){
        if(y<=top+1)continue;
        float qlit=noise(seed+col*213u+y*91u);
        if(qlit>.38f)line(x,y,lit,(.19f+qlit*.68f)*a);
      }
    }
    for(int y=row;y<bottom;y++)line(far,y,beam,.24f*f.power);
    for(int y=top-6;y<top;++y)line(mid,y,beam,.36f);
    point(mid,float(top-6),f.pink,.96f);
    if(q>12.f){
      // Emissive hanging signs with dark cutouts and a wet reflection.
      float signX=far+side*.85f;
      int y0=H-int(q*(.25f+.54f*noise(seed+5)));
      int len=int(.52f*q);
      float light=.82f*clamp01((q-12.f)*.23f)*f.power;
      for(int j=0;j<len;j++){
        if((j%4)!=0){
          line(signX,y0+j,beam,light*1.35f);
          line(signX+side,y0+j,beam,light);
          if((j&1)!=0)line(signX,y0+j,f.ivory,light*.48f);
        }
        line(signX-side,y0+j,beam,.2f*light);
      }
      bloom(signX,y0+len*.5f,5,beam,.26f*light);
      for(int j=0;j<17;j++)line(signX+.9f*noise(j),bottom+j,beam,(17-j)*.036f*noise(seed+j));
    }
  }
}
static void track() {
  float boost=f.k[3];
  // Projected sleepers. Integrating distance preserves continuity on turns.
  for(int j=1;j<68;++j){
    float w=float(j),ax=f.axis[j],half=.54f*w;
    int y=H+j;
    float depth=228.f/w+1.625f*f.travel;
    float tie=clamp01(1.f-6.65f*fabsf(fract(depth)-.5f))*clamp01((w-15.f)*.05f);
    float gloss=noise(89*j+7);
    for(int x=0;x<64;++x){
      float rel=x-ax,d=fabsf(rel);
      if(d<half){
        float steel=.052f+.12f*tie+.09f*gloss;
        Color lamp=rel<0?f.cyan:f.pink;
        float reflected=clamp01(1.f-fabsf(d-.32f*w)*.22f);
        put(x,y,mix(f.shade,lamp,(steel+.15f*gloss*reflected)*f.power));
        if(d<w*.29f)add(x,y,f.ivory,f.power*(.11f*tie+.095f*gloss*clamp01(1.f-d*.13f)));
      }
    }
    for(int side=-1;side<=1;side+=2){
      Color lamp=side<0?f.cyan:f.pink;
      float x=ax+side*(.315f*w+.6f),edge=ax+side*half;
      float glow=f.power*(.7f+.25f*gloss);
      line(edge,y,lamp,.97f*f.power);
      line(edge+side,y,lamp,.42f*glow);
      line(edge-side*(.04f*w+1.f),y,f.ivory,.36f*glow);
      line(x-side,y,lamp,.54f*glow);
      line(x,y,lamp,1.45f*f.power);
      line(x+side,y,f.ivory,glow);
      line(x+side*2.f,y,lamp,.45f*glow);
      line(x+side*3.f,y,lamp,.22f*glow);
      // A running strip down the inside of each rail.
      float chase=clamp01(1.f-fabsf(fract(depth*.25f)-.53f)*4.f);
      line(x*.67f+ax*.33f,y,lamp,(.09f+chase*boost)*glow);
    }
  }
  bloom(f.center,H,13,f.ivory,.37f*f.power);
  bloom(f.center,H,6,f.cyan,.53f);
  bloom(f.center,H,3,f.ivory,1.12f);
}
// A steady procession of headlights and trains converging in adjacent lanes.
static void traffic() {
  for(int n=0;n<19;++n){
    float amount=clamp01(f.density*19.f-n);
    if(amount<.005f)break;
    int side=(n&1)?1:-1;
    float lane=.68f+.54f*noise(100+n);
    float z=fract(.16f+.2f*(n/2)+.089f*(n&1)+noise(231+n)*.085f-f.travel*(11+(n&1)*3+n/10)/64.f);
    float d=10.3f/(z+.075f);
    float x=f.center+side*d*lane;
    float y=H+d*.83f;
    Color c=n%3==0?f.ivory:(side>0?f.cyan:f.pink);
    float g=amount*f.power*clamp01((d-9.7f)*.15f);
    float len=(.12f+.36f*f.k[3])*d;
    for(int j=0;j<len;j++){
      float a=1.f-j/len;
      point(x-side*j*lane,y-.83f*j,c,g*a);
      point(x-side*j*lane,y-.83f*j+2.f,c,g*a*.48f);
    }
    point(x,y,f.ivory,g*1.44f);
    bloom(x,y,3,c,g*.31f);
  }
}
static void rain() {
  for(int n=0;n<73;++n){
    float y=fract(f.rain*(1+n%4)+noise(n+6))*142.f-7.f;
    float x=noise(n+300)*71.f-3.5f+.042f*(64.f-y);
    float len=1.f+noise(n+95)*(1.5f+5.f*f.k[3]);
    Color c=(n&1)?f.cyan:f.ivory;
    float light=(.10f+.13f*noise(n+45))*f.power;
    for(int j=0;j<len;++j)point(x-j*.18f,y+j,c,light*(1.f-j/len));
  }
}
void draw() {
  sky();
  avenue(-1);avenue(1);
  track();
  traffic();
  rain();
  PFCanvas::present();
}
}
PF_REGISTER_PATTERN(NeonShift)
