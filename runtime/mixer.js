/**
 * Noël Atelier • native Web Audio mixer. Classic script, no worker or assets.
 *
 * const desk = new PFMixer(context, [{ name: 'Vibes', role:'vibes', gain: 0 }, ...], 116, output)
 * source.connect(desk.inputs[i])      // mono or stereo, one input per channel
 * desk.setKnobs([.495, .15, .5, .6])  // Spin, Bloom, Palette, Spark
 * desk.setMix({ tracks: [{ gain: 0, mute: false, solo: false, send: .35 }],
 *               master: -3, mono: true, room: .35, echo: .25, tone: .5, drive: .2 })
 * const { peak, levels, reduction, spectrum } = desk.meters()
 * desk.dispose()                      // caller still owns sources, context, output
 *
 * Gains in setMix are absolute channel levels in dB. Printed stems already
 * include their intended balance. At channel 0 and master -3 the dry trim
 * is unity. For a -19 LUFS dry sum expect roughly -20 to -18 LUFS depending
 * on the arrangement. Final bound is -2.5 dBFS per sample, not dBTP.
 * Peak and post-fader channel meters are linear. Reduction is nonpositive
 * dB. Spectrum is a reused 512-bin Uint8Array from DC to Nyquist.
 * Both setters accept partial updates. Role presets are explicit, independent
 * of the track name and position. Neutral channels can bind macro 1 through 4.
 */
(function (host) {
  'use strict';

  const HOME = [.495, .15, .5, .6];
  const db = d => 10 ** (d / 20);
  const limit = (v, lo, hi, fallback) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
  const unit = (v, fallback) => limit(v, 0, 1, fallback);
  const CEILING = db(-2.5);
  const roles = ['vibes','silk','rhodes','stars','felt','kit','bass','sleigh','steps','harp','reed'];
  // Atelier EQ: high pass, [frequency, dB, Q] bells, or [frequency, dB] shelf.
  const eq = [
    [118,[2900,-1.1,1.24]], [65,[224,-1.45,1],[6300,.45]],
    [106,[325,-1.15,.9],[1280,.8,1.02]], [340,[3550,-1.6,1.3],[7300,-1.25]],
    [74,[315,-.8,1],[6200,.85]], [32,[118,-1.2,1.05],[1900,.65,.8]],
    [32,[61,-1.35,1.15],[155,1.45,.92]], [650,[2440,-2.15,2.8],[6550,-1.45]],
    [157,[455,-1.3,2.1]], [185,[1800,-.85,.92]], [70,[390,-1.15,1],[6200,.6]]
  ];
  // Return weights deliberately keep bass and kick out of the long tails.
  const spaces = [1,.82,.59,1.03,.72,.17,.06,.41,.49,.89,.69];
  const repeats = [.92,.13,.49,.8,.37,.06,0,.19,.54,.9,.47];
  // [macro, dB at minimum, dB at maximum] around the printed home balance.
  const ranges = [
    [0,-4,2], [1,-13,3.8], [2,-1.8,1], [3,-24,3.2], [2,1,-.95],
    null, null, [3,-25,2.8], [0,-19,6.2], [1,-19,6.4], [2,-18,5.6]
  ];

  function bend(k, i, below, above) {
    const h = HOME[i], x = k[i];
    return x < h ? below * (h - x) / h : above * (x - h) / (1 - h);
  }
  function curve(fn) {
    const a = new Float32Array(4097);
    for (let i = 0; i < a.length; i++) a[i] = fn(i / 2048 - 1);
    return a;
  }
  const clip = curve(x => {
    const k = .57, w = CEILING - k, v = Math.abs(x);
    return v <= k ? x : Math.sign(x) * (k + w * Math.tanh((v - k) / w));
  });
  // Web Audio clamps the input to a shaper at +/-1. Reserving 12 dB at the
  // input keeps transient peaks inside the curve without losing small notes.
  function saturate(drive, wet) {
    return curve(x => 4*x*(1-wet) + wet*Math.tanh(4*x*drive)/drive);
  }
  const bass = saturate(db(15), .42), glue = saturate(db(5), .17);
  const kit = saturate(db(4), .29), sleigh = saturate(db(8), .37);
  // Finite stereo room impulse, generated locally. The shared reflections
  // preserve a center image when the two channels are folded to mono.
  const roomCache=new WeakMap();
  function roomImpulse(ctx,large){
    const pair=roomCache.get(ctx)||[];
    roomCache.set(ctx,pair);
    const key=large?1:0;
    if(pair[key])return pair[key];
    const fs=ctx.sampleRate, span=large?2.48:1.03;
    const length=Math.ceil(span*fs),buf=ctx.createBuffer(2,length,fs);
    const left=buf.getChannelData(0),right=buf.getChannelData(1);
    let seed=large?9315:5027;
    const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/2147483648)-1;
    const predelay=large?.048:.019, fall=large?2.14:.92;
    let energy=0;
    for(let j=Math.floor(fs*predelay);j<length;j++){
      const t=Math.max(0,j/fs-predelay);
      const env=(1-Math.exp(-t/(large?.042:.012)))*Math.exp(-6.908*t/fall)
         *Math.min(1,(length-1-j)/(.04*fs));
      const mid=rnd()*.8,side=rnd()*.6;
      left[j]=(mid+side)*env;right[j]=(mid-side)*env;
      energy+=(left[j]**2+right[j]**2)*.5;
    }
    const scale=(large?1.17:.86)/Math.sqrt(energy);
    for(let j=0;j<length;j++){left[j]*=scale;right[j]*=scale;}
    if(!large){
      for(const [t,v] of [[.018,.34],[.024,-.19],[.032,.16],[.041,.14],[.054,-.1]]){
        left[Math.round(fs*t)]+=v;right[Math.round(fs*(t+.0009))]+=v;
      }
    }
    return pair[key]=buf;
  }

  class PFMixer {
    constructor(ctx, tracks, bpm, output) {
      if (!ctx || !Array.isArray(tracks) || !output || output.context !== ctx)
        throw new TypeError('PFMixer requires tracks and an output AudioNode in the same context');
      this.ctx = ctx;
      this.beat = 60 / limit(bpm, 35, 300, 116);
      this.nodes = [];
      this.osc = [];
      this.targets = new WeakMap();
      this.knobs = HOME.slice();
      this.mix = { master:-3, mono:true, room:.35, echo:.25, tone:.5, drive:.2 };
      this.initial = true;
      this.dead = false;
      this.sum = this.gain(1, 2);
      this.roomIn = this.gain(1, 1);
      this.echoIn = this.gain(1);
      this.strips = tracks.map(t => this.strip(t || {}));
      this.inputs = this.strips.map(s => s.input);
      this.buildReturns();
      this.buildMaster(output);
      this.refresh();
      this.initial = false;
      for (const o of this.osc) o.start();
    }

    keep(n) { this.nodes.push(n); return n; }
    gain(v=1, channels=0) {
      const n = this.keep(this.ctx.createGain());
      n.gain.value = v;
      if (channels) {
        n.channelCount = channels;
        n.channelCountMode = 'explicit';
        n.channelInterpretation = 'speakers';
      }
      return n;
    }
    // New control points start from the instantaneous value of the previous
    // exponential. Do not repeatedly re-arm a ramp on unchanged MIDI frames.
    write(p, v, seconds=.022) {
      if (this.targets.get(p) === v) return;
      this.targets.set(p, v);
      if (this.initial || this.ctx.currentTime === 0) p.value = v;
      else p.setTargetAtTime(v, this.ctx.currentTime, seconds);
    }
    filter(src, type, hz, gain=0, q=1) {
      const f = this.keep(this.ctx.createBiquadFilter());
      f.type = type;
      f.frequency.value = Math.min(hz, this.ctx.sampleRate*.46);
      // In Web Audio only lowpass/highpass express Q in dB.
      f.Q.value = type === 'lowpass' || type === 'highpass' ? -3.15 : q;
      f.gain.value = gain;
      return src.connect(f);
    }
    contour(src, hp, ...bands) {
      let n = this.filter(src, 'highpass', hp);
      for (const b of bands) n = this.filter(n, b.length === 2 ? 'highshelf' : 'peaking', ...b);
      return n;
    }
    delay(src, seconds) {
      const n = this.keep(this.ctx.createDelay(seconds+.02));
      n.delayTime.value = seconds;
      return src.connect(n);
    }
    shape(src, data, oversample=false) {
      const n = this.keep(this.ctx.createWaveShaper());
      n.curve = data;
      // Only oversample the serial bus. Parallel stems must stay aligned.
      if (oversample) n.oversample = '2x';
      return src.connect(n);
    }
    tap(src, size) {
      const n = this.keep(this.ctx.createAnalyser());
      n.fftSize = size;
      n.smoothingTimeConstant = .72;
      src.connect(n);
      return { n, data:new Float32Array(size), hold:0 };
    }
    strip(t) {
      const role = roles.indexOf(t.role);
      const s = {
        role, macro:Math.round(limit(t.macro,0,4,0))-1, gain:limit(t.gain,-60,12,0), solo:!!t.solo, mute:!!t.mute, send:unit(t.send,.35),
        input:this.gain(), fader:this.gain(), room:this.gain(), echo:this.gain()
      };
      let n = eq[role] ? this.contour(s.input,...eq[role]) : s.input;
      if ([0,1,2,4].includes(role)) {
        s.color = n = this.filter(n,'lowpass',12000);
      }
      if ([0,1,4].includes(role)) {
        // One LFO for both channels. No panning or polarity inversion.
        s.lfo = this.keep(this.ctx.createOscillator());
        this.osc.push(s.lfo);
        s.depth = this.gain(0);
        n = n.connect(this.gain());
        s.lfo.connect(s.depth).connect(n.gain);
      }
      if (role === 6 || role === 5 || role === 7) {
        n = this.shape(n.connect(this.gain(.25)), role === 6 ? bass : role === 5 ? kit : sleigh);
      }
      // Channel tone controls are post-character, pre-send. At 20 kHz the
      // lowpass is bypassed by placing its corner exactly at Nyquist.
      s.low = this.filter(n,'lowshelf',145);
      s.mid = this.filter(s.low,'peaking',1350,0,.86);
      s.high = this.filter(s.mid,'highshelf',5700);
      s.cutoff = n = this.filter(s.high,'lowpass',20000);
      s.cutoff.frequency.value = this.ctx.sampleRate/2;
      n.connect(s.fader);
      s.fader.connect(this.sum);
      s.fader.connect(s.room).connect(this.roomIn);
      s.fader.connect(s.echo).connect(this.echoIn);
      s.meter = this.tap(s.fader, 1024);
      if (role === 8) {
        const tick = this.delay(s.echo, this.beat / 4);
        const band = this.filter(this.filter(tick,'highpass',460),'lowpass',4600);
        s.reply = this.gain();
        s.repeat = this.gain(.13);
        band.connect(s.reply).connect(this.sum);
        band.connect(s.repeat).connect(tick);
      }
      return s;
    }

    buildReturns() {
      const echo = this.delay(this.echoIn,this.beat*.75);
      const m = this.filter(this.filter(echo,'highpass',390),'lowpass',5150);
      this.feedback = this.gain(.17);
      this.echoWet = this.gain();
      m.connect(this.feedback).connect(echo);
      this.shape(m.connect(this.gain(.25)),kit).connect(this.echoWet).connect(this.sum);

      // No reverb output is routed back to a delay or to its own input.
      // Crossfade two finite responses without reloading impulse buffers.
      const tail=this.contour(this.roomIn,235,[415,-1.6,1.04],[5100,-1.7]);
      this.roomColor=this.filter(tail,'lowpass',4650);
      this.roomWet=this.gain();
      const chamber=large=>{
        const ir=this.keep(this.ctx.createConvolver());
        ir.normalize=false;
        ir.buffer=roomImpulse(this.ctx,large);
        const level=this.gain(0);
        this.roomColor.connect(ir).connect(level).connect(this.roomWet);
        return level;
      };
      this.nearRoom=chamber(false);
      this.farRoom=chamber(true);
      this.roomWet.connect(this.sum);
    }

    buildMaster(output) {
      // Parallel unity-sum crossfade between L/R and (L+R)/2 duplicated.
      this.fold = this.gain(1,1);
      this.wide = this.gain(0,2);
      const bus = this.gain(1,2);
      this.sum.connect(this.fold).connect(bus);
      this.sum.connect(this.wide).connect(bus);
      const eqBus = this.contour(bus,25,[272,-.6,.79],[3200,-.45,1.1]);
      this.tilt = this.filter(eqBus,'highshelf',3850);
      this.body = this.filter(this.tilt,'lowshelf',220);
      this.driveIn = this.gain(.25);
      this.driveOut = this.gain(1);
      this.shape(this.body.connect(this.driveIn),glue,true).connect(this.driveOut);
      this.master = this.gain();
      this.driveOut.connect(this.master);
      // Native linked compressor adds automatic makeup. Compensate before
      // the ceiling stage to keep the low-level transfer close to 0 dB.
      const comp = this.comp = this.keep(this.ctx.createDynamicsCompressor());
      comp.threshold.value = -8;
      comp.ratio.value = 4;
      comp.knee.value = 2;
      comp.attack.value = .007;
      comp.release.value = .146;
      this.master.connect(comp);
      const makeup = this.gain(db(-.6 * 7 * .75));
      const bounded = this.shape(comp.connect(makeup),clip);
      this.gate = this.gain(1,2);
      bounded.connect(this.gate);
      this.spectrum = new Uint8Array(512);
      this.analysis = this.tap(this.gate,1024).n;
      this.analysis.minDecibels = -91;
      this.analysis.maxDecibels = -22;
      this.analysis.smoothingTimeConstant = .76;
      const split = this.keep(this.ctx.createChannelSplitter(2));
      this.gate.connect(split);
      this.outputMeters = [0,1].map(i => {
        const one = this.gain(1,1);
        split.connect(one,i,0);
        return this.tap(one,2048);
      });
      this.gate.connect(output);
      this.meterTime = this.ctx.currentTime;
    }

    setKnobs(values) {
      if (this.dead || !values) return;
      for (let i=0;i<4;i++) this.knobs[i] = unit(values[i],this.knobs[i]);
      this.refresh();
    }
    setMix(state) {
      if (this.dead || !state) return;
      const m = this.mix;
      for (const k of ['drive','room','echo','tone']) m[k] = unit(state[k],m[k]);
      m.master = limit(state.master,-90,12,m.master);
      if (typeof state.mono === 'boolean') m.mono = state.mono;
      if (Array.isArray(state.tracks)) state.tracks.forEach((a,i) => {
        const s = this.strips[i];
        if (!a || !s) return;
        s.gain = limit(a.gain,-90,18,s.gain);
        s.send = unit(a.send,s.send);
        for (const key of ['low','mid','high']) if (Number.isFinite(a[key]))
          this.write(s[key].gain,limit(a[key],-12,12,0),.02);
        if (Number.isFinite(a.cutoff)) {
          const hz = a.cutoff >= 20000 ? this.ctx.sampleRate/2 : Math.min(this.ctx.sampleRate*.48,Math.max(120,a.cutoff));
          this.write(s.cutoff.frequency,hz,.023);
        }
        if (typeof a.mute === 'boolean') s.mute = a.mute;
        if (typeof a.solo === 'boolean') s.solo = a.solo;
      });
      this.refresh();
    }
    refresh() {
      const k = this.knobs, m = this.mix, anySolo = this.strips.some(s => s.solo);
      for (const s of this.strips) {
        const r = s.role, map = ranges[r];
        const delta = map ? bend(k,...map) : r < 0 && s.macro>=0 ? bend(k,s.macro,-6,2.5) : 0;
        const open = !(s.mute || (anySolo && !s.solo));
        this.write(s.fader.gain,open && s.gain > -60 ? db(Math.min(15,s.gain+delta)) : 0,.013);
        this.write(s.room.gain, s.send*(spaces[r] ?? .72));
        this.write(s.echo.gain, s.send*(repeats[r] ?? .52));
        if (s.lfo) {
          const rate = .5 * 16**k[0];
          this.write(s.lfo.frequency,rate*(r===0 ? 1 : r===1 ? .5 : .75),.032);
          this.write(s.depth.gain,(r===0 ? .34 : r===1 ? .15 : .23)*k[0]**1.65);
        }
        if (s.color) {
          const min = r===4 ? 910 : 680;
          const hz = k[2] < .5 ? min*(9700/min)**(2*k[2]) : 9700+8600*(k[2]-.5);
          this.write(s.color.frequency,Math.min(this.ctx.sampleRate*.46,hz),.028);
        }
        if (s.reply) {
          this.write(s.reply.gain, m.echo*(.26+1.54*k[0]));
          this.write(s.repeat.gain,.06+.26*k[0]);
        }
      }
      const bloom=bend(k,1,0,1);
      const space=Math.PI*.5*(.07+.8*k[1]);
      this.write(this.nearRoom.gain,Math.cos(space),.05);
      this.write(this.farRoom.gain,Math.sin(space),.05);
      this.write(this.roomColor.frequency,Math.min(this.ctx.sampleRate*.42,3000+3150*k[2]),.05);
      this.write(this.feedback.gain,.06+.355*k[0],.041);
      this.write(this.echoWet.gain,m.echo*(.64+.73*k[0]),.025);
      this.write(this.roomWet.gain,m.room*(.84+.18*k[1]),.031);
      this.write(this.tilt.gain,(m.tone-.5)*8.4);
      this.write(this.body.gain,(.5-m.tone)*3.2);
      const drive = db((m.drive-.2)*9);
      this.write(this.driveIn.gain,.25*drive);
      this.write(this.driveOut.gain,1/drive);
      this.write(this.fold.gain,m.mono ? 1 : 0,.014);
      this.write(this.wide.gain,m.mono ? 0 : 1,.014);
      const extra = .35*bend(k,0,0,1)+.4*bloom+.25*bend(k,3,0,1);
      this.write(this.master.gain,m.master<=-60 ? 0 : db(m.master+3-.6*extra*extra));
    }

    meters() {
      const levels = new Array(this.strips.length).fill(0);
      if (this.dead) return { peak:0, levels, reduction:0, spectrum:this.spectrum };
      const t = this.ctx.currentTime;
      const fall = Math.exp(-Math.max(0,t-this.meterTime)*5.2);
      this.meterTime = t;
      const peakOf = a => {
        a.n.getFloatTimeDomainData(a.data);
        let peak = a.hold * fall;
        for (let j=0;j<a.data.length;j++) peak = Math.max(peak,Math.abs(a.data[j]));
        a.hold = peak;
        return peak;
      };
      for (let i=0;i<levels.length;i++) levels[i] = peakOf(this.strips[i].meter);
      const peak = Math.max(peakOf(this.outputMeters[0]),peakOf(this.outputMeters[1]));
      this.analysis.getByteFrequencyData(this.spectrum);
      return { peak, levels, reduction:Math.min(0,this.comp.reduction), spectrum:this.spectrum };
    }
    dispose() {
      if (this.dead) return;
      this.dead = true;
      this.spectrum.fill(0);
      const close = () => {
        for (const node of this.nodes) node.disconnect();
        this.nodes.length = 0;
      };
      const running = this.ctx.state === 'running';
      const now = this.ctx.currentTime;
      if (running) this.gate.gain.setTargetAtTime(0,now,.005);
      for (const o of this.osc) o.stop(now + (running ? .05 : 0));
      if (running) setTimeout(close,70);
      else close();
    }
  }

  host.PFMixer = PFMixer;
})(window);

