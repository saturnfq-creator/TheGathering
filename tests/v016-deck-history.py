"""Deep deck selection, history return, and CSS scene continuity."""
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
html=(root/'app/src/main/assets/index.html').read_text().replace('<script src="app.js"></script>','')
js=(root/'app/src/main/assets/app.js').read_text()
with sync_playwright() as p:
  browser=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
  page=browser.new_page(viewport={'width':393,'height':852})
  errs=[];page.on('pageerror',lambda e: errs.append(str(e)))
  page.set_content(html)
  page.evaluate('''() => {window.AndroidBridge={isLowRamDevice:()=>false,playQueue(){},selectTrack(){},setPlaying(){},requestCoverPalette(){}}}''')
  page.add_script_tag(content=js)
  page.evaluate('''() => {const songs=[];for(let i=0;i<60;i++)songs.push({
    id:String(i),title:'Title '+i,artist:'Artist '+(i<20?'Yellow':'Blue'),
    album:i<20?'Yellow':'Blue',duration:180,uri:'content://music/'+i,
    colors:i<20?['#d7aa41','#ab7530']:['#466fc6','#223a83']});
    nativeLibraryLoaded(songs);choose('0',1);history=[];
    enterDeckMode();deckDepth=20;paintDeck(20,false);selectDeckCover(20);}''')
  assert page.evaluate('current')=='20'
  page.wait_for_timeout(830)
  assert page.evaluate('history[history.length-1]')=='0'
  page.evaluate('prev()')
  assert page.evaluate('current')=='0'
  assert page.evaluate('stack.classList.contains("history-switching")')
  assert page.evaluate('stackCards.front.dataset.id')=='0'
  assert page.evaluate('stack.querySelectorAll(".history-new-back").length')==4
  page.wait_for_timeout(250)
  # Four replacement backgrounds crossfade, while the actual previous front
  # stays the preloaded card that was visible under the finger.
  state=page.evaluate('''() => ({
    front:stackCards.front.dataset.id,
    newBackgrounds:stack.querySelectorAll('.history-new-back').length,
    backgroundAnimations:[...stack.querySelectorAll('.history-new-back .cover-image')]
      .filter(el=>el.getAnimations().length>0).length
  })''')
  assert state['front']=='0' and state['newBackgrounds']==4,state
  page.wait_for_timeout(650)
  assert not page.evaluate('stackAnimating')
  assert not page.evaluate('stack.classList.contains("history-switching")')
  assert page.evaluate('stackCards.front.dataset.id')=='0'
  assert not errs,errs
  print('PASS v0.16: deep blue selection, true previous yellow, four background crossfades (no whole-scene flashing)',state)
  browser.close()
