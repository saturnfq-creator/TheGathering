"""Chromium smoke tests for the 0.18 UI. No Android APK is built here."""
import asyncio
from pathlib import Path
from playwright.async_api import async_playwright
ROOT=Path(__file__).parent.parent/'app/src/main/assets'
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True,executable_path='/usr/bin/chromium', args=['--no-sandbox'])
  context=await browser.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True)
  page=await context.new_page()
  errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
  html=(ROOT/'index.html').read_text();js=(ROOT/'app.js').read_text()
  await page.set_content(html.replace('<script src="app.js"></script>','<script>'+js+'</script>'))
  assert await page.evaluate("document.documentElement.classList.contains('modern-timeline')")
  assert await page.evaluate("!document.getElementById('wave') && getComputedStyle(document.getElementById('timelineStaticFill')).display==='block'")
  await page.locator('.nav-item[data-tab="Настройки"]').click()
  assert await page.locator('#settingsPanel').is_visible()
  await page.locator('#classicTimelineToggle').click()
  assert await page.evaluate('classicTimeline && getComputedStyle(document.getElementById("timelineStaticFill")).display==="block"')
  await page.locator('#classicTimelineToggle').click()
  assert await page.evaluate('!classicTimeline')
  await page.locator('.nav-item[data-tab="Библиотека"]').click()
  assert await page.locator('#libraryPanel').is_visible()
  await page.evaluate('libraryMode="tracks"; searchTerm="song"; document.querySelector("#librarySearch").value="song";')
  await page.locator('.nav-item[data-tab="Библиотека"]').click()
  assert await page.evaluate('libraryMode==="albums" && searchTerm===""')
  await page.locator('.nav-item[data-tab="Плеер"]').click()
  # Real touch events in unused player area should navigate left to library.
  await page.evaluate('''() => {
    const root=document.querySelector('#screen');
    const s=new Touch({identifier:4,target:root,clientX:335,clientY:735});
    const e=new Touch({identifier:4,target:root,clientX:205,clientY:735});
    root.dispatchEvent(new TouchEvent('touchstart',{touches:[s],targetTouches:[s],changedTouches:[s],bubbles:true}));
    root.dispatchEvent(new TouchEvent('touchend',{touches:[],targetTouches:[],changedTouches:[e],bubbles:true}));
  }''')
  assert await page.locator('#libraryPanel').is_visible(), 'leftward empty-area touch should open library'
  await page.evaluate('''() => {
    const root=document.querySelector('#screen');
    const s=new Touch({identifier:5,target:root,clientX:185,clientY:735});
    const e=new Touch({identifier:5,target:root,clientX:325,clientY:735});
    root.dispatchEvent(new TouchEvent('touchstart',{touches:[s],targetTouches:[s],changedTouches:[s],bubbles:true}));
    root.dispatchEvent(new TouchEvent('touchend',{touches:[],targetTouches:[],changedTouches:[e],bubbles:true}));
  }''')
  assert not await page.locator('#libraryPanel').is_visible(), 'rightward empty-area touch should return to player'
  # Immediate front cover for a selected deep song; previous-played history
  await page.evaluate('''() => {
    history=[];
    choose('demo:5',1,false,{instantDeckSelect:true});
    if(!history.includes('demo:1'))throw Error('history not recorded');
    prev();
  }''')
  assert await page.evaluate('current==="demo:1"')
  assert await page.evaluate("document.querySelector('#stack').classList.contains('history-switching')")
  await page.wait_for_timeout(360)
  assert await page.evaluate("document.querySelector('#stack').classList.contains('history-stagger-active')")
  await page.wait_for_timeout(850)
  assert not await page.evaluate("document.querySelector('#stack').classList.contains('history-switching')")
  assert not errors, errors
  print('PASS v0.18: modern/classic static-rail toggle, settings, library re-tap, empty-area swipes, historical stack stagger')
  await browser.close()
asyncio.run(main())
