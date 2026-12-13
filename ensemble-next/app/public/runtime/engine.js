// Patternflow Ensemble • all launches use the audio device clock. No wall-clock playback.
(() => {
'use strict';
const minmax=(x,a,b)=>Math.max(a,Math.min(b,x));
const playable=scene=>scene?.clips.some(c=>c&&(c.chance??1)>0);
const ornaments=new Set(['silk','stars','sleigh','steps','harp','reed']);
// When tempos differ, hand off the rhythmic stems before the other layers.
// Retain each deck's own pitch, clock, reverb tails and channel automation.
function rhythmic(track,profile){
 if(profile==='neon')return ['neon-0','neon-1','neon-2','neon-4','neon-7'].includes(track.id);
 if(profile==='orbit')return track.macro===3;
 return ['kit','sleigh','steps'].includes(track.role);
}
function envelope(param,start,end,fn){
 // Short ramps support an immediate Stop even partway through a scheduled fade.
 param.cancelScheduledValues(start);
 param.setValueAtTime(fn(0),start);
 for(let n=1;n<=48;n++)param.linearRampToValueAtTime(fn(n/48),start+(end-start)*n/48);
}
function lift(t){
 // The two gains sum to at most 1.28, including at the crossover.
 const gain=Math.sin(t*Math.PI/2);
 return gain*(1-.10*Math.sin(t*Math.PI));
}
function rhythm(t){
 const u=minmax((t-.39)/.42,0,1);
 return u*u*(3-2*u);
}
const passes=scene=>minmax(scene.repeats??1,1,16);
function follow(pack,i){
 const value=pack.scenes[i]?.follow;
 return !value||value==='inherit'?pack.follow:value;
}
function timing(buf,clip,bpm){
 const offset=buf.duration*(clip.trimStart??0),end=buf.duration*(clip.trimEnd??1);
 const rate=(end-offset)*bpm/(240*clip.bars);
 if(!Number.isFinite(rate)||offset<0||end>buf.duration||end-offset<.02||rate<.02||rate>32)
  throw Error('Adjust trim or bar count to fit the loop length.');
 return {offset,end,rate};
}
// Each decode belongs to just one slot. Soften both sides of a custom cut
// once, leaving the embedded source and seamless full-length loops intact.
function fadeCuts(buf,span){
 if(!span.offset&&span.end===buf.duration)return;
 const left=Math.round(span.offset*buf.sampleRate),right=Math.round(span.end*buf.sampleRate);
 const n=Math.min(Math.round(.004*buf.sampleRate),Math.floor((right-left)/3));
 for(let i=0;i<buf.numberOfChannels;i++){
  const x=buf.getChannelData(i);
  for(let j=0;j<n;j++){
   const a=.5-.5*Math.cos(Math.PI*j/n);
   x[left+j]*=a;x[right-j-1]*=a;
  }
 }
}
function bytes(url){
 const i=url.indexOf(',');
 if(i<0||!url.startsWith('data:audio/'))throw Error('Check the audio format.');
 const s=atob(url.slice(i+1)),u=new Uint8Array(s.length);
 for(let n=0;n<s.length;n++)u[n]=s.charCodeAt(n);
 return u.buffer;
}
class Transport {
 constructor({onBeat=()=>{},onState=()=>{},onError=()=>{}}={}){
  Object.assign(this,{onBeat,onState,onError,playing:false,busy:false,ctx:null,rev:0,
   pack:null,idx:0,start:0,last:-1,mixer:null,buffers:new Map(),next:null,queued:null,manual:null,turn:0});
  this.knobs=[.495,.15,.5,.60];
 }
 async unlock(){
  if(!this.ctx)this.ctx=new AudioContext({latencyHint:'interactive'});
  if(this.ctx.state!=='running')await this.ctx.resume();
  if(this.ctx.state!=='running')throw Error('Check your audio output and press Play again.');
 }
 async decode(src){
  return this.ctx.decodeAudioData(bytes(src));
 }
 get bar(){return 240/this.pack.bpm}
 get position(){
  if(!this.playing)return {bar:1,beat:0,progress:0};
  const t=Math.max(0,this.ctx.currentTime-this.start)/this.bar,n=this.pack.scenes[this.idx].bars;
  const repeats=passes(this.pack.scenes[this.idx]);
  return {bar:Math.floor(t)%n+1,beat:Math.floor(t*4)%4,progress:(t%n)/n,
   pass:Math.floor(t/n)%repeats+1,repeats};
 }
 async buffersFor(i){
  if(this.visualOnly)return [];
  if(this.buffers.has(i))return this.buffers.get(i);
  const clips=this.pack.scenes[i].clips,rev=this.rev;
  const job=(async()=>{
   const row=[];
   for(let n=0;n<clips.length;n+=2){
    if(this.rev!==rev)throw Error('Cancelled');
    const decoded=await Promise.all(clips.slice(n,n+2).map(async(c,j)=>{
     if(!c||c.chance===0)return null;
     let b;
     try{
      b=await this.decode(c.src);
      if(b.duration<.02||b.duration>720)throw Error();
     }catch(_){throw Error('Cannot decode audio in scene '+(i+1)+', track '+(n+j+1)+'.');}
     if(this.rev!==rev)throw Error('Cancelled');
     let span;
     try{span=timing(b,c,this.pack.bpm);}
     catch(e){throw Error('Scene '+(i+1)+', track '+(n+j+1)+'. '+e.message);}
     fadeCuts(b,span);
     return {buf:b,bars:c.bars,...span,chance:c.chance??1};
    }));
    row.push(...decoded);
   }
   return row;
  })();
  this.buffers.set(i,job);
  try{return await job;}catch(e){if(this.buffers.get(i)===job)this.buffers.delete(i);throw e;}
 }
 makeGroup(i,buffers,at){
  const ctx=this.ctx,group={i,at,nodes:[]};
  if(this.visualOnly)return group;
  this.mixer.sync?.(at);
  // Roll per launch, not per timer tick. A sparse row can never go silent
  // by accident. If all rolls miss, retain the most likely enabled part.
  const enabled=buffers.map(c=>c&&((c.chance??1)===1||Math.random()<c.chance));
  if(!enabled.some(Boolean)){
   let best=-1;
   buffers.forEach((b,j)=>{if(b&&(b.chance??1)>(buffers[best]?.chance??0))best=j;});
   if(best<0)throw Error('No active clips in this scene.');
   enabled[best]=true;
  }
  try{
   buffers.forEach((clip,j)=>{
    if(!enabled[j])return;
    const s=ctx.createBufferSource(),g=ctx.createGain();
    const {offset,end,rate}=clip.rate?clip:timing(clip.buf,clip,this.pack.bpm);
    s.buffer=clip.buf;s.loop=true;s.loopStart=offset;s.loopEnd=end;
    // Constant-duration clips are rate-matched to their declared bar count.
    s.playbackRate.value=rate;
    s.connect(g);g.connect(this.stems?.[j]||this.mixer.inputs[j]);
    const amount=follow(this.pack,i)==='wander' && this.turn>0 && ornaments.has(this.pack.tracks[j].role)
      ?.73+.27*Math.random():1;
    g.gain.value=0;g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(amount,at+.009);
    s.onended=()=>{s.disconnect();g.disconnect();s.buffer=null;};
    group.nodes.push({s,g,amount,track:j});s.start(at,offset);
   });
  }catch(e){this.fade(group,ctx.currentTime);throw e;}
  return group;
 }
 fade(group,at,now=false,provisional=false){
  if(!group)return;
  for(const {s,g,amount} of group.nodes){
   const param=g.gain;
   if(now){param.cancelScheduledValues(at);param.setValueAtTime(at<=group.at?0:param.value,at);}
   else param.setValueAtTime(amount,at);
   param.linearRampToValueAtTime(0,at+.028);
   if(!provisional)try{s.stop(at+.035);}catch(_){}
  }
 }
 setKnobs(k){
  if(!k.some((v,i)=>Math.abs(v-this.knobs[i])>1e-5) && !this.knobsDirty)return;
  this.knobs=k.slice();this.knobsDirty=false;
  if(this.mixer)this.mixer.setKnobs(this.knobs);
 }
 apply(){if(this.mixer)this.mixer.setMix(this.pack.mix);}
 setAudible(on){
  this.muted=!on;
  if(!this.monitor)return;
  const level=this.monitor.gain,now=this.ctx.currentTime;
  const v=level.value;
  level.cancelScheduledValues(now);level.setValueAtTime(v,now);
  level.linearRampToValueAtTime(on?1:0,now+.35);
 }
 async prime(pack,i=0,knobs=pack.knobs||this.knobs){
  if(this.busy||this.playing||!this.ctx)throw Error('A free player and audio clock are required.');
  const rev=++this.rev;
  try{return await this.prepare(pack,i,knobs,rev);}
  catch(e){if(rev!==this.rev)return false;this.stop();throw e;}
 }
 async prepare(pack,i,knobs,rev){
  this.busy=true;this.pack=pack;this.idx=i;this.turn=0;this.failed=new Set();
  this.departing=false;this.knobs=knobs.slice();this.onState();
   this.master=this.ctx.createGain();this.master.gain.value=1;
   this.monitor=this.ctx.createGain();this.monitor.gain.value=this.muted?0:1;
   this.master.connect(this.monitor).connect(this.ctx.destination);
   // A project with no clips still owns a clock for cueing, beat uniforms
   // and two-screen dissolves. It creates no audio sources or effects.
   this.visualOnly=!pack.scenes.some(s=>s.clips.some(Boolean));
   if(this.visualOnly){this.stems=[];this.first=[];return true;}
   this.mixer=new PFMixer(this.ctx,pack.tracks,pack.bpm,this.master,pack.mix?.profile);
   this.stems=pack.tracks.map((track,j)=>{
    if(!rhythmic(track,pack.mix?.profile))return null;
    const level=this.ctx.createGain();level.gain.value=1;
    level.connect(this.mixer.inputs[j]);return level;
   });
   this.apply();this.mixer.setKnobs(this.knobs);
   const first=await this.buffersFor(i);if(rev!==this.rev)return false;
   if(!first.some(Boolean))throw Error('Empty scene. Add a clip with a nonzero chance in Sound.');
   this.first=first;return true;
 }
 startAt(at,live=true){
  if(!this.busy||!this.first||this.playing)throw Error('The incoming set is not ready.');
  this.start=at;this.last=-1;
  this.group=this.makeGroup(this.idx,this.first,at);
  this.first=null;this.playing=true;this.busy=false;
  if(live){this.plan();this.timer=setInterval(()=>this.tick(),36);}
  this.onState();
 }
 async play(pack,i=0){
  if(this.busy||this.playing)return;
  const rev=++this.rev;
  this.busy=true;this.idx=i;this.pack=pack;this.onState();
  try{
   await this.unlock();if(rev!==this.rev)return;
   if(await this.prepare(pack,i,this.knobs,rev)&&rev===this.rev)this.startAt(this.ctx.currentTime+.09);
  }catch(e){if(rev===this.rev){this.stop();this.onError(e);}}
 }
 crossfade(next,bars=2,live=true){
  if(!this.playing||this.departing||next.ctx!==this.ctx||![1,2,4].includes(bars))
   throw Error('Choose a ready set and a fade of 1, 2 or 4 bars.');
  const bar=this.bar,now=this.ctx.currentTime;
  const start=this.start+Math.max(1,Math.ceil((now+.18-this.start)/bar))*bar;
  const end=start+bars*bar;
  // The outgoing deck stays untouched until the new sources have started
  // successfully. The audio device plays out the complete fade, even if the
  // operator tab is backgrounded and animation frames are suspended.
  next.startAt(start,live);
  envelope(next.master.gain,start,end,lift);
  for(const node of next.stems)if(node)envelope(node.gain,start,end,rhythm);
  envelope(this.master.gain,start,end,t=>lift(1-t));
  for(const node of this.stems)if(node)envelope(node.gain,start,end,t=>rhythm(1-t));
  this.departing=true;this.manual=null;
  // Honour any scene already committed to the audio device, but do not
  // schedule a third group while leaving this set.
  if(!this.queued)this.next=null;
  return {start,end};
 }
 restore(){
  if(!this.departing)return;
  this.departing=false;
  const now=this.ctx.currentTime;
  for(const node of [this.master,...this.stems])if(node){
   const level=node.gain,at=level.value;
   level.cancelScheduledValues(now);level.setValueAtTime(at,now);
   level.linearRampToValueAtTime(1,now+.12);
  }
  if(this.playing&&!this.queued)this.plan();
 }
 stop(){
  this.rev++;clearInterval(this.timer);
  const m=this.mixer,master=this.master,monitor=this.monitor,stems=this.stems||[];
  if(this.ctx){
   const now=this.ctx.currentTime;
   this.fade(this.group,now,true);this.fade(this.queued?.group,now,true);
   if(master){
    const level=master.gain,v=level.value;
    level.cancelScheduledValues(now);level.setValueAtTime(v,now);level.setTargetAtTime(0,now,.024);
    setTimeout(()=>{m?.dispose();master.disconnect();monitor?.disconnect();for(const node of stems)node?.disconnect();},165);
   }
  }
  this.group=this.master=this.next=this.queued=this.manual=this.mixer=null;
  this.first=this.stems=this.monitor=null;this.departing=this.visualOnly=false;
  this.playing=this.busy=false;this.last=-1;this.buffers.clear();this.onState();
 }
 choose(){
  const p=this.pack,n=p.scenes.length,mode=follow(p,this.idx);
  if(mode==='hold'||n===1)return null;
  const choices=p.scenes.map((s,i)=>i).filter(i=>i!==this.idx&&!this.failed.has(i)&&
   (this.visualOnly||playable(p.scenes[i]))&&(p.scenes[i].probability??1)>0);
  if(!choices.length)return null;
  const eligible=choices.filter(i=>(p.scenes[i].probability??1)===1||Math.random()<p.scenes[i].probability);
  if(!eligible.length)return this.idx; // stay one more phrase and roll again
  if(mode==='shuffle'||mode==='wander'&&this.idx%2===1&&Math.random()<.33)
    return eligible[Math.floor(Math.random()*eligible.length)];
  return eligible.find(i=>i>this.idx)??eligible[0];
 }
 plan(i=this.choose(),manual=false){
  if(!this.playing||this.departing)return;
  if(this.queued){
   const now=this.ctx.currentTime;
   if(this.queued.at-now<=.165){if(manual)this.manual=i;return;}
   // A scheduled fade can still be withdrawn. Keep the current loops alive
   // until their replacement has actually crossed the bar line.
   this.fade(this.queued.group,now,true);
   for(const {g} of this.group.nodes)g.gain.cancelScheduledValues(this.queued.at);
   this.queued=this.next=this.manual=null;
  }
  if(i===null){this.next=null;this.onState();return;}
  const now=this.ctx.currentTime;
  const current=this.pack.scenes[this.idx];
  // Repeats let odd-length stems run continuously across phrase boundaries.
  const end=this.start+this.bar*current.bars*passes(current);
  const nextBar=this.start+Math.max(1,Math.ceil((now+.165-this.start)/this.bar))*this.bar;
  const n=this.next={i,at:manual?nextBar:Math.max(nextBar,end),manual};
  this.onState();
  for(const key of this.buffers.keys())if(key!==this.idx&&key!==i)this.buffers.delete(key);
  this.buffersFor(i).then(row=>{if(this.next===n){this.failed.delete(i);n.row=row;}}).catch(e=>this.skip(n,e));
 }
 skip(n,error){
  if(this.next!==n)return;
  this.failed.add(n.i);this.next=null;this.onError(error);
  this.plan();
 }
 select(i){
  if(!this.playing||(!this.visualOnly&&!playable(this.pack.scenes[i])))return;
  this.plan(i,true);
 }
 tick(){
  if(!this.playing)return;
  const now=this.ctx.currentTime;
  if(this.queued && now>=this.queued.at){
   for(const {s} of this.group.nodes)try{s.stop(Math.max(now,this.queued.at+.035));}catch(_){}
   this.idx=this.queued.i;this.start=this.queued.at;this.group=this.queued.group;this.last=-1;
   this.queued=this.next=null;const request=this.manual;this.manual=null;
   request===null?this.plan():this.plan(request,true);this.onState();
  }
  const n=this.next;
  if(n&&!this.queued){
   if(n.at<now+.028)n.at+=this.bar*Math.ceil((now+.04-n.at)/this.bar);
   if(n.row && n.at-now<1.2){
    this.turn++;
    try{
     n.group=this.makeGroup(n.i,n.row,n.at);
     this.fade(this.group,n.at,false,true);this.queued=n;
    }catch(e){this.skip(n,e);}
   }
  }
  const num=Math.floor((now-this.start)*4/this.bar);
  if(num>=0&&num!==this.last){
   this.last=num;
   this.onBeat(this.idx,num%4,(now-this.start-num*this.bar/4)*1000);
  }
 }
}
Transport.timing=timing;
window.PFTransport=Transport;
})();
