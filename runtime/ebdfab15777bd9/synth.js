// Studio step voices. Render a seamless bar to a portable mono PCM WAV clip.
(()=>{
 const SR=24000;
 function pcm(audio){
  const n=audio.length,buf=new ArrayBuffer(44+n*2),v=new DataView(buf);
  function s(at,str){for(let i=0;i<str.length;i++)v.setUint8(at+i,str.charCodeAt(i));}
  const l=(at,x)=>v.setUint32(at,x,true),w=(at,x)=>v.setInt16(at,x,true);
  s(0,'RIFF');l(4,36+2*n);s(8,'WAVEfmt ');l(16,16);w(20,1);w(22,1);l(24,SR);l(28,SR*2);w(32,2);w(34,16);s(36,'data');l(40,n*2);
  for(let i=0;i<n;i++)w(44+i*2,Math.round(32767*Math.tanh(audio[i])));
  const a=new Uint8Array(buf);let out='';
  for(let i=0;i<a.length;i+=16032)out+=String.fromCharCode(...a.subarray(i,i+16032));
  return 'data:audio/wav;base64,'+btoa(out);
 }
 function synth(seq,bpm){
  const voice=seq.voice,bar=Math.round(SR*240/bpm),wave=new Float32Array(bar);
  const swing=Math.min(1,Math.max(0,seq.swing||0));
  let seed=1791;
  const noise=()=>((seed=Math.imul(seed,16807)>>>0)/2147483648)-1;
  seq.steps.forEach((note,index)=>{
   if(!note)return;
   const start=Math.round(bar*(index+(index%2)*swing*.5)/16),freq=440*2**((note-69)/12);
   const tilt=index%4===0?1:index%2?.7:.86;
   const span=SR*({bell:2.4,felt:1.9,bass:.56,kick:.53,snare:.4,hat:.18,pluck:.95})[voice];
   let last=0;
   for(let i=0;i<span;i++){
    const t=i/SR,phase=2*Math.PI*t*freq,s=Math.sin,d=Math.exp;
    let a=0,noise0=noise(),hi=noise0-last;last=noise0;
    if(voice==='bell')a=.105*(s(phase)*d(-3.3*t)+.49*s(phase*2.008)*d(-5*t)+.27*s(phase*3.99)*d(-11*t));
    if(voice==='felt')a=.119*(s(phase)+.25*s(2.001*phase)+.18*s(phase*1.0033)+.3*s(3.002*phase)*d(-6*t))*d(-3*t)*(1-d(-160*t));
    if(voice==='bass')a=.21*Math.tanh(1.3*s(phase)+.32*s(phase*2)+.19*s(3*phase))*d(-5.6*t)*(1-d(-280*t));
    if(voice==='pluck')a=.117*s(phase+1.85*d(-13*t)*s(phase*2.004))*d(-6.2*t);
    if(voice==='kick')a=.32*(s(2*Math.PI*(49*t+2.55*(1-d(-55*t))))*d(-10*t)+.16*noise0*d(-360*t));
    if(voice==='snare')a=.167*(.78*noise0*d(-21*t)+.72*s(1140*t)*d(-28*t));
    if(voice==='hat')a=.074*hi*d(-44*t);
    wave[(i+start)%bar]+=a*tilt*Math.min(1,i/21,(span-i)/480);
   }
  });
  return {src:pcm(wave),bars:1,seq:{voice,steps:seq.steps.slice(),swing}};
 }
 const hues=['#9ee6c6','#9bbfee','#f1bb82','#f0a0ae','#b1a4f4','#9adee4','#d7dc85','#e39376'];
 const roles=['kit','steps','sleigh','bass','harp','rhodes','stars'];
 const tracks=['Pulse','Brush','Tick','Bass','Reeds','Keys','Air'].map((name,i)=>({
  name, id:'rain-'+(i+1), role:roles[i],gain:0,color:hues[i]
 }));
 function after(){
  const scenes=['Night Bus','Wet Glass','Crosswalk','Home'].map((name,r)=>{
   const root=[38,35,43,33][r],n=root+24;
   function clip(voice,idx,notes=[48]){
    const steps=Array(16).fill(0);
    idx.forEach((x,i)=>steps[x]=notes[i%notes.length]);
    return synth({voice,steps},96);
   }
   return {name,bars:[8,10,8,12][r],clips:[
    clip('kick',r===1?[0,7,10]:r===3?[0,10]:[0,6,8,14]),
    r===3?null:clip('snare',[4,12]),
    clip('hat',r===2?[2,5,6,9,10,14,15]:[2,6,10,14]),
    clip('bass',[0,6,10,15],[root,root+12,root+7,root+5]),
    clip('pluck',[2,5,7,10,14],[n,n+7,n+12,n+2,n+(r===1?3:4)]),
    clip('felt',[0,3,6,9,12],[n-12,n-5,n+2,n,n+7]),
    r===1?null:clip('bell',r===3?[6]:[3,11],[n+12,n+7])
   ]};
  });
  return {name:'After Rain',bpm:96,tracks:tracks.map(t=>({...t})),scenes,follow:'cycle',visual:'deck',looks:[[.36,.3,.3,.38],[.46,.72,.45,.24],[.59,.51,.58,.65],[.25,.42,.5,.39]]};
 }
 window.PFVoices={synth,after,hues};
})();
