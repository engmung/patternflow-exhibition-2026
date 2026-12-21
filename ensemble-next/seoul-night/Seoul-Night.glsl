// @title Seoul Night
// @knobs Hour=0..1, Air=0..1, Traffic=0..1, Show=0..1
// @matrix 256x144
// Patternflow · 2026 · CC BY-SA 4.0
// The Han River from Banpo. The bridge leads to Namsan and N Seoul Tower,
// with 63 Building and the floating islands to the left and Lotte World
// Tower to the right. A composed view: the landmarks are drawn closer
// together than they stand.
//
// Hour     dusk, ten at night, three in the morning
// Air      fine dust. The tower wears its colour, as the real one does:
//          blue is good, green normal, yellow bad, red very bad
// Traffic  the bridge and the riverside expressway
// Show     the rainbow fountain, and fireworks in the last quarter
//
// Beat: fountain and islands. Downbeat: the tower. Cue: the full show.

float sat(float x){return clamp(x,0.,1.);}
float sq(float x){return x*x;}
float g(float x){return exp2(-x*x);}
float h(vec2 p){
  vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
float H(float x){return h(vec2(x*1.618,13.+x*.962));}
float noiseAt(vec2 p){
  vec2 a=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(h(a),h(a+vec2(1.,0.)),f.x),mix(h(a+vec2(0.,1.)),h(a+1.),f.x),f.y);
}
float fbm(vec2 p){
  return .52*noiseAt(p)+.27*noiseAt(p*2.07+3.)+.14*noiseAt(p*4.3-9.)+.07*noiseAt(p*8.9+2.);
}
vec3 hue(float x){return clamp(abs(fract(x+vec3(0.,.667,.333))*6.-3.)-1.,0.,1.);}
vec3 stage(vec3 a,vec3 b,vec3 c,float x){
  return x<.5?mix(a,b,smoothstep(0.,1.,x*2.)):mix(b,c,smoothstep(0.,1.,x*2.-1.));
}
// A lamp of radius r that keeps its energy when it is thinner than a pixel.
float lamp(float d,float r,float fw){
  float w=max(fw,r);
  return (r/w)*g(d/w);
}
float edge(float d,float fw){return smoothstep(-fw,fw,d);}

float t,px,hour,air,fest,flow,beat,bar,cue,lit;
vec3 zenith,middle,glow,haze,signal;

const float SHORE=-.0167;
const float NAMSAN=-.205;

// ── Sky ─────────────────────────────────────────────────────────────────
vec3 plainSky(float y){
  y=max(0.,y);
  vec3 c=mix(glow,middle,smoothstep(0.,.21,y));
  return mix(c,zenith,smoothstep(.10,.60,y));
}
vec3 sky(vec2 p){
  vec3 c=plainSky(p.y);
  float dark=smoothstep(.2,.62,hour);
  // Stars, few: this is a city of ten million.
  vec2 grid=p*46.,ip=floor(grid);
  vec2 f=fract(grid)-.2-.6*vec2(h(ip),h(ip+7.));
  float n=h(ip+18.);
  c+=vec3(.8,.88,1.)*lamp(length(f),.018,46.*px)*smoothstep(.86,1.,n)
     *smoothstep(.2,.5,p.y)*dark*(1.-air)*(.75+.25*sin(t*1.7+90.*n));
  // The moon over Itaewon.
  vec2 m=p-vec2(.185,.447);
  float d=length(m)-.0255;
  vec3 moon=mix(vec3(1.,.93,.80),vec3(1.,.74,.45),.75*air);
  float mare=fbm(m*62.+4.);
  c+=moon*(.20*exp(-max(d,0.)*30.)+.075*exp(-max(d,0.)*7.))*(1.+.5*air);
  c=mix(c,moon*(1.10-.34*smoothstep(.36,.74,mare)),edge(-d,px)*(1.-.45*air));
  // Low cloud, lit from underneath by the streets.
  vec2 q=vec2(p.x*2.1+t*.011,p.y*8.6);
  float cl=fbm(q+vec2(.8*noiseAt(q*.7+t*.02),0.));
  float band=smoothstep(.10,.24,p.y)*(1.-smoothstep(.34,.60,p.y));
  float body=smoothstep(.47,.78,cl)*band;
  vec3 under=mix(glow*1.18+middle*.25,middle*1.35,smoothstep(.12,.42,p.y));
  c=mix(c,under,.62*body);
  c+=glow*.20*body*smoothstep(.5,.7,fbm(q*1.9+5.));
  // An aircraft on approach to Gimpo.
  float run=fract(t*.0125+.32);
  vec2 a=p-vec2(1.15-2.3*run,.505-.12*run);
  float strobe=step(.93,fract(t*.85));
  c+=vec3(1.)*(.75+3.*strobe)*lamp(length(a),.0011,px);
  c+=vec3(1.,.08,.05)*1.3*lamp(length(a-vec2(.0052,.0006)),.0010,px)*step(.5,fract(t*.6));
  return c;
}

// ── Fireworks ───────────────────────────────────────────────────────────
vec3 fireworks(vec2 p,float power,float soft){
  vec3 c=vec3(0.);
  if(power<.01)return c;
  for(int j=0;j<5;j++){
    float i=float(j);
    float on=smoothstep(i*.16,i*.16+.14,power);
    if(on<=0.)continue;
    float span=3.5+.37*i;
    float clock=t/span+i*.371;
    float n=mod(floor(clock),977.)+i*61.;
    float age=fract(clock)*span;
    vec2 at=vec2(-.50+.98*H(n+3.),.335+.15*H(n+8.));
    at.x=abs(at.x-NAMSAN)<.075?at.x+.17:at.x;
    float kind=H(n+21.);
    vec3 tint=kind<.34?vec3(1.,.66,.25):mix(vec3(1.),hue(H(n+14.)),.80);
    vec3 other=kind<.34?vec3(1.,.85,.55):mix(vec3(1.),hue(H(n+14.)+.36),.72);
    if(age<.85){
      // The shell going up, with a thin tail.
      float k=age/.85;
      vec2 head=vec2(at.x-.02*(1.-k),mix(.02,at.y,1.-sq(1.-k)));
      vec2 d=p-head;
      c+=on*vec3(1.,.72,.42)*.75*lamp(d.x+.012*(d.y),.0011,soft)*smoothstep(-.085,0.,d.y)*step(d.y,.002);
      continue;
    }
    age-=.85;
    float big=.115+.07*H(n+30.);
    float open=1.-exp(-3.1*age);
    float fall=(kind<.34?.050:.030)*age*age;
    vec2 d=p-at+vec2(0.,fall);
    float r=length(d);
    float flashy=exp(-7.*age);
    float life=exp(-1.55*age)*(1.-smoothstep(1.7,2.5,age));
    c+=on*tint*(.34*flashy*exp(-r*17.)+.13*life*exp(-r*7.5));
    if(r>big*1.3)continue;
    float ang=atan(d.y,d.x+.00001)/6.2831853+.5;
    for(int s=0;s<3;s++){
      float k=float(s);
      float count=58.-13.*k;
      float a=ang*count+H(n+k);
      float id=floor(a)+count*k*3.;
      float side=(fract(a)-.5-.34*(H(id+n)-.5))*6.2831853/count*r;
      float reach=big*open*(1.-.30*k)*(.88+.16*H(id+n+5.));
      float tail=kind<.34?big*.62*open:big*.30*(1.-.5*open)+.004;
      float along=smoothstep(reach-tail,reach,r)*edge(reach-r,soft*1.4);
      float spark=lamp(side,.00150,soft);
      float twinkle=mix(1.,.35+.65*step(.45,h(vec2(id,floor(t*17.)))),smoothstep(.7,1.3,age));
      c+=on*mix(tint,other,step(1.5,k))*spark*life*twinkle*(1.35*along+3.1*lamp(r-reach,.0023,soft));
    }
  }
  return c;
}

// ── The far bank ────────────────────────────────────────────────────────
float outline(float x){
  return .80+.62*g((x-.47)/.21)+.34*g((x+.74)/.17)+.24*g((x-.13)/.075)
         -.40*g((x-NAMSAN)/.17);
}
// Five rows of blocks. Apartment complexes repeat one slab four or five
// times at one height, which is what makes a Korean skyline.
vec3 blocks(vec3 col,vec2 p,float i){
  float far=i*.25;
  float w=mix(.0455,.0225,far);
  float shift=i*3.713+.0035*sin(t*.05)*(1.-far);
  float u=(p.x+shift)/w;
  float id=floor(u);
  float f=(u-id-.5)*w;
  float group=floor((id+floor(i*1.7))/4.);
  float kind=H(group+31.*i+5.);
  float r=H(id+17.*i);
  bool home=kind<.62;
  float at=(id+.5)*w-shift;
  float rise=mix(.060,.112,far)*outline(at);
  float body=home?.395*w:w*(.27+.17*H(id+3.+i));
  float top=rise*(home?.66+.44*H(group+9.+i)+.055*floor(r*2.6):.40+1.12*r*r);
  float fade=mix(.05,.50,far)*(.62+.95*air);
  // Red obstruction lamps on whatever is tall.
  if(top>.074){
    vec2 q=vec2(f,p.y-top-.0022);
    float blink=smoothstep(.1,.9,.5+.5*sin(t*1.9+6.28*r));
    col+=vec3(1.,.07,.04)*(1.-fade)*blink*(1.1*lamp(length(q),.0013,px)+.10*g(length(q)/.0065));
  }
  float side=body-abs(f),roof=top-p.y;
  float cover=edge(min(side,roof),px*.8);
  if(cover<=0.)return col;
  vec3 wall=mix(vec3(.011,.014,.027),middle*.34,.35+.4*far);
  wall*=.80+.40*smoothstep(-body,body,f);
  vec2 pitch=home?mix(vec2(.0060,.0062),vec2(.0040,.0043),far)
                 :mix(vec2(.0044,.0066),vec2(.0033,.0047),far);
  vec2 q=vec2(f+body,p.y+.02)/pitch;
  vec2 n=floor(q),v=fract(q);
  vec2 fw=.75*px/pitch;
  float room=h(n+vec2(id*7.+i*131.,i*17.));
  // One window in six changes now and then.
  float moved=h(n+vec2(id+4.,71.));
  room=moved<.17?fract(room+.618*floor(t*.045+moved*40.)):room;
  float zone=h(vec2(floor(n.x/3.)+id*5.,n.y+i*13.));
  float awake=home?step(room,lit):step(zone,lit*.92)*step(room,.80);
  float pane=smoothstep(.17-fw.x,.17+fw.x,v.x)*smoothstep(.17-fw.x,.17+fw.x,1.-v.x)
            *smoothstep(.24-fw.y,.24+fw.y,v.y)*smoothstep(.20-fw.y,.20+fw.y,1.-v.y);
  float level=.30+.70*h(n+vec2(19.,id));
  // Too far or too blurred for single windows: the mean of the slab.
  float mean=smoothstep(.55,1.15,max(fw.x,fw.y));
  awake=mix(awake,lit*(.62+.5*r),mean);
  pane=mix(pane,.42,mean);
  level=mix(level,.66,mean);
  vec3 warm=vec3(1.,.70,.39),white=vec3(1.,.93,.80),cool=vec3(.70,.86,1.);
  float tone=h(n+vec2(id*3.,43.));
  vec3 bulb=home?(tone<.48?warm:tone<.86?white:cool):mix(cool,white,step(.35,H(id+77.)));
  bulb=mix(bulb,vec3(1.,.82,.60),mean*.8);
  float power=home?.80:.62;
  float inside=smoothstep(.0008,.0022,side)*smoothstep(.0014,.0034,roof);
  vec3 face=wall+bulb*awake*pane*level*power*inside;
  if(home){
    // The stairwell: one dim strip of landing lamps in every slab.
    float stair=lamp(f-body*.34*(H(group+2.)<.5?1.:-1.),.0007,px);
    face+=warm*stair*(.10+.24*pane)*inside*step(.1,H(id+51.));
    // New complexes light the roof line.
    if(H(group+61.+i)>.52)face+=mix(cool,warm,H(group+4.))*.95*lamp(roof-.0011,.0008,px)*(1.-.75*smoothstep(.62,.9,hour));
  }else{
    // A sign on the head of an office block.
    float mark=step(.66,H(id+90.+i))*step(.05,top);
    vec3 neon=mix(vec3(1.),hue(H(id+33.)),.78);
    face+=neon*mark*1.05*edge(.0030-abs(roof-.0052),px)*edge(body*.62-abs(f),px)
          *(.55+.45*step(.35,h(vec2(floor(f/.0024),id))))*(1.-.7*smoothstep(.7,.95,hour));
  }
  // Streets glow at the foot of every row.
  face+=vec3(1.,.55,.25)*.16*exp(-max(p.y,0.)*95.);
  face=mix(face,haze,fade);
  return mix(col,face,cover);
}

float hill(float x){
  float d=x-NAMSAN;
  float y=.158*exp(-sq(d/.150))+.052*exp(-sq((d-.205)/.115))+.046*exp(-sq((d+.215)/.125));
  return y+.0034*noiseAt(vec2(x*150.,3.))+.0022*noiseAt(vec2(x*390.,8.));
}
vec3 namsan(vec3 col,vec2 p){
  float top=hill(p.x);
  float cover=edge(top-p.y,px);
  if(cover>0.){
    float tree=noiseAt(p*vec2(260.,330.));
    vec3 c=mix(vec3(.007,.013,.017),middle*.23,.42)*(.72+.55*tree);
    // Haebangchon: small houses climbing the lower slope.
    vec2 q=p*vec2(205.,235.);
    vec2 n=floor(q),v=fract(q)-.22-.56*vec2(h(n+3.),h(n+9.));
    float slope=1.-smoothstep(.26,.58,p.y/top+.20*(noiseAt(p*vec2(28.,40.))-.5));
    float house=step(h(n),.60*slope*(.45+.75*lit));
    vec3 bulb=mix(vec3(1.,.58,.25),vec3(1.,.87,.66),step(.55,h(n+31.)));
    c+=bulb*house*.85*lamp(length(v)/220.,.00115,px);
    c+=vec3(1.,.50,.20)*.055*slope;
    // Road lamps winding up to the top.
    // Two bends, half hidden by the trees.
    float e=p.x-NAMSAN;
    float road=min(abs(p.y-.118-.30*e),abs(p.y-.088+.23*e));
    float seen=smoothstep(.40,.62,noiseAt(vec2(p.x*61.,p.y*50.)))*smoothstep(.010,.022,top-p.y)*step(.066,p.y);
    float pole=(fract(p.x*92.)-.5)/92.;
    c+=vec3(1.,.70,.38)*(.62*lamp(length(vec2(pole,road)),.0010,px)+.050*g(length(vec2(pole*.6,road))/.0050))*seen;
    c=mix(c,haze,.20*(.6+1.2*air));
    col=mix(col,c,cover);
  }
  return col;
}
// N Seoul Tower, on the summit.
vec3 tower(vec3 col,vec2 p){
  float ground=.1545;
  vec2 q=vec2(p.x-NAMSAN,p.y-ground)/1.16;
  float a=abs(q.x),y=q.y,fw=px/1.16;
  float late=1.-.72*smoothstep(.72,.95,hour);
  float power=late*(1.+.55*bar+.5*cue);
  col+=signal*power*(.115*exp(-length(vec2(q.x,y-.095))*17.)+.060*exp(-a*46.)*smoothstep(-.02,.05,y)*(1.-smoothstep(.12,.24,y)));
  if(a>.03||y<-.012||y>.205)return col;
  float shaft=mix(.0050,.0033,sat(y/.085));
  float d=max(a-shaft,y-.087);
  float pod=max(a-mix(.0050,.0128,sat((y-.082)/.012)),abs(y-.088)-.006);
  float drum=max(a-.0138+.6*max(0.,abs(y-.1005)-.0052),abs(y-.1005)-.0078);
  float upper=max(a-.0088,abs(y-.1115)-.0036);
  float cap=max(a-.0050,abs(y-.1180)-.0032);
  float mast=max(a-mix(.0026,.0017,sat((y-.12)/.035)),abs(y-.138)-.018);
  float needle=max(a-.0008,abs(y-.178)-.024);
  float house=max(a-.0165,abs(y+.001)-.0062);
  float solid=min(min(min(d,pod),min(drum,upper)),min(min(cap,mast),min(house,needle)));
  float cover=edge(-solid,fw);
  float round=sqrt(max(0.,1.-sq(q.x/.0145)));
  vec3 c=vec3(.035,.04,.055);
  // Floodlight from the summit climbs the shaft and washes the decks.
  float wash=.50+.62*exp(-max(y,0.)*13.);
  c+=signal*power*wash*(.55+.55*sat(.5+.5*q.x/shaft))*step(d,fw)*.95;
  float decks=min(min(pod,drum),min(upper,cap));
  if(decks<fw){
    c=vec3(.05,.055,.07)+signal*power*(.34+.62*round);
    float line=abs(fract((y-.0927)/.0052)-.5);
    float win=smoothstep(.30,.22,line)*step(abs(y-.1005),.0072)*step(.26,fract(q.x*420.));
    c+=vec3(1.,.86,.62)*win*.85*late;
    c+=signal*power*1.35*lamp(y-.0935,.0007,fw)+vec3(1.)*.50*lamp(y-.1078,.0006,fw);
  }
  if(min(mast,needle)<fw){
    float band=step(.5,fract(y*76.));
    c=mix(vec3(.55,.09,.07),vec3(.62),band)*(.30+.45*late)+signal*power*.30;
  }
  if(house<fw&&d>0.){
    c=vec3(.03)+vec3(1.,.78,.50)*.75*step(.35,fract(q.x*230.))*step(abs(y+.0005),.0026);
  }
  c=mix(c,haze,.13*(.5+1.5*air));
  col=mix(col,c,cover);
  float blink=smoothstep(.2,.9,.5+.5*sin(t*2.2));
  col+=vec3(1.,.08,.05)*(.45+blink)*(1.2*lamp(length(q-vec2(0.,.2025)),.0011,fw)+.14*g(length(q-vec2(0.,.2025))/.006));
  col+=vec3(1.,.08,.05)*.8*blink*lamp(length(vec2(a-.0022,y-.156)),.0009,fw);
  return col;
}
// Lotte World Tower: 123 floors, a slow taper and an open lantern.
vec3 lotte(vec3 col,vec2 p){
  vec2 q=p-vec2(.545,0.);
  float a=abs(q.x),y=q.y,tall=.408;
  float k=sat(y/tall);
  float body=.0262*(1.-.70*pow(k,2.1))+.0012*(1.-k);
  float late=1.-.62*smoothstep(.72,.95,hour);
  col+=vec3(.62,.80,1.)*late*(.058*exp(-length(vec2(q.x,(y-.375)*.8))*16.)+.024*exp(-a*30.)*smoothstep(0.,.3,y)*(1.-smoothstep(.38,.5,y)));
  if(a>.035||y>tall+.012||y<-.01)return col;
  float slot=max(abs(q.x-.0009)-.0026*smoothstep(.366,.400,y),.366-y);
  float cut=max(max(a-body,y-tall-.55*q.x),-slot);
  float cover=edge(-cut,px);
  if(cover>0.){
    float u=q.x/body;
    vec3 c=mix(vec3(.018,.030,.055),middle*.55,.45)*(.70+.55*smoothstep(-1.,1.,u));
    vec2 n=vec2(floor((u+1.)*7.),floor(y/.0041));
    vec2 v=vec2(fract((u+1.)*7.),fract(y/.0041));
    float floors=smoothstep(.12,.34,v.y)*smoothstep(.04,.24,1.-v.y);
    float on=step(h(vec2(floor(n.x/2.),n.y)),.22+.60*lit);
    float mean=smoothstep(.0014,.0034,px);
    vec3 desk=mix(vec3(.70,.86,1.),vec3(1.,.89,.68),step(.58,h(n+5.)))*on*floors*(.17+.36*h(n+11.));
    c+=mix(desk,vec3(.83,.88,.88)*.22*(.22+.60*lit),mean);
    // Two seams of light run the full height.
    c+=vec3(.82,.92,1.)*late*(.95*lamp(q.x-body*.32,.0007,px)+.45*lamp(q.x+body*.58,.0006,px));
    float belt=lamp(mod(y+.012,.068)-.034,.0010,px);
    c+=vec3(.9,.95,1.)*belt*.42*late;
    float crown=smoothstep(.352,.392,y);
    float weave=abs(fract((q.x*1.5+y)*82.)-.5)+abs(fract((q.x*1.5-y)*82.)-.5);
    c+=mix(vec3(1.,.90,.70),vec3(.62,.86,1.),.45+.35*sin(t*.23))*crown*late*(.55+.55*mix(step(weave,.55),.55,mean)+.35*bar);
    c=mix(c,haze,.17*(.5+1.5*air));
    col=mix(col,c,cover);
  }
  float blink=smoothstep(.2,.9,.5+.5*sin(t*2.2+1.7));
  col+=vec3(1.,.07,.04)*(.25+blink)*lamp(length(vec2(a-.0058,y-tall+.002)),.0012,px);
  return col;
}
// 63 Building: gold glass on a flared foot.
vec3 gold(vec3 col,vec2 p){
  vec2 q=p-vec2(-.692,0.);
  float a=abs(q.x),y=q.y,tall=.197;
  col+=vec3(1.,.62,.22)*.045*exp(-length(vec2(q.x,y-.12))*13.);
  float body=.0168+.0085*exp(-max(y,0.)*26.);
  float cover=edge(min(body-a,tall-y),px);
  if(cover<=0.)return col;
  float u=q.x/body;
  float sheen=.45+.75*smoothstep(-.9,.55,u)*(1.-.62*smoothstep(.55,1.,u));
  vec3 c=vec3(.33,.175,.050)*sheen*(.42+.62*sat(y/tall));
  vec2 n=vec2(floor((u+1.)*5.),floor(y/.0044));
  vec2 v=vec2(fract((u+1.)*5.),fract(y/.0044));
  float on=step(h(n+40.),.30+.50*lit);
  vec3 desk=vec3(1.,.74,.36)*on*(.22+.50*h(n+3.))*smoothstep(.10,.30,v.y)*smoothstep(.05,.28,1.-v.y)*smoothstep(0.,.14,v.x);
  c+=mix(desk,vec3(1.,.74,.36)*.36*(.30+.50*lit),smoothstep(.0014,.0034,px));
  c*=1.-.55*lamp(u-.18,.035,px/body);
  c+=vec3(1.,.90,.68)*1.0*edge(.0032-abs(tall-y-.0068),px)*edge(.52-abs(u),px/body)*step(.34,fract(u*3.6+.1));
  c=mix(c,haze,.15*(.5+1.5*air));
  col=mix(col,c,cover);
  float blink=smoothstep(.2,.9,.5+.5*sin(t*2.2+3.));
  col+=vec3(1.,.07,.04)*(.2+blink)*lamp(length(vec2(a-.013,y-tall-.0015)),.0012,px);
  return col;
}
// Red neon crosses. There is always another church.
vec3 crosses(vec3 col,vec2 p){
  for(int j=0;j<7;j++){
    float i=float(j);
    vec2 at=vec2(-.60+.205*i+.09*(H(i+4.)-.5),.030+.030*H(i+12.));
    at.y+=.030*g((at.x-NAMSAN)/.12);
    vec2 q=p-at;
    float r=length(q);
    if(r>.03)continue;
    float s=.0058+.0014*H(i);
    float up=max(abs(q.x)-.0004,abs(q.y)-s);
    float across=max(abs(q.y-s*.32)-.0004,abs(q.x)-s*.62);
    float d=max(0.,min(up,across));
    col+=vec3(1.,.10,.07)*(1.05*g(d/max(px*.85,.0007))+.17*exp(-r*230.));
  }
  return col;
}
vec3 bank(vec3 col,vec2 p){
  // The embankment, an elevated expressway on it, and its lamps.
  float top=.0052;
  float cover=edge(top-p.y,px);
  if(cover<=0.)return col;
  vec3 c=vec3(.012,.013,.021)+middle*.10;
  float deck=p.y-.0022;
  c+=vec3(1.,.60,.28)*.30*g(deck/.0030);
  for(int j=0;j<2;j++){
    float i=float(j),dir=i*2.-1.;
    float u=p.x*(39.+9.*i)+dir*t*(.62+.10*i);
    float id=mod(floor(u),811.);
    float f=(fract(u)-.5-.5*(H(id+i*50.)-.5))/(39.+9.*i);
    float car=step(H(id+9.+i*91.),.10+.90*flow);
    vec3 beam=j==0?vec3(1.,.95,.84):vec3(1.,.13,.06);
    float y=deck-.0011+.0024*i;
    c+=beam*car*(1.8*lamp(length(vec2(f*.62,y)),.0012,px)+.42*lamp(y,.0008,px)*g((f-dir*.004)/.0065));
  }
  float pole=(fract(p.x*41.)-.5)/41.;
  c+=vec3(1.,.72,.42)*1.05*lamp(length(vec2(pole,p.y+.0088)),.0013,px);
  c+=vec3(1.,.62,.32)*.20*g((p.y+.0098)/.0036)*(.55+.45*g(pole/.009));
  // Night boats and the lights of the river park at the waterline.
  float booth=h(vec2(floor(p.x*150.),3.));
  c+=mix(vec3(1.,.80,.55),hue(h(vec2(floor(p.x*150.),9.))),.45)*step(.80,booth)*.62*lamp(length(vec2((fract(p.x*150.)-.5)/150.,p.y+.0142)),.0011,px);
  return mix(col,c,cover);
}
vec3 land(vec3 col,vec2 p){
  // Bukhansan, a long way behind.
  float x=p.x+.18;
  float ridge=.128*exp(-sq((x-.30)/.105))+.110*exp(-sq((x-.44)/.075))+.092*exp(-sq((x-.13)/.14))
             +.060*exp(-sq((x+.35)/.26))+.066*exp(-sq((x-.80)/.20))
             +.030*(1.-abs(2.*noiseAt(vec2(p.x*17.,4.))-1.))+.013*(1.-abs(2.*noiseAt(vec2(p.x*49.,7.))-1.))-.012;
  vec3 rock=mix(middle*.56,glow*.62+haze*.2,.34+.45*exp(-max(p.y,0.)*24.));
  col=mix(col,mix(rock,haze,.45*air),edge(ridge-p.y,px*1.6)*.92);
  col=blocks(col,p,4.);
  col=lotte(col,p);
  col=namsan(tower(col,p),p);
  col=blocks(col,p,3.);
  col=gold(col,p);
  col=blocks(col,p,2.);
  col=blocks(col,p,1.);
  col=crosses(col,p);
  col=blocks(col,p,0.);
  // The light of the streets hangs in whatever is in the air.
  float mist=exp(-max(p.y,0.)*(23.-13.*air))*(.10+.50*air);
  col=mix(col,haze*1.12,mist);
  return bank(col,p);
}

// ── The bridge ──────────────────────────────────────────────────────────
// One straight line in space, X = A + B*Z, seen from a unit above water.
const float A=3.05;
const float B=-.2075;
const float DECK=-.455;
const float WIDE=.80;

vec3 spectrum(float u){
  vec3 c=hue(u*.074-t*.045);
  return mix(vec3(1.),c,.86);
}
float dance(float u){
  return .70+.30*sin(u*.92-t*1.35)*sin(u*.31+t*.52);
}
vec3 bridge(vec3 col,vec2 p,float power){
  float c=p.x-B;
  if(c<=.02||p.y>SHORE+.012)return col;
  float z=A/c;
  float Y=p.y*z;
  float fw=px*z;
  float end=smoothstep(58.,50.,z);
  // Below the deck: shadow, piers, and Jamsu bridge at the waterline.
  if(Y<DECK-.03&&Y>-1.){
    float s=mod(z,2.3)-1.15;
    col=mix(col,col*.34+vec3(.004,.005,.010),end*.85);
    float pier=edge(.115-abs(s),px*z*z/A);
    vec3 stone=(vec3(.040,.038,.046)+spectrum(z)*power*.10*smoothstep(-.80,-.46,Y)+vec3(1.,.70,.42)*.09*g((Y+.80)/.10))*(.45+.75*sqrt(max(0.,1.-sq(s/.125))));
    col=mix(col,stone,pier*end);
    float slab=edge(.030-abs(Y+.890),fw);
    col=mix(col,vec3(.030,.030,.040),slab*end);
    float dot1=mod(z,.42)-.21;
    float wide=px*z*z/A;
    col+=vec3(1.,.70,.38)*end*(.75*lamp(Y+.838,.013,fw)*lamp(dot1,.030,wide)*1.8+.075*g((Y+.86)/.04));
  }
  // The roadway, seen from a little above.
  if(p.y<-.001){
    float Zd=DECK/p.y;
    float w=c*Zd-A;
    float grain=px*Zd*Zd/(-DECK);
    float cross=grain*c;
    float on=edge(w,cross)*edge(WIDE-w,cross)*smoothstep(60.,48.,Zd);
    if(on>0.){
      float s=mod(Zd,1.7)-.85;
      vec3 road=vec3(.030,.032,.044)+vec3(1.,.78,.54)*.115*(.20+.80*g(s/.42));
      road+=vec3(.5)*.10*lamp(w-WIDE*.5,.010,cross);
      for(int j=0;j<6;j++){
        float i=float(j);
        bool near=j<3;
        float lane=WIDE*(.095+.155*i+(near?0.:.035));
        // Korea drives on the right: headlamps come down the near side.
        float move=t*(near?1.:-1.)*(1.55+.21*mod(i,3.));
        float gap=1.02+.13*i;
        float a=(Zd+move)/gap+.37*i;
        float id=mod(floor(a),613.)+i*71.;
        float f=(fract(a)-.5-.34*(H(id)-.5))*gap;
        float car=step(H(id+20.),.08+.88*flow);
        float across=lamp(abs(w-lane)-.021,.011,cross)+.25*g((w-lane)/.055);
        // Lamps first, then the light they leave, as in a half-second exposure.
        float trail=near?smoothstep(-.02,.03,f)*exp(-max(f,0.)*2.5):smoothstep(.02,-.03,f)*exp(min(f,0.)*2.1);
        float dotted=lamp(f,.045,grain);
        vec3 beam=near?vec3(1.,.94,.82):vec3(1.,.10,.045);
        float smear=.12*flow*smoothstep(12.,34.,Zd);
        road+=beam*(car*across*(3.4*dotted+1.25*trail)+smear*g((w-lane)/.05));
      }
      col=mix(col,mix(road,haze,.55*smoothstep(8.,60.,Zd)*(.4+air)),on);
    }
  }
  // The rail and the lamps of the far edge, over the traffic.
  float zf=(A+WIDE)/c,Yf=p.y*zf,ff=px*zf;
  if(zf<52.&&Yf>DECK-.02&&Yf<DECK+.36){
    col+=vec3(.55,.72,1.)*.26*lamp(Yf-DECK-.030,.006,ff);
    float pf=mod(zf,1.7)-.85,wf=px*zf*zf/A;
    col=mix(col,vec3(.05,.05,.06),.7*edge(DECK+.27-Yf,ff)*edge(Yf-DECK,ff)*min(1.,.008/max(wf,.008))*g(pf/max(wf,.008)));
    float rf=length(vec2(pf*min(1.,3.2/zf),Yf-DECK-.275));
    col+=vec3(1.,.83,.60)*(1.15*lamp(rf,.011,ff)+.10*g(rf/.075));
  }
  // Fascia, rail and lamp posts on the near edge.
  float slab=edge(min(Y-(DECK-.036),DECK+.012-Y),fw);
  col=mix(col,vec3(.055,.055,.070)+vec3(.85,.90,1.)*.05,slab*end);
  vec3 trim=mix(vec3(.55,.76,1.),spectrum(z),sat(power*1.4));
  col+=trim*end*(.95+.5*beat)*lamp(Y-DECK+.012,.0075,fw);
  float post=mod(z,1.7)-.85;
  float wide=px*z*z/A;
  if(Y>DECK&&Y<DECK+.34){
    col=mix(col,vec3(.05,.05,.06),.8*edge(DECK+.27-Y,fw)*min(1.,.008/max(wide,.008))*g(post/max(wide,.008))*end);
  }
  float r=length(vec2(post*min(1.,3.2/z),Y-DECK-.275));
  col+=vec3(1.,.83,.60)*end*(1.55*lamp(r,.013,fw)+.17*g(r/.085));
  return col;
}
// Water thrown out from the deck and falling to the river. Each sheet is a
// parabola drawn along the bridge, so a ray meets it at two exact depths.
vec3 fountain(vec2 p,float power){
  vec3 sum=vec3(0.);
  float c=p.x-B;
  if(power<.01||c<=.03||p.y>SHORE)return sum;
  float reach=.22+.50*power;
  float lift=.52*power;
  float bend=(DECK+1.+lift*reach)/sq(reach);
  float qa=bend*c*c;
  float qb=-2.*bend*A*c+lift*c+p.y;
  float qc=bend*A*A-lift*A-DECK;
  float root=qb*qb-4.*qa*qc;
  if(root<0.)return sum;
  // The crest of the arc is a silhouette. Fade it over a pixel.
  float rim=smoothstep(0.,5.*abs(qb)*px,root);
  root=sqrt(root);
  for(int j=0;j<2;j++){
    float z=(-qb+(float(j)*2.-1.)*root)/(2.*qa);
    float s=A-c*z;
    if(z<=0.||z>46.||s<0.||s>reach)continue;
    float v=s/reach;
    float fine=px*z*z/A;
    float turn=abs(-2.*bend*s*c+lift*c+p.y);
    // A sheet seen along its surface holds more water.
    float dense=clamp(.34/(turn+.12),.50,1.6);
    float nozzle=z*8.6;
    float strong=.45+.75*H(mod(floor(nozzle+.5),719.));
    float jets=g((fract(nozzle+.5)-.5)/(.15+.20*v))*strong;
    jets=mix(jets,.52,smoothstep(.022,.085,fine));
    float drop=.55*noiseAt(vec2(z*17.,v*5.-t*2.7))+.45*noiseAt(vec2(z*47.,v*13.-t*6.1));
    float torn=mix(drop,.5,smoothstep(.04,.16,fine));
    float body=(.26+.40*v+.95*jets)*(.34+1.25*torn);
    float end=smoothstep(1.,.86,v/(dance(z)*.35+.78))*smoothstep(0.,.07,v)*smoothstep(1.,.90,v);
    float mist=.34+.70*exp(-v*2.1)+.42*smoothstep(.80,1.,v);
    vec3 tint=mix(spectrum(z),vec3(1.),.12+.62*exp(-v*11.)+.16*jets*torn);
    sum+=(tint+.10*tint.b)*body*mist*end*dense*smoothstep(46.,30.,z)*(.62+.40*beat*(.4+.6*noiseAt(vec2(z*.9,t*2.))));
  }
  return sum*rim*smoothstep(0.,.18,power);
}

// ── The floating islands ────────────────────────────────────────────────
vec3 islands(vec3 col,vec2 p,float mirror){
  float base=-.0705;
  if(p.x<-.79||p.x>-.36)return col;
  for(int j=0;j<3;j++){
    float i=float(j);
    vec2 at=vec2(-.700+.125*i-.012*i*i,base-.0055*i);
    vec2 size=vec2(.050-.006*i,.0385-.0065*i);
    vec2 q=p-at;
    if(mirror>.5)q.y=-q.y+(noiseAt(vec2(p.x*85.,p.y*420.-t*2.))-.5)*.020;
    vec2 u=q/size;
    // A leaning shell: a half ellipse sheared toward the bridge.
    u.x-=.33*u.y*(i==1.?-1.:1.);
    float d=(1.-length(u*vec2(1.,.93)))*size.y;
    float cover=edge(min(d,q.y),px*(1.+2.*mirror));
    vec3 tint=mix(hue(.58+.13*i+t*.017+.05*sin(t*.4+i)),vec3(1.),.24);
    float ground=g(q.y/.0022)*edge(size.x*1.18-abs(q.x),px*3.);
    if(cover>0.){
      float rib=min(abs(fract(u.x*4.3+u.y*1.7)-.5),abs(fract(u.x*4.3-u.y*2.1)-.5));
      float inner=.36+.64*sat(1.-length(u));
      vec3 c=tint*(1.-.55*smoothstep(.72,.95,hour))*(.30+.52*inner+.28*beat)*(.62+.75*smoothstep(.0,.55,u.y));
      c*=.70+.50*smoothstep(.02,.12,rib);
      float level=abs(fract(q.y/.0085)-.5);
      c+=vec3(1.,.84,.60)*.52*step(.36,level)*step(u.y,.62)*(.4+.6*h(vec2(floor(q.x*330.),floor(q.y/.0085))));
      c+=vec3(1.)*.42*lamp(d,.0009,px);
      col=mix(col,c,cover*mix(.93,.40,mirror));
    }
    col+=vec3(1.,.82,.58)*.85*ground*(1.-.7*mirror)*(.5+.5*step(.4,fract(q.x*190.)));
    col+=tint*.055*exp(-length(q/vec2(1.5,1.))*34.);
  }
  return col;
}
// A river cruiser going back and forth below the bridge.
vec3 cruiser(vec3 col,vec2 p,float mirror){
  vec2 q=p-vec2(-.34+.36*sin(t*.021+.4),-.139);
  if(abs(q.x)>.085||abs(q.y)>.050)return col;
  if(mirror>.5){
    q.y=-q.y*.85;
    q.x+=(noiseAt(vec2(p.x*60.,p.y*330.-t*2.2))-.5)*.013;
    if(q.y<0.)return col;
  }else if(q.y<-.004)return col;
  float a=abs(q.x),y=q.y,soft=px*(1.+3.*mirror),keep=mix(1.,.42,mirror);
  float hull=edge(min(min(.0500+.80*y-a,.0085-y),y+.001),soft);
  float decks=edge(min(max(min(.0430-a,.0168-y),min(.0300-a,.0236-y)),y-.0080),soft);
  float bridgeHouse=edge(min(min(.0085-abs(q.x+.012),.0290-y),y-.0230),soft);
  col=mix(col,vec3(.050,.055,.075),hull*keep);
  vec3 c=vec3(.055,.050,.055);
  float row=min(abs(y-.0126)-.0021,abs(y-.0202)-.0019);
  float slot=abs(fract(q.x*190.)-.5);
  float pane=edge(-row,soft)*mix(smoothstep(.44,.34,slot),.62,smoothstep(.12,.40,soft*190.));
  c+=vec3(1.,.78,.47)*pane*(.75+.25*h(vec2(floor(q.x*190.),3.)));
  col=mix(col,c,max(decks,bridgeHouse)*keep);
  // Strings of bulbs from the bow to the mast to the stern.
  float mast=.0405-.62*a+2.8*a*a;
  float bulbs=(fract(q.x*205.)-.5)/205.;
  if(a<.047)col+=mix(vec3(1.,.84,.58),hue(q.x*7.+t*.05),.35)*keep*.85*lamp(length(vec2(bulbs,y-mast)),.0009,soft);
  col+=vec3(.55,.80,1.)*keep*.55*lamp(y-.0072,.0006,soft)*edge(.0500-a,soft);
  return col+vec3(1.,.74,.45)*.055*keep*exp(-length(q*vec2(.6,1.)-vec2(0.,.014))*52.);
}

// ── The river ───────────────────────────────────────────────────────────
vec3 river(vec2 p,float power,float shells){
  float d=SHORE-p.y;
  float z=1./max(.0005,-p.y);
  // Wave coordinates that keep a wavelet a few pixels tall at any distance.
  vec2 w=vec2(p.x/(.0150+.175*d),74.*sqrt(d+.0045));
  float swell=noiseAt(w*vec2(.15,.10)+vec2(t*.05,-t*.16));
  float calm=smoothstep(0.,.045,d);
  vec3 col=vec3(0.);
  float keep=px;
  px*=5.5;
  for(int j=0;j<4;j++){
    float i=float(j);
    vec2 u=w*vec2(.60+.21*i,.60+.15*i)+i*17.;
    float n=noiseAt(u+vec2(t*(.18+.10*i),-t*(.62+.21*i)));
    float m=noiseAt(u*vec2(2.1,1.7)+vec2(-t*.35,-t*.95));
    float tilt=(.46*n+.54*m-.5)*2.;
    // Rough water gathers light from a tall slice of the city.
    float up=d*(.09+.35*i+(.15+.20*i)*tilt*calm);
    vec2 q=vec2(p.x+(.0022+.026*d)*tilt+.016*(swell-.5)*calm,SHORE+max(.0006,up));
    vec3 c=land(plainSky(q.y)*.80,q);
    if(shells>.01)c+=1.3*fireworks(q,shells,px*.8);
    // Crests catch it, troughs do not.
    float crest=smoothstep(.18,.86,.42*n+.58*m);
    col+=c*(.36-.03*i)*mix(.62+.70*crest,.40+1.05*crest,calm);
  }
  px=keep;
  float near=smoothstep(.02,.40,d);
  col*=mix(vec3(.92,.94,1.),vec3(.40,.46,.60),near);
  col+=mix(middle*.13,zenith*.40+middle*.05,near)*(.60+.75*swell);
  // Moonlight on the water.
  float ripple=.6*noiseAt(w*vec2(.8,1.)+vec2(0.,-t*.9))+.4*noiseAt(w*vec2(1.9,2.3)+vec2(t*.3,-t*1.5));
  col+=vec3(1.,.86,.66)*.20*g((p.x-.185+.03*(swell-.5))/(.012+.10*d))*smoothstep(.58,.86,ripple)*(1.-.6*air)*calm;
  // The fountain colours the river along its foot.
  float c=p.x-B;
  float s=A-c*z;
  if(power>.01&&c>0.&&s>0.){
    float foot=.22+.50*power;
    float away=max(0.,s-foot*.8);
    vec3 tint=spectrum(z);
    float broken=.30+1.25*smoothstep(.35,.85,noiseAt(w*vec2(.6,.8)+vec2(0.,-t*1.3)));
    col+=tint*power*smoothstep(46.,24.,z)*(.42*exp(-away*1.35)*broken+.62*g((s-foot)/.12)*(.5+.5*ripple));
  }
  return col;
}

void mainImage(out vec4 fragColor,in vec2 fragCoord){
  t=uTime;
  vec4 k=clamp(uKnobNorm,0.,1.);
  hour=k.x; air=k.y; flow=k.z;
  beat=uBtnHeld.x*uBtnHeld.w;
  bar=uBtnHeld.y*uBtnHeld.w;
  cue=sq(sin(3.14159265*sat(uBtnHeld.z)))*uBtnHeld.w;
  fest=k.w;
  float jets=max(smoothstep(.04,.70,fest),cue);
  float shells=max(smoothstep(.72,1.,fest),smoothstep(.12,.55,cue));
  zenith=stage(vec3(.040,.075,.205),vec3(.010,.017,.055),vec3(.0035,.0065,.021),hour);
  middle=stage(vec3(.330,.175,.330),vec3(.060,.066,.160),vec3(.019,.026,.066),hour);
  glow=stage(vec3(1.02,.420,.205),vec3(.325,.200,.215),vec3(.090,.076,.112),hour);
  haze=mix(glow*.62+middle*.24,glow*.52+stage(vec3(.40,.27,.15),vec3(.255,.190,.120),vec3(.120,.092,.066),hour),air);
  zenith=mix(zenith,haze*.30,.55*air);
  middle=mix(middle,haze*.62,.55*air);
  glow=mix(glow,haze*1.05,.55*air);
  lit=stage(vec3(.46),vec3(.64),vec3(.13),hour).x;
  float dust=air*3.;
  signal=mix(vec3(.10,.40,1.),vec3(.08,.92,.36),smoothstep(.55,.95,dust));
  signal=mix(signal,vec3(1.,.70,.07),smoothstep(1.35,1.75,dust));
  signal=mix(signal,vec3(1.,.10,.06),smoothstep(2.15,2.6,dust));
  px=1./uResolution.y;
  vec2 p=(fragCoord-.5*uResolution)*px;
  p.y+=.112;
  p*=.985-.012*sin(t*.037);
  p.x+=.006*sin(t*.043);
  vec3 col;
  if(p.y>SHORE){
    col=sky(p);
    if(shells>.01)col+=fireworks(p,shells,px);
    col=land(col,p);
  }else{
    col=river(p,jets,shells);
    col=cruiser(islands(col,p,1.),p,1.);
  }
  if(p.y<.0)col=cruiser(islands(col,p,0.),p,0.);
  col=bridge(col,p,jets);
  col+=fountain(p,jets)*1.02;
  vec2 uv=fragCoord/uResolution-.5;
  col*=1.-.62*dot(uv,uv);
  col=1.-exp(-1.55*max(col,vec3(0.)));
  col=pow(col,vec3(.94));
  col+=(h(fragCoord+fract(t)*61.)-.5)*.014;
  fragColor=vec4(col,1.);
}
