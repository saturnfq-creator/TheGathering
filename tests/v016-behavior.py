"""Regression: listening history, per-item queue edit, and scrolling library."""
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
html=(root/'app/src/main/assets/index.html').read_text().replace('<script src="app.js"></script>','')
js=(root/'app/src/main/assets/app.js').read_text()
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':393,'height':852},device_scale_factor=1)
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.set_content(html)
    page.evaluate('''() => {window.commands=[];window.AndroidBridge={isLowRamDevice:()=>false,
      playQueue(...a){commands.push(['playQueue',...a]);},
      selectTrack(id){commands.push(['selectTrack',id]);},
      reorderQueue(...a){commands.push(['reorderQueue',...a]);},
      moveNextWithoutPause(id){commands.push(['moveNextWithoutPause',id]);},
      setPlaying(){},requestCoverPalette(){},seekTo(){}};}''')
    page.add_script_tag(content=js)
    page.evaluate('''() => {const songs=[];for(let i=0;i<1500;i++)songs.push({
       id:String(i),title:'Title '+i,artist:'Artist '+i%11,
       album:'Album '+Math.floor(i/10),albumId:String(Math.floor(i/10)+1),
       duration:180,uri:'content://music/'+i,coverUri:''});
       nativeLibraryLoaded(songs);choose('0',1);window.commands=[];}''')
    page.wait_for_timeout(200)
    # play-next should never rebuild complete playlist
    page.evaluate("putNext('53')")
    assert page.evaluate('commands.filter(x=>x[0]==="moveNextWithoutPause").length')==1
    assert page.evaluate('commands.filter(x=>x[0]==="reorderQueue").length')==0
    assert page.evaluate('order[1]')=='53'
    # explicit deep selection: the last *heard* song becomes previous
    page.evaluate("choose('200',1)")
    page.wait_for_timeout(800)
    page.evaluate("prev()")
    assert page.evaluate('String(current)')=='0'
    assert page.evaluate('stack.classList.contains("history-switching")')
    assert page.evaluate('stack.querySelectorAll(".history-new-back").length')==4
    page.wait_for_timeout(850)
    assert page.evaluate('!stackAnimating')
    assert page.evaluate('stackCards.front.dataset.id')=='0'
    assert page.evaluate('stack.querySelectorAll(".album").length')==6
    # library pagination adds contents automatically by scroll, and no button
    page.evaluate('''() => {document.querySelector('[data-tab="Библиотека"]').click();
      document.querySelector('[data-mode="tracks"]').click();}''')
    assert page.evaluate("document.querySelectorAll('#nativeLibraryList .queue-more').length")==0
    first=page.evaluate("document.querySelectorAll('#nativeLibraryList .library-row').length")
    assert first>=65, first
    # scroll to end of current chunk; IntersectionObserver reveals the next
    page.evaluate("document.querySelector('#libraryPanel').scrollTop=999999")
    page.wait_for_timeout(450)
    next_batch=page.evaluate("document.querySelectorAll('#nativeLibraryList .library-row').length")
    assert next_batch>first,(first,next_batch)
    assert page.evaluate("getComputedStyle(document.querySelector('#librarySearch'),'::placeholder').color")!='rgb(128, 128, 128)'
    assert not errors, errors
    print('PASS v0.16: O(1) next, true playback history, history-aware nonadjacent return, automatic library load',first,next_batch)
    browser.close()
