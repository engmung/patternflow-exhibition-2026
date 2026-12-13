"""Neon Shift · a live synth score. Run with an output folder as argument.

All instruments, percussion, transients and spaces are synthesized here.
Python, NumPy, SciPy and FFmpeg with libvorbis are required.
"""
import os
os.environ['OPENBLAS_NUM_THREADS']='1'
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import json, subprocess, sys
import numpy as np
from scipy import signal, ndimage

SR=44100
BPM=108
BEAT=60/BPM
STEP=6125
assert SR*BEAT==4*STEP
TAU=np.pi*2
OUT=Path(sys.argv[1])

# Two moving inner voices over a low pedal, centred on F sharp.
# Each scene supplies its own chord rhythm, bass cell and lead phrases.
# A number in a melody is a sixteenth, a pitch, then the gate in sixteenths.
HARMONY={
 'f':(30,[49,57,61,64,68]), 'd':(38,[50,57,61,64,66]),
 'a':(33,[49,56,59,64,69]), 'e':(40,[52,56,59,66,71]),
 'b':(35,[50,57,59,61,66]), 'c':(37,[49,56,59,64,68]),
 'g':(32,[47,54,59,63,66]), 's':(37,[49,56,59,63,66]),
 'x':(30,[52,56,59,61,66]), 'u':(33,[49,57,59,62,66]),
 'm':(35,[51,57,61,66,68]), 'z':(30,[49,54,61,66,68])
}
HOOKS=[
 [(0,73,2),(3,76,1),(6,78,4),(12,73,1),(14,71,2)],
 [(2,69,3),(7,68,1),(10,66,3)],
 [(0,64,1),(2,66,1),(6,69,3),(13,73,2)],
 [(0,71,5),(8,68,2),(11,66,1),(14,64,1)],
 [(0,66,3),(4,61,2),(7,64,2),(12,68,3)],
 [(2,61,1),(5,68,2),(8,66,4)],
 [(0,61,5),(8,64,1),(10,66,2),(15,69,1)],
 [(2,66,4),(8,64,2),(11,61,3)],
 [(0,78,4),(6,76,2),(10,73,1),(13,69,2)],
 [(3,71,2),(6,73,2),(9,76,3)],
 [(0,76,2),(3,73,3),(8,71,2),(11,69,2),(14,66,2)],
 [(1,68,3),(6,71,2),(10,73,5)],
 [(0,61,6),(11,59,3)],[(5,64,3),(11,66,4)],[(3,68,4),(10,64,4)],
 [(1,69,1),(4,73,1),(7,78,3),(12,76,1),(14,73,1)],
 [(0,64,2),(4,68,1),(6,71,3),(10,76,2),(14,78,1)],
 [(0,66,5),(7,63,1),(10,61,5)],[(0,71,4),(7,66,1),(11,68,3)],
 [(2,76,2),(6,73,5),(13,68,2)],[(0,61,3),(6,66,8)],[],
]
MOVES=[
 ('Red Line',       'ffddaesc',     [0,1,2,21,10,3,5,11],          .72),
 ('Night Market',   'bbdcffmaes',   [7,6,2,4,0,21,17,9,16,5],     .61),
 ('Low Battery',    'xfudbbsc',     [12,13,21,6,12,21,17,14],     .24),
 ('Overtake',       'fzmaegmfdecs', [15,4,17,10,16,18,9,8,15,16,19,5],.96),
 ('Blue Hour',      'dagcfbeb',     [8,9,18,14,6,7,21,20],         .40),
 ('Switchyard',     'fccdfmgbes',   [4,5,14,2,15,17,21,9,16,11],   .79),
 ('Skyway',         'dfaedbfecsfx', [15,0,10,3,8,9,0,16,19,11,15,4],1.),
 ('Last Car',       'xxabdfsc',     [13,12,14,21,2,7,20,12],       .34)
]

def tvec(d):
    return np.arange(round(SR*d),dtype=np.float64)/SR

def hz(n):
    return 440*2**((n-69)/12)

def ramp(x):
    x=np.clip(x,0,1)
    return x*x*(3-2*x)

def flt(x,cut,kind='lowpass',order=2):
    return signal.sosfilt(signal.butter(order,cut,kind,fs=SR,output='sos'),x)

def add(x,t,wave,level=1.):
    # Negative pickups, long releases and delay tails wrap through the seam.
    start=round(t*STEP)%len(x)
    n=min(len(wave),len(x)-start)
    x[start:start+n]+=level*wave[:n]
    if n<len(wave):x[:len(wave)-n]+=level*wave[n:]

def room(x,decay,wet,rng,gate=0):
    t=tvec(decay)
    ir=flt(rng.standard_normal(len(t)),[380,6280],'bandpass')
    ir*=ramp((t-.013)/.018)*np.exp(-t*6/decay)*ramp((decay-t)/.06)
    if gate:ir*=ramp((gate-t)/.042)
    ir/=np.linalg.norm(ir)
    y=signal.oaconvolve(x,ir)
    y[:len(y)-len(x)]+=y[len(x):]
    return x+wet*y[:len(x)]

def table(partials):
    p=np.arange(4096)*TAU/4096
    y=sum(a*np.sin(k*p) for k,a in enumerate(partials,1))
    return np.r_[y,y[0]]

def wave(table,p):
    idx=(p%1.)*4096
    i=idx.astype('i')
    return table[i]+(table[i+1]-table[i])*(idx-i)

# Rounded saw, pinched pulse and a hollow square. Limit each table to
# the harmonics its octave can play cleanly.
SAW=table([1/i**1.09 for i in range(1,29)])
SQUARE=table([1/i if i%2 else .022/i for i in range(1,17)])
PIN=table([np.sin(.34*i*np.pi)/i**1.07 for i in range(1,19)])

def kick(rng):
    t=tvec(.5)
    p=TAU*(50*t+2.8*(1-np.exp(-t*30))+.45*(1-np.exp(-t*243)))
    y=np.sin(p)+.24*np.sin(2*p)*np.exp(-t*13)
    y+=.42*flt(rng.standard_normal(len(t)),[970,5600],'bandpass')*np.exp(-t*225)
    return np.tanh(1.61*y*np.exp(-t*8.9))*ramp(t/.0012)*ramp((t[-1]-t)/.08)

def clap(rng):
    t=tvec(.45)
    n=rng.standard_normal(len(t))
    grain=flt(n,[900,6700],'bandpass')
    mid=flt(n,[870,1700],'bandpass')
    snaps=sum(np.where(t>a,np.exp(-np.maximum(t-a,0)*230),0.) for a in (0,.009,.017,.028))
    wires=(grain+.62*mid)*(np.exp(-t*14)+.79*snaps)
    shell=np.sin(TAU*(185*t+.64*(1-np.exp(-t*47))))*np.exp(-t*23)
    return np.tanh(.95*shell+.78*wires)*ramp(t/.0009)*ramp((t[-1]-t)/.08)

def hat(rng,open_hat):
    t=tvec(.32 if open_hat else .11)
    noise=rng.standard_normal(len(t))
    metal=sum(np.sin(TAU*t*f) for f in [1847,2303,3442,4184,6080,7133,8273])
    x=flt(noise+.21*metal,[4750,11400],'bandpass')
    return x*np.exp(-t*(18 if open_hat else 60))*ramp(t/.0007)*ramp((t[-1]-t)/.025)

def drum(f):
    t=tvec(.39)
    return np.sin(TAU*(f*t+.9*(1-np.exp(-30*t))))*np.exp(-t*16)*ramp(t/.002)*ramp((t[-1]-t)/.04)

def bass(m,length,edge):
    d=length*BEAT/4
    t=tvec(d+.065)
    p=t*hz(m)+.048*(1-np.exp(-t*50))
    env=ramp(t/.006)*ramp((d+.064-t)/.075)
    if not edge:
        y=np.sin(TAU*p)+.34*np.sin(2*TAU*p)+.18*np.sin(3*TAU*p)
        return np.tanh(y*1.17)*(.55+.45*np.exp(-t*5))*env
    y=wave(SAW,p)+.62*wave(PIN,p*1.006+.12)+.4*wave(SAW,p*.994)
    body=flt(y,320)
    attack=flt(y,2500)-body
    bite=np.sin(TAU*p+2.34*np.exp(-t*16)*np.sin(2*TAU*p))
    teeth=wave(SAW,p*1.5+.043*np.sin(TAU*p*2))+.72*wave(SAW,p*.5-.19)
    growl=flt(np.tanh(1.6*(teeth+y)),[193,1590],'bandpass')
    return np.tanh(body*.81+attack*1.84*np.exp(-t*10)+bite*.38+growl*.98)*env*np.exp(-t*3.1)

def pad(m,d,rng):
    t=tvec(d+.52)
    chord=0
    for ratio in [.994,.9976,1.0001,1.004,1.0065]:
        offset=rng.uniform(0,1)
        p=t*hz(m)*ratio+offset+.11*np.sin(TAU*t*(.29+offset*.33)+offset*TAU)
        chord+=wave(SAW,p)
    y=flt(chord,925)+.31*flt(chord,3350)*(1-np.exp(-t*2))
    return y*ramp(t/.107)*ramp((d+.52-t)/.67)*(.63+.37*np.exp(-t*1.38))

def lead(m,n,previous,mode):
    d=n*BEAT/4
    t=tvec(d+.43)
    f=hz(m)
    glide=np.clip(hz(previous)-f,-f*.14,f*.14)*.019*(1.-np.exp(-t/.019))
    p=t*f+glide+.062*np.sin(TAU*t*5.3)*ramp((t-.12)/.27)
    body=wave(PIN if mode else SQUARE,p)+.73*wave(SAW,p*1.005-.085)
    body+=.52*wave(SAW,p*.497+.12)+.48*wave(PIN,p*.502-.17)
    reed=np.sin(TAU*p+1.55*np.exp(-t*10)*np.sin(2*TAU*p))
    a=flt(body,1210)
    y=a+(.28+.63*np.exp(-t*8))*(flt(body,4050)-a)+reed*.42
    return y*ramp(t/.01)*ramp((d+.41-t)/.43)*(.47+.53*np.exp(-t*8))

def pluck(m):
    t=tvec(.41)
    phase=t*TAU*hz(m)
    x=np.sin(phase+1.89*np.exp(-t*18)*np.sin(phase*2.001))
    x+=.24*np.sin(phase*2.004)+.32*np.sin(phase*.5)
    return x*ramp(t/.003)*np.exp(-t*14)*ramp((.41-t)/.061)

def lift(m,rng):
    t=tvec(2*BEAT)
    n=flt(rng.standard_normal(len(t)),[360,5800],'bandpass')
    rise=ramp(t/(BEAT*1.83))
    phase=hz(m)*np.cumsum(2**rise)/SR
    signal_tone=wave(PIN,phase)+.53*wave(SAW,phase*.993)
    return (n+signal_tone*.52)*rise**2*ramp((2*BEAT-t)/.09)

def control_partials(x):
    """Limit stable reflections in the pads without blunting the attack."""
    n=4096
    freq,_,st=signal.stft(np.pad(x.astype('f'),SR,mode='wrap'),SR,nperseg=n,noverlap=3*n//4)
    lo=np.searchsorted(freq,780)
    bins=st[lo:]
    peak=ndimage.maximum_filter1d(np.abs(bins)*np.sqrt(2),5,axis=0)
    steady=ndimage.maximum_filter1d(ndimage.minimum_filter1d(peak,35,axis=1),35,axis=1)
    limit=np.interp(freq[lo:],[780,852,903,955,1040,1100],[-20,-56,-56,-32,-63,-71])[:,None]
    envelope=ndimage.gaussian_filter(np.minimum(0,limit-20*np.log10(steady+1e-8)),(.8,2.1))
    bins*=10**(envelope/20)
    y=signal.istft(st,SR,nperseg=n,noverlap=3*n//4)[1]
    return y[SR:SR+len(x)].copy()

def render(i):
    name,keys,hooks,power=MOVES[i]
    rng=np.random.default_rng(819+19*i)
    assert len(keys)==len(hooks)
    layers=np.zeros((9,len(keys)*STEP*16),dtype='f')
    kicks,snaps,metal,sub,motor,bed,theme,seq,air=layers
    foot=kick(rng)
    sn=[clap(rng) for _ in range(4)]
    hh=[hat(rng,o) for o in (False,False,False,True,True)]
    toms=[drum(f) for f in (205,164,123,92)]
    # Each bass cell places a different answer around the backbeat.
    patterns=[(0,3,6,7,10,12,14),(0,2,5,8,11,14,15),(2,6,10,14),
              (0,2,3,6,8,10,11,13,14),(0,3,7,10,14),(0,3,5,6,8,11,13,15),
              (0,2,4,6,7,9,10,12,14,15),(0,6,8,11,14)]
    arp=[(0,2,3,4,2,1,4,3),(1,2,4,3,2,4,1,3),(0,3,1,4,3,2,1,3)]
    hits=[(0,6,8,11),(0,3,6,10),(0,10),(0,4,8,12),
          (0,7,10),(0,3,7,8,11),(0,4,8,12),(0,6,10)]
    pump=np.zeros_like(kicks)
    t=tvec(.32)
    duck=ramp(t/.004)*np.exp(-np.maximum(t-.046,0)*13)*ramp((.32-t)/.09)
    cache={}
    previous=61
    for b,(key,hook) in enumerate(zip(keys,hooks)):
        root,notes=HARMONY[key]
        start=16*b
        end=b==len(keys)-1
        fill=b%4==3 or end
        heavy=power>.72
        stroke=hits[i]
        if b%2==1 and i in (0,1,5):stroke=(0,3,8,10,14) if heavy else (0,6,10)
        if fill:stroke=(0,4,8,11) if heavy else (0,6,9)
        for step in stroke:
            pos=start+step
            add(kicks,pos,foot,1. if step%4==0 else .84)
            add(pump,pos-.03,duck)
        for step in ([8] if i in (2,7) else [4,12]):
            add(snaps,start+step+.038,sn[(b+step//4)%4],.97 if step==4 else 1.05)
        if b%2: add(snaps,start+3.12,sn[b%4],.18)
        if fill:
            for j,step in enumerate((12.5,13.5,14,15)):
                add(snaps,start+step,toms[j],.66 if j%2 else .4)
            add(snaps,start+15.53,sn[1],.32)
        for step in range(16):
            if power<.5 and step%4!=2 and (step%2 or not b%2):continue
            if step%2 and rng.random()>power*.72:continue
            opened=step in (6,14) and (b+step//8)%3!=1
            off=.09 if step%2 else .012
            hit=hh[3+b%2 if opened else (step+b)%3]
            add(metal,start+step+off,hit,[.45,.24,.78,.34][step%4]*rng.uniform(.8,1.06))
        if fill and heavy:
            for j in range(3):add(metal,start+14.5+.5*j,hh[1],.5+.1*j)
        for step,length in [(0,5.55),(6,1.75),(8,5.8),(14,1.66)]:
            add(sub,start+step,bass(root,length,False),.78 if step==6 else 1)
        pattern=patterns[i] if b%4!=3 else patterns[(i+3)%8]
        for j,step in enumerate(pattern):
            up=step in (3,7,11,14) if b%2==0 else step in (2,5,10,13)
            note=root+(24 if up else 12)
            if fill and step>=13:note=root+[19,22,24][step-13]
            length=.76 if step+1 in pattern or step==15 else 1.43
            k=(note,length)
            if k not in cache:cache[k]=bass(note,length,True)
            add(motor,start+step+(.065 if step%2 else 0),cache[k],.76 if up else 1)
        for j,note in enumerate(notes):
            add(bed,start-.19+j*.043,pad(note,4*BEAT,rng),[.72,.94,.8,.77,.61][j])
        for step,note,gate in HOOKS[hook]:
            w=lead(note,gate,previous,i in (1,3,5,6))
            add(theme,start+step+(.055 if step%2 else 0),w,.89 if gate==1 else 1.)
            previous=note
        for j,n in enumerate(arp[(b//2+i)%3]):
            note=notes[n]+(12 if j%4 in (0,3) else 0)
            if note not in cache:cache[note]=pluck(note)
            pos=start+j*2+(1.06 if b%2 and j in (1,3,6) else 0.)
            add(seq,pos,cache[note],[.93,.62,.83,.51][j%4])
        if b%2==1:
            add(air,start+8,lift(root+24,rng),1 if fill else .5)
        if b%4==0:
            wash=flt(rng.standard_normal(SR),[1900,8950],'bandpass')
            add(air,start,wash*np.exp(-tvec(1)*6)*ramp(tvec(1)/.012),.53)
    pump=np.minimum(1,pump)
    snaps[:]=room(snaps,.87,.46,rng,.26)
    theme[:]=room(theme,1.37,.16,rng)
    seq[:]+=np.roll(seq,3*STEP)*.30
    air[:]=room(air,1.6,.24,rng)
    targets=[-23.5,-30.9,-36.8,-26.7,-27.2,-27.5,-28.6,-34,-39]
    peaks=[.39,.32,.19,.23,.26,.25,.25,.19,.15]
    for j,s in enumerate(layers):
        x=flt(np.tile(s[:],2),[30,115,2700,29,93,146,161,235,224][j],'highpass')[len(s):]
        x*=1-pump*[0,0,0,.87,.56,.55,.13,.24,.49][j]
        level=targets[j]+(power-.72)*[6,7,8,2,6,-.5,2,6,3][j]
        x*=min(10**(level/20)/np.sqrt(np.mean(x*x)),peaks[j]/np.max(np.abs(x)))
        if j in (4,5,6,7):x=control_partials(x)
        layers[j]=x
        subprocess.run(['ffmpeg','-loglevel','error','-y','-f','f32le','-ar',str(SR),'-ac','1',
                        '-i','pipe:0','-c:a','libvorbis','-q:a','4','-fflags','+bitexact',
                        str(OUT/f'{i}-{j}.ogg')],input=x.astype('<f4').tobytes(),check=True)
    mix=layers.sum(axis=0)
    return name,len(keys),round(20*np.log10(np.sqrt(np.mean(mix*mix))),2),round(20*np.log10(np.max(np.abs(mix))),2)

if __name__=='__main__':
    OUT.mkdir(parents=True,exist_ok=True)
    with ProcessPoolExecutor(max_workers=min(5,os.cpu_count() or 1)) as pool:
        print(list(pool.map(render,range(len(MOVES)))))
    (OUT/'scenes.json').write_text(json.dumps([dict(name=m[0],bars=len(m[1])) for m in MOVES]))
