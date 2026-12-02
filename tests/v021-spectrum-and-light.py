import asyncio
from pathlib import Path
from playwright.async_api import async_playwright

async def main():
    root=Path(__file__).resolve().parents[1]
    async with async_playwright() as pw:
        browser=await pw.chromium.launch(headless=True,executable_path='/usr/bin/chromium', args=['--no-sandbox'])
        page=await browser.new_page(viewport={'width':393,'height':852})
        errors=[]
        page.on('pageerror',lambda e: errors.append(str(e)))
        html=(root/'app/src/main/assets/index.html').read_text(encoding='utf-8')
        js=(root/'app/src/main/assets/app.js').read_text(encoding='utf-8')
        await page.set_content(html.replace('<script src="app.js"></script>','')+'<script>'+js+'</script>')
        await page.wait_for_function("typeof window.nativeAudioSpectrum==='function'")
        assert await page.locator('#chordAura').count()==1
        data=await page.evaluate('''() => {
          reactiveGlow=true;reactiveAvailable=true;playing=true;
          updatePlay();setReactiveVisual(true);
          function frame(l,b,m,h){nativeAudioSpectrum(l,b,m,h);}
          const stack=document.getElementById('stack');const kickHalo=document.getElementById('kickHalo');
          for(let i=0;i<30;i++)frame(.68,.35,.46,.34);
          const baseScale=Number(kickHalo.style.transform.match(/scale\(([^)]+)\)/)?.[1]||1.04);
          const quiet=Number(document.getElementById('beatAura').style.opacity||0);
          // Repeated bass/kick accents while loudness remains constant.
          frame(.68,.89,.46,.34);
          const kickScale=Number(kickHalo.style.transform.match(/scale\(([^)]+)\)/)?.[1]||0);
          const firstKick=reactiveBands.bass.env;
          for(let i=0;i<5;i++)frame(.68,.36,.46,.34);
          const bassAfter=reactiveBands.bass.env;
          frame(.68,.92,.46,.34);
          const secondKick=reactiveBands.bass.env;
          // Power chord / snare happens at another time than kick.
          for(let i=0;i<8;i++)frame(.68,.36,.42,.29);
          const chordBefore=Number(document.getElementById('chordAura').style.opacity||0);
          frame(.70,.36,.95,.62);
          const chordAfter=Number(document.getElementById('chordAura').style.opacity||0);
          const secondary=secondaryAccentColor('#ac8981','#ac8981');
          // Browsing another track may not recolour, and gesture stops moving halo.
          stack.classList.add('gesture-active');
          frame(.75,.99,.85,.55);
          const mutedScale=Number(kickHalo.style.transform.match(/scale\(([^)]+)\)/)?.[1]||0);
          stack.classList.remove('gesture-active');
          // Fade light when leaving player.
          setReactiveVisual(false);
          return {baseScale,quiet,kickScale,firstKick,bassAfter,secondKick,chordBefore,chordAfter,secondary,mutedScale,
            disabledAura:document.getElementById('chordAura').style.opacity};
        }''')
        print(data)
        assert data['kickScale']>data['baseScale']+.10,data
        assert data['secondKick']>data['bassAfter'],data
        assert data['chordAfter']>data['chordBefore']+.1,data
        assert data['mutedScale']<=1.05,data
        assert data['secondary']!='#ac8981',data
        assert data['disabledAura']=='0',data
        assert not errors,errors
        print('PASS 0.21 frequency-selective kick/chord pulses, second palette, gesture suspend and reset')
        await browser.close()

asyncio.run(main())
