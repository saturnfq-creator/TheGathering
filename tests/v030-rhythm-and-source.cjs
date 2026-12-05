const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const root=path.join(__dirname,'..');
const shader=fs.readFileSync(path.join(root,'app/src/main/assets/liquid-gradient.js'),'utf8');
const gradle=fs.readFileSync(path.join(root,'app/build.gradle.kts'),'utf8');
const wf=fs.readFileSync(path.join(root,'.github/workflows/build-apk.yml'),'utf8');
assert(gradle.includes('versionCode = 30')&&gradle.includes('0.30.0-beta1'));
assert(wf.includes('TheGathering-v0.30-beta1-APK'));
assert(shader.includes('const fps=this.savePower?10:30'));
assert(shader.includes('float n=hash21(gl_FragCoord.xy);'));
assert(!shader.includes('hash21(gl_FragCoord.xy+floor(t*5.))'));
assert(!shader.includes('this.peak=Math.max(this.peak'));
assert(!shader.includes('setInterval('));
let now=0,id=0,drawCalls=0;
const seen={};
const gl={
 VERTEX_SHADER:1,FRAGMENT_SHADER:2,ARRAY_BUFFER:3,STATIC_DRAW:4,FLOAT:5,TRIANGLE_STRIP:6,
 COMPILE_STATUS:7,LINK_STATUS:8,
 createShader:()=>({}),shaderSource(){},compileShader(){},getShaderParameter:()=>true,
 getShaderInfoLog:()=>'',deleteShader(){},createProgram:()=>({}),attachShader(){},linkProgram(){},
 getProgramParameter:()=>true,getProgramInfoLog:()=>'',deleteProgram(){},useProgram(){},
 getUniformLocation:(_,key)=>key,createBuffer:()=>({}),bindBuffer(){},bufferData(){},
 getAttribLocation:()=>0,enableVertexAttribArray(){},vertexAttribPointer(){},viewport(){},
 uniform1f:(key,v)=>seen[key]=v,uniform3fv(){},drawArrays:()=>drawCalls++
};
const canvas={style:{},setAttribute(){},addEventListener(){},getContext:()=>gl};
const screen={firstChild:null,classList:{contains:()=>false},insertBefore(){},
 getBoundingClientRect:()=>({width:393,height:852})};
const context={window:{},document:{createElement:()=>canvas,hidden:false,
 documentElement:{classList:{add(){},remove(){}}}},performance:{now:()=>now},
 requestAnimationFrame:()=>++id,cancelAnimationFrame(){},console};
vm.runInNewContext(shader,context,{filename:'liquid-gradient.js'});
const engine=new context.window.TheGatheringLiquid(screen);
assert(engine.ready);
engine.setActive(true);
const frames=[];
function frame(t){now=t;engine.draw(t);frames.push({t,beat:engine.peak,mid:engine.secondary,
 energy:engine.envelope,draw:drawCalls});}
function until(from,to,step=1000/60){for(let t=from;t<=to+.001;t+=step)frame(t);}
// Warm up a quiet verse; then send an actual bass transient.
now=1000;engine.ingest(.28,.18,.22,.10);frame(1000);
until(1016.667,1300);
const before=engine.peak;
now=1315;engine.ingest(.39,.91,.23,.10);
assert(engine.beatEvents.length===1,'Bass should create exactly one onset');
assert.equal(engine.peak,before,'Incoming sample must not jump the visual beat');
until(1316.667,1700);
const rise=frames.filter(x=>x.t>=1315&&x.t<=1470).map(x=>x.beat);
assert(Math.max(...rise)>.50,'Beat remains perceptible after smoothing');
const peakFrame=frames.find(x=>x.beat===Math.max(...rise));
assert(peakFrame.t>1315+50,'Envelope must rise, rather than flash instantly');
const deltas=frames.filter(x=>x.t>=1315).map((x,i,a)=>i?Math.abs(x.beat-a[i-1].beat):0);
assert(Math.max(...deltas)<.27,'No one-frame strobe-like jumps');
assert(engine.peak<Math.max(...rise),'Beat has begun releasing');
// A steady loud chorus must NOT retrigger the beat each sample.
const events=engine.beatEvents.length;
for(let i=0;i<9;i++){
 now=1730+i*85;engine.ingest(.85,.55,.44,.28);
 until(now+1,now+60);
}
assert(engine.beatEvents.length<=events,'Constant bass should not create repeated fake beats');
// Mid-band chord attack has a smooth attack, too.
now=2600;engine.ingest(.74,.50,.92,.35);
assert(engine.midEvents.length>=1,'Guitar onset should register');
const midBefore=engine.secondary;
until(2610,2850);
assert(engine.secondary>midBefore,'Mid-band response rises gradually');
// Render cadence on a 60 Hz device: approximately 30 fps, instead of 24
// (which alternates 2 / 3 display frames and makes the motion look uneven).
const countBefore=drawCalls;
until(3000,4000);
const normalFrames=drawCalls-countBefore;
assert(normalFrames>=27&&normalFrames<=33,'Expected near-30fps cadence, got '+normalFrames);
engine.setPowerSaver(true);
const saverBefore=drawCalls;
until(4100,5100);
const saverFrames=drawCalls-saverBefore;
assert(saverFrames>=9&&saverFrames<=11,'Expected near-10fps power saver, got '+saverFrames);
engine.setActive(false);
assert(!engine.running,'Pause must stop GPU loop');
console.log('PASS v0.27: smooth onset, release, mid-band attack, stable energy, 30/10 FPS, pause, original shader preserved',
 {normalFrames,saverFrames,peak:Math.max(...rise).toFixed(2),maxStep:Math.max(...deltas).toFixed(2)});

engine.setTuning({bass:2,mid:.5,pulse:.5,attack:1.5,decay:2,motion:.5,brightness:.7});
assert.equal(engine.tuning.bass,2);
assert.equal(engine.tuning.attack,1.5);
assert.equal(canvas.style.opacity,'0.7');
engine.setTuning({bass:99,mid:0});
assert.equal(engine.tuning.bass,2);assert.equal(engine.tuning.mid,.25);
engine.setTuning({bass:1,mid:1,pulse:1,attack:1,decay:1,motion:1,brightness:1});
assert.equal(canvas.style.opacity,'1');assert.equal(canvas.style.filter,'none');
console.log('PASS v0.29 tuning bounds and reset');
engine.resetAudio();engine.setActive(true);engine.setTuning({drums:0});now=6000;engine.ingest(.3,.15,.15,.9);assert.equal(engine.drumEvents.length,0);
engine.resetAudio();engine.setTuning({drums:1});now=6200;engine.ingest(.3,.15,.15,.9);assert.equal(engine.drumEvents.length,1);now=6300;engine.ingest(.3,.15,.15,.9);assert.equal(engine.drumEvents.length,1);engine.resetAudio();assert.equal(engine.drumEvents.length,0);console.log('PASS percussion onset, disable, sustained signal, reset');

// Dead zone gates absolute band level, separately for all three onset detectors.
engine.resetAudio();engine.setTuning({deadZone:.7});now=7000;engine.ingest(.4,.6,.6,.6);
assert.equal(engine.beatEvents.length,0);assert.equal(engine.midEvents.length,0);assert.equal(engine.drumEvents.length,0);assert.equal(engine.level,0);
now=7400;engine.ingest(.8,.95,.95,.95);
assert.equal(engine.beatEvents.length,1);assert.equal(engine.midEvents.length,1);assert.equal(engine.drumEvents.length,1);
engine.setTuning({deadZone:10});assert.equal(engine.tuning.deadZone,.95);
engine.setTuning({deadZone:0});assert.equal(engine.tuning.deadZone,0);
// Track changes clear detection history without resetting rendered energy or palette.
engine.peak=.65;engine.secondary=.42;engine.envelope=.72;engine.level=.74;engine.loudSlow=.62;
const oldPalette=JSON.stringify(engine.palette);
engine.resetAudio(true);
assert.equal(engine.peak,.65);assert.equal(engine.secondary,.42);assert.equal(engine.envelope,.72);assert.equal(engine.level,.74);assert.equal(engine.loudSlow,.62);
assert.equal(engine.beatEvents.length,0);assert.equal(JSON.stringify(engine.palette),oldPalette);
now=8000;engine.ingest(.8,.9,.9,.9);assert.equal(engine.beatEvents.length,0);assert.equal(engine.drumEvents.length,0);
engine.setPalette(['#b09361','#5373ad']);frame(8001);assert(Math.abs(engine.envelope-.72)<.1);
assert.notEqual(JSON.stringify(engine.palette),JSON.stringify(engine.targetPalette));
// 60/120 Hz ingest must use real time rather than a 25ms minimum dt.
engine.resetAudio();now=9000;engine.ingest(.2,.2,.2,.2);const prev=engine.loudSlow;
now=9008.333;engine.ingest(.9,.2,.2,.2);assert(Math.abs(engine.loudSlow-(prev+(.9-prev)*(1-Math.exp(-.008333/.65))))<.00001);
const android=fs.readFileSync(path.join(root,'app/src/main/java/com/thegathering/player/MainActivity.kt'),'utf8');
const manifest=fs.readFileSync(path.join(root,'app/src/main/AndroidManifest.xml'),'utf8');
assert(manifest.includes('android:screenOrientation="portrait"'));
assert(android.includes('fun setSpectrumRate(hz: Int)')&&android.includes('1000.0 / spectrumRate')&&android.includes('spectrumJsPending'));
console.log('PASS v0.30: dead zone, smooth track handoff, high-rate time constants, orientation and native rate contract');
