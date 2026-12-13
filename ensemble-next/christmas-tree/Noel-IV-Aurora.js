/*!
 * Noël IV · Aurora — Patternflow / engmung
 * https://github.com/engmung/patternflow-exhibition-2026
 * Artwork and embedded shader: CC BY-SA 4.0. WebGL player: MIT.
 * Load Noel-IV-Aurora.js as a deferred script on an empty page.
 * To embed it in a layout, add a sized <div data-noel></div> first.
 * In Pattern Lab, use the .glsl source or the separate Noel-Spire-R.js pattern.
 */
(() => {
  'use strict';
  const home = [0.495, 0.15, 0.5, 0.6];
  const path = [[0.365, 0.13, 0.6, 0.59], [0.565, 0.4, 0.74, 0.72], [0.755, 0.76, 0.505, 0.945], [0.85, 1, 0.31, 0.875], [0.635, 0.855, 0.245, 0.72], [0.585, 0.5, 0.665, 0.815], [0.465, 0.15, 0.5, 0.625]];

  function mount() {
    const host = document.querySelector('[data-noel]') || document.createElement('div');
    if (!host.isConnected) {
      host.style.cssText = 'position:fixed;inset:0;background:#04090d';
      document.body.append(host);
    }
    const root = host.attachShadow({mode:'open'});
    root.innerHTML = `
      <style>
        *{box-sizing:border-box}
        [hidden]{display:none!important}
        section{position:relative;width:100%;height:100%;display:grid;grid-template-rows:minmax(0,1fr) auto;
          background:#03080d;color:#f5ead5;font:14px system-ui,sans-serif;color-scheme:dark}
        main{display:flex;align-items:center;justify-content:center;min-width:0;min-height:0;overflow:hidden}
        canvas{display:block;max-width:100%;max-height:100%}
        nav{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:18px;
          padding:14px clamp(14px,3vw,42px) max(16px,env(safe-area-inset-bottom));
          background:#0b1318;border-top:1px solid #ffffff1c}
        header{margin-right:auto;letter-spacing:.02em;font:22px Georgia,serif}
        small{display:block;letter-spacing:.17em;font:600 10px system-ui;color:#9cb1b8;margin-bottom:4px}
        fieldset{display:grid;border:0;padding:0;margin:0;min-width:0;gap:clamp(12px,2vw,32px);
          grid-template-columns:repeat(4,1fr);width:min(52vw,810px)}
        label{min-width:0;font-size:13px}
        output{float:right;font-variant-numeric:tabular-nums;color:#abbbc0}
        input{display:block;width:100%;margin:5px 0 0;accent-color:var(--tint);cursor:pointer}
        button{background:#17252d;border:1px solid #ffffff24;border-radius:22px;padding:10px 16px;
          color:inherit;cursor:pointer;white-space:nowrap;font:600 13px system-ui}
        button:hover{border-color:#f0d6a3}
        #trip{color:#241c14;background:#f5daab;min-width:127px}
        #toggle{position:absolute;right:14px;top:14px;background:#071219bb;opacity:.7}
        #toggle:hover,#toggle:focus-visible{opacity:1}
        #error{position:absolute;inset:15%;white-space:pre-wrap;overflow:auto;text-align:center}
        @media(max-width:960px){
          nav{gap:12px}fieldset{order:-1;width:100%}header{font-size:17px}
          button{padding:9px 12px}
        }
        @media(max-width:540px){fieldset{grid-template-columns:repeat(2,1fr)}header small{display:none}}
        @media(max-width:360px),(max-height:440px){header{display:none}}
      </style>
      <section aria-label="Noël IV · Aurora">
        <main><canvas aria-label="A Christmas tree over a frozen lake under the aurora"></canvas></main>
        <nav aria-label="Tree controls">
          <header><small>PATTERNFLOW</small>Noël IV · Aurora</header>
          <fieldset aria-label="Knobs"></fieldset>
          <button id="trip" title="Start or stop a 16 second journey (V)">✦ Star Voyage</button>
          <button id="reset" title="Return to the original tree">Reset</button>
        </nav>
        <button id="toggle" title="Toggle the control bar (H)">Hide controls</button>
        <div id="error" role="alert" hidden></div>
      </section>`;
    const get = selector => root.querySelector(selector);
    const canvas = get('canvas'), area = get('main'), nav = get('nav');
    const trip = get('#trip'), toggle = get('#toggle');
    let knobs = home.slice(), start = null, origin, time = 0, last = null;
    const sliders = ['Spin','Bloom','Palette','Spark'].map((name,i) => {
      const label = document.createElement('label');
      label.style.setProperty('--tint',['#74d5bb','#90baf9','#f6a68c','#f4d082'][i]);
      label.innerHTML = name + '<output></output><input type="range" min="0" max="1" step=".001">';
      const input = label.querySelector('input');
      input.setAttribute('aria-label',name);
      input.oninput = () => { stop(); knobs[i] = input.valueAsNumber; sync(); };
      get('fieldset').append(label);
      return input;
    });
    function sync() {
      sliders.forEach((input,i) => {
        input.value = knobs[i];
        input.previousElementSibling.value = Math.round(100 * knobs[i]) + '%';
      });
    }
    function stop() { start = null; trip.textContent = '✦ Star Voyage'; }
    trip.onclick = () => {
      if (start !== null) return stop();
      origin = knobs.slice(); start = time; trip.textContent = 'Stop voyage';
    };
    get('#reset').onclick = () => { stop(); knobs = home.slice(); sync(); };
    toggle.onclick = () => {
      nav.hidden = !nav.hidden;
      toggle.textContent = nav.hidden ? 'Show controls' : 'Hide controls';
    };
    const onKey = e => {
      if (e.metaKey || e.altKey || e.ctrlKey || e.repeat) return;
      if (e.key.toLowerCase() === 'v') trip.click();
      if (e.key.toLowerCase() === 'h') toggle.click();
    };
    (host.hasAttribute('data-noel') ? root : window).addEventListener('keydown',onKey);
    sync();

    // Follow the same seven waypoints as the eight-bar Ensemble cue.
    function gesture() {
      if (start === null) return [0,0,0,0];
      const beats = (time - start) * 2;
      if (beats >= 32) { knobs = origin; stop(); sync(); return [0,0,0,0]; }
      const step = beats / 4, index = Math.floor(step), t = step - index;
      const a = path[index - 1] || origin, b = path[index] || origin;
      knobs = a.map((x,i) => x + (b[i] - x) * t*t*(3-2*t));
      sync();
      return [Math.exp(-4*(beats%1)), Math.exp(-1.66*(beats%4)), beats/32, 1];
    }
    function report(error) {
      const box = get('#error');
      box.textContent = String(error.message || error);
      box.hidden = false;
    }
    let draw, raf;
    function paint(now) {
      if (!host.isConnected) return;
      if (last !== null) time += Math.min(0.09,(now-last)/1000);
      last = now;
      const w = area.clientWidth, h = Math.min(area.clientHeight, w / .94);
      if (w && h) {
        // Use native pixels up to the original 1920 × 1080 budget.
        const dpr = Math.min(window.devicePixelRatio || 1, 1920/w, 1080/h);
        const width = Math.max(192, Math.round(w*dpr)), height = Math.max(96, Math.round(h*dpr));
        if (canvas.width !== width || canvas.height !== height || canvas.style.width !== w+'px') {
          canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
          canvas.width = width; canvas.height = height;
        }
        const pulse = gesture();
        draw(time,knobs,pulse);
      }
      raf = requestAnimationFrame(paint);
    }
    function begin() {
      try {
        draw = renderer(canvas);
        last = null;
        get('#error').hidden = true;
        raf = requestAnimationFrame(paint);
      } catch (error) { report(error); }
    }
    canvas.addEventListener('webglcontextlost',e => { e.preventDefault(); cancelAnimationFrame(raf); });
    canvas.addEventListener('webglcontextrestored',begin);
    begin();
  }

  // The state pass stores boughs and motion. The image pass reads the new state.
  function renderer(canvas) {
    const gl = canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false});
    if (!gl) throw Error('This tree needs WebGL 2. Open it in a browser with graphics acceleration enabled.');
    const half = !!gl.getExtension('EXT_color_buffer_float');
    const vertex = `#version 300 es
      void main() {
        gl_Position = vec4(gl_VertexID==1 ? 3. : -1., gl_VertexID==2 ? 3. : -1., 0., 1.);
      }`;
    const header = `#version 300 es
      precision highp float;
      precision highp int;
      precision highp sampler2D;
      uniform vec2 uResolution;
      uniform float uTime;
      uniform int uFrame;
      uniform vec4 uKnobNorm, uBtnHeld;
      uniform sampler2D uState;
      out vec4 colorOut;
      #line 1
`;
    function compile(type, source) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      return shader;
    }
    function pass(entry) {
      const program = gl.createProgram();
      const fragment = header + artwork + '\nvoid main(){' + entry + '(colorOut,gl_FragCoord.xy);}';
      for (const shader of [compile(gl.VERTEX_SHADER,vertex),compile(gl.FRAGMENT_SHADER,fragment)]) {
        gl.attachShader(program,shader); gl.deleteShader(shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
      const loc = name => gl.getUniformLocation(program,name);
      const res = loc('uResolution'), clock = loc('uTime'), count = loc('uFrame');
      const controls = loc('uKnobNorm'), live = loc('uBtnHeld'), sampler = loc('uState');
      return (time,knobs,pulse) => {
        gl.useProgram(program);
        gl.uniform2f(res,w,h); gl.uniform1f(clock,time); gl.uniform1i(count,frame);
        gl.uniform4fv(controls,knobs); gl.uniform4fv(live,pulse); gl.uniform1i(sampler,0);
        gl.drawArrays(gl.TRIANGLES,0,3);
      };
    }
    const state = pass('mainState'), image = pass('mainImage');
    const fb = gl.createFramebuffer(), textures = [gl.createTexture(),gl.createTexture()];
    let w = 0, h = 0, frame = 0;
    return (time,knobs,pulse) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
      if (w !== canvas.width || h !== canvas.height) {
        w = canvas.width; h = canvas.height; frame = 0; gl.viewport(0,0,w,h);
        for (const texture of textures) {
          gl.bindTexture(gl.TEXTURE_2D,texture);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
          gl.texImage2D(gl.TEXTURE_2D,0,half ? gl.RGBA16F : gl.RGBA8,w,h,0,
                        gl.RGBA,half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE,null);
        }
      }
      const read = frame % 2, write = 1 - read;
      gl.bindTexture(gl.TEXTURE_2D,textures[read]);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,textures[write],0);
      state(time,knobs,pulse);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      gl.bindTexture(gl.TEXTURE_2D,textures[write]);
      image(time,knobs,pulse);
      frame++;
    };
  }

  // Exact visuals/main.glsl from Christmas Eve.pfensemble.
  const artwork = `// Title: NOEL IV - Aurora
// A new performance variation of NOEL III - Solstice. 1920 x 1080.
// K1 spins the garland. K2 opens the fir and draws the orbit in or out.
// K3 carries a ribbon of new colour up from the water. K4 launches a comet.
// Optional Live feedback in uBtnHeld.xy (beat, bar), gated by .w.
// All gestures remain available on a stock console without a MIDI clock.
// @matrix 256x144
// @knobs Spin=0..1, Bloom=0..1, Palette=0..1, Spark=0..1
// Patternflow Ensemble | PC Screen / Pattern Lab GLSL ES 3.00
// Bottom left texels hold motion and a table of projected boughs.
// The rest of the feedback buffer is a procedural spruce atlas.
// Nothing to load. Coordinates are expressed in units of a 1080-high stage.

const float TAU=6.28318530718;
const float PI=3.14159265359;
float sat(float x){return clamp(x,0.,1.);}
float sq(float x){return x*x;}
float norm2(vec2 p){return dot(p,p);}
float glow(vec2 p,float r){return 1./(1.+norm2(p)/(r*r));}
float h1(float p){
    vec3 q=fract(vec3(p)*vec3(.1031,.1030,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
}
vec3 h3(vec2 p){
    vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
    q+=dot(q,q.yxz+33.33);
    return fract((q.xxy+q.yzz)*q.zyx);
}
vec2 cs(float a){return vec2(cos(a),sin(a));}
vec2 normal2(vec2 v){return vec2(-v.y,v.x);}
float gcurve(float x){return exp2(-x*x);}
vec4 readAt(int x,int y){return texelFetch(uState,ivec2(x,y),0);}
vec4 knobs(){return clamp(uKnobNorm,0.,1.);}
float hermite(float t,float y0,float y1,float m0,float m1,float h){
    float t2=t*t,t3=t2*t;
    return (2.*t3-3.*t2+1.)*y0+(t3-2.*t2+t)*h*m0+(-2.*t3+3.*t2)*y1+(t3-t2)*h*m1;
}
// Piecewise C1 monotone remap: compact tree-width trim (0-15%), spacious morphing (15-100%).
float bloomCurve(float u){
    u=sat(u);
    if(u<.15)return hermite(u/.15,0.,.48,4.5,1.3176,.15);
    if(u<.35)return hermite((u-.15)/.20,.48,.64,1.3176,.6894,.20);
    if(u<.60)return hermite((u-.35)/.25,.64,.79,.6894,.573,.25);
    if(u<.80)return hermite((u-.60)/.20,.79,.90,.573,.5238,.20);
    return hermite((u-.80)/.20,.90,1.,.5238,.5,.20);
}
float bloomAt(){return bloomCurve(knobs().y);}
float burst(float y){return smoothstep(.535,.826,y);}
float flare(vec2 q,float r){
    vec2 a=abs(q)/r;
    return 1./(1.+dot(a,a)*1.6+800.*a.x*a.y);
}

// Atlas: woody spine, side shoots, and pairs of combs of tapered needles.
// Coordinates are axial distance and lateral distance in one bough.
void tuft(inout vec2 tex,vec2 p,vec2 tip,float id,float light){
    float len=length(tip);
    vec2 axis=tip/len;
    vec2 q=vec2(dot(p,axis),dot(p,normal2(axis)));
    float x=q.x, y=abs(q.y);
    if(x< -3. || x>len+19. || y>22.)return;
    float l=sat(x/len);
    float st=(1.-smoothstep(.35,1.65,y))*(1.-smoothstep(len,len+5.,x));
    tex=max(tex,vec2(st,st*light*(.36+.38*l)));
    float m=(x-y*(.64+.82*l))/2.78;
    for(int j=-1;j<=1;j++){
        float n=floor(m+.5)+float(j);
        if(n<0.||n*2.78>len)continue;
        vec3 rnd=h3(vec2(id+sign(q.y)*.171,n));
        float place=n*2.78;
        float a=place/len;
        float slope=.56+.91*a+.41*(rnd.y-.5);
        vec2 needle=normalize(vec2(slope,1.));
        vec2 here=vec2(x-place,y);
        float t=dot(here,needle);
        float lengthN=(12.+14.*rnd.x)*(1.12-.42*a);
        float d=abs(dot(here,normal2(needle)))+.66*sat(t/lengthN);
        float coverage=(1.-smoothstep(.42,1.83,d))*smoothstep(-1.,.4,t)*(1.-smoothstep(lengthN-1.,lengthN+1.,t));
        float shade=light*(.37+.63*rnd.z)*(.56+.33*sat(t/lengthN)+.25*a);
        tex=max(tex,vec2(coverage,shade*coverage));
    }
}
vec4 evergreen(vec2 uv,float id){
    vec2 p=(uv-vec2(0.,.5))*vec2(384.,192.);
    // A slightly lifting, irregular silhouette.
    p.y-=11.*sin(p.x*.014+id)+ .00071*sq(p.x-195.)-9.;
    vec2 v=vec2(0.);
    if(p.x<334.)v=vec2(1.,.19)*(1.-smoothstep(1.1,3.5,abs(p.y)));
    for(int side=0;side<2;side++){
        vec2 r=p; r.y*=side==0?1.:-1.;
        if(r.y< -23.)continue;
        float b=floor((r.x-max(0.,r.y)*1.03)/20.);
        for(int j=-3;j<=2;j++){
            float idx=b+float(j);
            if(idx<0.||idx>15.)continue;
            float seed=idx+19.*float(side)+53.*id;
            vec3 n=h3(vec2(seed,123.));
            float x=idx*20.+n.x*8.;
            float w=(.75+.25*n.y)*(1.-.63*sq(x/308.));
            vec2 tip=vec2(65.+12.*n.x,44.+17.*n.y)*w;
            tuft(v,r-vec2(x,0.),tip,seed,.65+.28*n.z+.2*x/304.);
        }
    }
    tuft(v,p-vec2(278.,0.),vec2(76.,0.),id+195.,1.);
    float mask=smoothstep(0.,32.,p.x)*(1.-smoothstep(.435,.5,abs(uv.y-.5)));
    // Filament micro-lamps and their aureoles have separate channels.
    vec2 g=p/vec2(45.,40.);
    vec3 n=h3(floor(g)+id*91.);
    vec2 d=(fract(g)-.22-.56*n.xy)*vec2(45.,40.);
    float lum=smoothstep(.38,.77,n.z)*smoothstep(0.,80.,p.x)*
        (1.-smoothstep(27.,61.,abs(p.y)+.00042*sq(p.x-110.)));
    float border=smoothstep(0.,.082,min(uv.x,1.-uv.x))*smoothstep(.0,.19,min(uv.y,1.-uv.y));
    lum*=border*(1.-smoothstep(5.,10.,length(d)));
    // The snow caps follow the tops of the individual shoots.
    float cap=0.;
    for(int j=0;j<5;j++){
        float t=float(j);
        float xx=58.+63.*t+15.*sin(t+id*4.);
        float y0=54.-.00046*sq(xx-45.);
        vec2 a=(p-vec2(xx,y0))/vec2(23.-1.5*t,6.+2.*sin(id+t));
        float da=length(a)+.118*sin(p.x*.43+id)+.064*sin(p.y*.84);
        cap=max(cap,(1.-smoothstep(.8,1.1,da))*smoothstep(.21,.64,v.r));
    }
    return mask*vec4(v,lum*sq(glow(d,1.85)),cap);
}
ivec2 tileSize(){
    return max(ivec2(1),min(ivec2(480,240),ivec2(int(uResolution.x)/2,(int(uResolution.y)-24)/2)));
}

// Integrated phase is stored as a high/low pair to avoid half-precision
// drift. Varying a rate never applies the new rate to past show time.
vec2 packTurn(float f){
    float q=fract(f)*255.;
    return vec2(floor(q),fract(q)*255.)/255.;
}
float unpackTurn(vec2 p){return p.x+p.y/255.;}
float elapsed(){
    vec4 prev=readAt(0,0);
    return uFrame==0 ? 0. : clamp(fract(uTime*.25-unpackTurn(prev.zw))*4.,.001,.09);
}
vec4 clocks(){
    float dt=elapsed();
    vec4 prev=uFrame==0 ? vec4(0.) : readAt(1,0);
    float turn=unpackTurn(prev.xy)+dt*(.193+1.02*burst(bloomAt()))/TAU;
    float wave=unpackTurn(prev.zw)+dt*(.115+.123*knobs().w);
    return vec4(packTurn(turn),packTurn(wave));
}
vec4 gesture(){
    vec4 k=knobs();
    vec4 old=readAt(2,0);
    float dt=elapsed();
    float rush=max(abs(k.w-old.y)*2.4,abs(k.y-old.x)*3.5);
    float hit=max(0.,rush-.0075);
    float impulse=sat(old.z*exp(-dt*2.6)+hit);
    float ring=min(1.,old.w+dt*.69);
    if((hit>.012 || impulse>.23) && (old.w>.90 || old.z<.075))ring=0.;
    if(uFrame==0)return vec4(k.yw,0.,1.);
    return vec4(k.yw,impulse,ring);
}
// The previous knob angle drives a short, damped overshoot. Clock split
// across two channels keeps sub-frame timing in 8-bit fallback buffers.
vec4 motion(){
    vec4 k=knobs();
    vec4 old=readAt(0,0);
    float delta=k.x-old.x;
    if(abs(delta)<.00055)delta=0.;
    float tail=(old.y-.5)*2.*exp(-elapsed()*3.75)+delta*1.74;
    if(uFrame==0)tail=0.;
    return vec4(k.x,.5+.5*clamp(tail,-1.,1.),packTurn(uTime*.25));
}
float widthAt(float h){
    return (20.+343.*pow(max(1.-h,.0),.94))*(.68+.622*min(.55,bloomAt()));
}
float angleAt(float h,float spin,float loose){
    return TAU*(unpackTurn(clocks().xy)+1.16*knobs().x)+spin*(.55+h*1.47)+
           loose*h*9.5+.067*sin(3.1*h+uTime*.87);
}
vec4 projectTip(int x,int row,float spin){
    vec4 k=knobs();
    float j=float(row),i=float(x);
    float h=j/20.;
    vec3 n=h3(vec2(i,j+47.8));
    float a=TAU*(i+n.x*.49)/15.+j*2.4;
    float outwash=burst(bloomAt());
    float fly=outwash*(.7+.3*n.y);
    float tier=cos((j+.14)*TAU/3.+.44*n.z);
    float r=widthAt(h)*(.856+.182*n.y+.079*tier);
    float y=171.+711.*h+25.*(n.z-.5)+7.*tier;
    a+=angleAt(h,spin,outwash)+fly*(n.z-.5)*6.;
    float tension=abs(spin)*(.28+.54*h);
    r+=fly*(224.+321.*n.x)+tension*102.;
    float breeze=sin(uTime*1.66+9.*h+4.*n.z);
    r+=breeze*(3.+k.w*4.)+8.*sin(7.*h+uTime*1.23);
    // Allow the lower tiers to lift before flying into orbit.
    y+=fly*47.*(1.-h)+breeze*(1.+3.*n.x);
    vec2 sc=vec2(sin(a),cos(a));
    y-=sc.y*((.095+.13*fly)*r+7.);
    y+=fly*(87.*sin(2.*a+4.*h+uTime*.52)+118.*(n.y-.5));
    y+=sin(2.*a+9.*h+uTime*.9)*(4.+tension*40.);
    y=mix(y,525.+(y-525.)*.49,outwash*outwash*.91);
    float sway=(4.+6.*h)*sin(.92*uTime+3.*h);
    return vec4(.5+(r*sc.x+sway)/2100.,(y+300.)/1600.,.5+.5*sc.y,n.x);
}
// Sample a physical helix once per frame. Each entry is a projected vertex,
// front/back visibility and accumulated thread coordinate. The shape opens
// outward as the tree disperses, without changing any particle IDs.
vec4 coil(float h,float twist){
    vec4 k=knobs();
    float b=burst(bloomAt());
    float v=1.-h;
    float radius=(widthAt(h)+22.+(42.+32.*sin(uTime*1.35+9.*h))*k.w*k.w)*smoothstep(0.,.158,v);
    radius+=b*(465.+128.*sin(h*4.))*(.44+.56*sin(2.92*h));
    radius=mix(radius,65.+778.*pow(v,.8),b*b);
    radius+=122.*abs(twist)*sin(PI*h);
    float a=angleAt(h,twist,b)+TAU*(3.75*h-.14)+.28*sin(8.*h+uTime*.61);
    float x=radius*sin(a);
    float y=525.+740.*(h-.5)*(1.-.62*b*b)-radius*(.154+.083*b)*cos(a);
    return vec4(.5+x/2180.,(y+250.)/1580.,.5+.5*cos(a),h);
}
// Two base-255 digits per position prevent subpixel motion from snapping
// to whole LED columns. The second table is skipped in tiny previews.
vec4 positionDigits(vec4 v,bool residual){
    if(uResolution.x<100.)return v;
    return vec4(residual?fract(v.xy*255.):floor(v.xy*255.)/255.,v.zw);
}
vec4 tipAt(int i,int j){
    vec4 v=readAt(i,j);
    if(uResolution.x>=100.)v.xy+=readAt(i+84,j).xy/255.;
    return v;
}
vec3 curveAt(int i){
    ivec2 at=ivec2(20+i%64,1+i/64);
    vec3 v=texelFetch(uState,at,0).xyz;
    if(uResolution.x>=100.)v.xy+=texelFetch(uState,at+ivec2(0,8),0).xy/255.;
    v.xy=(v.xy-vec2(.5,250./1580.))*vec2(2180.,1580.);
    return v;
}
// Time-smoothed local highlights, independent of tempo or scene length.
// texel 16: beat, bar, colour energy, outward (1) or inward (0) opening.
// texel 17: spark knob, age, direction, altitude at the moment of launch.
vec4 accents(){
    vec4 k=knobs();
    vec4 old=readAt(16,0);
    vec4 iris=readAt(15,0);
    float dt=elapsed();
    vec2 signal=clamp(uBtnHeld.xy,0.,1.)*sat(uBtnHeld.w);
    if(uFrame==0)return vec4(signal,0.,1.);
    vec2 filtered=mix(old.xy,signal,1.-exp(-dt*vec2(35.,16.)));
    if(signal.x<.002 && filtered.x<.018)filtered.x=0.;
    if(signal.y<.002 && filtered.y<.023)filtered.y=0.;
    float change=abs(k.z-unpackTurn(readAt(3,0).xy));
    float wash=sat(old.z*exp(-dt*3.3)+4.8*max(0.,change-.00065));
    if(change<.00065 && wash<.041)wash=0.;
    float outward=old.w;
    if(iris.y>.83 && abs(iris.x-k.y)>max(.002,dt*.36))outward=step(iris.x,k.y);
    return vec4(filtered,wash,outward);
}
vec4 shooting(){
    float spark=knobs().w;
    vec4 old=readAt(17,0);
    if(uFrame==0)return vec4(spark,1.,1.,1.);
    float age=min(1.,old.y+elapsed()*.92);
    float direction=old.z,altitude=old.w;
    if(old.y>.965 && abs(spark-old.x)>.0023){
        age=0.;
        direction=step(old.x,spark);
        altitude=1.-smoothstep(.658,.789,bloomAt());
    }
    return vec4(spark,age,direction,altitude);
}
void mainState(out vec4 stateOut,in vec2 fragCoord){
    ivec2 ip=ivec2(fragCoord);
    stateOut=vec4(0.);
    if(ip.y<24){
        if(ip.x>=20 && ip.x<84 && ip.y>=1 && ip.y<=16){
            int i=ip.x-20+64*((ip.y-1)%8);
            stateOut=positionDigits(coil(float(i)/511.,2.*motion().y-1.),ip.y>8);
            return;
        }
        // Conservative bounds for 17 groups of ten projected segments.
        if(ip.y==18 && ip.x>=20 && ip.x<37){
            int firstIndex=(ip.x-20)*30;
            vec2 low=vec2(1.),high=vec2(0.);
            float wind=motion().y*2.-1.;
            for(int j=0;j<=30;j+=3){
                vec2 v=coil(float(firstIndex+j)/511.,wind).xy;
                low=min(low,v);
                high=max(high,v);
            }
            stateOut=vec4(low,high);
            return;
        }
        if(ip.x>=84&&ip.x<99&&ip.y>=1&&ip.y<=21){
            stateOut=positionDigits(projectTip(ip.x-84,ip.y-1,2.*motion().y-1.),true);
            return;
        }
        if(ip.y==0 && ip.x==16){stateOut=accents();return;}
        if(ip.y==0 && ip.x==17){stateOut=shooting();return;}
        if(ip.x>15)return;
        vec4 m=motion();
        if(ip.y==23){stateOut=vec4(1.);return;}
        if(ip.y==0){
            // Transport palette changes from the waterline to the star.
            // Each tap holds two digits to avoid accumulated rounding.
            if(ip.x>=3 && ip.x<=14){
                float hue=knobs().z;
                if(ip.x>3 && uFrame>0){
                    float src=unpackTurn(readAt(ip.x-1,0).xy);
                    float here=unpackTurn(readAt(ip.x,0).xy);
                    hue=mix(here,src,1.-exp(-elapsed()*18.));
                }
                stateOut=vec4(packTurn(min(hue,.99998)),0.,1.);
                return;
            }
            if(ip.x==15){
                vec4 k=knobs(),prev=readAt(15,0);
                float dt=elapsed();
                float speed=abs(k.y-prev.x)/max(dt,.001);
                float ring=min(1.,prev.y+dt*.93);
                if(speed>.36 && abs(k.y-prev.x)>.002 && prev.y>.83)ring=0.;
                float top=min(min(k.x,k.y),min(k.z,k.w));
                float show=min(1.,prev.z+max(.0021,dt*.225));
                float latch=prev.w;
                if(top<.88)latch=0.;
                if(top>.965 && latch<.5){show=0.;latch=1.;}
                stateOut=uFrame==0 ? vec4(k.y,1.,1.,0.) : vec4(k.y,ring,show,latch);
                return;
            }
            stateOut=ip.x==1 ? clocks() : ip.x==2 ? gesture() : m;
            return;
        }
        if(ip.y<=21)stateOut=positionDigits(projectTip(ip.x,ip.y-1,2.*m.y-1.),false);
        return;
    }
    ivec2 size=tileSize();
    ip.y-=24;
    if(any(greaterThanEqual(ip,size*2)))return;
    if(uFrame>0 && readAt(15,23).w>.5){
        stateOut=texelFetch(uState,ivec2(fragCoord),0);
        return;
    }
    ivec2 cell=ip/size;
    vec2 uv=(vec2(ip-cell*size)+.5)/vec2(size);
    stateOut=evergreen(uv,float(cell.x+cell.y*2));
}

// HDR colours. A neutral knob position is deep jade, brass and ruby.
// Aurora • soft glass and layered light
float auroraPeak(vec3 v){return max(v.r,max(v.g,v.b));}
vec3 pine,sea,hot,gem,gold,dawn;
float loose,spin,timeNow,pixelSize,level,cycle,impulse,shock;
float bloom,travel,collapse,release,shockAge,encore;
float beat,bar,wash,outward;
vec4 comet;
void palette(float k){
    float a=sat(1.-k*2.),b=sat(2.*k-1.);
    pine=mix(mix(vec3(.0025,.164,.066),vec3(.012,.231,.351),a),vec3(.16,.027,.245),b);
    sea=mix(mix(vec3(.012,.39,.269),vec3(.116,.658,.915),a),vec3(.46,.131,.77),b);
    hot=mix(mix(vec3(1.,.218,.025),vec3(.12,.51,1.),a),vec3(.985,.071,.228),b);
    gem=mix(mix(vec3(.86,.003,.009),vec3(.028,.106,.72),a),vec3(1.,.025,.235),b);
    gold=mix(mix(vec3(1.,.396,.044),vec3(.32,.71,1.),a),vec3(.97,.32,.76),b);
    dawn=mix(mix(vec3(1.,.711,.312),vec3(.59,.92,1.),a),vec3(1.,.64,.54),b);
}
vec4 branchMap(vec2 uv,int id){
    ivec2 s=tileSize();
    vec2 p=clamp(uv*vec2(s)-.5,vec2(0.),vec2(s)-1.01);
    ivec2 q=ivec2(p)+ivec2(id%2,id/2)*s+ivec2(0,24);
    vec2 f=fract(p);
    vec4 a=mix(texelFetch(uState,q,0),texelFetch(uState,q+ivec2(1,0),0),f.x);
    vec4 b=mix(texelFetch(uState,q+ivec2(0,1),0),texelFetch(uState,q+ivec2(1,1),0),f.x);
    return mix(a,b,f.y);
}
float travelling(float y){
    float wave=fract(y*.00112-cycle);
    return gcurve((wave-.50)*10.)+1.32*gcurve((y-100.-shock*951.)/58.)*(1.-smoothstep(.79,1.,shock));
}

// Symmetric, six-armed frost engraving, shared with the drifting flakes.
float crystal(vec2 r,float aa){
    float a=atan(r.y,r.x+.0001);
    vec2 p=cs(mod(a+PI/6.,PI/3.)-PI/6.)*length(r);
    p.y=abs(p.y);
    float d=max(p.y,p.x-.99);
    vec2 q=p-vec2(.49,0.);
    d=min(d,max(abs(q.y-.97*q.x),abs(q.x-.131)-.143));
    q.x+=.244;
    d=min(d,max(abs(q.y-1.01*q.x),abs(q.x-.106)-.11));
    return 1.-smoothstep(.035,.055+aa,d);
}
float starField(vec2 q,float radius){
    float a=abs(mod(atan(q.x,q.y+.0001)+PI/5.,TAU/5.)-PI/5.);
    return length(q)*cos(a-1.143)-radius*cos(1.143);
}
// Turned brass, rolled lip, suspended clapper and a silk bow.
vec3 bell(vec3 under,vec2 v,float aa,float turn,float flash,out float cover){
    vec2 axis=cs(turn*.53);
    v=vec2(dot(v,axis),dot(v,normal2(axis)));
    float x=v.x,y=v.y;
    float Y=y-.096*x*x;
    float depth=sat((.68-Y)/1.34);
    float w=.59*sqrt(sat(1.-sq(max(0.,Y-.14)/.56)))+.39*pow(depth,4.);
    float sd=max(abs(x)-w,max(Y-.69,-.76-Y));
    float t=x/max(.12,w);
    float bevel=gcurve((Y+.62)*26.)+.55*gcurve((Y+.43)*39.);
    float stripe=.13+1.56*gcurve((t+.42+.095*turn)*4.7)+.89*gcurve((t-.79)*9.);
    stripe+=.42*gcurve((t-.26)*12.)+.24*gcurve((Y-.46)*5.);
    vec3 bronze=mix(hot,gold,.64)*stripe*(.69+.31*sin(Y*4.4));
    bronze+=dawn*(.83*bevel+.53*gcurve((t+.32)*13.)+.33*gcurve((abs(t)-.91)*16.));
    bronze*=1.-.74*gcurve((Y+.53)*31.);
    vec2 pend=v-vec2(.14*sin(turn*4.),-.78);
    float clapper=length(pend)-.19;
    vec3 c=mix(under,gold*(.74+2.*glow(pend+vec2(.07,0.),.046)),1.-smoothstep(-aa,aa,clapper));
    c=mix(c,bronze,1.-smoothstep(-aa,aa,sd));
    vec2 b=vec2(abs(x),y-.74);
    float bow=max(abs(b.y-.16*b.x)-(.098+.29*b.x),length((b-vec2(.39,.075))*vec2(.81,1.))-.29);
    vec3 silk=gem*(.27+.65*sq(sin(b.y*14.-b.x*3.)))+gold*.86*gcurve(bow*28.);
    cover=1.-smoothstep(-aa,aa,min(min(sd,clapper),min(2.*bow,length(b)-.12)));
    c=mix(c,silk,1.-smoothstep(-.5*aa,.5*aa,bow));
    c=mix(c,dawn*.79,1.-smoothstep(.09,.15+aa,length(b)));
    c+=dawn*flare(v-vec2(-.32,-.59),.56)*(.21+flash*2.1);
    return c;
}
vec3 ornament(vec3 under,vec2 q,float r,vec3 pigment,float seed,out float cover){
    vec2 v=q/r;
    float aa=pixelSize/r;
    vec3 c=under;
    float turn=.38*sin(timeNow*.91+seed*TAU)+spin*1.35;
    float flash=pow(.5+.5*cos(seed*73.+timeNow*1.74),18.);
    // The bell clappers answer the same K4 strike as the comet.
    float peal=gcurve((comet.y-.10-.18*seed)/.115);
    if(seed>.133 && seed<.251){
        turn+=.35*peal*sin(19.*comet.y+seed*4.);
        flash+=.48*peal+.19*beat;
    }
    if(seed>.133 && seed<.251)return bell(c,v,aa,turn,flash,cover);
    bool star=seed>.84;
    bool drop=seed<.133;
    if(star){
        vec2 b=cs(turn*.54);
        v=vec2(dot(v,b),dot(v,normal2(b)));
    }
    if(drop)v*=vec2(1.31,.76);
    float d=length(v);
    float sd=d-1.;
    if(star)sd=starField(v,1.17);
    if(drop)sd=abs(v.x)+.78*abs(v.y)+.31*sq(v.y)-1.;
    float alpha=1.-smoothstep(-.64*aa,.63*aa,sd);
    float z=sqrt(max(0.,1.-dot(v,v)));
    float a=atan(v.x,z+.001);
    vec3 n=vec3(v,z);
    vec2 shineAt=vec2(-.36+.095*sin(2.*timeNow+seed*9.),.51);
    float lit=sat(dot(n,vec3(-.57,.68,.47)));
    float rim=sq(1.-z);
    float band=v.y+.10*v.x+.055*z;
    float low=gcurve((band+.61)*7.6);
    vec3 enamel=pigment*(.043+1.03*lit+rim*.91+.43*gcurve((band-.31)*6.)+.62*low);
    vec3 metal=mix(gold*.53,dawn,.065)*(lit+.13+.82*gcurve((band-.14)*6.)+low*1.4);
    float phase=a*14.+turn*3.7;
    float facet=pow(.5+.5*cos(phase),3.);
    vec3 skin=enamel;
    if(seed<.35){
        // Blown ruby glass and a white-gold sixfold engraving.
        vec2 p=vec2(a+turn,asin(clamp(v.y,-1.,1.)));
        p.x=mod(p.x+.91,1.82)-.91;
        float motif=crystal(p*1.76,aa*1.3);
        skin=mix(skin,dawn*(.63+.42*lit),motif*smoothstep(.08,.51,z));
        skin+=gold*gcurve((abs(band)-.64)*26.)*.8;
    }else if(seed<.53){
        // Alternating matte and polished longitudinal flutes.
        skin=enamel*(.66+.65*facet)+dawn*.52*pow(facet,6.)*lit;
        skin+=gold*(.4+lit)*gcurve((abs(band)-.5)*28.);
    }else if(seed<.68){
        float filigree=abs(band-.118*cos(12.*a+4.*turn));
        skin=mix(skin,metal*1.4,1.-smoothstep(.025,.06+aa,filigree));
        skin+=dawn*1.12*gcurve((abs(band)-.26)*32.);
    }else{
        skin=metal*(.75+.45*facet);
        skin+=gold*1.58*pow(facet,7.)*(.12+lit);
    }
    if(seed>.35 && seed<.474){
        // A snow globe: light bends near the rim, internal flakes
        // drift in two layers with different focal depths.
        vec2 lens=v*(.58+.42*(1.-z));
        skin=mix(under*.39,sea*.18,.51)+sea*.35*rim;
        float drift=.12*sin(seed*59.+timeNow*.87);
        for(int j=0;j<2;j++){
            float layer=float(j);
            vec2 u=lens*(3.+layer*1.4)+vec2(drift+seed*72.,(.39+.26*layer)*timeNow);
            vec3 n1=h3(floor(u));
            vec2 dotUV=fract(u)-.19-.62*n1.xy;
            skin+=mix(dawn,vec3(.72,.97,1.),n1.z)*sq(glow(dotUV,.096+aa))*(.81+1.57*n1.z);
        }
        skin+=dawn*(.74*gcurve((v.y+.66-.27*sq(v.x))*11.)+.48*gcurve((d-.89)*31.));
        skin+=vec3(.68,.96,1.)*.83*sq(glow(v-vec2(.35,-.31),.18));
    }
    // Moving softbox, dark horizon, strip lights and point reflections.
    vec2 highlight=v-shineAt;
    vec2 rect=abs(highlight*vec2(1.,.72))-vec2(.146,.09);
    skin+=vec3(1.,.91,.71)*(1.-smoothstep(-.02,.06+aa,max(rect.x,rect.y)))*1.4;
    skin+=dawn*sq(glow(highlight,.31))*.57;
    skin+=dawn*gcurve((band+.7)*21.)*.6;
    skin+=mix(sea,dawn,.35)*2.1*gcurve((v.x-.83)*13.)*gcurve(v.y*2.7);
    skin+=dawn*rim*.72;
    float windows=pow(.5+.5*sin(a*27.+turn*7.+seed*59.),6.);
    skin+=hot*gcurve((band+.19)*20.)*windows*1.87;
    if(star){
        float angle=atan(v.x,v.y+.00001);
        float wedge=sin(5.*angle);
        skin=mix(gold*.57,dawn,step(0.,wedge))*(.52+.9*sq(sin(angle+turn+1.9)));
        skin+=gold*(.62*gcurve((sd+.096)*33.)+1.1*gcurve(sd*31.));
        skin+=dawn*sq(glow(v,.21))*3.;
    }
    if(drop){
        float F=fract(atan(v.x,v.y+.001)*1.27324+turn);
        skin=mix(sea*.42,dawn,.16+.75*F)*(.47+1.22*sq(sin(10.*d-2.*turn)));
        skin+=dawn*(gcurve(sd*32.)+.8*gcurve((sd+.38)*28.));
        skin+=vec3(.71,.96,1.)*sq(glow(v-vec2(.17,.05),.18))*3.3;
    }
    float capY=drop?1.17:star?1.09:1.;
    vec2 cap=q/r-vec2(0.,capY);
    if(abs(cap.x)<.206 && abs(cap.y-.035)<.138)
        c=gold*(.39+1.02*sq(cos(cap.x*31.))+gcurve((cap.x+.08)*24.));
    if(abs(length(cap-vec2(0.,.238))-.094)<.03+.3*aa)c=dawn*.86;
    if(abs(cap.x)<.024 && cap.y>.32 && cap.y<.72)c=gold*.54;
    cover=alpha;
    c=mix(c,skin,alpha);
    vec2 glint=q-(star?vec2(0.):drop?vec2(.14,.06):shineAt)*r;
    c+=dawn*flare(glint,r*.8)*(.19+flash*2.22);
    return c;
}
vec3 crown(vec3 c,vec2 p,out float enamelMask){
    enamelMask=0.;
    float y=p.y;
    float rmax=widthAt(sat((y-325.)/728.))+loose*592.+115.*abs(spin)+121.+204.*smoothstep(.5,.626,bloom);
    if(abs(p.x)>rmax || y<70.-260.*loose || y>972.+265.*loose)return c;
    float lift=smoothstep(.50,.628,bloom)*(1.-smoothstep(.645,.744,bloom));
    float band=105.+513.*loose+52.*abs(spin)+66.*lift;
    int first=max(0,int(floor((y-167.-band-113.)/36.4)));
    int last=min(20,int(ceil((y-167.+band)/36.4)));
    vec3 embers=vec3(0.);
    float bright=travelling(y)*(.83+.17*beat);
    float plate=sat(.48+level*1.89-y*.00112);
    float best=-1.;
    vec2 ball=vec2(0.);
    float ballR=0.,ballSeed=0.;
    float breakup=smoothstep(.606,.758,bloom);
    float ignition=4.*breakup*(1.-breakup);
    for(int row=first;row<=last;row++){
        float h=float(row)*.05;
        float scale=1.-.69*h*h;
        for(int col=0;col<15;col++){
            vec4 data=tipAt(col,row+1);
            vec2 tip=(data.xy-vec2(.5,.1875))*vec2(2100.,1600.);
            float z=data.z,seed=data.w;
            vec2 d=p-tip;
            if(d.y< -95. || d.y>210.)continue;
            float sprig=scale*(.81+.29*seed);
            vec2 axis=vec2(clamp(.77*tip.x,-232.,232.),-(74.+47.*z)*sprig);
            axis.x+=sprig*(seed-.5)*80.;
            axis*=1.-breakup*.5;
            // The viewing angle foreshortens branches facing the audience.
            float reach=length(axis);
            float thick=sprig*(114.+40.*z)*(1.-.55*breakup);
            bool decorated=(row*7+col)%3==1 && z>.23 && row<20;
            bool outside=abs(d.x)>reach+thick*.55;
            if(outside && (!decorated || abs(d.x)>reach+thick*.55+lift*219.))continue;
            vec2 dir=axis/reach;
            vec2 coord=vec2(1.+dot(d,dir)/reach,.5+dot(d,normal2(dir))/thick);
            float front=smoothstep(.18,.59,z);
            // Individual glass pieces swing from the projected branch tips.
            if(decorated){
                // Leave the needles behind while the pendants move into orbit.
                vec2 off=axis*.16;
                off.y-=sprig*15.;
                float swing=sin((1.87+seed)*timeNow+seed*32.+spin*2.5);
                off.x-=swing*(2.6+24.*abs(spin)+7.*loose)+spin*(23.+17.*seed);
                off.y-=abs(spin)*5.*cos(timeNow*3.4+seed*33.);
                off.x-=lift*(sign(sin(36.*seed+float(row)))*(85.+123.*seed)
                        +28.*sin(timeNow*1.67+seed*32.));
                off.y-=lift*(22.+47.*seed+14.*sin(timeNow*1.75+seed*9.))*(1.-.74*h);
                vec2 q=d+off;
                float r=(12.+h1(seed*27.)*10.4)*(.44+.6*scale)*(.82+.24*z)*(1.-.84*breakup)*smoothstep(.227,.44,z);
                float visibility=z;
                float material=h1(37.*seed);
                bool body=dot(q,q)<sq(r*(material<.251?1.46:material>.84?1.19:1.)+.77*pixelSize);
                bool link=abs(q.x)<.219*r && q.y<1.92*r && q.y>.65*r;
                visibility+=body?2.:0.;
                if((body||link) && visibility>best && r>.4){
                    best=visibility;ball=q;ballR=r;ballSeed=material;
                }
            }
            if(outside)continue;
            vec2 point=d+axis*(.085+.68*h1(seed*9.))+normal2(dir)*(seed-.5)*thick*.42;
            if(dot(point,point)<2304.){
                float fl=.5+.5*cos(66.*seed+timeNow*(1.7+seed)+h*14.);
                float spark=pow(fl,15.);
                float lamp=(4.6+5.6*fl)*sq(glow(point,2.3))+.57*sq(glow(point,7.8))+.072*sq(glow(point,18.));
                lamp+=flare(point,17.)*spark*2.2;
                embers+=mix(hot,dawn,seed)*(lamp*(.33+front*.67))*
                    ((.103+.86*plate*level+bright*level*1.47)*(1.-.46*loose))*(1.-smoothstep(34.,48.,length(point)));
            }
            if(min(coord.x,coord.y)<=0. || max(coord.x,coord.y)>=1.)continue;
            vec4 f=branchMap(coord,(col+3*row)%4);
            float gate=1.;
            if(loose>.0){
                // Needle tips and crystal fringes go first. The dissolve
                // is evaluated in the moving local frame of each spray.
                float edge=breakup-.25*seed+.18*(coord.x-.48)+.08*(1.-f.g);
                gate=1.-smoothstep(.015,.68,edge);
                float scattering=ignition*gcurve((edge-.327)/.153);
                vec2 gravel=coord*vec2(34.,18.)+vec2(seed*8.,0.);
                vec3 speck=h3(floor(gravel));
                vec2 fleck=fract(gravel)-.24-.52*speck.xy;
                float grain=sq(glow(fleck,.097+.085*speck.z));
                float spark=.59+.41*sin(4.*timeNow+TAU*speck.y);
                embers+=mix(sea,dawn,speck.z)*grain*scattering*spark*(1.02+1.52*level)*f.r;
            }
            float cover=f.r*gate;
            float occlusion=.54+.46*smoothstep(.05,.76,coord.x+.18*f.g);
            float scatter=sq(glow(point,28.))*(.27+.73*front)*level*(.39+bright);
            float sideLight=sq(glow(point-vec2(-6.,13.),17.))*level;
            float tipLight=smoothstep(.1,.96,coord.x);
            float light=(.12+.99*front)*(.18+1.42*tipLight)*(.58+.76*seed);
            light*=.64+.38*smoothstep(.4,.8,coord.x);
            vec3 color=pine*light;
            color+=sea*(.084+.47*sq(tipLight))*sq(f.g);
            float frost=smoothstep(.54,.93,f.g)*(.54+.46*seed);
            color+=mix(sea,dawn,.56)*frost*.42;
            float snowCap=f.a*(.28+.72*front)*(.3+.7*seed);
            color+=mix(vec3(.43,.66,.78),dawn,.29)*snowCap*(1.6+bright);
            color+=gold*bright*.12*level*sq(tipLight);
            color*=occlusion*(.75+.25*front);
            color+=mix(hot,dawn,.39)*(.67*scatter+.26*sideLight)*(.6+f.g);
            color+=sea*.135*sq(tipLight)*smoothstep(.2,.62,f.g);
            // Keeping part of the transmitted radiance gives depth to the needles.
            c=c*(1.-.91*cover)+color*f.g*gate;
            float twinkle=.5+.5*sin(timeNow*(2.+seed)+seed*82.+coord.x*14.);
            float bulb=(.47+twinkle*twinkle*1.15+bright*(.3+2.3*level))*
                 (.2+.8*front)*(.37+plate*.66+level*.54);
            vec3 lamp=seed<.16?gem:seed<.28?sea:mix(hot,dawn,seed*.8);
            embers*=1.-.51*cover;
            embers+=lamp*(f.b*1.54)*bulb*(.50+.38*loose);
        }
    }
    // Preserve glass and needle detail when several lamps coincide.
    c+=embers/(1.+.205*auroraPeak(embers));
    if(best>0.){
        vec3 coat=ballSeed>.68?gold:(ballSeed<.405 && ballSeed>.349?sea:gem);
        vec3 glass=ornament(c,ball,ballR,coat,ballSeed,enamelMask);
        float opacity=1.-smoothstep(.46,.91,loose);
        enamelMask*=opacity;
        c=mix(c,glass,opacity);
    }
    return c;
}

// Drifts at different focal distances. The nearest layer has a soft iris.
vec3 snow(vec2 p,float pitch,float speed,float seed,float size){
    vec2 u=p/pitch;
    u.x-=knobs().x*(.94+speed*4.1)+spin*(.61+speed);
    u+=vec2(.43*sin(timeNow*.34+p.y*.004+seed)+.34*timeNow*speed,timeNow*speed+seed);
    vec3 n=h3(floor(u)+seed);
    vec2 d=(fract(u)-.23-.54*n.xy)*pitch;
    float r=size*(.21+.84*n.z);
    float focus=.5+.5*sin(n.x*57.+timeNow*(.43+.71*n.z));
    float a=.24+.76*focus*focus;
    float shine=(.12+.88*n.z)*a;
    vec2 streak=vec2(d.x/(1.+abs(spin)*9.),d.y);
    float core=glow(streak,r);
    if(size>5.)core=.34*(1.-smoothstep(r*.54,r*1.1,length(d)))+.19*core;
    else core+=.17*glow(d,r*3.)+.68*flare(d,r*6.)*step(.91,n.z);
    vec3 tint=mix(mix(sea,dawn,.53),hot,n.y);
    tint=mix(tint,vec3(1.,.57,.091)*(1.+n.y),smoothstep(.84,.995,level));
    return tint*shine*core*(1.-smoothstep(.116,.222,length(d)/pitch));
}
vec3 northStar(vec2 q){
    float pulse=.5+.5*sin(1.41*timeNow);
    float size=61.+9.*level+pulse*1.42+impulse*3.8+bar*1.8;
    vec2 rot=cs(.055*sin(.88*uTime)+spin*.14);
    vec2 b=vec2(dot(q,rot),dot(q,normal2(rot)));
    float a=atan(b.x,b.y+.0001);
    float f=abs(mod(a+PI/5.,TAU/5.)-PI/5.);
    float r=length(b);
    float sd=starField(b,size);
    float wedge=sin(5.*a);
    float facet=floor(a*5./PI);
    float glint=pow(.5+.5*sin(facet*1.884+uTime*1.83+spin*3.),4.);
    float k=step(0.,wedge);
    float bright=.24+.46*k+.81*glint+.24*abs(wedge);
    vec3 face=mix(hot,dawn,.26+.53*k)*bright;
    face+=dawn*.57*gcurve(wedge*r*.23);
    face*=1.-.81*gcurve((sd+4.6)/1.03);
    face+=dawn*(1.7*gcurve(sd*.86)+.75*gcurve((sd+2.3)*2.2));
    vec3 c=face*(1.-smoothstep(-.52,.52,sd));
    // A thin second bezel and radial shards floating outside its points.
    c+=gold*gcurve((sd-2.9)*1.56)*(.73+.37*bar);
    c+=dawn*(.61*beat+.35*bar)*gcurve((sd+1.3)*.67);
    c+=gold*(.22*sq(glow(b,79.))+1.22*sq(glow(b,24.)));
    c+=dawn*(.58+.37*pulse)*flare(q,61.);
    float lineWidth=max(1.05,.76*pixelSize);
    c+=gold*(.37+.17*pulse)*gcurve(q.y/lineWidth)*(1.05/lineWidth)*gcurve(q.x/123.);
    c+=dawn*sq(glow(q,13.))*3.5;
    float spokes=pow(sat(.5+.5*cos(10.*a+.34*sin(3.*a+uTime*.37))),10.);
    float rays=pow(.5+.5*cos(50.*a),12.)*sq(sin(5.*a));
    c+=gold*(spokes*gcurve(r/114.)*(.056+.155*level*level+.075*bar)+rays*.17*gcurve((r-62.)/21.));
    float dust=gcurve((r-90.)/1.2)*pow(.5+.5*cos(35.*a+timeNow),10.);
    c+=dawn*dust*(.24+.68*level);
    return c*(.8+level*.314+.065*beat);
}
// Sparse, drifting ice crystals close to the lens. Rotation follows the
// trailing wind rather than the absolute knob angle.
vec3 flakes(vec2 p){
    vec2 g=p/vec2(214.,195.);
    g+=vec2(.096*timeNow+.19*sin(.52*timeNow+.003*p.y)-spin*.94-knobs().x*2.2,
            .32*timeNow+3.15);
    vec3 n=h3(floor(g)+48.2);
    vec2 q=(fract(g)-.22-.56*n.xy)*vec2(214.,195.);
    if(n.z<.46||norm2(q)>1470.)return vec3(0.);
    vec2 b=cs(timeNow*(n.y-.45)*1.32+n.x*TAU+spin);
    q=vec2(dot(q,b),dot(q,normal2(b)));
    q.x/=max(.13,abs(cos(n.z*72.+timeNow*.63)));
    float size=8.+n.x*10.;
    float flake=crystal(q/size,pixelSize/size);
    float shimmer=gcurve(3.1*sin(n.x*60.+uTime*.89));
    vec3 crystalColor=mix(vec3(.39,.80,1.),dawn,.46);
    return crystalColor*(.23+.65*shimmer)*(.23+.41*level)*(.19+.81*smoothstep(154.,463.,abs(p.x)))*
        (flake*.65+sq(glow(q,size*.79))*.18)*(1.-smoothstep(23.,36.,length(q)));
}
// Folded curtains and a low horizon of stars. Keep the middle dark.
vec3 aurora(vec2 p){
    float x=p.x;
    float u=x*.0038+timeNow*.116+.24*spin;
    float y=p.y-618.-92.*sin(u)-48.*cos(u*2.2-1.3)-.16*abs(x);
    float w=u*1.21-.0013*y+.22*sin(2.*u-.004*y+.16*uTime);
    float ribbons=sin(6.*w+1.4*cos(4.*w))*.22+.64;
    float filament=.80+.09*sin(46.*w)+.07*cos(93.*w)+.035*sin(228.*w);
    float edge=smoothstep(-141.,55.,y)*gcurve((y-38.)/235.);
    float fold=smoothstep(-21.,12.,y)*gcurve(y/125.);
    float side=smoothstep(196.,653.,abs(x));
    float tide=.56+.44*sin(1.37*u-.28*timeNow);
    // A second, finer curtain catches the advancing palette front. The
    // two veils dip above the glass but leave a calm silhouette at centre.
    float foot=y+17.*sin(w*3.9+.34*timeNow)+9.*sin(9.8*w);
    float edgeLine=gcurve(foot/(4.6+3.*tide));
    float fan=smoothstep(-11.,27.,foot)*gcurve((foot-41.)/128.);
    float flute=.5+.5*sin(59.*w+.086*foot+.7*sin(13.*w));
    vec3 fog=mix(sea*.74,vec3(.019,.071,.237),.38);
    vec3 curtains=fog*(edge*.23+fold*.114)*filament*ribbons*(.48+.52*tide);
    curtains+=mix(sea,dawn,.16)*(edgeLine*.043+fan*(.051+.031*flute))*
        (.19+.81*ribbons*ribbons)*(.56+.27*level+1.64*wash);
    curtains+=mix(gem,sea,.68)*(.012+.041*wash)*gcurve((y-156.)/110.);
    return curtains*side*(.54+.54*level+.84*wash)*(1.-.91*loose);
}
// One K4 detent launches a curved comet. Its apex stays put even when
// the player moves the tree into orbit halfway through the flight.
vec3 chimeArc(vec2 p){
    float t=comet.y;
    if(t>.995)return vec3(0.);
    float signX=2.*comet.z-1.;
    float rootY=548.+391.*comet.w;
    float rise=222.-133.*comet.w;
    float fall=398.-48.*comet.w;
    float u=t*(1.22-.22*t);
    float x=p.x*signX/842.;
    if(x<0. || x>u+.13 || x<u-.49)return vec3(0.);
    float y=p.y-rootY-x*(rise-fall*x);
    if(abs(y)>115.)return vec3(0.);
    vec2 q=vec2((x-u)*842.,y);
    float width=1.+.55*pixelSize;
    float tail=gcurve(q.x/142.)*smoothstep(0.,.073,x)*smoothstep(-2.,6.,-q.x);
    float halo=gcurve(y/(6.*width));
    float scatter=pow(.5+.5*cos(x*154.+2.1*sin(48.*x)),10.);
    float split=4.*x*(1.-x)*sin(32.*x);
    float cord=gcurve(y/width)+.12*halo+.24*gcurve((y-split)/width)*scatter;
    float glint=6.4*sq(glow(q,3.4))+1.38*sq(glow(q,13.))+2.1*flare(q,32.);
    float fade=smoothstep(.0,.065,t)*(1.-smoothstep(.49,.985,t));
    return (mix(gold,dawn,.47)*tail*cord+dawn*glint)*fade*(.56+.64*level);
}
// A shooting star, with a tapered train of incandescent grains.
vec3 meteor(vec2 p){
    float flight=timeNow*.068;
    float f=fract(flight);
    if(f>.36)return vec3(0.);
    vec3 n=h3(vec2(floor(flight),38.71));
    vec2 dir=normalize(vec2(n.x>.5?1.:-1.,-.32-.29*n.y));
    vec2 start=vec2(-dir.x*1020.,876.+n.z*209.);
    vec2 d=p-start-dir*(f*3040.);
    vec2 q=vec2(dot(d,dir),dot(d,normal2(dir)));
    float fader=smoothstep(0.,.055,f)*(1.-smoothstep(.22,.36,f));
    float tail=gcurve(q.x/123.)*smoothstep(-.5,8.,-q.x);
    float core=1.2*gcurve(q.y/1.15)+.123*gcurve(q.y/6.);
    float gleam=6.*sq(glow(q,3.))+1.19*sq(glow(q,10.))+flare(d,21.);
    return mix(gold,dawn,.64)*(tail*core+gleam)*fader*(1.-loose)*(.53*smoothstep(.78,1.,comet.y));
}
vec3 sky(vec2 p){
    vec2 d=p-vec2(0.,477.);
    vec3 c=vec3(.00016,.00057,.00216);
    c+=sea*.048*gcurve(d.x/515.)*gcurve((d.y+91.)/438.);
    c+=pine*.017*gcurve(d.y/380.);
    c+=hot*.023*gcurve((p.y-144.)/104.)*gcurve(p.x/818.);
    c+=aurora(p)+meteor(p);
    c+=snow(p,37.,.32,28.,.91)*.22;
    c+=snow(p,101.,.28,68.,2.4)*.43;
    c+=snow(p,166.,.18,23.,10.)*.15;
    c+=snow(p+vec2(0.,43.),242.,.17,356.,19.)*.078;
    return c;
}
vec3 strand(vec2 p, float pitch, float key,float spread,float scale){
    vec2 cell=p/vec2(pitch,spread);
    vec3 n=h3(floor(cell)+vec2(7.2,key));
    vec2 local=(fract(cell)-.19-.62*n.xy)*vec2(pitch,spread);
    float r=scale*(.38+.8*n.z);
    float d=norm2(local);
    float contrast=.54+.46*sin(timeNow*(1.+n.y)+n.z*77.);
    float l=1./(1.+d/(r*r));
    float s=sq(l)*3.3+1./(1.+d*2.)*.31;
    s+=(n.z>.93?flare(local,r*5.)*contrast:0.);
    s*=1.-smoothstep(.1,.19,length(local)/min(pitch,spread));
    return s*(.16+contrast)*(mix(gold,dawn,n.z));
}
// Depth separates the front and rear halves of the helix so the
// spiral can cross without swapping particle coordinates.
vec3 silk(vec3 closest,vec2 p,float line){
    if(closest.x>sq(47.+loose*39.))return vec3(0.);
    float pos=closest.y;
    float z=closest.z;
    float h=pos/511.;
    float d=sqrt(closest.x);
    float v=smoothstep(.24,.57,z);
    float show=mix(v,.29+.71*v,loose)*smoothstep(0.,.045,h)*(1.-smoothstep(.953,1.,h));
    float wave=.5+.5*sin(.05*pos-timeNow*2.4);
    float peak=pow(wave,8.);
    float intensity=(.053+level*1.29+loose*.32)*(.73+.92*peak);
    float scale=1.+1.55*loose;
    float width=.95+.24*level;
    float lineWidth=max(width,.76*pixelSize);
    float core=gcurve(d/lineWidth)*(width/lineWidth);
    float cord=gcurve((d-4.*(1.+sin(pos*.22+timeNow*1.45))*scale)/1.);
    float pulse=gcurve((fract(pos*.005-cycle*3.)-.5)*11.);
    // A pair of counter-running glints cling to the turning garland.
    float catchLight=gcurve((fract(pos*.0078-cycle*.83+knobs().x*.74)-.5)*15.);
    float chase=sat(abs(spin)*3.8)*catchLight;
    float rush=1.+impulse*.31+abs(spin)*.38;
    vec3 c=gold*((1.17*core+.21*cord)*(1.-.85*loose)+.17*gcurve(d/3.7)+.054*gcurve(d/(13.*scale)));
    for(int j=0;j<4;j++){
        float f=float(j);
        vec2 uv=p+vec2((31.+25.*f)*(timeNow+knobs().x*7.)*line,14.*sin(.012*p.x+f*2.+timeNow));
        uv.y+=6.*timeNow+24.*f;
        float mask=gcurve(d/((6.5+3.*f)*scale));
        c+=strand(uv,10.+3.*f,23.*f,9.+f*2.,1.04+.27*f)*mask*(.81+.44*loose);
    }
    c+=dawn*(.63*pow(wave,22.)+1.27*pulse)*gcurve(d/(1.8+2.*loose));
    c+=hot*(.05+.27*pulse)*gcurve(d/(7.*rush));
    c+=dawn*(.59*beat*pulse+.26*bar*peak+2.42*chase)*gcurve(d/(2.7+1.4*chase));
    c+=gold*chase*.24*gcurve(d/15.);
    intensity*=rush;
    return c*intensity*show*(1.-smoothstep(26.*scale,34.*scale,d));
}
vec3 thread(vec2 p){
    float y=p.y;
    float w=124.+214.*loose+35.*abs(spin);
    float mid=525.;
    float compress=1.-.62*sq(loose);
    float range=740.*compress;
    float off=mid-.5*range;
    if(y<off-w||y>off+range+w)return vec3(0.);
    if(abs(p.x)>widthAt(sat((y-off-w)/range))+195.+626.*loose+136.*abs(spin))return vec3(0.);
    vec3 frontHit=vec3(1.e8,0.,0.);
    vec3 backHit=frontHit;
    vec2 normP=(p+vec2(1090.,250.))/vec2(2180.,1580.);
    vec2 margin=(54.+43.*loose)/vec2(2180.,1580.);
    for(int group=0;group<17;group++){
        vec4 bounds=readAt(group+20,18);
        if(any(lessThan(normP,bounds.xy-margin))||any(greaterThan(normP,bounds.zw+margin)))continue;
        int base=group*30;
        vec3 a=curveAt(base);
        for(int n=base+3;n<=base+30;n+=3){
        vec3 b=curveAt(n);
        vec2 delta=b.xy-a.xy;
        vec2 local=p-a.xy;
        float t=sat(dot(local,delta)/max(.0001,dot(delta,delta)));
        float d=norm2(local-t*delta);
        float front=mix(a.z,b.z,t);
        float u=float(n-3)+3.*t;
        vec3 hit=vec3(d,u,front);
        if(front>=.375){if(d<frontHit.x)frontHit=hit;}
        else if(d<backHit.x)backHit=hit;
        a=b;
        }
    }
    return silk(frontHit,p,-1.)+silk(backHit,p,1.);
}
// An inclined plane of stardust. Three arms co-rotate around the
// same axis as the star. Detail is fixed in orbit-space, not screen-space.
float noise2(vec2 p);
// Coherent spiral dust lanes, luminous gas, and individual star clusters.
// Seven depth bands retain their own angular speed without accumulating shear.
vec3 galaxy(vec2 q){
    if(release<.0005)return vec3(0.);
    float zoom=(.102+.898*release)*(1.+.61*travel);
    vec2 p=q/zoom;
    p.y/=.39+.046*sin(.43*uTime)+.12*travel;
    float R=length(p);
    if(R>1260.)return vec3(0.);
    float angle=atan(p.y,p.x+.0001);
    float clock=.165*timeNow+7.29*knobs().x+spin+release*1.56+travel*1.23;
    float phi=angle+clock-2.69*log(1.+R/148.);
    vec2 field=cs(phi)*R;
    float cloud=noise2(field*.0082);
    float fine=noise2(field*.024+cloud*3.2);
    float veil=noise2(field*.071+fine*2.7);
    float gas=.58*cloud+.29*fine+.13*veil;
    float phase=phi*3.+(gas-.5)*1.85;
    float arm=.5+.5*cos(phase);
    float reach=gcurve((R-411.)/438.);
    float lane=pow(.5+.5*cos(phase-.83+.6*fine),17.)*smoothstep(67.,305.,R);
    float knot=smoothstep(.31,.84,gas);
    float gain=(.046+pow(arm,4.4)*(.43+2.95*knot))*reach;
    vec3 mist=mix(hot,sea,.92*smoothstep(150.,741.,R));
    vec3 dust=mist*(.19*gain+.046*gcurve(R/486.));
    float farArm=gcurve((R-633.)/349.)*pow(.5+.5*cos(phase+1.31),6.);
    dust+=mix(sea,vec3(.054,.25,.64),.26)*farArm*(.06+.89*knot)*(.54+.72*veil);
    dust+=mix(gem,vec3(.52,.13,.36),.39)*sq(knot)*pow(arm,2.)*reach*.43;
    vec2 oval=p*vec2(1.,.54);
    dust+=gold*.22*sq(glow(oval,159.))+hot*.092*sq(glow(oval,474.));
    float wave=gcurve((R-fract(cycle+.5)*1190.)/78.);
    dust+=dawn*wave*gain*(.16+.085*bar);
    // Restrict the beat to the tips of the active arms, never the full screen.
    float glimmer=pow(arm,9.)*wave*knot;
    dust+=gold*glimmer*reach*(.048*beat+.077*bar);
    for(int j=0;j<7;j++){
        float i=float(j);
        float l=5.2+i*3.5;
        float a=angle+clock+.019*(3.-i)*timeNow+.27*i;
        vec2 axis=cs(a);
        vec2 uv=R*axis/l;
        vec3 n=h3(floor(uv)+71.*i);
        vec2 cell=fract(uv);
        vec2 v=(cell-.16-.68*n.xy)*l;
        vec2 edge=min(cell,1.-cell);
        vec2 tail=vec2(dot(axis,v),dot(normal2(axis),v)/(1.+abs(spin)*6.+.39*travel));
        float mask=gcurve((R-128.*i)/(359.+31.*i))*(.073+1.49*gain+.28*farArm);
        float size=(.46+n.y*.96)*(.91+.052*i);
        float flux=sq(glow(tail,size))*(1.-smoothstep(.16,.36,length(v)/l));
        flux*=smoothstep(0.,.10,min(edge.x,edge.y));
        float twinkle=.5+.5*cos(n.x*62.+timeNow*(.81+1.15*n.z));
        vec3 grain=mix(gold,dawn,n.z);
        grain=mix(grain,mix(sea,vec3(.42,.76,1.),.33),.76*smoothstep(330.,892.,R));
        dust+=grain*flux*mask*(.32+1.02*twinkle+.70*wave+.22*beat*wave);
    }
    dust*=1.-.86*lane*(.66+.34*veil);
    dust*=1.-.3*travel;
    dust+=hot*gcurve(R/96.)*.45;
    return dust*smoothstep(0.,.42,release)*(1.-smoothstep(718.,1250.,R))*(.51+.67*level);
}
// Drifting bands of coiled particles gather around the descending star.
vec3 infall(vec2 p){
    float f=smoothstep(.623,.713,bloom)*(1.-smoothstep(.799,.879,bloom));
    if(f<.001)return vec3(0.);
    vec3 sum=vec3(0.);
    for(int j=0;j<3;j++){
        float i=float(j);
        vec2 axis=cs(.43*(i-1.)+.14*sin(timeNow*.55+i));
        vec2 u=vec2(dot(axis,p),dot(normal2(axis),p)/(.47+i*.13));
        float r=length(u);
        float a=atan(u.y,u.x+.0001)+timeNow*(.44+.18*i)+knobs().x*6.28;
        float reach=(1.-collapse*.77)*(515.+i*130.);
        float v=r/reach;
        float wheel=a-3.35*v+2.*collapse;
        float m=(.16+pow(.5+.5*cos(2.*wheel+2.094*i),5.))*gcurve((v-.64)/.41);
        vec2 cell=cs(a-.42*v)*r/(11.+6.*i);
        cell+=vec2(sin(.23*cell.y),cos(.27*cell.x))*1.36;
        vec3 n=h3(floor(cell)+i*2.);
        vec2 b=fract(cell)-.122-.756*n.xy;
        float grit=sq(glow(b,.041+.081*n.z))*smoothstep(.24,.73,n.y)*(1.-smoothstep(.12,.33,length(b)));
        sum+=mix(sea,dawn,n.z)*m*(.011+grit*(1.+2.*n.y));
        sum+=gold*.11*pow(.5+.5*cos(2.*wheel+2.094*i+.09),80.)*gcurve((v-.66)/.39);
    }
    return sum*f*(.89+.94*level);
}
// In log-polar coordinates a moving cell grows as it approaches the eye.
vec3 flyBy(vec2 q,float finale){
    float energy=max(travel,finale);
    if(energy<.001)return vec3(0.);
    float r=length(q)+1.;
    float a=atan(q.y,q.x+.001)/TAU+.5;
    vec3 c=vec3(0.);
    for(int j=0;j<3;j++){
        float i=float(j);
        float sectors=71.+32.*i;
        float speed=.53+.26*i;
        vec2 cell=vec2(a*sectors,log(r)*1.75-speed*timeNow-travel*2.57);
        vec3 n=h3(vec2(mod(floor(cell.x),sectors),floor(cell.y)+49.*i));
        vec2 b=(fract(cell)-.21-.58*n.xy)*vec2(TAU/sectors,.57)*r;
        b.y/=1.+(.9+4.6*finale+3.7*travel)*n.z;
        float size=.57+r*.0025*(.45+1.26*n.x);
        float light=sq(glow(b,size))*(1.-smoothstep(.13,.27,length(fract(cell)-.21-.58*n.xy)));
        c+=mix(dawn,vec3(.47,.82,1.),n.y)*light*(.21+1.37*n.z);
    }
    return c*energy*smoothstep(98.,485.,r);
}
// A pair of stars leaves the crown along opposite arcs. At bar four the
// arcs meet an eight-point compass. Its two hands return to the tree in
// the final bars. This entire passage is driven by the external cue.
float wireDist(vec2 p,vec2 a,vec2 b){
    vec2 edge=b-a;
    return length(p-a-edge*sat(dot(p-a,edge)/dot(edge,edge)));
}
vec3 journey(vec2 p,float t){
    float phase=min(t,16.-t);
    float rising=smoothstep(.06,1.31,phase);
    float wheel=smoothstep(3.82,6.38,phase);
    float turn=smoothstep(4.73,11.27,t);
    float crest=smoothstep(5.65,7.9,phase);
    vec3 candle=mix(vec3(1.,.53,.17),dawn,.26);
    vec3 whiteGold=vec3(1.,.877,.578);
    vec3 light=vec3(0.);
    vec2 span=vec2(676.+62.*crest,391.+25.*crest);
    vec2 uv=p/span;
    float r=length(uv);
    float az=atan(uv.y,uv.x+.00001);
    float angle=abs(abs(az)-PI*.5);
    float aa=.55+.38*pixelSize;

    // A brushed-gold elliptical track, with a pair of travelling heads.
    float pos=PI*.5*smoothstep(.09,4.88,phase);
    float clockAngle=atan(abs(uv.x),uv.y+.00001);
    vec2 point=span*vec2(sin(pos),cos(pos));
    vec2 v=vec2(abs(p.x),p.y)-point;
    float pass=(pos-clockAngle)*(t<8.?1.:-1.);
    float gate=rising*(1.-smoothstep(4.31,5.64,phase));
    float eastWest=gcurve((PI*.5-angle)*1.15);
    float d=abs(r-1.)*425.;
    float approach=gcurve(max(-pass,0.)*143.)*exp(-max(pass,0.)*3.1);
    light+=gate*(whiteGold*(2.1*sq(glow(v,4.3))+2.5*flare(v,51.))
              +candle*(.55*glow(v,15.)+.09*glow(v,35.)));
    light+=candle*gate*approach*(.95*gcurve(d/(1.21*aa))+.09*gcurve(d/8.5));
    light+=candle*wheel*(.085*gcurve(d/aa)+.011*gcurve(d/10.))*eastWest;

    // Fold the eight sectors around the nearest ray. Distances to the
    // folded edges and jewels are analytic, with no constellation loop.
    if(wheel>0. && r<1.34 && r>.15){
        float phi=az-turn*(PI*.5);
        float sector=PI*.25;
        float local=mod(phi+sector*.5,sector)-sector*.5;
        vec2 u=cs(local)*r;
        u.y=abs(u.y);
        vec2 outer=vec2(1.,0.);
        vec2 inner=cs(sector*.5)*(.58+.045*crest);
        vec2 rim=cs(sector*.5)*.918;
        float reveal=smoothstep(.0,.27,wheel-.68*(1.-angle/(PI*.5)));
        float cut=reveal*smoothstep(.15,.35,r)*(1.-smoothstep(1.16,1.34,r));
        float da=wireDist(u,inner,outer)*471.;
        float db=wireDist(u,inner,vec2(.474,0.))*471.;
        float dc=wireDist(u,outer,rim)*471.;
        float walk=gcurve((r-.49-.51*crest)*8.);
        float breath=.84+.16*cos(4.*phi+2.2*t);
        float edge=gcurve(da/(1.24*aa))+.108*gcurve(da/7.8);
        light+=candle*cut*breath*((.22+.23*walk)*edge+.114*gcurve(dc/aa));
        light+=mix(candle,sea,.44)*cut*crest*(.14*gcurve(db/aa)+.018*gcurve(db/6.));
        // The same rotation as the wire, undone before measuring the
        // point spread so the starbursts stay aligned with the screen.
        float axis=az-local;
        vec2 tip=p-span*cs(axis);
        vec2 joint=p-span*cs(axis+sign(local)*sector*.5)*(.58+.045*crest);
        float lit=.81+.25*cos(3.*axis-1.45*t)+.155*beat;
        light+=whiteGold*cut*lit*(2.68*sq(glow(tip,4.1))+2.1*flare(tip,47.)
                +1.65*sq(glow(joint,3.2))+.60*flare(joint,26.));
        light+=candle*cut*(.45*glow(tip,14.)+.19*glow(joint,9.)+.055*glow(tip,49.));
        float dots=.5+.5*cos(64.*phi);
        light+=whiteGold*cut*pow(dots,31.)*.52*gcurve(d/(1.62*aa));
    }
    return light;
}
vec3 scene(vec2 p){
    vec2 center=vec2(0.,548.);
    vec2 d=p-center;
    float radius=length(d);
    float fall=smoothstep(.658,.789,bloom);
    float tilt=fall*(.263+.105*sin(uTime*.38));
    float wave=radius-mix(940.*(1.-shockAge),1040.*shockAge,outward);
    float hit=smoothstep(.0,.11,shockAge)*(1.-smoothstep(.38,1.,shockAge));
    d*=1.+.034*hit*gcurve(wave/53.);
    vec2 a=cs(tilt);
    vec2 q=vec2(dot(d,a),dot(d,normal2(a)));
    vec3 c=sky(p)*(1.-.61*fall);
    float visible=1.-smoothstep(.729,.789,bloom);
    if(visible>.0001){
        vec2 tree=q/(1.-collapse*.846)+center;
        float enamelMask;
        vec3 front=crown(c,tree,enamelMask);
        c=mix(c,front,visible);
        vec3 garland=thread(tree)*visible*(1.-.51*fall);
        c+=garland*(1.-.86*enamelMask)/(1.+.085*auroraPeak(garland));
    }
    c+=infall(q);
    c+=galaxy(q);
    vec2 beam=q-vec2(9.*sin(.92*uTime+3.)*(1.-fall),391.*(1.-fall));
    c+=northStar(beam/(1.+.16*collapse-.32*release-.17*travel));
    c+=hot*(.096+.45*level)*fall*gcurve(beam.y/2.4)*gcurve(beam.x/355.);
    c+=dawn*sq(glow(beam,33.))*fall;
    c+=mix(sea,gold,.22+.78*outward)*.176*hit*(gcurve(wave/3.4)+.18*gcurve(wave/21.));
    c+=chimeArc(p);
    if(uBtnHeld.w>.5 && uBtnHeld.z>0. && uBtnHeld.z<1.)
        c+=journey(p-center,16.*uBtnHeld.z);
    float nova=smoothstep(.0,.19,encore)*(1.-smoothstep(.29,1.,encore));
    float shell=radius-990.*release;
    if(release>.001 && release<.999){
        float az=atan(q.y,q.x+.001);
        float crescent=.19+.81*sq(.5+.5*cos(3.*az+timeNow*.71));
        float rim=.19*gcurve(shell/3.3)+.044*gcurve(shell/27.);
        c+=dawn*rim*crescent*4.*release*(1.-release)*(1.-smoothstep(.68,1.,release));
    }
    c+=flyBy(d,nova);
    if(nova>.001){
        float ray=atan(d.y,d.x+.001);
        float rim=radius-1350.*encore+16.*sin(5.*ray);
        float fan=pow(.5+.5*cos(37.*ray+sin(13.*ray)*2.),6.);
        c+=vec3(1.,.62,.19)*nova*(gcurve(rim/6.)+.53*fan*gcurve(rim/182.)+.24*gcurve(rim/67.));
    }
    return c;
}
// Water is mirrored along the same horizon as the foot of the tree.
// Ripples change the slope of the reflected ray, with longer wavelets in front.
float noise2(vec2 p){
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(h3(i).x,h3(i+vec2(1.,0.)).x,f.x),
               mix(h3(i+vec2(0.,1.)).x,h3(i+1.).x,f.x),f.y);
}
vec2 lakeUV(vec2 p,out vec4 surface){
    surface=vec4(1.,0.,0.,0.);if(p.y>=112.)return p;
    float d=112.-p.y;
    float nearEye=d/112.;
    float r=length(vec2(p.x,(d-7.)*6.9));
    float ripple=sin(.075*r-timeNow*2.86+.66*sin(.035*r+timeNow));
    float n=noise2(p*vec2(.027,.58)+vec2(.48,-.54)*timeNow)-.5;
    float l=noise2(p*vec2(.011,.26)+vec2(-.35,.44)*timeNow)-.5;
    float tiny=noise2(p*vec2(.047,1.26)+vec2(-.8,.85)*timeNow)-.5;
    float slope=2.7*n+1.18*l+.33*ripple+.84*tiny;
    float base=1.+.46*nearEye;
    vec2 uv=vec2(p.x+(1.+.32*d)*(l+.46*tiny),112.+max(0.,d*(4.48+1.36*slope)+slope*7.));
    float reflection=clamp((.32-.27*nearEye)*base*(1.+.87*n+.6*tiny),.018,.69);
    vec3 c=vec3(0.);
    c+=vec3(.0007,.0019,.0042)+sea*(.014+.008*ripple)*gcurve(p.x/705.);
    float passing=shock*929.-41.;
    float damper=smoothstep(0.,.17,shock)*(1.-smoothstep(.56,1.,shock));
    float circle=gcurve((r-passing+5.*slope)/(6.+shock*11.))*damper;
    circle+=.35*gcurve((r-passing+32.+7.*n)/6.)*damper;
    float caustic=gcurve((slope-.55)*4.)*gcurve((p.x+36.*slope)/379.);
    c+=gold*(.13*caustic+.39*circle)*(.22+.82*level+.32*impulse);
    c+=dawn*(.26+.37*level)*pow(sat(.81*slope),11.)*gcurve(p.x/437.);
    surface=vec4(reflection,c)*(1.-.62*nearEye);
    return uv;
}
void mainImage(out vec4 fragColor,in vec2 fragCoord){
    if(any(lessThan(uResolution,vec2(84.,32.)))){fragColor=vec4(0.,0.,0.,1.);return;}
    vec4 k=knobs();
    vec4 hand=readAt(16,0);
    beat=hand.x;bar=hand.y;wash=hand.z;outward=hand.w;
    comet=readAt(17,0);
    spin=readAt(0,0).y*2.-1.;
    timeNow=uTime;
    cycle=unpackTurn(readAt(1,0).zw);
    impulse=readAt(2,0).z;
    shock=readAt(2,0).w;
    bloom=bloomCurve(k.y);
    loose=burst(bloom);
    level=k.w;
    travel=smoothstep(.9,1.,bloom);
    release=smoothstep(.788,.918,bloom);
    collapse=smoothstep(.66,.796,bloom)*(1.-release);
    shockAge=readAt(15,0).y;
    encore=readAt(15,0).z;
    float tap=10.99*sat((abs(fragCoord.y/uResolution.y*1080.-112.))/829.);
    int ix=3+int(tap);
    palette(mix(unpackTurn(readAt(ix,0).xy),unpackTurn(readAt(ix+1,0).xy),fract(tap)));
    pixelSize=1080./uResolution.y;
    vec2 p=(fragCoord-.5*uResolution)*pixelSize+vec2(0.,540.);
    vec4 surface;
    vec2 uv=lakeUV(p,surface);
    vec3 c=scene(uv)*surface.x+surface.yzw;
    float crest=gcurve((p.y-110.)/9.)*.2+gcurve((p.y-112.)/2.);
    c+=gold*crest*(.14+.14*level)*gcurve(p.x/286.);
    c+=hot*sq(glow(vec2(p.x*.13,(p.y-110.)*2.),36.))*(.19+.32*level);
    float air=1.-.74*smoothstep(.075,.78,auroraPeak(c));
    c+=air*(snow(p,137.,.52,93.,2.4)*(.29+.51*level)
           +snow(p,301.,.33,65.,16.)*.16+flakes(p)*(1.-.91*loose));
    c*=.93-.31*sq(sat(abs(p.x)/1010.));
    // Preserve warm colour through the shoulder of the light response.
    c=max(vec3(0.),c);
    c=pow(1.-exp(-1.20*c/(1.+.104*c)),vec3(.546));
    c+=vec3((h3(fragCoord).x-.5)*.0033);
    fragColor=vec4(clamp(c,0.,1.),1.);
}
`;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',mount,{once:true});
  else mount();
})();
