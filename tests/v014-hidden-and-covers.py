"""The Gathering 0.14: five opaque covers, hiding, thumbnails, 1500-song queue."""
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
html=(root/'app/src/main/assets/index.html').read_text().replace('<script src="app.js"></script>','')
js=(root/'app/src/main/assets/app.js').read_text()
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
 page=browser.new_page(viewport={'width':393,'height':852},is_mobile=True,has_touch=True)
 errors=[]
 page.on('pageerror',lambda e: errors.append(str(e)))
 page.set_content(html)
 page.evaluate('''() => {
   const saved=new Map();
   Object.defineProperty(window,'localStorage',{configurable:true,value:{getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,String(v))}});
   window.playlistReplacements=[];
   window.AndroidBridge={isLowRamDevice:()=>false,playQueue(){},setPlaying(){},selectTrack(){},seekTo(){},reorderQueue(){},moveQueueItem(){},requestCoverPalette(){},replaceVisibleQueue:(json,id)=>window.playlistReplacements.push({ids:JSON.parse(json).map(t=>t.id),id})};
 }''')
 page.add_script_tag(content=js)
 page.evaluate('''() => {
 const songs=[];
 for(let i=0;i<1500;i++)songs.push({id:String(i),title:'Рабочий MP3 '+i,artist:'Исполнитель '+(i%15),album:'Альбом '+Math.floor(i/15),albumId:String(100+Math.floor(i/15)),coverUri:'',duration:200,uri:'content://media/external/audio/media/'+i});
 window.nativeLibraryLoaded(songs);
 nativeQueueReady=true;
 }''')
 assert page.locator('#stack .album').count()==6, 'Expected front + four visible backs + hidden prev'
 assert page.locator('#stack .album.back1').count()==1 and page.locator('#stack .album.back4').count()==1
 assert page.evaluate("getComputedStyle(document.querySelector('.album.back1')).opacity")=='1'
 assert page.evaluate("getComputedStyle(document.querySelector('.album.back2')).opacity")=='1'
 page.screenshot(path=str(root/'preview-v014-stack.png'))
 # User starts a vertical gesture: no additional artwork needs to be inserted immediately
 page.evaluate('enterDeckMode();paintDeck(0,false)')
 assert page.locator('#stack .album').count()==5
 page.evaluate('paintDeck(.15,true)')
 assert page.locator('#stack .album').count()<=7
 page.evaluate('restorePlayingCover()')
 assert page.locator('#stack .album').count()==6
 # During BOTH horizontal drags whole artwork layers must remain opaque.
 page.evaluate('''() => {
   swipe={pointer:3,x:180,y:320,dx:-115,dy:0,width:310,painted:false};
   paintCoverGesture();
 }''')
 assert page.evaluate("getComputedStyle(stackCards.front).opacity")=='1'
 assert page.evaluate("getComputedStyle(stackCards.back1).opacity")=='1'
 page.evaluate('''() => {swipe=null;resetCoverGesture();}''')
 page.wait_for_timeout(500)
 page.evaluate('''() => {
   swipe={pointer:4,x:180,y:320,dx:115,dy:0,width:310,painted:false};
   paintCoverGesture();
 }''')
 assert page.evaluate("getComputedStyle(stackCards.prev).opacity")=='1'
 assert page.evaluate("getComputedStyle(stackCards.front).opacity")=='1'
 page.evaluate('''() => {swipe=null;resetCoverGesture();}''')
 page.wait_for_timeout(600)
 # Return from a horizontal gesture with opaque artwork, forward and reverse
 page.evaluate('choose(order[1],1,true)')
 page.wait_for_timeout(600)
 assert page.locator('#stack .album').count()==6
 assert page.locator('#stack .album.front').get_attribute('data-id')=='1'
 page.evaluate('choose(order[0],-1,true)')
 page.wait_for_timeout(600)
 assert page.locator('#stack .album.front').get_attribute('data-id')=='0'
 # First-run library selector includes artwork holders, for both albums/artists
 page.locator('[data-tab="Библиотека"]').click()
 page.wait_for_timeout(90)
 assert page.locator('#libraryConfig.open').count()==1
 assert page.locator('.config-group-row .config-cover').count()==60
 page.screenshot(path=str(root/'preview-v014-library-selection.png'))
 page.locator('#configSave').click()
 page.locator('.lib-tab[data-mode="tracks"]').click()
 assert page.locator('.library-row').count()==65
 # Simulate a long press on a track. This should enter selection, not play.
 page.evaluate("document.querySelector('.library-row .lib-row-main').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:1,clientX:80,clientY:370,isPrimary:true}))")
 page.wait_for_timeout(530)
 assert page.locator('#trackSelectionBar:not([hidden])').count()==1
 assert page.locator('.selected-for-hide').count()==1
 page.evaluate("document.querySelectorAll('.library-row .lib-row-main')[1].click()")
 assert page.locator('.selected-for-hide').count()==2
 ids=page.evaluate('[...selectedTrackIds]')
 page.locator('#trackSelectionMore').click()
 page.locator('#trackSelectionHide').click()
 assert page.evaluate('tracks.length')==1498
 assert page.evaluate('order.length')==1498
 assert all(page.evaluate(f'lookup.has("{i}")') is False for i in ids)
 assert page.evaluate('window.playlistReplacements.length')==1
 assert not set(ids).intersection(page.evaluate('window.playlistReplacements[0].ids'))
 assert page.locator('.library-row').count()==65
 page.locator('#libraryHiddenToggle').click()
 assert page.locator('.restore-track').count()==2
 page.locator('.restore-track').first.click()
 assert page.evaluate('tracks.length')==1499
 assert page.evaluate('hiddenTrackKeys.size')==1
 page.locator('#libraryHiddenToggle').click()
 assert page.evaluate('libraryMode')=='tracks'
 assert not errors,errors
 print('PASS v0.14: five opaque cover layers, no sudden deck addition, config artwork, long-press selection, hidden song excluded from queue and restored, 1500 tracks')
 browser.close()
