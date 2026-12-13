// @matrix 64x128
// @knobs Spin=0..1, Bloom=0..1, Palette=0..1, Spark=0..1
// NOEL SPIRE R · Patternflow / engmung · SPDX-License-Identifier: MIT
// Pattern Lab JS edition of the portrait panel module. Knobs on the right.
// Set Bloom to 0.15 for the tree, then turn it up to unfold the galaxy.
// Suggested starting positions: 50%, 15%, 50%, 56%.

const TAU = Math.PI * 2;
const MX = 31.5;
// Use the panel's 1024-step trigonometry so glints land in the same cells.
const waveTable = new Float32Array(1024);
for (let i=0;i<1024;i++) waveTable[i] = Math.sin(TAU*i/1024);
function sin(a) { return waveTable[(a*(1024/TAU)) & 1023]; }
function cos(a) { return waveTable[((a*(1024/TAU)|0)+256) & 1023]; }
const ice = [[15,94,170], [60,208,251], [57,108,255], [126,192,255], [218,248,255]];
const brass = [[3,90,53], [31,193,132], [255,21,34], [255,135,30], [255,227,148]];
const rose = [[85,15,136], [154,64,238], [255,24,94], [255,100,170], [255,214,214]];

function sat(x) { return Math.max(0, Math.min(1, x)); }
function fract(x) { return x - Math.floor(x); }
function lerp(a,b,t) { return a + (b-a)*t; }
function ease(a,b,x) {
  const v = sat((x-a)/(b-a));
  return v*v*(3-2*v);
}
function dot(i) {
  i = Math.imul((i^61) ^ (i>>>16), 9);
  i = Math.imul(i ^ (i>>>4), 0x27d4eb2d);
  return ((i ^ (i>>>15)) & 65535) / 65536;
}

export function setup(params) {
  params.spire = {
    raw: [.5,.15,.5,.56], k: [.5,.15,.5,.56], hit: [0,0,0,0],
    t: 0, rotation: 0, starTurn: 0, spin: 0, swell: 1, wave: 0,
    loosen: 0, release: 0, galaxy: 0, launch: 0, radius: 1,
    last: 0, meter: 0, first: true,
    pixels: new Uint8Array(64*128*3)
  };
}

export function update(dt, input, params) {
  const f = params.spire;
  const knobs = input && input.knobValues;
  dt = Math.min(.08, Math.max(0, dt));
  f.t = (f.t + dt) % 1024;
  let shift = 0;
  for (let i=0; i<4; i++) {
    const prev = f.raw[i];
    if (knobs && Number.isFinite(knobs[i])) f.raw[i] = sat(knobs[i]);
    const change = f.first ? 0 : f.raw[i]-prev;
    const drag = i===1 ? .145 : i===0 ? .065 : .092;
    f.k[i] = f.first ? f.raw[i] : lerp(f.k[i], f.raw[i], dt/(dt+drag));
    f.hit[i] = sat(f.hit[i]*(1-3.65*dt)+Math.abs(change)*6);
    if (Math.abs(change) > .001) {
      f.last = i;
      f.meter = 1.6;
      if (i===0) shift = change;
      if ((i===1 || i===3) && f.swell>.82) f.swell = 0;
    }
  }
  f.first = false;
  f.meter = Math.max(0, f.meter-dt);
  f.swell = sat(f.swell+dt*.97);
  f.loosen = ease(.12,.48,f.k[1]);
  f.release = ease(.26,.69,f.k[1]);
  f.galaxy = ease(.50,.83,f.k[1]);
  f.launch = ease(.805,1,f.k[1]);
  f.spin = Math.max(-.85,Math.min(.85,f.spin*(1-4.1*dt)+shift*2));
  const turns = dt*(.034+.154*f.release);
  f.rotation = (f.rotation+turns)%10;
  f.starTurn = fract(f.starTurn+turns*f.release/3);
  if (f.release<.01) {
    const offset = fract(f.starTurn*5+.5)-.5;
    f.starTurn = fract(f.starTurn-offset*dt*1.6);
  }
  f.wave = fract(f.wave+dt*(.115+.123*f.k[3]));
  f.radius = .7+.3*ease(0,.15,f.k[1])+.27*f.loosen;
}

export function draw(display, params, time) {
  const f = params.spire;
  const pixels = f.pixels;
  pixels.fill(0);
  const v = f.k[2], lights = f.k[3];
  const phase = TAU*(f.rotation+1.16*f.k[0])+.34*f.spin;
  const from = v<.5 ? ice : brass, to = v<.5 ? brass : rose;
  function blend(i) {
    const t = v<.5 ? 2*v : 2*v-1;
    return from[i].map((val,j) => lerp(val,to[i][j],t));
  }
  const needle = blend(0), sea = blend(1), ruby = blend(2);
  const gold = blend(3), snow = blend(4);

  function add(x,y,c,g) {
    if (x<0 || x>=64 || y<0 || y>=128 || g<=.002) return;
    const p = (64*y+x)*3;
    for (let i=0;i<3;i++) pixels[p+i] = Math.min(255,pixels[p+i]+Math.round(c[i]*g));
  }
  function dust(x,y,c,g) {
    if (x<=-1 || y<=-1 || x>=64 || y>=128 || g<=.002) return;
    const i=Math.floor(x), j=Math.floor(y), a=x-i, b=y-j;
    add(i,j,c,g*(1-a)*(1-b));
    add(i+1,j,c,g*a*(1-b));
    add(i,j+1,c,g*(1-a)*b);
    add(i+1,j+1,c,g*a*b);
  }
  function halo(x,y,rad,c,g) {
    const u=Math.round(x), w=Math.round(y);
    for (let j=w-rad;j<=w+rad;j++) {
      for (let i=u-rad;i<=u+rad;i++) {
        const r=1-((i-x)*(i-x)+(j-y)*(j-y))/(rad*rad);
        if (r>0) add(i,j,c,g*r*r*r);
      }
    }
  }
  function shine(x,y,size,power) {
    dust(x,y,snow,1.6*power);
    for (let i=1;i<=size;i++) {
      const r=1-i/(size+.25), p=power*r*r;
      dust(x+i,y,snow,p*.68);
      dust(x-i,y,snow,p*.68);
      dust(x,y+i,snow,p);
      dust(x,y-i,snow,p);
    }
  }

  // Snow and rotating light reflected on the water.
  for (let j=0;j<126;j++) {
    const a=dot(13*j+6), b=dot(13*j+1), c=dot(13*j+2);
    const y=fract(b+f.t*(.03125+(j%8)*.0078125)+f.k[0]*.085);
    const x=fract(a+.052*sin(TAU*(y+.5*c))+.21*f.k[0]+f.spin*.078*(1+c));
    let p=(.18+.67*c*c)*sat(.50+2*lights-c*.53);
    p*=.78+.22*cos(TAU*a*5+f.t*(2+a));
    if (j%21===0 && lights>.44) shine(x*64,y*128,2.8,p*.62);
    else dust(x*64,y*128,j%3===0 ? gold : snow,p);
  }
  const cover=1-ease(.18,.53,f.k[1]);
  if (cover>=.001) {
    for (let tier=0;tier<7;tier++) {
      const h=tier/6, rows=15+tier*2, bottom=32+11.55*tier;
      const width=(7.5+19.2*h)*f.radius, lean=f.spin*4*(1-h);
      for (let j=0;j<rows;j++) {
        const u=(j+1)/rows, r=width*(.18+.82*u*u);
        const y=bottom-rows+j, gleam=.43+.32*sin(phase*1.7+u*.7+tier*.9);
        for (let i=-Math.round(r);i<=Math.round(r);i++) {
          const dx=i/r, grain=dot((j+1)*43+(i+45)*179+tier*21);
          const shade=.41+.48*grain+.14*sin(dx*8+phase*2+tier);
          const ridge=sat(1-Math.abs(dx-(gleam-.5)*1.5)*1.84);
          const rim=sat((u-.83)*6)*(.28+.72*grain);
          const px=Math.floor(32+i+lean);
          const py=Math.round(y-2*dx*dx+grain*.7-3*f.loosen*tier*.13);
          add(px,py,needle,cover*(.36+.52*ridge+.3*u)*shade);
          if (rim>.03) add(px,py,sea,cover*rim*(.17+.35*ridge));
        }
      }
    }
    for (let i=0;i<8;i++) {
      for (let x=-2;x<=1;x++) add(32+x,98+i,gold,cover*(x===0 ? .6 : .24));
    }
    for (let j=0;j<12;j++) {
      const y=109+j*1.44;
      const r=Math.floor((29-j*1.78)*(.74+.2*sin(.5*j+f.t)));
      for (let i=-r;i<r;i++) {
        const bias=sin(f.t*1.3+.68*i+.78*j);
        const g=(1-j*.083)*(.10+.42*dot(173*j+i+49))*(.65+.35*bias);
        dust(MX+i+2*sin(.76*j+f.t),y,j%3===0 ? gold : sea,g*cover);
      }
    }
  }

  // Elliptical rings at the moment the tree opens.
  const energy=ease(.14,.56,f.k[1])*(1-ease(.56,.86,f.k[1])*.68);
  if (energy>=.002) {
    for (let ring=0;ring<3;ring++) {
      const t=phase*.5+ring*TAU/3, s=sin(t), c=cos(t);
      const w=(17+ring*6+4*sin(f.t*.94+ring))*(.84+.4*f.launch);
      for (let i=0;i<142;i++) {
        const a=i*TAU/142, dx=cos(a), dy=sin(a);
        const x=MX+w*(dx*c-dy*.52*s), y=61+w*(dx*s+dy*.52*c);
        dust(x,y,ring===1 ? gold : sea,energy*(.22+.28*sin(phase+2*a+ring)));
        if (i%39===0) dust(x,y,snow,.95*energy);
      }
    }
  }

  // Keep each light on the same branch as the garland becomes a spiral.
  function orbit(h,a,seed,band) {
    const t=a+phase+f.spin*(.5+1.9*h), sy=sin(t);
    const width=(2+25*h)*f.radius;
    let x=MX+cos(t)*width, y=19+h*80+sy*width*.135, z=.5+.5*sy;
    if (f.loosen<.001) return [x,y,z];
    const burst=f.loosen*(1-f.galaxy);
    y+=(seed-.5)*burst*14+f.loosen*sin(f.t*(1.5+seed)+11*a)*1.85;
    x+=(seed-.5)*burst*8;
    if (f.release<.001) return [x,y,z];
    const spiral=phase+7.70*h+band*TAU/3+f.spin*1.6+seed*.19;
    const reach=(3+39.5*h)*(1+.44*f.launch), gs=sin(spiral);
    const dx=cos(spiral)*reach, dy=gs*reach*(.67-.28*f.launch);
    return [lerp(x,MX+.46*dx-.888*dy,f.release),
            lerp(y,61+.888*dx+.46*dy,f.release),
            lerp(z,.72+.28*gs,f.release)];
  }
  for (let band=0;band<3;band++) {
    for (let i=0;i<270;i++) {
      const h=i/269, a=TAU*(band/3+(band===0 ? 4.4 : 3.3)*h);
      const [x,y,z]=orbit(h,a,dot(1287*band+i+912),band);
      const wave=1-sat(Math.abs(f.swell-(1-h))*13);
      const glint=sat(1-Math.abs(fract(h-f.wave)-.5)*13);
      const br=.33+.31*lights+.3*glint+.45*wave+.26*f.hit[0];
      if (band===0) {
        dust(x,y,gold,br*(.12+1.4*z));
        dust(x,y-.73,snow,br*(.07+.47*z));
      } else {
        dust(x,y,band===1 ? sea : gold,br*(.10+.68*z)*(.28+dot(i*81+band*712)));
      }
      if (i%24===9 && band!==1) {
        const p=(.45+.79*z)*(.78+.43*lights);
        const c=((Math.floor(i/24)+band)&1) ? ruby : gold;
        halo(x,y,4,c,p*.28);
        dust(x,y,c,p*1.6);
        dust(x-.9,y,c,p*.73);
        dust(x+.9,y,c,p*.73);
        dust(x,y+1,c,p*.91);
        dust(x-.35,y-.8,snow,p*1.4);
        dust(x+.15,y-1.85,gold,p*.56);
      }
    }
  }
  for (let i=0;i<325;i++) {
    const seed=dot(i*6+13), h=dot(i*6+14);
    const q=orbit(h,TAU*dot(i*6+15),seed,i%3);
    const amount=sat(.15+lights*1.43-seed);
    const twinkle=sat((sin(f.t*(2.5+seed*2)+i*.62)-.57)*2.4);
    const wave=sat(1-Math.abs(1-f.swell-h)*10);
    const scatter=1+f.loosen*(3+3.4*lights)+f.hit[3]*6;
    const x=q[0]+(dot(i*6+16)-.5)*scatter, y=q[1]+(dot(i*6+17)-.5)*scatter;
    const p=(.18+.7*lights+.38*f.hit[3]+wave*.36)*(.27+q[2]*.67);
    dust(x,y,i%3===0 ? ruby : i%3===1 ? snow : sea,p*(.33+amount+twinkle*.76));
    if (i%9===4 && twinkle>.13) shine(x,y,2.1+2.7*amount,twinkle*amount*p*1.6);
  }

  // Faceted five-point star.
  const top=lerp(12,61,ease(.28,.66,f.k[1]));
  const rad=7.72+.52*sin(f.t*3.14)+f.hit[3]*1.36+1.2*f.release;
  halo(MX,top,14,gold,.19+.15*f.hit[3]);
  halo(MX,top,7,gold,.25);
  const turn=.09*sin(f.t*.79)+f.spin*.48+TAU*(f.starTurn+f.release*f.k[0]*.38);
  for (let j=0;j<10;j++) {
    const a=turn+TAU*.1*j, b=a+TAU*.1;
    const r1=(j&1) ? .434*rad : rad, r2=(j&1) ? rad : .434*rad;
    for (let d=0;d<=9;d++) {
      const dx=lerp(sin(a)*r1,sin(b)*r2,d/9);
      const dy=-lerp(cos(a)*r1,cos(b)*r2,d/9);
      for (let n=2;n<=8;n++) {
        const u=n*.125;
        dust(MX+dx*u,top+dy*u,(j&1) ? gold : snow,((j&1) ? .36 : .64)*u);
      }
    }
  }
  shine(MX,top,5.3+lights*3,1.14);

  // A brief local readout after a turn.
  if (f.meter>0) {
    for (let i=0;i<4;i++) {
      const focus=(i===f.last ? 1 : .38)*sat(f.meter*3.4);
      const tint=[snow,sea,gold,ruby][i], x=5+14*i;
      for (let j=0;j<12;j++) {
        const portion=sat(f.raw[i]*12-j);
        add(x+j,124,tint,focus*(.14+.81*portion));
        if (i===f.last) add(x+j,123,tint,focus*portion*.46);
      }
      dust(x+11*f.raw[i],124,snow,focus*1.5);
    }
  }

  // Pattern Lab displays the upright portrait. A raw panel buffer needs
  // the right-knob module's quarter turn, (x,y) -> (127-y,x).
  const raw = display.width===128 && display.height===64;
  for (let y=0;y<128;y++) {
    for (let x=0;x<64;x++) {
      const p=(64*y+x)*3;
      display.setPixel(raw ? 127-y : x, raw ? x : y, pixels[p], pixels[p+1], pixels[p+2]);
    }
  }
}
