import asyncio
from pathlib import Path
from playwright.async_api import async_playwright

async def main():
    root=Path(__file__).resolve().parents[1]
    async with async_playwright() as pw:
        browser=await pw.chromium.launch(headless=True,executable_path='/usr/bin/chromium', args=['--no-sandbox'])
        page=await browser.new_page(viewport={'width':393,'height':852})
        errs=[]
        page.on('pageerror',lambda e: errs.append(str(e)))
        html=(root/'app/src/main/assets/index.html').read_text(encoding='utf-8')
        js=(root/'app/src/main/assets/app.js').read_text(encoding='utf-8')
        await page.set_content(html.replace('<script src="app.js"></script>','')+'<script>'+js+'</script>')
        await page.wait_for_function("typeof window.nativeAudioSpectrum==='function'")
        assert await page.locator('#edgeAura').count()==1
        assert await page.locator('#chordAura').count()==0
        assert await page.locator('#kickHalo').count()==0
        assert await page.locator('.reactive-edge-light').count()==1
        await page.evaluate("reactiveGlow=true;reactiveAvailable=true;playing=true;setReactiveVisual(true);")
        async def sample(v,b,m,h):
            await page.evaluate('(a)=>nativeAudioSpectrum(...a)',[v,b,m,h])
            await page.wait_for_timeout(88)
        async def values():
            return await page.evaluate('''() => {
              const e=document.getElementById('edgeAura'),s=document.getElementById('beatAura');
              const scale=el=>Number((el.style.transform.match(/scale\\(([^)]+)\\)/)||[])[1]||0);
              return {edge:Number(e.style.opacity||0),edgeScale:scale(e),soft:Number(s.style.opacity||0),softScale:scale(s),stackChildren:document.getElementById('stack').children.length};
            }''')
        for i in range(12): await sample(.41,.37,.44,.24)
        quiet=await values()
        assert quiet['edge']<.02 and quiet['soft']<.025,quiet
        for i in range(22): await sample(.72,.49,.54,.30)
        chorus=await values()
        assert chorus['edge']<.05,chorus
        assert chorus['soft']<.25,chorus
        await sample(.75,.92,.57,.31)
        kick=await values()
        assert kick['edge']>.065,kick
        assert kick['edgeScale']>quiet['edgeScale']+.025,kick
        assert kick['edge']<=.261 and kick['edgeScale']<=1.122,kick
        for i in range(5): await sample(.72,.49,.54,.30)
        after=await values()
        assert after['edge']<kick['edge'],(kick,after)
        # Distinct later hits remain possible without continuous strobe.
        await sample(.75,.93,.56,.31)
        kick2=await values()
        assert kick2['edge']>after['edge']+.035,(after,kick2)
        for i in range(5): await sample(.72,.49,.54,.30)
        await sample(.73,.51,.91,.35)
        chord=await values()
        assert chord['soft']>chorus['soft']+.01,(chorus,chord)
        assert chord['edge']<.20,chord
        # All overlay intensity must drain in silence; base artwork halo stays.
        for i in range(35): await sample(.26,.26,.26,.20)
        silent=await values()
        assert silent['edge']<.025 and silent['soft']<.05,silent
        # Navigation to library frees the visualizer and hides both overlays.
        await page.locator('.nav-item[data-tab="Библиотека"]').click()
        await page.wait_for_timeout(150)
        assert await page.evaluate("!document.documentElement.classList.contains('reactive-glow-on')")
        assert await page.locator('#edgeAura').evaluate('e=>e.style.opacity')=='0'
        assert await page.locator('#beatAura').evaluate('e=>e.style.opacity')=='0'
        assert not errs, errs
        print('PASS v0.22 balanced glow',{'quiet':quiet,'chorus':chorus,'kick':kick,'after':after,'secondKick':kick2,'guitar':chord,'silence':silent})
        await browser.close()

asyncio.run(main())
