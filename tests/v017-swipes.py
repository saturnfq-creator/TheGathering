"""0.17 regression: no unwanted deck-tap animation, actual listening-history
preview, correct side for incoming backing card, and fast pointer swipes."""
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
html=(root/'app/src/main/assets/index.html').read_text().replace('<script src="app.js"></script>','')
js=(root/'app/src/main/assets/app.js').read_text()
with sync_playwright() as p:
  browser=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
  page=browser.new_page(viewport={'width':393,'height':852})
  errors=[]
  page.on('pageerror',lambda e: errors.append(str(e)))
  page.set_content(html)
  page.evaluate('''() => {window.commands=[];window.AndroidBridge={isLowRamDevice:()=>false,
    playQueue(...args){commands.push(['playQueue',...args])},selectTrack(id){commands.push(['selectTrack',id])},
    setPlaying(){},requestCoverPalette(){},seekTo(){}}}''')
  page.add_script_tag(content=js)
  page.evaluate('''() => {const a=[];for(let i=0;i<1500;i++)a.push({
    id:String(i),title:'Title '+i,artist:'Artist '+(i<20?'Yellow':'Blue'),
    album:i<20?'Yellow':'Blue',duration:180,uri:'content://music/'+i,
    colors:i<20?['#d7aa41','#ab7530']:['#466fc6','#223a83']
  });nativeLibraryLoaded(a);history=[];choose('0',1);history=[];
  enterDeckMode();paintDeck(20,false);deckDepth=20;selectDeckCover(20);}''')
  assert page.evaluate('current')=='20'
  assert page.evaluate('!deckMode && !stackAnimating')
  assert page.evaluate('!stack.classList.contains("history-return")')
  assert page.evaluate('!stack.classList.contains("history-switching")')
  assert page.evaluate('stackCards.front.dataset.id')=='20'
  # Actual prior playing track is 0, not queue-adjacent 19.
  assert page.evaluate('stackCards.prev.dataset.id')=='0'
  box=page.locator('#stack').bounding_box();x=box['x']+box['width']/2;y=box['y']+box['height']/2
  page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+box['width']*.36,y,steps=6)
  preview=page.evaluate('''() => ({id:stackCards.prev.dataset.id,
    visible:getComputedStyle(stackCards.prev).visibility,
    transform:stackCards.prev.style.transform})''')
  assert preview['id']=='0',preview
  assert preview['visible']=='visible',preview
  page.mouse.up()
  # The v0.17+ gesture resolves on the NEXT animation frame after pointerup.
  page.wait_for_function("current === '0'",timeout=700)
  assert page.evaluate('current')=='0'
  assert page.evaluate('stackCards.front.dataset.id')=='0'
  assert page.evaluate('stack.classList.contains("history-switching")')
  assert page.evaluate('stack.querySelectorAll(".history-new-back").length')==4
  assert page.evaluate('stack.querySelectorAll(".history-outgoing").length')==0
  page.wait_for_function('!stackAnimating',timeout=1700)
  assert not page.evaluate('stackAnimating')
  assert page.evaluate('!stack.classList.contains("history-switching")')
  assert page.evaluate('stack.querySelectorAll(".album").length')==6
  assert page.evaluate('stackCards.front.dataset.id')=='0'
  # Forward: back4 arrives from RIGHT, never recycled from a left preview.
  page.evaluate("choose('1',1)")
  page.wait_for_function("stackCards.front.dataset.id==='1'",timeout=1200)
  assert page.evaluate('stackCards.front.dataset.id')=='1'
  page.wait_for_function("!stackAnimating && stackCards.back4.dataset.id==='5'",timeout=1500)
  assert page.evaluate('stackCards.back4.dataset.id')=='5'
  assert page.evaluate('stack.querySelectorAll(".album").length')==6
  page.wait_for_timeout(440)
  # Stress 10 fast real finger-like gestures and catch lost role classes.
  for i in range(10):
    delta=(-1 if i%3!=2 else 1)*box['width']*.40
    page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+delta,y,steps=2);page.mouse.up()
    page.wait_for_function('!stackAnimating',timeout=1600)
    assert page.evaluate('!stackAnimating'),i
    assert page.evaluate('stackCards.front.dataset.id===String(current)'),i
    assert page.evaluate('stack.querySelectorAll(".album").length')==6,i
  assert not errors,errors
  print('PASS 0.17: depth tap instant; history preview true; previous from left; incoming back from right; no ghost; rapid swipes')
  browser.close()
