// @title Neon Shift
// @knobs Speed=0..1, Spectrum=0..1, Traffic=0..1, Boost=0..1
// @matrix 256x144
// Patternflow · 2026 · CC BY-SA 4.0
// From the front of the last maglev on the night line.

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
float flash(){return sq(sin(3.14159265*sat(uBtnHeld.z)))*uBtnHeld.w;}
// Store exact byte digits even in the half-float feedback buffer.
vec4 encode(float x){
  float n=floor(fract(x)*16777216.+.5);
  return vec4(mod(floor(n/65536.),256.),mod(floor(n/256.),256.),mod(n,256.),255.)/255.;
}
float read(int i){
  return dot(floor(texelFetch(uState,ivec2(i,0),0).rgb*255.+.5),vec3(65536.,256.,1.))/16777216.;
}
void mainState(out vec4 next, in vec2 p){
  next=vec4(0.);
  if(p.y>1.||p.x>2.)return;
  float stamp=uTime*.5;
  if(p.x>1.){next=encode(stamp); return;}
  float dt=clamp(fract(stamp-read(1)+.25)*2.-.5,0.,.085);
  float speed=(2.2+15.*uKnobNorm.x)*(1.+2.*sq(uKnobNorm.w)+1.3*flash());
  float s=uFrame==0 ? 18.+uTime*14.25 : 15360.*read(0)+dt*speed;
  next=encode(s/15360.);
}

vec3 pink,blue,amber,fog;
float zcam,t,px,boost,rush,beat,bar,flow;
float line(float d,float a,float fw){
  return 1.-smoothstep(a-fw,a+fw,abs(d));
}
float box(vec2 d,vec2 b){d=abs(d)-b;return max(d.x,d.y);}
float neon(float x,float r,float fw){
  float w=max(fw,r);
  return (r/w)*g(x/w)+.26*g(x/(w*3.))+.066*g(x/(8.*w));
}
vec3 ink(float seed){
  return seed<.46 ? blue : seed<.88 ? pink : amber;
}
vec3 atmosphere(vec2 p){
  vec2 point=vec2(.008*sin(.077*t),.253+.011*sin(.052*t));
  float radius=.126+.046*rush;
  vec2 c=p-point;
  float dist=length(c);
  float y=max(0.,p.y);
  vec3 sky=mix(fog*1.12,vec3(.011,.009,.062),smoothstep(.02,.62,y));
  vec2 uv=p*vec2(4.,16.)+vec2(t*.023,0.);
  float f=noiseAt(uv)*.5+noiseAt(uv*2.3)*.32+noiseAt(uv*5.2)*.18;
  vec3 sun=mix(pink,amber,.52);
  sky+=sun*(.21*g(dist/.225)+.1*g((dist-radius)/.03));
  float rock=.22*noiseAt(c*58.)+.28*noiseAt(c*24.)+.5*noiseAt(c*12.);
  vec3 orb=mix(pink*1.05,vec3(1.68,1.17,.84),smoothstep(-1.,.85,c.y/radius));
  orb*=.94+.18*rock-.15*noiseAt(c*141.);
  sky=mix(sky,orb,1.-smoothstep(radius-px,radius+px,dist));
  sky+=vec3(1.,.87,.65)*.29*neon(dist-radius,.001,px);
  sky=mix(sky,fog*.35+blue*.13,.84*smoothstep(.48,.77,f)*(.52+.48*g((p.y-.18)/.06)));
  sky+=sun*.15*noiseAt(uv*vec2(.31,2.3))*g((p.y-.144)/.056);
  // Distant silhouettes, aerials, warm and cool occupied floors.
  for(int j=0;j<3;j++){
    float i=float(j),u=p.x*(43.-10.*i)+.05*sin(.12*t+i)+18.*i;
    float id=floor(u),x=fract(u)-.5;
    float y0=(.074+.188*H(id+7.*i))* (1.-.26*i);
    float height=y0-.012*step(.33,abs(x))-.011*step(.44,abs(x));
    float roof=p.y-height;
    float ant=p.y-y0;
    vec3 tower=mix(fog*.68,vec3(.062,.047,.162),.25+.30*i);
    vec2 win=vec2(u*7.,p.y*167.);
    float lamps=step(.81,h(floor(win)))*g((fract(win.y)-.5)*4.)*g((fract(win.x)-.5)*4.);
    tower+=ink(h(vec2(id,21.)))*lamps*.5;
    tower+=fog*.37*g(p.y/.069);
    sky=mix(sky,tower,1.-smoothstep(-px,px,roof));
    sky=mix(sky,tower,line(x,.018,.018)*step(0.,ant)*step(ant,.048));
    sky+=pink*g((ant-.048)/.0016)*g(x/.058)*(.36+.24*sin(37.*id+t*2.));
  }
  return sky;
}

// Tube paths in sign-local coordinates. The pylons read NEON or SHIFT.
float stroke(vec2 p,vec2 a,vec2 b){
  vec2 v=b-a;
  return length(p-a-v*sat(dot(p-a,v)/dot(v,v)));
}
float glyph(vec2 p,int n) {
  vec2 z=vec2(0.);
  float a,b,c,d;
  if(n==0){ // ネ
    a=stroke(p,vec2(-.075,.35),vec2(.049,.264));
    b=stroke(p,vec2(-.26,.163),vec2(.22,.163));
    c=stroke(p,vec2(.22,.163),vec2(.015,-.049));
    d=stroke(p,vec2(.015,-.049),vec2(-.313,-.18));
    return min(min(min(a,b),min(c,d)),min(stroke(p,z,vec2(0.,-.338)),stroke(p,vec2(.109,-.059),vec2(.303,-.18))))-.029;
  }
  if(n==1){ // オ
    a=stroke(p,vec2(-.296,.15),vec2(.31,.15));
    b=stroke(p,vec2(.129,.336),vec2(.129,-.312));
    c=stroke(p,vec2(.129,-.312),vec2(.014,-.299));
    d=stroke(p,vec2(.088,.111),vec2(-.268,-.19));
    return min(min(a,b),min(c,d))-.03;
  }
  if(n==2||n==3){ // ン ・ シ
    a=stroke(p,vec2(-.269,.25),vec2(-.101,.15));
    b=stroke(p,vec2(-.234,-.268),vec2(.098,-.111));
    c=stroke(p,vec2(.098,-.111),vec2(.29,.192));
    d=n==3?stroke(p,vec2(-.311,.067),vec2(-.148,-.029)):1.;
    return min(min(a,b),min(c,d))-.033;
  }
  if(n==4){ // フ
    a=stroke(p,vec2(-.275,.212),vec2(.264,.212));
    b=stroke(p,vec2(.264,.212),vec2(.156,-.092));
    c=stroke(p,vec2(.156,-.092),vec2(-.116,-.279));
    return min(a,min(b,c))-.033;
  }
  if(n==5){ // ト
    a=stroke(p,vec2(-.11,.328),vec2(-.11,-.327));
    b=stroke(p,vec2(-.11,.083),vec2(.207,-.064));
    return min(a,b)-.034;
  }
  if(n==6){ // The angular transit logo
    vec2 v=vec2(p.x-.36*p.y,p.y);
    a=box(v,vec2(.287,.183));
    b=box(vec2(abs(v.x)-.119, v.y+.095),vec2(.039,.23));
    return max(a,-b);
  }
  // A nod to Saturn on the night line.
  vec2 q=mat2(.89,-.456,.456,.89)*p;
  return min(abs(length(p)-.205)-.021,abs(length(q*vec2(.76,2.53))-.276)-.018);
}
vec3 building(vec2 uv, float width, float height, float seed, float fw, bool face, float side){
  float x=uv.x,y=uv.y;
  float top=height-y;
  float edge=min(width-x,x);
  vec3 sig=ink(H(seed+16.));
  vec3 lights=ink(H(seed+8.));
  float theme=H(seed+54.);
  vec2 pane=uv/vec2(.57+.64*theme,1.02+.45*theme);
  vec2 tile=floor(pane);
  vec2 f=fract(pane);
  float detail=1.-smoothstep(.17,.78,fw);
  float mullion=line(f.x-.5,.405,.025+fw*.45);
  float slat=line(f.y-.53,.264,.033+fw*.52);
  float room=h(tile+seed);
  float zone=h(vec2(floor(tile.x/4.),tile.y+seed));
  float floors=smoothstep(.54-.16*flow,.93-.11*flow,zone)*(.13+.77*room);
  float blinds=fract(y*6.8);
  float laths=smoothstep(.66,.81,blinds)*(1.-smoothstep(.02,.08,fw));
  float structural=step(.85,H(floor(pane.y*.19)+seed));
  vec3 color=vec3(.009,.012,.037)*(.86+.48*(face?1.:0.));
  color+=vec3(.03,.078,.12)*(.56+.33*room+.64*zone)*mullion*slat;
  color+=mix(lights,vec3(.64,.84,1.),.53)*floors*mullion*slat*(.25+.38*room)*(1.-structural);
  color+=lights*.11*line(f.y-.68,.024,fw*.75)*step(.64,zone)*detail;
  color*=1.-.58*structural-.32*laths*slat;
  // Narrow brass mullions and cooling banks set into service floors.
  float casing=mod(x+4.72,2.18)-1.09;
  float vent=box(vec2(casing,f.y-.51),vec2(.85,.25));
  if(structural>.5&&vent<0.){
    color*=.52;
    color+=vec3(.067,.071,.116)*line(fract(f.y*9.)-.5,.162,.123);
    color+=amber*.69*neon(casing+.704,.034,fw)*line(f.y-.411,.029,fw);
  }
  float rib=mod(y+20.,5.6)-2.8;
  color*=1.-.71*line(rib,.123,fw);
  color+=vec3(.086,.158,.202)*line(rib+.16,.036,fw)*detail;
  color+=sig*(.56+.27*bar)*neon(top-.22,.073,fw);
  color+=sig*.4*neon(top-.52,.025,fw);
  color*=1.-.43*line(edge,.28,fw);
  color+=sig*(.24+.51*theme)*neon(edge-.15,.038,fw)*detail;
  color+=sig*(.037+.08*theme)*g(edge/1.12);
  if(theme>.54){
    float name=mod(y+31.,9.6)-4.8;
    color+=sig*(.39+.4*room)*neon(name,.049,fw)*step(.33,edge);
  }
  if(theme<.56&&edge>.3){
    float louver=mod(x+.77,2.72)-1.36;
    color*=1.-.67*line(louver,.08,fw);
    color+=blue*.22*neon(louver-.105,.016,fw)*detail;
  }
  float trim=mod(y+55.+floor(seed*2.),11.8)-5.9;
  float duct=max(abs(trim)-.28,.12-edge);
  color=mix(color,vec3(.015,.02,.057),.87*(1.-smoothstep(-fw,fw,duct)));
  color+=sig*.46*neon(trim+.19,.022,fw)*detail;
  // Lit box signs and their spill on the surrounding glass.
  float size=min(width*(.19+.19*H(seed+11.)),2.44);
  vec2 panel=vec2((x-.69*width)/size,(y-4.1-H(seed+34.)*3.)/size);
  float dd=box(panel,vec2(.52,2.19));
  if(top>0.&&dd<1.55&&H(seed+22.)>.37){
    float blur=fw/size;
    if(face==(side<.5))panel.x=-panel.x;
    float identity=H(seed+89.);
    int index=int(clamp(1.-floor(panel.y),0.,3.));
    int letter=index+(identity<.5?0:3);
    if(index==3)letter=identity<.5?7:6;
    vec2 local=vec2(panel.x,fract(panel.y)-.5);
    float cut;
    if(identity>.71) {
      local=vec2(panel.x,panel.y*.87);
      float disc=abs(length(local)-.389)-.012;
      cut=min(disc,glyph(local,7));
      float arrows=abs(abs(panel.y)+.63*abs(panel.x)-1.19)-.066;
      cut=min(cut,max(min(arrows,abs(arrows-.2)-.041),abs(panel.x)-.32));
      cut=min(cut,box(vec2(panel.x,abs(panel.y)-1.89),vec2(.34,.052)));
    }else cut=glyph(local,letter);
    float tube=1.-smoothstep(-blur,blur,cut);
    float fill=H(seed+41.);
    vec3 card=mix(vec3(.036,.014,.08),sig*1.14,step(.71,fill));
    card=mix(card,mix(sig*2.47+vec3(.48),vec3(.089,.013,.058),step(.71,fill)),tube);
    card+=sig*.47*exp(-12.*max(cut,0.))*(1.-step(.71,fill));
    color=mix(color,card,1.-smoothstep(-blur,blur,dd));
    color+=sig*(.83*neon(dd,.022,blur)+.21*g(dd/.54));
    if(abs(panel.x)<.49&&abs(panel.y)<2.17){
      // A linked strip of individually lit diodes.
      color+=sig*.16*line(abs(panel.x)-.436,.011,blur)*smoothstep(.2,.3,fract(panel.y*6.));
    }
  }
  return color;
}
// Four rows of blocks. Intersect the receding facade and the short street
// face of each lot separately, leaving space between for deeper layers.
vec3 city(vec2 p){
  vec3 col=atmosphere(p);
  float x=max(.001,abs(p.x));
  float side=step(0.,p.x);
  for(int j=0;j<4;j++){
    float i=3.-float(j);
    float dx=9.2*exp2(i);
    float span=j==0?48.:j==1?32.:j==2?20.:12.;
    float z=dx/x;
    if(z>285.)continue;
    float row=16.*i+side*39.;
    float off=span*H(row+91.);
    float at=(z+zcam+off)/span;
    float id=floor(at);
    float phase=fract(at);
    float seed=mod(id,floor(15360./span+.5))+row;
    float left=.20+.08*H(seed+8.),right=.83;
    bool front=phase<left||phase>right;
    if(phase>right){
      id+=1.;
      seed=mod(id,floor(15360./span+.5))+row;
      left=.20+.08*H(seed+8.);
    }
    if(front)z=span*(id+left)-zcam-off;
    float width=front ? dx*.57 : span*(right-left);
    float sx=front ? x*z-dx : span*(phase-left);
    float sy=p.y*z;
    float height=(7.+28.*sq(H(seed+6.)))*(1.+.56*i);
    float edge=min(sx,width-sx);
    height+=step(.18*width,edge)*H(seed+31.)*3.;
    float smoothPx=px*z;
    float alpha=(1.-smoothstep(-smoothPx,smoothPx,sy-height))*smoothstep(-smoothPx,smoothPx,edge);
    if(alpha<=0.)continue;
    float blend=smoothstep(24.,230.,z);
    vec3 mist=mix(fog*.92,vec3(.15,.12,.326),smoothstep(.02,.48,p.y));
    vec3 base=building(vec2(sx,sy),width,height,seed,smoothPx*(front?1.:max(1.,.71/x)),front,side);
    base*=front?.77:1.;
    base+=mist*(.22+.34*blend)*g(p.y/.109);
    col=mix(col,base,alpha*(1.-blend));
  }
  return col;
}

// Maintenance spans, power equipment and segmented edge lighting.
vec3 signals(vec3 color, vec2 p){
  float x=abs(p.x);
  float side=step(0.,p.x);
  vec3 tint=mix(blue,pink,side);
  float z=4.31/max(.001,x);
  if (z<181.){
    float y=p.y*z;
    float w=px*z;
    // Three suspension cables, with a parabolic sag between posts.
    float s=fract((z+zcam)/32.);
    float curve=3.85-1.44*s*(1.-s);
    float wire=y-curve;
    color*=1.-.73*(line(wire,.028,w)+line(wire-.17,.015,w))*min(1.,.06/w);
    color+=tint*.33*neon(wire+.023,.01,w);
    float light=mod(z+zcam,8.)-4.;
    color+=amber*g(light/.29)*neon(wire-.18,.049,w);
    float detail=mod(z+zcam,2.);
    if(y < -.45){
      float left=abs(y+.68);
      color=mix(color,vec3(.025,.034,.085),line(left,.108,w)*.9);
      color+=tint*neon(left-.067,.016,w)*.54;
      color*=1.-.71*line(detail-1.,.09,.06)*line(y+.87,.49,w);
    }
  }
  for(int i=0;i<4;i++){
    float index=floor(zcam/32.)+1.+float(i);
    float pos=32.*index-zcam;
    float dim=1.-smoothstep(71.,122.,pos);
    if(dim<.002)continue;
    float sx=x*pos, y=p.y*pos;
    float dist=abs(sx-4.31);
    float w=px*pos;
    if(sx<2.55||sx>6.2||y< -1.2||y>5.)continue;
    float post=max(dist-.096,abs(y-1.4)-2.66);
    float rib=max(dist-.159,abs(y-3.67)-.41);
    float arm=max(abs(y-3.19)-.068,abs(sx-3.952)-.61);
    float joint=max(abs(y+1.)-.87,dist-.235);
    float cut=min(min(post,rib),min(arm,joint));
    color=mix(color,vec3(.009,.015,.048),dim*(1.-smoothstep(-w,w,cut)));
    color+=tint*dim*(line(y-1.75,1.22,w)*neon(sx-4.23,.026,w)*.58+
                    line(y-3.13,.032,w)*line(sx-3.59,.23,w));
    vec2 d=vec2(sx-3.56,y-3.105);
    float power=dim*(.41+.58*H(mod(index,480.)+19.*side));
    color+=mix(amber,tint,.6)*power*(.75*g(length(d)/.366)+neon(d.y,.029,w)*g(d.x/.98));
  }
  return color;
}

vec3 traffic(vec3 color,vec2 p){
  // Hover cabs on either side, with two running lights per vehicle.
  float side=step(0.,p.x);

  float x=abs(p.x);
  for(int j=0;j<5;j++){
    float i=float(j);
    float id=H(i*7.9+6.*side);
    float on=smoothstep(.04+.17*i,.27+.18*i,flow+.21*rush);
    float nearX=4.78+.53*i;
    float roadY=.12+2.22*id+1.21*i+.24*sin(1.32*t+2.*i);
    float rate=mix(7.55,-5.11,side)+i*1.56;
    float depth=mod(29.45+i*25.+side*43.-zcam-t*rate,120.);
    if(on<.001)continue;
    vec3 paint=mix(blue,pink,side);
    if(j==2||j==3)paint=amber;
    vec2 pos=vec2(x,p.y)*depth-vec2(nearX,roadY);
    float w=px*max(depth,1.);
    float dim=on*(1.-smoothstep(71.,120.,depth))*smoothstep(1.,3.85,depth);
    float hull=box(pos,vec2(.83,.19));
    float cab=box(pos-vec2(0.,.19),vec2(.58-.36*pos.y,.16));
    float mask=(1.-smoothstep(-w,w,min(hull,cab)));
    color=mix(color,vec3(.011,.018,.052),mask*dim);
    float wind=line(pos.y-.229,.061,w)*line(pos.x,.474,w);
    vec2 lens=vec2(abs(pos.x)-.57,pos.y+.033);
    float spots=neon(lens.y,.052,w)*g(lens.x/.16);
    float beam=.56*neon(pos.y+.045,.021,w)*g(pos.x/1.12);
    float glow=.18*g(length(lens)/.38)+.3*g(length(pos)/.74);
    float lamps=line(pos.y+.119,.018,w)*line(pos.x,.56,w);
    float glass=line(pos.x,.44-.36*pos.y,w)*line(pos.y-.201,.046,w);
    float trim=line(abs(pos.x)-.745,.045,w)*line(pos.y+.019,.18,w);
    color+=dim*(paint*(.25*wind+beam+glow+spots*1.84+.127*glass+.18*trim)
               +vec3(.97)*spots+paint*.87*lamps);
    // Each tail follows the projected 3D lane beyond its vehicle.
    for(int l=0;l<2;l++){
      float target=nearX+(float(l)*2.-1.)*.57;
      float z=target/max(.001,x);
      float tail=z-depth;
      float stretch=3.5+3.4*flow+21.*boost;
      float streak=neon(p.y*z-roadY+.033,.046,px*z);
      color+=paint*.81*dim*streak*smoothstep(0.,1.2,tail)*g(tail/stretch);
    }
  }
  // Distant cross-town traffic against the luminous cloud decks.
  for(int j=0;j<6;j++){
    float i=float(j);
    float y=.098+H(i+63.)*.215;
    float u=fract(.64+i*.472+(.024+.004*i)*t);
    float direction=mod(i,2.)*2.-1.;
    vec2 d=p-vec2(direction*(u-.5),y+.009*sin(t*.42+i));
    float power=(1.-smoothstep(.096,.173,abs(p.x)))*smoothstep(.024*i,.37+.07*i,flow);
    vec3 tint=mix(amber,blue,H(i+17.));
    float line1=neon(d.y,.00081,px);
    color+=power*tint*(line1*g((d.x+direction*.018)/.019)*.54+g(length(d)/.003)*1.55);
  }
  return color;
}

// A high-speed transfer during the eight-bar cue.
vec3 express(vec3 color, vec2 p){
  float r=length(p);
  float power=.37*boost+.85*rush;
  float a=atan(p.y,p.x+.000001)/6.2831853+.5;
  if(r>.045){
    float lane=105.*a;
    float n=H(floor(lane));
    float pos=fract(.29*t+zcam/104.+n);
    float dist=abs(fract(lane)-.5);
    float trail=g((r-.082-1.3*pos)/(.036+.205*boost));
    color+=ink(n)*trail*power*.47*neon(dist,.012,22.*px/r)*smoothstep(.061,.27,r);
  }
  // Low-intensity magnetic hoops run along the express path.
  if(rush>.02){
    float q=length(p*vec2(.8,1.));
    float z=3.4/max(q,.01);
    float span=mod(z+zcam,24.)-12.;
    float dim=g((q-.34)/.26)*smoothstep(.018,.16,q)*rush;
    vec3 hue=mix(blue,pink,.5+.5*cos(6.2831853*a));
    float stroke=neon(span,.145,px*z/max(q,.04));
    color+=hue*dim*stroke*(.49+.56*step(.2,fract(a*13.))+.21*bar);
  }
  return color;
}

vec3 rain(vec3 color,vec2 p){
  for(int j=0;j<3;j++){
    float i=float(j);
    vec2 q=vec2(p.x+p.y*.15+.027*sin(t*.24+i),p.y+t*(.67+i*.237));
    q*=vec2(121.-29.*i,19.-5.*i);
    vec2 id=floor(q);
    float n=h(id);
    vec2 d=fract(q)-.5;
    d.x-=.32*(H(n*117.)-.5);
    float drop=g(d.x/(.064+.023*i))*g(d.y/.186)*smoothstep(.62,.99,n);
    color+=mix(blue,vec3(.69,.79,1.),.62)*drop*(.088+.077*boost);
  }
  return color;
}

vec3 track(vec2 p){
  float y=max(.0001,-p.y);
  float z=2./y;
  float x=p.x*z;
  float w=abs(x);
  float dz=z+zcam;
  float blur=px*z;
  vec3 railColor=x<0.?blue:pink;
  vec2 uv=vec2(x,dz);
  float grain=.58*noiseAt(uv*vec2(7.,5.))+.42*h(floor(uv*vec2(46.,59.)));
  float puddle=noiseAt(uv*vec2(.94,2.5));
  float shine=noiseAt(uv*vec2(7.,.19)+.41*puddle);
  float streak=.22+.43*shine+.24*puddle+.14*grain;
  vec2 ref=vec2(p.x,-p.y*.61);
  ref.x+=(puddle-.5)*.044+(grain-.5)*.032;
  ref.y+=(shine-.5)*.26+(grain-.5)*.123;
  vec3 reflection=city(ref);
  float smear=.19+.56*shine+.27*puddle;
  vec3 col=vec3(.023,.038,.075)*streak;
  float tie=fract(dz*.87)-.5;
  float sleepers=line(tie,.105,.022+blur*z*.18)*step(w,1.72);
  col+=vec3(.047,.08,.12)*sleepers*streak;
  col*=.65+.35*step(.29,fract(w*4.5));
  float groove=abs(w-1.18);
  col*=1.-.8*line(groove,.168,blur);
  col+=vec3(.14,.17,.25)*line(groove,.095,blur)*streak;
  col+=mix(vec3(.86,.91,1.),railColor,.65)*neon(groove-.066,.018,blur)*streak;
  col+=railColor*.51*neon(groove+.03,.04,blur)*streak;
  col+=amber*.12*g(x/.45)*streak;
  col+=railColor*.9*neon(w-1.385,.026,blur)*(.4+.38*beat);
  float foot=mod(dz,1.28)-.64;
  col+=vec3(.097,.113,.159)*line(groove,.337,.042)*line(foot,.14,blur*z);
  col+=blue*line(w-.18,.042,blur)*line(foot,.308,blur*z)*.11;
  col+=railColor*.26*g((w-2.41)/.43)*streak;
  col+=railColor*neon(w-2.93,.029,blur)*(.76+.4*beat);
  col+=blue*.21*neon(w-3.24,.044,blur);
  float joint=mod(dz,6.)-3.;
  col+=amber*.17*line(w-1.67,.13,.043)*g(joint/.46);
  col+=reflection*smear*(.34+.32*step(1.42,w))*(1.-sleepers*.41);
  return mix(fog,col,smoothstep(0.,.094,y));
}
void mainImage(out vec4 fragColor,in vec2 fragCoord){
  t=uTime;
  zcam=read(0)*15360.;
  vec4 k=clamp(uKnobNorm,0.,1.);
  rush=flash();
  boost=sq(k.w)+rush*.76;
  flow=k.z;
  beat=uBtnHeld.x*uBtnHeld.w;
  bar=uBtnHeld.y*uBtnHeld.w;
  blue=mix(vec3(.03,.48,1.06),vec3(.035,1.,.94),k.y);
  pink=mix(vec3(.47,.082,1.19),vec3(1.25,.031,.107),k.y);
  fog=mix(vec3(.18,.34,.65),vec3(.594,.121,.44),k.y);
  amber=mix(vec3(.98,.53,.28),vec3(1.3,.325,.092),k.y);
  float focal=.9-.19*boost;
  px=1./(uResolution.y*focal);
  vec2 p=(fragCoord-.5*uResolution)*px;
  p+=vec2(.021*sin(.18*t),.113+.012*sin(.4*t));
  p+=p*dot(p,p)*boost*.055;
  vec3 col;
  if(p.y<0.&&abs(p.x)<-1.82*p.y)col=track(p);
  else col=city(p);
  col=signals(traffic(col,p),p);
  if(p.y<0.){
    float u=abs(p.x),z=3.64/max(u,.001);
    float y=-p.y*z;
    float st=zcam+z;
    float aa=px*z;
    vec3 lamp=p.x<0.?blue:pink;
    if(y<2.13&&y>1.14){
      col=mix(col,vec3(.019,.038,.078),.84);
      col+=lamp*g((y-1.31)/.229)*.22;
      col+=lamp*g((y-1.86)/.086)*.27;
      col*=.55+.45*step(.14,fract(st*.44));
    }
    col+=lamp*(.77+.38*beat)*neon(y-1.14,.037,aa);
    col+=lamp*.62*neon(y-1.86,.012,aa);
  }
  col+=fog*.38*g(length(p*vec2(.67,1.31))/.086);
  col+=amber*.37*g(length(p*vec2(.5,1.7))/.039);
  col+=blue*.052*g((p.y-.025)/.074);
  col+=amber*(.12+.034*beat)*g(p.y/.0035)*g(p.x/.201);
  col=rain(express(col,p),p);
  vec2 uv=fragCoord/uResolution;
  col*=1.-.69*dot(uv-.5,uv-.5);
  col*=1.+.11*boost;
  col=1.-exp(-col*1.56);
  col+=(h(fragCoord)-.5)*.018;
  fragColor=vec4(col,1.);
}

