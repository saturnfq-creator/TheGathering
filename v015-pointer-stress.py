"""Exercise real mouse pointer interactions (not only choose calls)."""
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
html=(root/'app/src/main/assets/index.html').read_text().replace('<script src="app.js"></script>','')
js=(root/'app/src/main/assets/app.js').read_text()
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':393,'height':852},device_scale_factor=1)
    errors=[]
    page.on('pageerror',lambda exc: errors.append(str(exc)))
    page.set_content(html)
    page.evaluate('''() => {window.AndroidBridge={isLowRamDevice:()=>false,playQueue(){},setPlaying(){},selectTrack(){},requestCoverPalette(){}}}''')
    page.add_script_tag(content=js)
    page.evaluate('''() => {const songs=[];
      for(let i=0;i<1500;i++)songs.push({id:String(i),title:'Song '+i,artist:'Group '+i%9,album:'Record '+Math.floor(i/7),albumId:String(100+Math.floor(i/7)),duration:180,uri:'content://music/'+i});
      nativeLibraryLoaded(songs);
      window.longTasks=[];
      new PerformanceObserver(list=>{for(const e of list.getEntries())window.longTasks.push(Math.round(e.duration));}).observe({entryTypes:['longtask']});
    }''')
    box=page.locator('#stack').bounding_box(); x=box['x']+box['width']/2;y=box['y']+box['height']/2
    # mix complete/cancelled forward and reverse real pointer gestures
    for i in range(14):
        forward=i%3!=2
        delta=(-1 if forward else 1)*(box['width']*.36 if i%4!=0 else box['width']*.11)
        prev=page.evaluate('String(current)')
        page.mouse.move(x,y)
        page.mouse.down()
        page.mouse.move(x+delta*.5,y,steps=5)
        page.mouse.move(x+delta,y,steps=6)
        page.mouse.up()
        page.wait_for_timeout(530)
        assert page.evaluate('swipe===null')
        assert page.evaluate('!stackAnimating')
        assert page.evaluate('stack.querySelectorAll(".album").length')==6
        assert page.evaluate('getComputedStyle(stackCards.prev).visibility')=='hidden'
        assert page.evaluate('!stack.querySelector(".gesture")')
        assert page.evaluate('stackCards.front.dataset.id===String(current)')
        assert page.evaluate('stackCards.front.style.zIndex===""')
    assert not errors,errors
    print('PASS v0.15 pointer gestures: 14 mixed swipes and cancelled swipes, no leftover gesture, no runaway cover')
    print('Long JS tasks during pointer stress:',page.evaluate('window.longTasks.slice(0,18)'))
    browser.close()
