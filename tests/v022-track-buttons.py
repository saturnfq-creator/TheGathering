import asyncio, json
from pathlib import Path
from playwright.async_api import async_playwright

async def test():
    root=Path(__file__).resolve().parents[1]
    html=(root/'app/src/main/assets/index.html').read_text('utf-8')
    js=(root/'app/src/main/assets/app.js').read_text('utf-8')
    def markup(store=None):
        init=json.dumps(store or {},ensure_ascii=False)
        polyfill=f'''<script>Object.defineProperty(window,'localStorage',{{configurable:true,value:{{
          store:{init},getItem(k){{return this.store[k]??null}},setItem(k,v){{this.store[k]=String(v)}},removeItem(k){{delete this.store[k]}}
        }}}});</script>'''
        return html.replace('<script src="app.js"></script>',polyfill+'<script>'+js+'</script>')
    errors=[]
    async with async_playwright() as pw:
        browser=await pw.chromium.launch(headless=True,executable_path='/usr/bin/chromium', args=['--no-sandbox'])
        page=await browser.new_page(viewport={'width':393,'height':852})
        page.on('pageerror',lambda exc:errors.append(str(exc)))
        await page.set_content(markup())
        await page.wait_for_function("typeof jumpTrack==='function'")
        assert await page.locator('#trackPrevious').is_hidden(), 'Previous visible by default'
        assert await page.locator('#trackNext').is_hidden(), 'Next visible by default'
        await page.locator('.nav-item[data-tab="Настройки"]').click()
        switch=page.locator('#trackButtonsToggle')
        assert await switch.get_attribute('aria-checked')=='false'
        await switch.click()
        assert await switch.get_attribute('aria-checked')=='true'
        assert await page.evaluate('localStorage.getItem("tg.player.trackbuttons.v1")')=='true'
        await page.locator('.nav-item[data-tab="Плеер"]').click()
        assert await page.locator('#trackNext').is_visible()
        assert await page.locator('#trackPrevious').is_visible()
        positions=await page.evaluate('''() => {
          const box=id=>{const r=document.getElementById(id).getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom}};
          return {prev:box('trackPrevious'),play:box('play'),next:box('trackNext')};
        }''')
        assert positions['prev']['right']+2 < positions['play']['left'], positions
        assert positions['next']['left'] > positions['play']['right']+2, positions
        order=await page.evaluate('order.length')
        assert order>2, f'Test needs more than two tracks: {order}'
        start=await page.evaluate('current')
        await page.locator('#trackNext').click()
        after_next=await page.evaluate('current')
        assert start!=after_next,(start,after_next)
        await page.wait_for_timeout(475)
        await page.locator('#trackPrevious').click()
        after_prev=await page.evaluate('current')
        assert after_prev==start,(start,after_prev)
        await page.wait_for_timeout(475)
        saved=await page.evaluate('localStorage.store')
        # Simulate fresh WebView startup with the preferences it saved.
        new_page=await browser.new_page(viewport={'width':393,'height':852})
        new_page.on('pageerror',lambda exc:errors.append(str(exc)))
        await new_page.set_content(markup(saved))
        assert await new_page.locator('#trackNext').is_visible()
        await new_page.locator('.nav-item[data-tab="Настройки"]').click()
        switch2=new_page.locator('#trackButtonsToggle')
        assert await switch2.get_attribute('aria-checked')=='true'
        await new_page.locator('#classicTimelineToggle').click()
        await new_page.locator('.nav-item[data-tab="Плеер"]').click()
        assert await new_page.locator('#trackNext').is_visible()
        await new_page.locator('.nav-item[data-tab="Настройки"]').click()
        await switch2.click()
        await new_page.locator('.nav-item[data-tab="Плеер"]').click()
        assert await new_page.locator('#trackNext').is_hidden()
        assert await new_page.locator('#trackPrevious').is_hidden()
        assert not errors,errors
        print('PASS v0.22 opt-in buttons, default hidden, persistence, real next/previous history, both timelines')
        await browser.close()

asyncio.run(test())
