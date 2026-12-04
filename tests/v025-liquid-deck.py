"""0.25: liquid bands from real signal, home arrow and no disappearing ghost."""
import asyncio
from pathlib import Path
from playwright.async_api import async_playwright
ASSETS=Path(__file__).resolve().parents[1]/'app/src/main/assets'
async def test():
    html=(ASSETS/'index.html').read_text('utf-8').replace('<script src="app.js"></script>','')
    js=(ASSETS/'app.js').read_text('utf-8')
    bridge='''<script>window.AndroidBridge={isLowRamDevice(){return false},setReactiveMeterVisible(){},setReactiveGlow(){},requestCoverPalette(){},selectTrack(){},playQueue(){},scanLibrary(){},setPlaying(){},seekTo(){}};</script>'''
    async with async_playwright() as pw:
        browser=await pw.chromium.launch(headless=True,executable_path='/usr/bin/chromium', args=['--no-sandbox','--disable-dev-shm-usage'])
        page=await browser.new_page(viewport={'width':393,'height':852},has_touch=True,is_mobile=True,device_scale_factor=1)
        errors=[]
        page.on('pageerror',lambda e: errors.append(str(e)))
        await page.set_content(html+bridge+'<script>'+js+'</script>')
        await page.evaluate('''() => {
          tracks=Array.from({length:80},(_,i)=>({id:'s'+i,title:'Track '+i,artist:'Band',album:'Album '+Math.floor(i/10),uri:'content://music/'+i,duration:190,colors:['#d956b5','#e7a352']}));
          allTracks=tracks;lookup=new Map(tracks.map(t=>[t.id,t]));order=tracks.map(t=>t.id);
          current='s0';nativeQueueReady=true;playing=true;history=[];stackMarkup();updatePlay();
          reactiveGlow=true;reactiveAvailable=true;setReactiveVisual(true);
        }''')
        await page.wait_for_timeout(150)
        assert await page.locator('#liquidField').is_visible()
        assert await page.locator('#deckHome').is_hidden()
        before=await page.evaluate('document.querySelector("#liquidCurveA").getAttribute("d")')
        for i in range(13):
            await page.evaluate('window.nativeAudioSpectrum(.30,.26,.23,.17)')
            await page.wait_for_timeout(80)
        quiet=await page.evaluate('''() => ({opacity:+liquidField.style.opacity, energy:shownEnergy, edge:parseFloat(edgeLight.style.transform.match(/scale\\(([^)]+)/)[1]), hero:stackCards.front})''')
        for i in range(32):
            await page.evaluate('window.nativeAudioSpectrum(.84,.59,.63,.54)')
            await page.wait_for_timeout(80)
        loud=await page.evaluate('''() => ({opacity:+liquidField.style.opacity, energy:shownEnergy, edge:parseFloat(edgeLight.style.transform.match(/scale\\(([^)]+)/)[1]), hero:stackCards.front})''')
        assert loud['opacity']>quiet['opacity']+.09, (quiet,loud)
        assert loud['energy']>quiet['energy']+.15,(quiet,loud)
        await page.evaluate('window.nativeAudioSpectrum(.91,.97,.72,.58)')
        await page.wait_for_timeout(150)
        kick=await page.evaluate('parseFloat(edgeLight.style.transform.match(/scale\\(([^)]+)/)[1])')
        assert kick>loud['edge']+.02,(loud,kick)
        after=await page.evaluate('document.querySelector("#liquidCurveA").getAttribute("d")')
        assert before!=after
        assert await page.evaluate('stackCards.front.dataset.id')=='s0'
        await page.evaluate('''() => {enterDeckMode();paintDeck(12,false);deckDepth=12;}''')
        assert await page.locator('#deckHome').is_visible()
        await page.locator('#deckHome').click()
        await page.wait_for_timeout(900)
        assert await page.evaluate('!deckMode && !stackAnimating')
        assert await page.locator('#deckHome').is_hidden()
        assert await page.evaluate('current')=='s0'
        # Simulate choosing a remote track in depth browsing, then returning
        # to real history. At the handoff the old cards MUST be alpha-zero.
        await page.evaluate('''() => {enterDeckMode();paintDeck(20,false);deckDepth=20;selectDeckCover(20);}''')
        assert await page.evaluate('current')=='s20'
        await page.evaluate('prev()')
        assert await page.evaluate('stack.classList.contains("history-switching")')
        await page.wait_for_timeout(535)
        bad=await page.evaluate('''() => [...document.querySelectorAll('#stack .history-old-back')].filter(e => getComputedStyle(e).opacity > .05).map(e=>[e.dataset.id,getComputedStyle(e).opacity])''')
        assert not bad,bad
        await page.wait_for_timeout(700)
        assert await page.evaluate('''() => stack.querySelectorAll('.album').length===6 && !stack.querySelector('.history-old-back') && !stack.querySelector('.leaving-right')''')
        await page.evaluate('''() => {reactiveGlow=false;setReactiveVisual(false);}''')
        assert await page.evaluate('liquidFrame===0')
        assert not errors,errors
        print('PASS 0.25 liquid responds & deforms; beat expands cover; home arrow; old history cards disappear early; no JS errors',{'quiet':{k:v for k,v in quiet.items() if k!='hero'},'loud':{k:v for k,v in loud.items() if k!='hero'},'kick':kick})
        await browser.close()
if __name__=='__main__': asyncio.run(test())
