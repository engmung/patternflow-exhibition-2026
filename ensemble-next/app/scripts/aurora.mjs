// The released show remains the source of the animation and its state pass.
// Patch only known drawing expressions. A changed source should fail the build
// rather than silently produce a partially graded show.
export function refineAurora(glsl) {
  if (typeof glsl !== 'string') throw new TypeError('Expected the Aurora shader source')
  const mark = '// Aurora • soft glass and layered light'
  if (glsl.includes(mark)) return glsl
  const crlf = glsl.includes('\r\n')
  let source = glsl.replace(/\r\n/g, '\n')
  function edit(before, after) {
    const at = source.indexOf(before)
    if (at < 0 || at !== source.lastIndexOf(before)) {
      throw new Error('Unexpected Aurora source near ' + before.slice(0, 72))
    }
    source = source.slice(0, at) + after + source.slice(at + before.length)
  }

  // A common scale factor retains hue even when several lamps coincide.
  edit('vec3 pine,sea,hot,gem,gold,dawn;', mark + `
float auroraPeak(vec3 v){return max(v.r,max(v.g,v.b));}
vec3 pine,sea,hot,gem,gold,dawn;`)
  edit('.89*sq(glow(point,9.))+.12*sq(glow(point,20.))',
       '.57*sq(glow(point,7.8))+.072*sq(glow(point,18.))')
  edit('.103+.92*plate*level+bright*level*1.98', '.103+.86*plate*level+bright*level*1.47')
  edit('(.96*scatter+.33*sideLight)', '(.67*scatter+.26*sideLight)')
  edit('gold*bright*.19*level', 'gold*bright*.12*level')
  edit('scattering*spark*(1.2+1.93*level)', 'scattering*spark*(1.02+1.52*level)')
  edit('embers/(1.+.078*max(embers.r,max(embers.g,embers.b)))',
       'embers/(1.+.205*auroraPeak(embers))')

  // Feed the existing antialiased silhouettes into the ribbon pass. The
  // ribbon can still catch the rim without painting through the ornaments.
  edit('vec3 bell(vec3 under,vec2 v,float aa,float turn,float flash){',
       'vec3 bell(vec3 under,vec2 v,float aa,float turn,float flash,out float cover){')
  edit('    c=mix(c,silk,1.-smoothstep(-.5*aa,.5*aa,bow));',
       `    cover=1.-smoothstep(-aa,aa,min(min(sd,clapper),min(2.*bow,length(b)-.12)));
    c=mix(c,silk,1.-smoothstep(-.5*aa,.5*aa,bow));`)
  edit('vec3 ornament(vec3 under,vec2 q,float r,vec3 pigment,float seed){',
       'vec3 ornament(vec3 under,vec2 q,float r,vec3 pigment,float seed,out float cover){')
  edit('return bell(c,v,aa,turn,flash);', 'return bell(c,v,aa,turn,flash,cover);')
  edit('c=mix(c,skin,alpha);', 'cover=alpha;\n    c=mix(c,skin,alpha);')
  edit('vec3 crown(vec3 c,vec2 p){',
       'vec3 crown(vec3 c,vec2 p,out float enamelMask){\n    enamelMask=0.;')
  edit('vec3 glass=ornament(c,ball,ballR,coat,ballSeed);\n        c=mix(c,glass,1.-smoothstep(.46,.91,loose));',
       `vec3 glass=ornament(c,ball,ballR,coat,ballSeed,enamelMask);
        float opacity=1.-smoothstep(.46,.91,loose);
        enamelMask*=opacity;
        c=mix(c,glass,opacity);`)
  edit('vec3 front=crown(c,tree);', 'float enamelMask;\n        vec3 front=crown(c,tree,enamelMask);')
  edit('c+=thread(tree)*visible*(1.-.51*fall);',
       `vec3 garland=thread(tree)*visible*(1.-.51*fall);
        c+=garland*(1.-.86*enamelMask)/(1.+.085*auroraPeak(garland));`)
  edit('12.4+h1(seed*27.)*11.8', '12.+h1(seed*27.)*10.4')
  edit('max(rect.x,rect.y)))*1.84', 'max(rect.x,rect.y)))*1.4')
  edit('(.26+flash*3.4)', '(.19+flash*2.22)')

  // Retain narrow glints at show resolution. Broaden them in the editor
  // while keeping their integrated light stable as the preview is resized.
  edit('float core=gcurve(d/(.95+.24*level));',
       `float width=.95+.24*level;
    float lineWidth=max(width,.76*pixelSize);
    float core=gcurve(d/lineWidth)*(width/lineWidth);`)
  edit('.25*gcurve(d/3.7)+.089*gcurve(d/(13.*scale))',
       '.17*gcurve(d/3.7)+.054*gcurve(d/(13.*scale))')
  edit('mask*(.91+.68*loose)', 'mask*(.81+.44*loose)')
  edit('c+=gold*(.72+.27*pulse)*gcurve(q.y/1.05)*gcurve(q.x/165.);',
       `float lineWidth=max(1.05,.76*pixelSize);
    c+=gold*(.37+.17*pulse)*gcurve(q.y/lineWidth)*(1.05/lineWidth)*gcurve(q.x/123.);`)
  edit('.079+.22*level*level+.075*bar)+rays*.28',
       '.056+.155*level*level+.075*bar)+rays*.17')
  edit('(.135+.68*level)*fall*gcurve(beam.y/2.4)*gcurve(beam.x/412.)',
       '(.096+.45*level)*fall*gcurve(beam.y/2.4)*gcurve(beam.x/355.)')

  // The orbit is sampled one cell at a time. Ease the edge of each star
  // before its random seed changes, especially on tangential trails.
  edit('vec2 v=(fract(uv)-.16-.68*n.xy)*l;',
       `vec2 cell=fract(uv);
        vec2 v=(cell-.16-.68*n.xy)*l;
        vec2 edge=min(cell,1.-cell);`)
  edit('float flux=sq(glow(tail,size))*(1.-smoothstep(.16,.36,length(v)/l));',
       `float flux=sq(glow(tail,size))*(1.-smoothstep(.16,.36,length(v)/l));
        flux*=smoothstep(0.,.10,min(edge.x,edge.y));`)
  edit('(.073+1.75*gain+.32*farArm)', '(.073+1.49*gain+.28*farArm)')

  // Keep near snow legible in the dark sky and out of the luminous detail.
  edit('snow(p,166.,.18,23.,10.)*.23', 'snow(p,166.,.18,23.,10.)*.15')
  edit('snow(p+vec2(0.,43.),242.,.17,356.,19.)*.125',
       'snow(p+vec2(0.,43.),242.,.17,356.,19.)*.078')
  edit(`c+=snow(p,137.,.52,93.,2.4)*(.31+.57*level);
    c+=snow(p,301.,.33,65.,16.)*.24;
    c+=flakes(p)*(1.-.91*loose);`,
       `float air=1.-.74*smoothstep(.075,.78,auroraPeak(c));
    c+=air*(snow(p,137.,.52,93.,2.4)*(.29+.51*level)
           +snow(p,301.,.33,65.,16.)*.16+flakes(p)*(1.-.91*loose));`)
  return crlf ? source.replace(/\n/g, '\r\n') : source
}
