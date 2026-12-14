import {writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'

// B: three offset panels with one bank of knobs. The front panel and
// knob positions follow the 236 × 220 Patternflow mark.
const dark='#101012', paper='#f4efe6', live='#e8552e'
const backs=[[0,0,110,18],[0,18,39,202],[56,32,110,18],[56,50,39,202]]
const front=[112,64,110,220]
const dots=[[276,88],[330,88],[276,142],[330,142]]
const iconBox=[-34,-66,416,416]
const rect=([x,y,w,h])=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'"/>'
export function markSVG(ink=paper,icon=false){
 const box=icon?iconBox:[0,0,348,284]
 return [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+box.join(' ')+'">',
  '  <title>Patternflow Ensemble</title>',
  ...(icon?['  <g fill="'+dark+'">'+rect(iconBox)+'</g>']:[]),
  '  <g fill="'+ink+'">',
  ...backs.map(r=>'    '+rect(r)),
  ...dots.map(([x,y])=>'    <circle cx="'+x+'" cy="'+y+'" r="18"/>'),
  '  </g>',
  '  <g fill="'+live+'">'+rect(front)+'</g>',
  '</svg>',''
 ].join('\n')
}

export const marks={'mark.svg':markSVG(),'mark-ink.svg':markSVG(dark),'icon.svg':markSVG(paper,true)}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 for(const [name,svg] of Object.entries(marks))await writeFile(new URL('../public/'+name,import.meta.url),svg)
}

// PNG scanlines with a zero filter byte. Supersample the small knobs.
export function markPixels(n){
 const [left,top,width]=iconBox, step=width/n
 const [bg,ink,accent]=[dark,paper,live].map(hex=>Buffer.from(hex.slice(1),'hex'))
 const pixels=Buffer.alloc(n*(1+4*n))
 const inside=(x,y,[l,t,w,h])=>x>=l&&x<l+w&&y>=t&&y<t+h
 for(let i=0;i<n;i++)for(let j=0;j<n;j++){
  let count=0, lit=0
  for(let dy=.125;dy<1;dy+=.25)for(let dx=.125;dx<1;dx+=.25){
   const x=(j+dx)*step+left, y=(i+dy)*step+top
   if(inside(x,y,front))lit++
   else if(x<166?backs.some(r=>inside(x,y,r)):dots.some(([cx,cy])=>(x-cx)**2+(y-cy)**2<=18**2))count++
  }
  const z=i*(4*n+1)+j*4+1
  for(let ch=0;ch<3;ch++)pixels[z+ch]=Math.round((bg[ch]*(16-count-lit)+ink[ch]*count+accent[ch]*lit)/16)
  pixels[z+3]=255
 }
 return pixels
}
