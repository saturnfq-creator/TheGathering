/* The Gathering 0.26 — fluid mesh lighting.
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
      float n=hash21(gl_FragCoord.xy+floor(t*5.));
      color+=(n-.5)*(uGrain*.034);
      vec3 bg=vec3(.055,.042,.065);
      color=mix(bg,color,mask*(.84+.13*e));
      gl_FragColor=vec4(clamp(color,0.,1.),1.);
    }`;
  function clamp(x,a=0,b=1){return Math.max(a,Math.min(b,x));}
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
      this.screen=screen;this.canvas=document.createElement('canvas');
      this.canvas.id='liquidGradient';this.canvas.setAttribute('aria-hidden','true');
      this.canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;z-index:0;pointer-events:none;display:block;';
      // Prepend beneath covers, queue, navbar, and static fallbacks.
      screen.insertBefore(this.canvas,screen.firstChild);
      this.gl=null;this.ready=false;this.running=false;this.visible=true;this.active=false;
      this.savePower=false;this.lastDraw=0;this.lastInput=0;this.frame=0;this.time=0;
      this.level=0;this.bass=0;this.mid=0;this.peak=0;this.envelope=0;this.secondary=0;
      this.lowAverage=.16;this.midAverage=.14;this.loudSlow=.2;this.prevBass=0;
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
    resetAudio(){
      this.level=0;this.peak=0;this.secondary=0;this.envelope=0;
      this.lowAverage=.16;this.midAverage=.14;this.loudSlow=.2;
      this.prevBass=0;this.lastInput=0;this.lastBeat=0;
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
      const scale=this.savePower?.35:.56;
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
      else {this.stop();if(was && this.visible)this.drawStatic();}
    }
    ingest(level,bass,mids,highs){
      if(!this.active||!this.ready)return;
      const now=performance.now()/1000;
      const dt=this.lastInput?clamp(now-this.lastInput,.025,.22):.08;
      this.lastInput=now;
      const loud=clamp(+level||0),lo=clamp(+bass||0),mi=clamp(+mids||0);
      // 2–3 second envelope for sustained chorus: clear difference between
      // a quiet verse and a consistently loud refrain.
      const k=1-Math.exp(-dt/(loud>this.loudSlow?.54:2.1));
      this.loudSlow+=(loud-this.loudSlow)*k;
      this.level=clamp((this.loudSlow-.14)*1.6);
      // Detect transients RELATIVE to recent bass energy. Do not constantly
      // re-trigger on mastered loudness; moderate envelope decay avoids strobe.
      const novelty=Math.max(0,lo-this.prevBass);
      this.lowAverage+=(lo-this.lowAverage)*(1-Math.exp(-dt/1.1));
      this.midAverage+=(mi-this.midAverage)*(1-Math.exp(-dt/1.1));
      const isOnset=lo>this.lowAverage+.045 && novelty>.055 && now-(this.lastBeat||0)>.21;
      if(isOnset){this.lastBeat=now;
        this.peak=Math.max(this.peak,clamp((novelty-.025)*3.3));}
      const mRise=Math.max(0,mi-this.midAverage-.04);
      this.secondary=Math.max(this.secondary,clamp(mRise*1.9));
      this.prevBass=lo;
    }
    stop(){if(this.frame)cancelAnimationFrame(this.frame);this.frame=0;this.running=false;}
    start(){if(!this.ready||this.running)return;this.running=true;this.frame=requestAnimationFrame(this.frameCallback);}
    pulseForPalette(){
      if(!this.ready || this.running)return;
      this.running=true;
      this.paletteAnimationStart=performance.now();
      this.frame=requestAnimationFrame(this.frameCallback);
    }
    drawStatic(){if(!this.ready)return;this.renderFrame(0);}
    draw(now){
      if(!this.ready){this.running=false;return;}
      const fps=this.savePower?11:24;
      if(!this.lastDraw||now-this.lastDraw>=(1000/fps)-1){
        const dt=this.lastDraw?clamp((now-this.lastDraw)/1000,0,.2):1/fps;
        this.lastDraw=now;
        this.time+=this.active?dt:0;
        this.peak*=Math.exp(-dt/0.28);
        this.secondary*=Math.exp(-dt/.43);
        this.envelope+=(this.level-this.envelope)*(1-Math.exp(-dt/(this.level>this.envelope?.5:1.55)));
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
      gl.uniform1f(this.loc.uWarp,this.active?.53:.40);
      gl.uniform1f(this.loc.uEnergy,this.active?this.envelope:.13);
      gl.uniform1f(this.loc.uBeat,this.active?this.peak:0);
      gl.uniform1f(this.loc.uMid,this.active?this.secondary:0);
      gl.uniform1f(this.loc.uGrain,this.savePower?0:.26);
      const colors=new Float32Array(15);
      for(let i=0;i<5;i++)colors.set(this.palette[i],i*3);
      gl.uniform3fv(this.loc.colors,colors);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    }
  }
  root.TheGatheringLiquid=LiquidGradient;
})(window);
