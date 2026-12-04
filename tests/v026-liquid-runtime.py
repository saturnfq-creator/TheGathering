"""Simulated WebGL API checks for JS integration; does NOT validate shader pixels."""
import asyncio
from pathlib import Path
from playwright.async_api import async_playwright
ASSETS=Path(__file__).resolve().parents[1]/'app/src/main/assets'
MOCK=r'''
class MockGL {
 constructor(){this.draws=0;this.VERTEX_SHADER=1;this.FRAGMENT_SHADER=2;this.COMPILE_STATUS=3;
 this.LINK_STATUS=4;this.ARRAY_BUFFER=5;this.STATIC_DRAW=6;this.FLOAT=7;this.TRIANGLE_STRIP=8}
 createShader(){return {}} shaderSource(){} compileShader(){} getShaderParameter(){return true}
 getShaderInfoLog(){return ''} deleteShader(){} createProgram(){return {}} attachShader(){} linkProgram(){}
 getProgramParameter(){return true}getProgramInfoLog(){return ''} deleteProgram(){}
 useProgram(){}getUniformLocation(_p,name){return name}createBuffer(){return {}}bindBuffer(){}
 bufferData(){}getAttribLocation(){return 0}enableVertexAttribArray(){}vertexAttribPointer(){}
 viewport(){}uniform1f(){}uniform3fv(){}drawArrays(){this.draws++}
}
HTMLCanvasElement.prototype.getContext=function(t){if(t==='webgl')return (this.__gl||=new MockGL());return null};
'''
async def main():
 async with async_playwright() as pw:
  browser=await pw.chromium.launch(headless=True,executable_path='/usr/bin/chromium', args=['--no-sandbox'])
  page=await browser.new_page(viewport={'width':393,'height':852})
  errors=[]
  page.on('pageerror',lambda e: errors.append(str(e)))
  shader=(ASSETS/'liquid-gradient.js').read_text('utf-8')
  app=(ASSETS/'app.js').read_text('utf-8')
  html=(ASSETS/'index.html').read_text('utf-8').replace('<script src="liquid-gradient.js"></script><script src="app.js"></script>','')
  await page.set_content(html+'<script>'+MOCK+'</script><script>'+shader+'</script><script>'+app+'</script>')
  initial=await page.evaluate('''() => ({ready:window.__TG_LIQUID_LIGHT__?.ready,
    draws:window.__TG_LIQUID_LIGHT__?.gl.draws,
    layer:document.documentElement.classList.contains('liquid-shader-ready'),
    isCanvas:!!document.querySelector('#screen>#liquidGradient')})''')
  assert all(initial.values()),initial
  await page.evaluate('''() => {playing=true;reactiveGlow=true;reactiveAvailable=true;setReactiveVisual(true);
    for(let i=0;i<20;i++)window.nativeAudioSpectrum(.7,.4+(i%4===0?.37:0),.48,.3);
  }''')
  await page.wait_for_timeout(480)
  active=await page.evaluate('''() => ({running:window.__TG_LIQUID_LIGHT__.running,
    active:window.__TG_LIQUID_LIGHT__.active,
    draws:window.__TG_LIQUID_LIGHT__.gl.draws,
    peak:window.__TG_LIQUID_LIGHT__.peak,
    palette:window.__TG_LIQUID_LIGHT__.palette.map(x=>x[0])})''')
  assert active['running'] and active['active'] and active['draws']>initial['draws'],active
  await page.evaluate('''() => {paintAmbientLight(['#aa3377','#15c9bd']);setPowerSaver(true)}''')
  after=await page.evaluate('''() => ({savePower:window.__TG_LIQUID_LIGHT__.savePower,
    colors:window.__TG_LIQUID_LIGHT__.targetPalette,
    width:window.__TG_LIQUID_LIGHT__.canvas.width,
    isCurrent:window.__TG_LIQUID_LIGHT__.active})''')
  assert after['savePower'] and after['width']<=285 and after['isCurrent'],after
  await page.evaluate('''() => {playing=false;setReactiveVisual(false)}''')
  await page.wait_for_timeout(150)
  paused=await page.evaluate('''() => ({active:window.__TG_LIQUID_LIGHT__.active,
    running:window.__TG_LIQUID_LIGHT__.running})''')
  assert not paused['active'] and not paused['running'],paused
  assert not errors,errors
  print('PASS v0.26 simulated WebGL runtime: initialization, FFT, single shader, palette, low-power, pause',initial,active['draws'])
  await browser.close()
asyncio.run(main())
