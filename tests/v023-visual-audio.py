import asyncio
from pathlib import Path
from playwright.async_api import async_playwright

async def test():
 root=Path(__file__).resolve().parents[1]
 html=(root/'app/src/main/assets/index.html').read_text('utf-8')
 js=(root/'app/src/main/assets/app.js').read_text('utf-8')
 errs=[]
 async with async_playwright() as pw:
  browser=await pw.chromium.launch(headless=True,executable_path='/usr/bin/chromium', args=['--no-sandbox'])
  page=await browser.new_page(viewport={'width':393,'height':852})
  page.on('pageerror',lambda e: errs.append(str(e)))
  await page.set_content(html.replace('<script src="app.js"></script>','')+'<script>'+js+'</script>')
  await page.wait_for_function("typeof window.nativeAudioSpectrum==='function'")
  # The source vectors are used, not off-the-shelf icon replacements.
  assert await page.locator('.bottom-nav .tg-nav-icon').count()==3
  assert await page.locator('.bottom-nav .tg-nav-icon path').count()==1
  assert await page.locator('.bottom-nav .tg-nav-icon rect').count()==3
  assert await page.locator('#trackPrevious .tg-transport-icon path').count()==2
  assert await page.locator('#trackNext .tg-transport-icon path').count()==2
  assert await page.locator('#trackPrevious').is_hidden()
  await page.evaluate('setTrackButtons(true)')
  assert await page.locator('#trackNext').is_visible()
  # No circular controls: icon and invisible touch target only.
  radius=await page.locator('#trackPrevious').evaluate('e=>getComputedStyle(e).borderRadius')
  assert radius in ('0px','0'),radius
  await page.evaluate('playing=false;updatePlay()')
  assert await page.locator('#play .tg-transport-icon path').count()==1
  await page.evaluate('playing=true;updatePlay()')
  assert await page.locator('#play .tg-transport-icon path').count()==2
  # Same rail, only play icon location changes.
  await page.locator('.nav-item[data-tab="Настройки"]').click()
  await page.locator('#classicTimelineToggle').click()
  await page.locator('.nav-item[data-tab="Плеер"]').click()
  boxes=await page.evaluate('''() => {
    const r=id=>document.getElementById(id).getBoundingClientRect();
    return {bar:r('timeline').toJSON(),play:r('play').toJSON(),
      fill:getComputedStyle(document.getElementById('timelineStaticFill')).display,
      canvas:document.querySelectorAll('.timeline canvas').length};
  }''')
  assert boxes['fill']=='block' and boxes['canvas']==0,boxes
  assert boxes['bar']['top']<=boxes['play']['top']+5 and boxes['play']['bottom']<=boxes['bar']['bottom']+5,boxes
  await page.evaluate('reactiveGlow=true;reactiveAvailable=true;playing=true;setReactiveVisual(true)')
  async def step(v,b,m,h,n=1):
   for _ in range(n):
    await page.evaluate('(a)=>nativeAudioSpectrum(...a)',[v,b,m,h]);await page.wait_for_timeout(87)
  async def get_light():
   return await page.evaluate('''() => ({
       soft:Number(document.getElementById('beatAura').style.opacity||0),
       edge:Number(document.getElementById('edgeAura').style.opacity||0),
       ambient:Number(document.documentElement.style.getPropertyValue('--tg-active-ambient-opacity')||0),
       softScale:Number((document.getElementById('beatAura').style.transform.match(/scale\\(([^)]+)\\)/)||[])[1]||0)
   })''')
  await step(.32,.33,.41,.30,14)
  quiet=await get_light()
  await step(.77,.55,.57,.34,40)
  loud=await get_light()
  assert loud['soft']>quiet['soft']+.25,(quiet,loud)
  assert loud['ambient']>quiet['ambient']+.06,(quiet,loud)
  assert loud['softScale']>quiet['softScale']+.08,(quiet,loud)
  assert loud['edge']<.06, loud  # continuous loudness never stroboscopes
  await step(.80,.98,.59,.35,1)
  kick=await get_light()
  assert kick['edge']>loud['edge']+.07,(loud,kick)
  await step(.77,.55,.57,.34,6)
  after=await get_light()
  assert after['edge']<kick['edge'],(kick,after)
  await step(.77,.55,.57,.34,2)
  await step(.82,.95,.58,.35,1)
  kick2=await get_light()
  assert kick2['edge']>after['edge']+.025,(after,kick2)
  await step(.29,.26,.27,.25,45)
  out=await get_light()
  assert out['soft']<loud['soft']*.56,(loud,out)
  assert out['edge']<.05,out
  await page.locator('.nav-item[data-tab="Библиотека"]').click()
  assert await page.locator('#beatAura').evaluate('e=>e.style.opacity')=='0'
  assert not errs,errs
  print('PASS 0.23 artwork vector controls, modern/classic bar, animated light quiet/loud/drums/rest:', {'quiet':quiet,'loud':loud,'kick':kick,'after':after,'kick2':kick2,'rest':out})
  await browser.close()

asyncio.run(test())
