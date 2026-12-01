"""The Gathering 0.15: no ghost previous layer, no stale gestures, pinned bulk-hide."""
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
html=(root/'app/src/main/assets/index.html').read_text().replace('<script src="app.js"></script>','')
js=(root/'app/src/main/assets/app.js').read_text()
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':393,'height':852},is_mobile=True,has_touch=True)
    errs=[]
    page.on('pageerror',lambda x:errs.append(str(x)))
    page.set_content(html)
    page.evaluate('''() => {
      const saved=new Map();
      Object.defineProperty(window,'localStorage',{configurable:true,value:{getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,String(v))}});
      window.AndroidBridge={isLowRamDevice:()=>false,playQueue(){},setPlaying(){},selectTrack(){},seekTo(){},reorderQueue(){},moveQueueItem(){},requestCoverPalette(){},replaceVisibleQueue(){}};
    }''')
    page.add_script_tag(content=js)
    page.evaluate('''() => {
      const songs=[];
      for(let i=0;i<1500;i++) songs.push({id:String(i),title:'Рабочий MP3 '+i,artist:'Исполнитель '+i%10,album:'Альбом '+Math.floor(i/9),albumId:String(100+Math.floor(i/9)),duration:200,uri:'content://media/external/audio/media/'+i});
      window.nativeLibraryLoaded(songs);
    }''')
    def check_front(target):
        assert page.evaluate('String(stackCards.front.dataset.id)')==str(target)
        assert page.evaluate('String(current)')==str(target)
        assert page.evaluate('getComputedStyle(stackCards.prev).visibility')=='hidden'
        assert page.evaluate('!stack.querySelector(".album.gesture")'),'gesture class leaked after transition'
        assert page.evaluate('stack.querySelectorAll(".album").length')==6
        assert page.evaluate('getComputedStyle(stackCards.front).zIndex')=='5'
    check_front('0')
    # Complete 10 forward swipes and one reverse; parked card must never float.
    for i in range(1,9):
        page.evaluate(f'choose(order[{i}],1,true)')
        assert page.evaluate('stackAnimating')
        assert page.evaluate('!stack.querySelector(".album.prev-card") || getComputedStyle(stack.querySelector(".album.prev-card")).visibility === "hidden"'), 'end-of-queue cover visible while sliding'
        assert page.evaluate('getComputedStyle(stackCards.front).transitionDuration') in ('0.39s','0.39s, 0.39s')
        page.wait_for_timeout(515)
        check_front(i)
    for i in range(7,3,-1):
        page.evaluate(f'choose(order[{i}],-1,true)')
        page.wait_for_timeout(515)
        check_front(i)
    # Reverse drag previews a previous cover only while actually dragging right.
    page.evaluate('''() => {swipe={pointer:7,x:180,y:300,dx:100,dy:0,width:300,painted:false};paintCoverGesture();}''')
    assert page.evaluate('stack.classList.contains("preview-prev")')
    assert page.evaluate('getComputedStyle(stackCards.prev).visibility')=='visible'
    page.evaluate('''() => {swipe=null;resetCoverGesture();}''')
    page.wait_for_timeout(450)
    assert page.evaluate('getComputedStyle(stackCards.prev).visibility')=='hidden'
    check_front('4')
    # Returning from depth view must purge its per-card z-index and pointer values.
    page.evaluate('''() => {enterDeckMode();paintDeck(2.5,true);stopDeckMotion();restorePlayingCover();}''')
    assert page.evaluate('stackCards.front.style.zIndex')==''
    assert page.evaluate('stackCards.back3.style.zIndex')==''
    assert page.evaluate('stackCards.prev.style.pointerEvents')==''
    check_front('4')
    # Long press at the end of the initial track list; action remains visible.
    page.locator('[data-tab="Библиотека"]').click()
    page.locator('#configSave').click()
    page.locator('.lib-tab[data-mode="tracks"]').click()
    assert 'Зажми трек' not in page.locator('#libraryPanel').inner_text()
    assert page.locator('#libraryHiddenToggle svg').count()==1
    assert page.locator('.library-row').count()==65
    page.evaluate('''() => {const panel=document.querySelector('#libraryPanel');panel.scrollTop=panel.scrollHeight;}''')
    page.wait_for_timeout(100)
    main=page.locator('.library-row .lib-row-main').last
    # Drive pointerdown/up manually so a real click won't trigger autoplay.
    main.evaluate('el=>el.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,pointerId:1,clientX:80,clientY:700,isPrimary:true}))')
    page.wait_for_timeout(530)
    assert page.locator('#trackSelectionBar:not([hidden])').count()==1
    assert page.locator('#trackSelectionHide').count()==1
    pos=page.locator('#trackSelectionBar').bounding_box()
    assert pos is not None and pos['y']<=50, f'bulk hide should be pinned at top, got {pos}'
    page.locator('#trackSelectionHide').click()
    assert page.evaluate('tracks.length')==1499
    assert page.evaluate('hiddenTrackKeys.size')==1
    assert not errs,errs
    print('PASS v0.15: 12 real CSS swipe transitions, no ghosts, correct deck role z-index, prior cover only in reverse gesture, pinned bulk hide at scroll bottom, 1500 tracks')
    browser.close()
