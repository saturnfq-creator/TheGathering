"""0.24: real DOM identity, library navigation and two independently driven light channels."""
import asyncio
from pathlib import Path
from playwright.async_api import async_playwright
ASSETS=Path(__file__).resolve().parents[1]/'app/src/main/assets'
async def main():
 html=(ASSETS/'index.html').read_text('utf-8').replace('<script src="app.js"></script>','')
 js=(ASSETS/'app.js').read_text('utf-8')
 bridge='''<script>window.nativeCalls=[];window.AndroidBridge={
 isLowRamDevice(){return false},
 replaceUpcomingQueue(j){nativeCalls.push(['future',j])},
 selectTrack(id){nativeCalls.push(['select',id])},
 setReactiveMeterVisible(v){nativeCalls.push(['meter',v])},
 requestCoverPalette(){},setPlaying(){},playQueue(){},scanLibrary(){},
 setReactiveGlow(){},setReactiveMeterVisible(){},replaceVisibleQueue(){},
 moveQueueItem(){},moveNextWithoutPause(){},seekTo(){}};</script>'''
 async with async_playwright() as pw:
  browser=await pw.chromium.launch(headless=True,executable_path='/usr/bin/chromium', args=['--no-sandbox'])
  page=await browser.new_page(viewport={'width':393,'height':852},has_touch=True,is_mobile=True)
  errors=[]
  page.on('pageerror',lambda e: errors.append(str(e)))
  await page.set_content(html+bridge+'<script>'+js+'</script>')
  await page.evaluate('''() => {
    tracks=Array.from({length:500},(_,i)=>({id:'s'+i,title:'Track '+i,artist:'Band '+(i%8),
      album:'Album '+Math.floor(i/10),uri:'content://media/audio/'+i,
      cover:'',duration:198,colors:['#a46cba','#fa975b']}));
    allTracks=tracks;lookup=new Map(tracks.map(t=>[t.id,t]));
    order=tracks.map(t=>t.id);current='s0';nativeQueueReady=true;playing=true;
    history=[];hasLibraryPrefs=true;stackMarkup();updatePlay();
  }''')
  await page.evaluate('setQueueSheet("partial");renderQueue()')
  await page.evaluate('''() => {
    window.stableRows=[...document.querySelectorAll('#queueList .queue-item')];
    window.stableNow=document.querySelector('#queueNow .queue-item');
    window.stableFront=stackCards.front;
  }''')
  await page.evaluate('shuffleUpcoming()')
  results=await page.evaluate('''() => ({
    sameRows:[...document.querySelectorAll('#queueList .queue-item')].every((r,i)=>r===stableRows[i]),
    sameNow:stableNow===document.querySelector('#queueNow .queue-item'),
    sameHero:stableFront===stackCards.front,
    correctIds:upcomingIds().slice(0,queueDisplayLimit).every((id,i)=>document.querySelectorAll('#queueList .queue-item')[i]?.dataset.id===id),
    future:nativeCalls.filter(x=>x[0]==='future').length
  })''')
  assert all(results.values()),results
  await page.evaluate('shuffleUpcoming()')
  assert await page.evaluate('''() => [...document.querySelectorAll('#queueList .queue-item')].every((r,i)=>r===stableRows[i])''')
  await page.evaluate('setQueueSheet("closed")')
  await page.locator('.nav-item[data-tab="Библиотека"]').click()
  await page.locator('.lib-tab[data-mode="tracks"]').click()
  before=await page.evaluate('stackCards.front')
  await page.evaluate('''() => {window.stackBeforeLibrary=stackCards.front;
   choose('s102',1);
  }''')
  library=await page.evaluate('''() => ({
    open:document.querySelector('#libraryPanel').classList.contains('open'),
    masked:document.querySelector('#screen').classList.contains('library-visible'),
    sceneNotRebuilt:stackCards.front===stackBeforeLibrary,
    dirty:playerSceneDirty,
    visible:getComputedStyle(document.querySelector('#stack')).visibility
  })''')
  assert library=={'open':True,'masked':True,'sceneNotRebuilt':True,'dirty':True,'visible':'hidden'},library
  await page.locator('.nav-item[data-tab="Плеер"]').click()
  assert await page.evaluate("stackCards.front.dataset.id==='s102' && !playerSceneDirty")
  # Simulate spectral levels directly. Changing light must leave the DOM and
  # cover artwork alone and must never mutate background/blur definitions.
  await page.evaluate('''() => {
    reactiveGlow=true;reactiveAvailable=true;playing=true;
    setReactiveVisual(true);window.heroAtLight=stackCards.front;
  }''')
  async def step(level,bass,mids,n=1):
   for _ in range(n):
    await page.evaluate('a=>window.nativeAudioSpectrum(...a)',[level,bass,mids,.2])
    await page.wait_for_timeout(78)
  def grab_js():
   return '''() => ({wide:+document.querySelector('#beatAura').style.opacity,
     corona:+document.querySelector('#edgeAura').style.opacity,
     wideScale:+(document.querySelector('#beatAura').style.transform.match(/scale\\(([^)]+)\\)/)||[])[1],
     coronaScale:+(document.querySelector('#edgeAura').style.transform.match(/scale\\(([^)]+)\\)/)||[])[1],
     unchanged:heroAtLight===stackCards.front})'''
  await step(.27,.29,.26,16)
  quiet=await page.evaluate(grab_js())
  await step(.81,.55,.49,34)
  loud=await page.evaluate(grab_js())
  assert loud['wide']>quiet['wide']+.22,(quiet,loud)
  assert loud['wideScale']>quiet['wideScale']+.08,(quiet,loud)
  assert loud['unchanged']
  await step(.85,.98,.50)
  kick=await page.evaluate(grab_js())
  assert kick['coronaScale']>loud['coronaScale']+.045,(loud,kick)
  await step(.80,.54,.49,7)
  tail=await page.evaluate(grab_js())
  assert tail['coronaScale']<kick['coronaScale'],(kick,tail)
  await step(.26,.26,.23,28)
  rest=await page.evaluate(grab_js())
  assert rest['wide']<loud['wide']*.75,(loud,rest)
  assert not errors,errors
  print('PASS 0.24 shuffle row identity/current art; hidden-library playback; new energy and attack channels',
        {'queue':results,'quiet':quiet,'loud':loud,'kick':kick,'tail':tail,'rest':rest})
  await browser.close()
if __name__=='__main__':asyncio.run(main())
