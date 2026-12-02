"""The Gathering 0.19: interactive browser regression tests. No Android emulator required."""
import asyncio
from pathlib import Path
from playwright.async_api import async_playwright
ASSETS=Path(__file__).parent.parent/'app/src/main/assets'
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True,executable_path='/usr/bin/chromium', args=['--no-sandbox'])
  context=await browser.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True)
  page=await context.new_page()
  errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
  html=(ASSETS/'index.html').read_text().replace('<script src="app.js"></script>','')
  js=(ASSETS/'app.js').read_text()
  mock='''window.nativeCalls=[];window.AndroidBridge={
    isLowRamDevice:()=>false,
    playQueue(...args){nativeCalls.push(['playQueue',...args])},
    selectTrack(...args){nativeCalls.push(['selectTrack',...args])},
    setPlaying(){},seekTo(){},moveQueueItem(){},moveNextWithoutPause(){},
    reorderQueue(json){nativeCalls.push(['reorderQueue',json])},
    replaceUpcomingQueue(json){nativeCalls.push(['replaceUpcomingQueue',json])},
    requestCoverPalette(){},replaceVisibleQueue(){},scanLibrary(){},
    setReactiveGlow(){}
  };'''
  await page.set_content(html+'<script>'+mock+'</script><script>'+js+'</script>')
  # All 1500 future items shuffled with one native tail update, no playback restart.
  await page.evaluate('''() => {
    tracks=Array.from({length:1500},(_,i)=>({id:'s'+i,title:'Song '+i,artist:'Artist '+Math.floor(i/75),
      album:'Album '+Math.floor(i/25),uri:'content://media/audio/'+i,
      duration:220,colors:DEFAULT_COLORS}));
    allTracks=tracks;lookup=new Map(tracks.map(t=>[t.id,t]));order=tracks.map(t=>t.id);
    current='s0';nativeQueueReady=true;playing=true;history=['s999'];
    libraryGroupCache=Object.create(null);hasLibraryPrefs=true;
    librarySelections={artists:[...new Set(tracks.map(t=>t.artist))],albums:[...new Set(tracks.map(t=>albumKey(t)))]};
  }''')
  await page.evaluate('''() => {stackMarkup();setQueueSheet('partial');renderQueue();
    window.heroBefore=stackCards.front;window.nowRowBefore=document.querySelector('#queueNow .queue-item');
    window.oldVisible=new Set([...document.querySelectorAll('#queueList .queue-item')]);}''')
  await page.evaluate('shuffleUpcoming()')
  assert await page.evaluate('window.nativeCalls.filter(x=>x[0]==="replaceUpcomingQueue").length')==1
  assert await page.evaluate('window.nativeCalls.filter(x=>x[0]==="playQueue"||x[0]==="reorderQueue").length')==0
  assert await page.evaluate('JSON.parse(window.nativeCalls.at(-1)[1]).length')==1499
  assert await page.evaluate('history.at(-1)')=='s999'
  assert await page.evaluate('heroBefore===stackCards.front')
  assert await page.evaluate('nowRowBefore===document.querySelector("#queueNow .queue-item")')
  assert await page.evaluate('document.querySelectorAll("#queueList .queue-item").length')==65
  await page.evaluate('shuffleUpcoming()')
  assert await page.evaluate('window.nativeCalls.filter(x=>x[0]==="replaceUpcomingQueue").length')==2
  await page.evaluate("setQueueSheet('closed')")
  # Artist entry opens a dedicated page, not an inline expander.
  await page.locator('.nav-item[data-tab="Библиотека"]').click()
  await page.locator('.lib-tab[data-mode="artists"]').click()
  assert await page.locator('.artist-group-button').count()>0
  await page.locator('.artist-group-button').first.click()
  assert await page.locator('.artist-page-tools').is_visible()
  assert await page.locator('.artist-sort-menu').is_hidden()
  await page.locator('.artist-sort-trigger').click()
  assert await page.locator('.artist-sort-menu').is_visible()
  assert await page.locator('.artist-sort-choice').count()==2
  await page.get_by_role('button',name='По алфавиту').click()
  assert await page.evaluate('artistSortMode')=='alpha'
  assert await page.locator('#albumDetail .library-row').count()>0
  await page.locator('#albumBack').click()
  assert await page.locator('#albumDetail').is_hidden()
  # Album artist link enters artist page, Back restores originating album.
  await page.locator('.lib-tab[data-mode="albums"]').click()
  await page.locator('.album-tile').first.click()
  assert await page.locator('.album-artist-link').count()==1
  await page.locator('.album-artist-link').click()
  assert await page.locator('.artist-page-tools').is_visible()
  await page.locator('#albumBack').click()
  assert await page.locator('.album-artist-link').count()==1
  assert await page.locator('.artist-page-tools').count()==0
  # No hints in settings, bright play glyph on both timeline types.
  await page.locator('.nav-item[data-tab="Настройки"]').click()
  assert await page.locator('.settings-note').count()==0
  assert await page.locator('.setting-row small').count()==0
  assert await page.locator('.settings-equalizer small').count()==0
  await page.locator('.nav-item[data-tab="Плеер"]').click()
  fill=await page.locator('#play svg').evaluate('(e)=>getComputedStyle(e).fill')
  assert fill in ('rgb(255, 240, 217)','rgba(255, 240, 217, 1)','rgb(255, 248, 238)','rgba(255, 248, 238, 1)'),fill
  await page.locator('.nav-item[data-tab="Настройки"]').click()
  await page.locator('#classicTimelineToggle').click()
  await page.locator('.nav-item[data-tab="Плеер"]').click()
  fill=await page.locator('#play svg').evaluate('(e)=>getComputedStyle(e).fill')
  assert fill in ('rgb(255, 240, 217)','rgba(255, 240, 217, 1)','rgb(255, 248, 238)','rgba(255, 248, 238, 1)'),fill
  # Strong audio peaks must be measurably brighter than idle (not continuously bright).
  await page.evaluate('''() => {
    nativeReactiveStatus(true,'');reactiveGlow=true;playing=true;setReactiveVisual(true);
    for(let i=0;i<20;i++)nativeAudioLevel(.04);
    window.dimLevel=Number(document.querySelector('#beatAura').style.opacity);
    for(let i=0;i<8;i++)nativeAudioLevel(.95);
    window.loudLevel=Number(document.querySelector('#beatAura').style.opacity);
  }''')
  assert await page.evaluate('loudLevel-dimLevel')>.18
  assert not errors, errors
  print('PASS v0.19: 1500-track shuffle without decoder rebuild, artist navigation/sorting, two timeline glyphs, reactive pulse')
  await browser.close()
asyncio.run(main())
