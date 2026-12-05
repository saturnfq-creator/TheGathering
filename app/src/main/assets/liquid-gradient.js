/* The Gathering 0.27 — smoothly audio-reactive fluid mesh lighting.
 * Original, self-contained GLSL/WebGL renderer inspired by ShaderSmith's
 * documented Liquid preset controls (five-colour palette, amplitude, speed).
 * It is NOT a copy or vendored build of the shadersmith-r3f package.
 * Single fullscreen draw call; no React/Three.js runtime or SVG/CSS blur animation.
 */
(function (root) {
  'use strict';
  const VERT = `attribute vec2 aPos;
    varying vec2 vUv;
    void main() { vUv = aPos * .5 + .5; gl_Position = vec4(aPos,0.,1.); }`;
  const FRAG = `precision highp float;
    varying vec2 vUv;
    uniform float uTime;
    uniform float uAspect;
    uniform float uWarp;
    uniform float uEnergy;
    uniform float uBeat;
    uniform float uMid;
    uniform float uGrain;
    uniform vec3 uColors[5];
    // Smooth value-noise; no costly framebuffer simulation or large blur kernel.
    float hash21(vec2 p) {
      p=fract(p*vec2(123.34,345.45));
      p+=dot(p,p+34.345);
      return fract(p.x*p.y);
    }
    float noise(vec2 p){
      vec2 i=floor(p),f=fract(p);
      f=f*f*(3.-2.*f);
      return mix(mix(hash21(i),hash21(i+vec2(1.,0.)),f.x),
                 mix(hash21(i+vec2(0.,1.)),hash21(i+vec2(1.,1.)),f.x),f.y);
    }
    float fbm(vec2 p){
      float z=0.,a=.54;
      for(int i=0;i<3;i++){z+=a*noise(p);p=p*2.08+vec2(17.,8.);a*=.5;}
      return z;
    }
    vec3 palette(float v){
      float x=clamp(v,0.,.9999)*4.;
      if(x<1.)return mix(uColors[0],uColors[1],smoothstep(0.,1.,x));
      if(x<2.)return mix(uColors[1],uColors[2],smoothstep(0.,1.,x-1.));
      if(x<3.)return mix(uColors[2],uColors[3],smoothstep(0.,1.,x-2.));
      return mix(uColors[3],uColors[4],smoothstep(0.,1.,x-3.));
    }
    void main(){
      vec2 uv=vUv;
      vec2 p=(uv-.5)*vec2(uAspect,1.);
      float t=uTime;
      float e=clamp(uEnergy,0.,1.),beat=clamp(uBeat,0.,1.),mid=clamp(uMid,0.,1.);
      // Coherent domain-warped liquid. Both low-frequency undulation and
      // music-driven deformation act on the COORDINATES, not on SVG lines.
      vec2 slow=vec2(t*.075,-t*.048);
      float a=fbm(p*2.2+slow);
      float b=fbm(p*2.1+vec2(12.,-8.)-slow*.76);
      vec2 shear=vec2(a-.5,b-.5)*(.27+uWarp*.48+beat*.12);
      float guitar=sin(p.x*3.1-p.y*1.6+t*.36+mid*.48);
      vec2 q=p+shear+vec2(.045*guitar, .05*sin(p.x*2.3+t*.22));
      float curl=fbm(q*2.85+vec2(t*.045,-t*.032));
      float liquid=q.y*.43-q.x*.26+curl*(.74+beat*.18)
         + .17*sin(q.y*3.2+q.x*1.1 + t*.14 + curl*4.)
         + .11*cos(q.x*3.5-q.y*2.1-t*.1);
      float v=.5+liquid*.78;
      // Mid-band attacks subtly slide the internal chroma transitions.
      v+=mid*.045*sin(q.x*4.9+q.y*2.2+t*.28);
      vec3 color=palette(v);
      float band=pow(1.-abs(sin(v*12.56637)),15.);
      color+=band*(.035+.05*e)*mix(uColors[1],uColors[3],.5);
      // Overall chorus energy, independently of kick pulses.
      float luminance=.55+.86*e+.14*beat;
      color*=luminance;
      // Dim corners, keep a large luminous region surrounding the artwork.
      vec2 centered=(uv-.5)*vec2(.92,.9);
      float edge=length(centered);
      float mask=1.-smoothstep(.20,.69,edge);
      // Stable screen-space grain: never regenerate a noise pattern every 200ms.
      float n=hash21(gl_FragCoord.xy);
      color+=(n-.5)*(uGrain*.034);
      vec3 bg=vec3(.055,.042,.065);
      color=mix(bg,color,mask*(.84+.13*e));
      gl_FragColor=vec4(clamp(color,0.,1.),1.);
    }`;
  function clamp(x,a=0,b=1){return Math.max(a,Math.min(b,x));}
  // C1-like rise and fall: beat envelopes must not jump at sample boundaries.
  // An onset merely schedules a pulse, whose amplitude starts at zero.
  function smoothPulse(age,attack,decay){
    if(age<0||age>attack+decay*4)return 0;
    if(age<attack){const t=clamp(age/attack);return t*t*(3-2*t);}
    return Math.exp(-Math.pow((age-attack)/decay,1.5));
  }
  function evaluatePulses(events,now,attack,decay){
    let total=0;
    for(let i=events.length-1;i>=0;i--){
      const age=now-events[i].at;
      if(age>attack+decay*4){events.splice(i,1);continue;}
      total+=events[i].strength*smoothPulse(age,attack,decay);
    }
    return clamp(total);
  }
  function readHex(color){
    const s=String(color||'').trim();
    if(!/^#[\da-f]{6}$/i.test(s))return [0.63,0.49,0.60];
    return [1,3,5].map(i=>parseInt(s.slice(i,i+2),16)/255);
  }
  function mixColor(a,b,k){return a.map((v,i)=>v*(1-k)+b[i]*k);}
  function shade(a,mult){return a.map(v=>clamp(v*mult));}
  function derivedPalette(a,b){
    // All five stops follow the two REAL cover colors, without random hues.
    const x=readHex(a),y=readHex(b);
    return [shade(x,.46),x,mixColor(x,y,.5),y,shade(y,.54)];
  }
  function compile(gl,type,src){
    const shader=gl.createShader(type);gl.shaderSource(shader,src);gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){
      const err=gl.getShaderInfoLog(shader);gl.deleteShader(shader);throw Error('GLSL: '+err);
    }
    return shader;
  }
  class LiquidGradient {
    constructor(screen){
      this.tuning={bass:1,mid:1,drums:1,pulse:1,attack:1,decay:1,motion:1,brightness:1,deadZone:0};
      this.screen=screen;this.canvas=document.createElement('canvas');
      this.canvas.id='liquidGradient';this.canvas.setAttribute('aria-hidden','true');
      this.canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;z-index:0;pointer-events:none;display:block;';
      // Prepend beneath covers, queue, navbar, and static fallbacks.
      screen.insertBefore(this.canvas,screen.firstChild);
      this.gl=null;this.ready=false;this.running=false;this.visible=true;this.active=false;
      this.savePower=false;this.lastDraw=0;this.lastInput=0;this.frame=0;this.time=0;
      this.level=0;this.peak=0;this.envelope=.13;this.secondary=0;
      this.lowAverage=.16;this.midAverage=.14;this.loudSlow=.2;
      this.prevBass=0;this.prevMid=0;this.lastBeat=0;this.lastMid=0;
      // Small, allocation-free-per-frame rhythmic event queues. Smooth wave
      // shapes are calculated only at the capped render frame rate.
      this.beatEvents=[];this.midEvents=[];this.drumEvents=[];this.prevHigh=0;this.highAverage=.12;this.lastDrum=0;
      this.palette=derivedPalette('#a48ca5','#918e78');this.targetPalette=this.palette;
      this.frameCallback=this.draw.bind(this);
      try{
        const gl=this.canvas.getContext('webgl', {alpha:false, antialias:false,depth:false,stencil:false,
          preserveDrawingBuffer:false,premultipliedAlpha:false,powerPreference:'low-power'});
        if(!gl)throw Error('WebGL unavailable');
        this.gl=gl;
        const vs=compile(gl,gl.VERTEX_SHADER,VERT),fs=compile(gl,gl.FRAGMENT_SHADER,FRAG);
        const program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);
        gl.deleteShader(vs);gl.deleteShader(fs);
        if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
        this.program=program;gl.useProgram(program);
        this.loc={};for(const k of ['uTime','uAspect','uWarp','uEnergy','uBeat','uMid','uGrain'])
          this.loc[k]=gl.getUniformLocation(program,k);
        this.loc.colors=gl.getUniformLocation(program,'uColors[0]');
        const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
        gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
        const pos=gl.getAttribLocation(program,'aPos');gl.enableVertexAttribArray(pos);
        gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
        this.buffer=buffer;
        this.ready=true;document.documentElement.classList.add('liquid-shader-ready');
        this.resize();this.drawStatic();
      }catch(err){console.warn('Liquid gradient fallback:',err.message);this.canvas.remove();}
      if(this.ready){
        this.canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();this.stop();this.ready=false;
          document.documentElement.classList.remove('liquid-shader-ready');});
        this.canvas.addEventListener('webglcontextrestored',()=>{
          // Context restart is not guaranteed. Recreate on next app restart;
          // CSS ambient remains visible meanwhile rather than a black screen.
          this.ready=false;document.documentElement.classList.remove('liquid-shader-ready');
        });
      }
    }
    resetAudio(preserveVisual=false){
      if(!preserveVisual){this.level=0;this.peak=0;this.secondary=0;this.envelope=0;}
      this.primeNext=preserveVisual;
      this.lowAverage=.16;this.midAverage=.14;if(!preserveVisual)this.loudSlow=.2;
      this.prevBass=0;this.prevMid=0;this.lastInput=0;
      this.lastBeat=0;this.lastMid=0;
      this.beatEvents.length=0;this.midEvents.length=0;this.drumEvents.length=0;this.prevHigh=0;this.highAverage=.12;this.lastDrum=0;
    }
    setPalette(colors){
      const a=colors?.[0],b=colors?.[1];
      if(!/^#[0-9a-f]{6}$/i.test(String(a))||!/^#[0-9a-f]{6}$/i.test(String(b)))return;
      this.targetPalette=derivedPalette(a,b);
      if(!this.active && this.visible)this.pulseForPalette();
    }
    setPowerSaver(enabled){this.savePower=!!enabled;this.resize();}
    resize(){
      if(!this.ready||!this.screen)return;
      const r=this.screen.getBoundingClientRect();
      const scale=this.savePower?.33:.50;
      const w=Math.min(this.savePower?285:440,Math.max(1,Math.round(r.width*scale)));
      const h=Math.min(this.savePower?540:860,Math.max(1,Math.round(r.height*scale)));
      if(this.canvas.width!==w||this.canvas.height!==h){this.canvas.width=w;this.canvas.height=h;
        this.gl.viewport(0,0,w,h);this.drawStatic();}
    }
    setActive(state){
      const was=this.active;
      this.active=!!state;this.visible=!document.hidden && !this.screen.classList.contains('library-visible');
      if(!this.ready)return;
      if(this.active && this.visible)this.start();
      else {
        this.stop();
        // Preserve the last rendered frame on pause: drawing a zero-beat
        // baseline instantly here used to make the background snap.
      }
    }
    setTuning(values){
      for(const key of Object.keys(this.tuning)){
        const v=Number(values[key]);
        if(Number.isFinite(v))this.tuning[key]=clamp(v,key==='drums'||key==='deadZone'?0:.25,key==='deadZone'?.95:2);
      }
      this.canvas.style.opacity=String(Math.min(1,this.tuning.brightness));
      this.canvas.style.filter=this.tuning.brightness>1?`brightness(${this.tuning.brightness})`:"none";
    }
    ingest(level,bass,mids,highs){
      if(!this.active||!this.ready)return;
      const now=performance.now()/1000;
      const dt=this.lastInput?clamp(now-this.lastInput,.004,.22):.08;
      this.lastInput=now;
      const loud=clamp(+level||0),lo=clamp(+bass||0),mi=clamp(+mids||0),hi=clamp(+highs||0);
      if(this.primeNext){
        this.primeNext=false;this.prevBass=lo;this.prevMid=mi;this.prevHigh=hi;
        this.lowAverage=lo;this.midAverage=mi;this.highAverage=hi;
        this.lastBeat=now;this.lastMid=now;this.lastDrum=now;
      }
      const gate=this.tuning.deadZone;
      // Slow musical phrase envelope: the chorus remains brighter than verse,
      // but never snaps to the instantaneous compressor/RMS fluctuation.
      const loudTau=loud>this.loudSlow?.65:1.75;
      this.loudSlow+=(loud-this.loudSlow)*(1-Math.exp(-dt/loudTau));
      this.level=clamp((this.loudSlow-.13)*1.62) * (gate>0?clamp((Math.max(lo,mi,hi)-gate)/.08):1);
      const bassRise=Math.max(0,lo-this.prevBass);
      const midRise=Math.max(0,mi-this.prevMid);
      const bassBaseline=this.lowAverage,midBaseline=this.midAverage;
      this.lowAverage+=(lo-this.lowAverage)*(1-Math.exp(-dt/1.05));
      this.midAverage+=(mi-this.midAverage)*(1-Math.exp(-dt/1.10));
      // A new hit starts a bell-like envelope at ZERO, rather than assigning
      // a discontinuous full-strength uBeat/uMid to the shader in one frame.
      if(lo>=gate && lo>bassBaseline+.065/this.tuning.bass && bassRise>.078/this.tuning.bass && now-this.lastBeat>.25){
        this.lastBeat=now;
        this.beatEvents.push({at:now,strength:clamp(.24+(bassRise-.05)*2.65,.24,.89)});
        if(this.beatEvents.length>5)this.beatEvents.shift();
      }
      if(mi>=gate && mi>midBaseline+.075/this.tuning.mid && midRise>.10/this.tuning.mid && now-this.lastMid>.28){
        this.lastMid=now;
        this.midEvents.push({at:now,strength:clamp(.18+(midRise-.075)*1.55,.18,.65)});
        if(this.midEvents.length>5)this.midEvents.shift();
      }
      const highRise=Math.max(0,hi-this.prevHigh);
      const sensitivity=this.tuning.drums;
      if(sensitivity>0 && hi>=gate && hi>this.highAverage+.09/sensitivity && highRise>.10/sensitivity && now-this.lastDrum>.16){
        this.lastDrum=now;
        this.drumEvents.push({at:now,strength:clamp(highRise*1.3,.12,.65)});
        if(this.drumEvents.length>5)this.drumEvents.shift();
      }
      this.highAverage+=(hi-this.highAverage)*(1-Math.exp(-dt/.85));
      this.prevHigh=hi;this.prevBass=lo;this.prevMid=mi;
    }
    stop(){if(this.frame)cancelAnimationFrame(this.frame);this.frame=0;this.running=false;}
    start(){if(!this.ready||this.running)return;this.running=true;this.frame=requestAnimationFrame(this.frameCallback);}
    pulseForPalette(){
      if(!this.ready || this.running)return;
      this.running=true;
      this.paletteAnimationStart=performance.now();
      this.frame=requestAnimationFrame(this.frameCallback);
    }
    drawStatic(){if(!this.ready)return;this.renderFrame(this.time);}
    draw(now){
      if(!this.ready){this.running=false;return;}
      // 30/10 evenly divide a common 60 Hz refresh rate. At 24 FPS the
      // alternating 2/3-display-frame pacing made even smooth liquid judder.
      // Lower shader resolution compensates for the 24 -> 30 FPS increase.
      const fps=this.savePower?10:30;
      if(!this.lastDraw||now-this.lastDraw>=(1000/fps)-1){
        const dt=this.lastDraw?clamp((now-this.lastDraw)/1000,0,.2):1/fps;
        this.lastDraw=now;
        this.time+=this.active?dt*this.tuning.motion:0;
        this.warp=(this.warp??.40)+((this.active?.53:.40)-(this.warp??.40))*(1-Math.exp(-dt/.45));
        const at=performance.now()/1000;
        // Evaluate continuous rhythmic pulse curves at *render* time, not
        // only at the 8-14 Hz Android sample rate. No abrupt bass/mid jumps.
        const kickWave=evaluatePulses(this.beatEvents,at,.11*this.tuning.attack,.41*this.tuning.decay);
        const chordWave=clamp(evaluatePulses(this.midEvents,at,.16*this.tuning.attack,.51*this.tuning.decay)+evaluatePulses(this.drumEvents,at,.085*this.tuning.attack,.29*this.tuning.decay)*this.tuning.drums*.55);
        // Even irregular Android capture times must produce a gentle visual
        // velocity. The second pole is frame-rate independent and avoids a
        // one-frame flare when an onset arrives between two render frames.
        this.peak+=(kickWave-this.peak)*(1-Math.exp(-dt/(kickWave>this.peak?.070:.13)));
        this.secondary+=(chordWave-this.secondary)*(1-Math.exp(-dt/(chordWave>this.secondary?.090:.15)));
        this.envelope+=(this.level-this.envelope)*(1-Math.exp(-dt/(this.level>this.envelope?.62:1.75)));
        for(let i=0;i<5;i++)for(let c=0;c<3;c++)
          this.palette[i][c]+=(this.targetPalette[i][c]-this.palette[i][c])*clamp(dt*1.7);
        this.renderFrame(this.time);
      }
      if(this.active&&this.visible){this.frame=requestAnimationFrame(this.frameCallback);return;}
      // Palette crossfade while paused, then fully release GPU.
      const difference=this.palette.reduce((a,p,i)=>a+p.reduce((s,v,j)=>s+Math.abs(v-this.targetPalette[i][j]),0),0);
      if(difference>.012&&now-(this.paletteAnimationStart||now)<1800){
        this.frame=requestAnimationFrame(this.frameCallback);
      }else{this.frame=0;this.running=false;}
    }
    renderFrame(time){
      const gl=this.gl;if(!gl||!this.ready)return;
      gl.useProgram(this.program);
      gl.uniform1f(this.loc.uTime,time);
      gl.uniform1f(this.loc.uAspect,this.canvas.width/Math.max(1,this.canvas.height));
      gl.uniform1f(this.loc.uWarp,this.warp??.40);
      gl.uniform1f(this.loc.uEnergy,this.envelope);
      gl.uniform1f(this.loc.uBeat,clamp(this.peak*this.tuning.pulse));
      gl.uniform1f(this.loc.uMid,clamp(this.secondary*this.tuning.pulse));
      gl.uniform1f(this.loc.uGrain,this.savePower?0:.26);
      if(!this.colorBuffer)this.colorBuffer=new Float32Array(15);
      for(let i=0;i<5;i++)this.colorBuffer.set(this.palette[i],i*3);
      gl.uniform3fv(this.loc.colors,this.colorBuffer);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    }
  }
  root.TheGatheringLiquid=LiquidGradient;
})(window);
