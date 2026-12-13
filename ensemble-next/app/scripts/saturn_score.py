"""Render the original 80 BPM score for Saturn Eclipse.

python scripts/saturn_score.py <output folder>
Requires numpy, scipy and FFmpeg with libvorbis. All sources are synthesized here.
"""
import os
os.environ['OPENBLAS_NUM_THREADS']='1'
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import sys, json, math
import numpy as np
from scipy import signal,ndimage
import subprocess

SR=32000
BEAT=.75
TAU=2*np.pi
OUT=Path(sys.argv[1])
# Bass, chamber voicing, cello figure. The top voice and the pedal can
# move independently. D and A are pivots for live changes between cues.
VOICES={
 'd': (38,[50,57,64,65,69],[50,57,62,64,65]),
 'b': (34,[53,57,62,65,69],[46,53,57,62,65]),
 'f': (41,[48,57,60,65,67],[48,53,57,60,67]),
 'c': (36,[48,55,62,64,67],[48,55,60,62,64]),
 'g': (31,[50,58,62,65,69],[43,50,55,58,62]),
 'a': (33,[52,55,62,64,69],[45,52,55,62,64]),
 'e': (40,[52,57,60,62,67],[52,57,60,64,67]),
 'h': (38,[50,55,59,62,69],[50,55,59,62,67]),
 'i': (38,[50,57,62,64,69],[50,57,62,64,69]),
 'l': (34,[53,60,64,65,69],[46,53,57,60,64]),
 'u': (33,[53,57,60,65,69],[45,53,57,60,65]),
 'm': (38,[50,55,58,62,65],[50,55,58,62,65])
}
# Each phrase is two bars. The tune is deliberately spacious, with the
# displaced falling second returning one or two beats later each time.
# Each (onset in quarter notes, MIDI pitch) pair is a new hammer strike.
MOVES=[
 ('Penumbra','dbfa',.58,[
  [(0,69),(1.5,76),(2,77),(4.5,74),(6.75,69)],
  [(.5,65),(2,72),(3.75,69),(6,62)],
  [(0,67),(1.5,72),(3,69),(4.5,65),(7,60)],
  [(.75,64),(2,67),(3.5,62),(6,64)]]),
 ('Shepherd Moons','bduca',.76,[
  [(0,74),(1,77),(3.5,72),(5,69)],[(0,69),(1.5,76),(2,77),(4,81),(6.5,76)],
  [(.5,77),(3,72),(4.5,69),(7,67)],[(0,64),(1.5,67),(3,72),(4,74),(6,67)],
  [(.5,69),(2.5,74),(5,64)]]),
 ('Cold Meridian','igbl',.34,[
  [(0,62),(3,69),(5.75,64)],[(1,65),(3.5,70),(4,69),(7,62)],
  [(.5,65),(2,69),(6,74)],[(1,76),(3,77),(5,72),(6.5,69)]]),
 ('Solar Wind','dchfia',.87,[
  [(0,69),(2,74),(3.5,76),(5,77)],[(0,79),(2.5,76),(5,74),(7,67)],
  [(.5,71),(2,74),(3.5,79),(5.5,81)],[(0,77),(2,72),(4.75,69),(5.5,67)],
  [(0,81),(2,76),(4.5,74),(6,69)],[(0,67),(2,64),(4,62),(7,64)]]),
 ('Night Side','maei',.23,[
  [(.25,58),(2,65),(5.25,62)],[(0,64),(2.25,69),(6.5,67)],
  [(.75,60),(3,64),(5,69)],[(0,62),(2,69),(4.5,76),(6,74)]]),
 ('Cassini Gap','bfcdga',.72,[
  [(0,69),(1.5,74),(3,77),(4.5,72)],[(.5,69),(2,72),(3.5,77),(6.5,67)],
  [(0,67),(3,74),(4,76),(6,72)],[(0,69),(1.5,76),(2,77),(3.75,74),(6,69)],
  [(0,70),(2.5,74),(4.5,77)],[(.25,76),(1.5,74),(4,69),(6,64)]]),
 ('Totality','dlcfba',1.,[
  [(0,74),(1.5,81),(2,77),(3.75,76),(5,74),(6.75,69)],
  [(0,72),(2,76),(4,77),(6,81)],[(.5,79),(2.5,76),(4,74),(6.5,67)],
  [(0,69),(1.5,72),(3,77),(4.5,79),(6,72)],[(0,74),(2,77),(3.5,81),(6,77)],
  [(0,76),(1.5,74),(3.5,67),(6,69),(7.5,64)]]),
 ('Earthshine','ihci',.39,[
  [(0,69),(1.5,76),(2,74),(6,62)],[(0,67),(3,71),(4,74),(7.25,69)],
  [(.5,64),(3.5,67),(5,74)],[(0,69),(2.5,64),(5,62)]])
]
def phrases(i):
    name,keys,energy,tune=MOVES[i]
    assert len(keys)==len(tune)
    return name,keys,energy,tune

def curve(x):
    x=np.clip(x,0,1)
    return x*x*(3-2*x)

def filt(x,freq,mode='lowpass',order=2):
    return signal.sosfilt(signal.butter(order,freq,mode,fs=SR,output='sos'),x).astype('f')

def hz(m):return 440*2**((m-69)/12)

def timeline(length):
    return np.arange(round(SR*length),dtype='f')/SR

def event(buf,at,voice,level):
    # Sustain and room tails go across the boundary, including pickups.
    start=round(SR*BEAT*at)%len(buf)
    seg=voice*level
    n=min(len(buf)-start,len(seg))
    buf[start:start+n]+=seg[:n]
    if n<len(seg):buf[:len(seg)-n]+=seg[n:]

def bank(spectrum,seed):
    # A band-limited, phase-coherent single cycle. Use a distinct bow
    # position for each desk so the unisons move past each other.
    g=np.random.default_rng(seed)
    n=np.arange(4096)*TAU/4096
    wave=sum(a*np.sin(k*n+g.uniform(0,TAU)) for k,a in enumerate(spectrum,1))
    return np.r_[wave,wave[0]].astype('f')

def lookup(table,phase):
    j=phase*4096
    k=np.floor(j).astype('i')
    f=j-k
    k&=4095
    return table[k]+(table[k+1]-table[k])*f

def held(m,d,kind,rng,bright=.5):
    # Wind pressure, finger vibrato and small tuning errors are independent.
    freq=hz(m)
    a,r={'pedal':(.15,1.08),'flue':(.11,1.27),'bow':(.59,1.71),'horn':(.48,1.1)}[kind]
    t=timeline(d+r)
    wind=curve(t/a)*curve((d+r-t)/r)
    center=rng.uniform(.8,1.2)
    sway=1+.042*np.sin(t*3.8+center)+.035*np.sin(t*2.32)
    if kind in ('flue','pedal'):
        pedal=kind=='pedal'
        phase=t*freq*(1+rng.normal(0,.00038))+.010*np.sin(t*4.98)
        chiff=filt(rng.standard_normal(len(t),dtype='f'),[210,1550],'bandpass')*np.exp(-t*8)
        y=.84*np.sin(TAU*phase)+.43*np.sin(TAU*phase*1.999)+.17*np.sin(TAU*phase*3.001)
        y+=.15*np.sin(TAU*phase*4.002)+.047*np.sin(TAU*phase*6.003)
        if not pedal:
            y+=.18*np.sin(TAU*phase*1.0041+.7)+.08*np.sin(TAU*phase*2.994)
        else:
            y+=.09*np.sin(TAU*phase*5)+.1*np.sin(TAU*phase*7)
        return wind*(sway*y+.18*chiff)*(.87+.13*curve(t/1.2))
    bowed=kind=='bow'
    voices=5 if bowed else 3
    amp=curve(t/(.74*d))*curve((d+r-t)/(d*.42+r))
    wave=0
    for i in range(voices):
        var=rng.uniform(.1,TAU)
        det=(i-(voices-1)/2)*(.0038 if bowed else .0026)+rng.normal(0,.00051)
        phase=t*(freq*(1+det))+.035*np.sin(t*3+var)
        phase+=curve(t/.51)*(.032 if bowed else .007)*np.sin(t*TAU*(4.65+var*.13)+var)
        phase+=.18*np.exp(-t*11)
        if bowed:
            hs=np.arange(1,1+min(34,int(9200/freq)))
            formant=.56+1.05*np.exp(-((freq*hs-530)/170)**2)+.68*np.exp(-((freq*hs-2000)/580)**2)
            spec=formant*np.sin(hs*(.37+.032*i))/(hs**.88)
        else:spec=[.74,1,.72,.48,.26,.22,.16,.107,.075,.04,.032,.01]
        one=lookup(bank(spec,317*i+int(m)),phase+var)
        wave=wave+one*(1+.055*np.sin(t*(8+var)+var))
    body=filt(wave,1160 if bowed else 610)
    air=filt(wave,3660 if bowed else 2330)
    y=body+(.22+amp*(.26+.52*bright))*(air-body)
    return (wind*sway*(.32+amp*.8)*y/np.sqrt(voices)).astype('f')

def hammer(m,rng,glass=False):
    t=timeline(3.85 if glass else 4.8)
    base=hz(m)
    p=t*TAU*base
    y=np.zeros_like(t)
    for k,weight,decay in ([(1,1,.89),(1.999,.37,.74),(2.71,.12,.3),(4.079,.15,.25),(5.4,.06,.18)] if glass else
                          [(1,1,1.14),(2,.48,.79),(3,.28,.6),(4,.18,.37),(5,.105,.245),(6,.072,.15),(7,.04,.12),(9,.049,.09)]):
        phase=p*k*(1+(.000063 if not glass else .000012)*k*k)
        tau=decay*(330/base)**.27
        y+=weight*(.64*np.sin(phase)+.36*np.sin(phase*1.00165))*np.exp(-t/tau)
    hammerNoise=filt(rng.standard_normal(len(t),dtype='f'),[400,2400],'bandpass')*np.exp(-51*t)
    return (y+.17*hammerNoise)*curve(t/(.032 if glass else .0035))*curve((t[-1]-t)/.26)

def short_bow(m,seed):
    t=timeline(.65)
    spec=[1,.74,.46,.25,.34,.3,.11,.095,.029,.096,.06,.031,.049,.018,.021]
    p=t*hz(m)+.085*np.exp(-34*t)
    y=lookup(bank(spec,m+seed),p)+.6*lookup(bank(spec,49+m+seed),p*.996)
    return filt(y,1700+180*seed)*curve(t/.028)*np.exp(-t*7.4)*curve((t[-1]-t)/.2)

def skin(rng,key):
    t=timeline(2.6)
    x=0
    for i,(f,g,d) in enumerate([(1,1,.57),(1.506,.41,.42),(1.862,.3,.27),(2.6,.21,.21),(3.928,.23,.18),(6.01,.13,.11)]):
        x+=g*np.exp(-t/d)*np.sin(TAU*f*(key*t+1.89*(1-np.exp(-t*29)))+.1*i)
    x+=filt(rng.standard_normal(len(t),dtype='f'),[210,1400],'bandpass')*np.exp(-18*t)*1.4
    return np.tanh(.81*x)*curve(t/.003)*curve((t[-1]-t)/.35)

def clock(rng,off):
    t=timeline(.43)
    x=filt(rng.standard_normal(len(t),dtype='f'),[720,3300],'bandpass')*np.exp(-49*t)
    x+=.11*np.sin(TAU*t*(1275-356*off))*np.exp(-56*t)
    x+=.15*np.sin(TAU*t*(495+140*off))*np.exp(-32*t)
    return x*curve(t/.0018)

def room(x,amount,rng):
    t=timeline(2.82)
    impulse=filt(rng.standard_normal(len(t),dtype='f'),[180,3850],'bandpass')
    impulse*=np.exp(-t*2.91)*curve((t-.029)/.077)*curve((t[-1]-t)/.35)
    impulse/=np.linalg.norm(impulse)
    wet=signal.oaconvolve(x,impulse)
    wet[:len(wet)-len(x)]+=wet[len(x):]
    return x+wet[:len(x)]*amount

def soften_sustain(x):
    """Let piano attacks and bow noise through. Tame stationary upper
    partials shared between pipe stops and strings before the live effects.
    Wrap both ends so that no analysis window introduces a loop boundary."""
    pad=SR
    n=4096
    z=np.pad(x,pad,mode='wrap')
    freq,_,st=signal.stft(z,SR,nperseg=n,noverlap=3*n//4)
    lo=np.searchsorted(freq,780)
    bins=st[lo:]
    magnitude=np.abs(bins)*np.sqrt(2)
    peak=ndimage.maximum_filter1d(magnitude,5,axis=0)
    # A narrow peak must persist for 0.8 seconds before it counts.
    steady=ndimage.minimum_filter1d(peak,25,axis=1)
    steady=ndimage.maximum_filter1d(steady,25,axis=1)
    limit=np.interp(freq[lo:],[780,852,903,955,1040,1100],[-20,-57,-57,-33,-64,-71])[:,None]
    db=np.minimum(0,limit-20*np.log10(steady+1e-8))
    envelope=ndimage.gaussian_filter(db,(.8,2.1))
    bins*=10**(envelope/20)
    y=signal.istft(st,SR,nperseg=n,noverlap=3*n//4)[1]
    return y[pad:pad+len(x)].copy()

def render(i):
    rng=np.random.default_rng(3815+i*79)
    name,keys,power,tune=phrases(i)
    n=len(keys)*8
    layers=np.zeros((9,round(SR*BEAT*n)),dtype='f')
    pedal,pipes,bows,piano,glass,celli,drums,ticks,horns=layers
    mallets=[skin(rng,f) for f in [51,73,97]]
    ticksamples=[clock(rng,m) for m in (0,1)]
    memo={}
    patterns=[[0,1,2,1,3,2,1,2],[0,2,1,4,3,1,2,1],[0,1,2,3,1,2,4,2],
              [0,2,3,4,2,1,3,2],[0,1,3,2,1,0,2,1],[0,1,2,4,1,2,3,1]]
    for bar,(key,notes) in enumerate(zip(keys,tune)):
        bass,voicing,fig=VOICES[key]
        at=bar*8
        accent=.87+.13*math.sin(math.pi*(bar+.3)/len(keys))
        event(pedal,at-.17,held(bass,5.8,'pedal',rng),.93)
        for j,m in enumerate(voicing[:3]):
            event(pipes,at+.049*j,held(m,5.57-.06*j,'flue',rng),[.83,.548,.325][j])
        for j,m in enumerate([voicing[0]+12,voicing[1],voicing[3],voicing[4]+(12 if i==6 else 0)]):
            event(bows,at-.55+.13*j,held(m,5.82-j*.08,'bow',rng,power),accent*[.64,.88,.72,.45][j])
        # Deliberately let the horns breathe between responses.
        horn=voicing[1 if bar%2 else 0]+(12 if i in [3,6] and bar%2==0 else 0)
        event(horns,at+.35+(bar%2)*1.45,held(horn,3.1+.65*power,'horn',rng,power),accent)
        if i in (1,3,6):
            event(horns,at+4.2,held(voicing[2],1.89,'horn',rng,power),.72)
        for j,(pos,m) in enumerate(notes):
            event(piano,at+pos+rng.normal(.018,.012),hammer(m,rng),rng.uniform(.72,1.04)*(1.05 if j==0 else .84))
            if j==0 or j==len(notes)-1:
                event(piano,at+pos+.069,hammer(m-12,rng),.52)
        event(piano,at+.033,hammer(voicing[1]-12,rng),.49)
        for j,(off,q) in enumerate([(1.25,1),(3.5,3),(6.25,2),(7.5,1)]):
            if j==1 and bar%2==0 or j==3 and power<.65:continue
            m=voicing[q]+(12 if voicing[q]<=65 else 0)
            event(glass,at+off,hammer(m,rng,True),[.66,.5,.95,.44][j])
        for step in range(16):
            if i in (2,4,7) and step%2:continue
            if (step%4==3 and power<.45) or (step==15 and bar%2):continue
            pitch=fig[patterns[(bar+i+step//8)%len(patterns)][step%8]]
            kind=step%2
            if (pitch,kind) not in memo:memo[pitch,kind]=short_bow(pitch,kind)
            strength=[1,.39,.61,.85,.45,.64,.93,.47][step%8]
            event(celli,at+step*.5+rng.normal(.015,.005),memo[pitch,kind],accent*strength*rng.uniform(.85,1.04))
            if power>.65 and step in (4,10,14):
                event(celli,at+step*.5+.25,memo[pitch,kind],.23)
        hits=[(0,0,1),(3,2,.53),(4.5,1,.68),(6.5,2,.48),(7.5,1,.31)]
        if i in (2,4,7):hits=[(0,0,.75),(5.5,2,.26)]
        if i in (1,5):hits=[(0,0,1),(2.5,2,.36),(4,1,.76),(5.5,2,.44),(7,1,.33)]
        if i==6:hits+=[(1.5,1,.62),(5.75,2,.32),(6,0,.7)]
        for off,index,volume in hits:
            if off==7.5 and bar%2==0:continue
            event(drums,at+off,mallets[index],volume)
        for j in range(8):
            if i in (2,4,7) and j%2:continue
            event(ticks,at+j,ticksamples[j%2],(.8+.2*(j%2==0))*rng.uniform(.78,1))
            if j%3==2 and i in (0,1,3,6):event(ticks,at+j+.75,ticksamples[1],.31)
        # A short reverse air swell leading into the new chord.
        t=timeline(2.2)
        air=filt(rng.standard_normal(len(t),dtype='f'),[280,1680],'bandpass')
        event(horns,at+5.63,air*curve(t/1.92)*curve((2.2-t)/.52),.36)
    levels=[-24.5,-27.7,-29.5,-27.7,-37.9,-32.5,-32.4,-46.2,-34.1]
    if i in (2,4,7):
        levels[7]-=7
        levels[6]-=6
        levels[4]+=2.3
    if i==4:
        levels[3]+=1.7
        levels[2]-=5
    contrast=[2.0,1.6,6.8,-2.7,-1.7,10,9.4,4.6,7.8]
    for j,s in enumerate(layers):
        x=filt(s,[29,89,139,128,240,113,31,540,88][j],'highpass')
        if j not in (0,):x=room(x,[0,.25,.24,.31,.32,.15,.2,.15,.30][j],rng)
        # Calibrate relative to phrase RMS, with a crest limit for the ticks.
        level=levels[j]+(power-.55)*contrast[j]
        x*=min(10**(level/20)/np.sqrt(np.mean(x*x)),.44/np.max(np.abs(x)))
        if j in (1,2,3,4,5,8):x=soften_sustain(x)
        layers[j]=x
        subprocess.run(['ffmpeg','-loglevel','error','-y','-f','f32le','-ar',str(SR),'-ac','1',
                        '-i','pipe:0','-c:a','libvorbis','-q:a','4','-fflags','+bitexact',
                        str(OUT/f'{i}-{j}.ogg')],input=x.astype('<f4').tobytes(),check=True)
    mix=layers.sum(axis=0)
    return name,n//4,round(20*np.log10(np.sqrt(np.mean(mix*mix))),2),round(20*np.log10(np.max(np.abs(mix))),2)

if __name__=='__main__':
    OUT.mkdir(parents=True,exist_ok=True)
    with ProcessPoolExecutor(max_workers=min(5,os.cpu_count() or 1)) as pool:
        print(list(pool.map(render,range(8))))
    (OUT/'scenes.json').write_text(json.dumps([dict(name=phrases(i)[0],bars=len(phrases(i)[1])*2) for i in range(8)]))
