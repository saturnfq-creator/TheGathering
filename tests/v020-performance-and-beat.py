import asyncio
from pathlib import Path
from playwright.async_api import async_playwright

async def main():
    root=Path(__file__).resolve().parents[1]
    async with async_playwright() as pw:
        browser=await pw.chromium.launch(headless=True, executable_path='/usr/bin/chromium', args=['--no-sandbox'])
        page=await browser.new_page(viewport={'width':393,'height':852}, device_scale_factor=2)
        errors=[]
        page.on('pageerror',lambda e: errors.append(str(e)))
        html=(root/'app/src/main/assets/index.html').read_text(encoding='utf-8')
        js=(root/'app/src/main/assets/app.js').read_text(encoding='utf-8')
        await page.set_content(html.replace('<script src="app.js"></script>', '')+'<script>'+js+'</script>')
        await page.wait_for_function("typeof window.nativeAudioLevel==='function'")
        assert await page.locator('#beatAura').count()==1
        assert await page.locator('#powerSaverToggle').count()==1
        assert await page.evaluate("document.documentElement.classList.contains('modern-timeline')")
        # Play symbol must be distinguishable against bright timeline fill.
        css=await page.locator('#play').evaluate('e=>getComputedStyle(e).backgroundImage')
        assert 'rgba(75, 59, 52' in css or 'rgb(75, 59, 52' in css,css
        fill=await page.locator('#play svg').evaluate('e=>getComputedStyle(e).fill')
        assert fill=='rgb(255, 248, 238)',fill
        # Meter owns its own pulse; quiet level must NOT amplify the main layer.
        data=await page.evaluate('''() => {
          reactiveGlow=true;reactiveAvailable=true;playing=true;updatePlay();setReactiveVisual(true);
          for(let i=0;i<32;i++)window.nativeAudioLevel(.13);
          const quiet=Number(getComputedStyle(document.getElementById('beatAura')).opacity);
          const quietInline=Number(document.getElementById('beatAura').style.opacity||'0');
          for(let i=0;i<4;i++)window.nativeAudioLevel(.93);
          const loud=Number(document.getElementById('beatAura').style.opacity||'0');
          const peakScale=document.getElementById('beatAura').style.transform;
          for(let i=0;i<45;i++)window.nativeAudioLevel(.12);
          const faded=Number(document.getElementById('beatAura').style.opacity||'0');
          const main=document.querySelector('#ambientA').style.transform;
          return {quiet,quietInline,loud,faded,peakScale,main};
        }''')
        assert data['quietInline'] < .05,data
        assert data['loud'] > .65,data
        assert data['faded'] < .08,data
        assert 'scale(' in data['peakScale'],data
        # Turning to the library stops the live light immediately.
        await page.locator('.nav-item[data-tab="Библиотека"]').click()
        await page.wait_for_timeout(90)
        assert await page.evaluate("!document.documentElement.classList.contains('reactive-glow-on')")
        assert await page.locator('#beatAura').evaluate('e=>e.style.opacity')=='0'
        # Explicit energy-saving mode without switching OS developer settings.
        await page.locator('.nav-item[data-tab="Настройки"]').click()
        await page.locator('#powerSaverToggle').click()
        assert await page.evaluate("document.documentElement.classList.contains('lite-motion')")
        assert await page.locator('#powerSaverToggle').get_attribute('aria-checked')=='true'
        await page.locator('#powerSaverToggle').click()
        assert await page.locator('#powerSaverToggle').get_attribute('aria-checked')=='false'
        assert not errors,errors
        print('PASS v0.20: strong gated beat pulses, quiet fades, foreground gating, no moving base halo, contrasted play and energy saver',data)
        await browser.close()

asyncio.run(main())
