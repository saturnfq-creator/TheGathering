import asyncio
from pathlib import Path
from playwright.async_api import async_playwright
root=Path(__file__).parents[1]/'app/src/main/assets'
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True,executable_path='/usr/bin/chromium', args=['--no-sandbox'])
  ctx=await browser.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True)
  page=await ctx.new_page();errs=[]
  page.on('pageerror',lambda e: errs.append(str(e)))
  await page.set_content((root/'index.html').read_text().replace('<script src="app.js"></script>', '<script>'+(root/'app.js').read_text()+'</script>'))
  initial=await page.evaluate('current')
  rect=await page.locator('#stack').bounding_box()
  x=rect['x']+rect['width']*.60;y=rect['y']+rect['height']*.48
  await page.mouse.move(x,y)
  await page.mouse.down()
  await page.mouse.move(x-28,y,steps=1)
  await page.mouse.up()
  await page.wait_for_timeout(540)
  current=await page.evaluate('current')
  assert initial != current, (initial,current)
  assert not errs, errs
  print('PASS short quick 28 px flick',initial,'->',current)
  await browser.close()
asyncio.run(main())
