"""Rapid opposite-direction real pointer gestures on a 1500-song library."""
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
html=(root/'app/src/main/assets/index.html').read_text().replace('<script src="app.js"></script>','')
js=(root/'app/src/main/assets/app.js').read_text()
with sync_playwright() as p:
  browser=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
  page=browser.new_page(viewport={'width':393,'height':852})
  errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
  page.set_content(html)
  page.evaluate('''() => {window.AndroidBridge={isLowRamDevice:()=>false,playQueue(){},selectTrack(){},setPlaying(){},requestCoverPalette(){}}}''')
  page.add_script_tag(content=js)
  page.evaluate('''() => {const songs=[];for(let i=0;i<1500;i++)songs.push({
    id:String(i),title:'Title '+i,artist:'Artist '+i%31,album:'Album '+Math.floor(i/10),
    duration:180,uri:'content://music/'+i});nativeLibraryLoaded(songs);
    window.tasks=[];new PerformanceObserver(list=>{for(const t of list.getEntries())window.tasks.push(t.duration)}).observe({entryTypes:['longtask']});}''')
  box=page.locator('#stack').bounding_box();x=box['x']+box['width']/2;y=box['y']+box['height']/2
  for i in range(20):
    delta=(-1 if i%4!=3 else 1)*box['width']*.52
    page.mouse.move(x,y)
    page.mouse.down()
    page.mouse.move(x+delta,y,steps=2)
    page.mouse.up()
    page.wait_for_timeout(540)
    assert page.evaluate('!stackAnimating'),i
    assert page.evaluate('!swipe'),i
    assert page.evaluate('stackCards.front.dataset.id===String(current)'),i
    assert page.evaluate('stack.querySelectorAll(".album").length')==6,i
  assert not errors,errors
  print('PASS v0.16 fast flicks: 20 mixed directions, 1500 tracks, no stuck cards, long tasks:',page.evaluate('tasks.filter(x=>x>50).map(x=>Math.round(x))'))
  browser.close()
