"""Large catalogue browser test. Run: python tests/v013-large-library.py
The Media3 implementation is tested structurally; actual APK needs device checks.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
html=(root/'app/src/main/assets/index.html').read_text().replace('<script src="app.js"></script>','')
js=(root/'app/src/main/assets/app.js').read_text()
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':393,'height':852},device_scale_factor=1,is_mobile=True,has_touch=True)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content(html)
    page.evaluate('''() => {
      const saved=new Map();
      Object.defineProperty(window,'localStorage',{configurable:true,value:{
        getItem:key=>saved.get(key)||null,setItem:(key,val)=>saved.set(key,String(val))}});
      window.nativeReorders=[];
      window.AndroidBridge={isLowRamDevice(){return false},playQueue(){},setPlaying(){},selectTrack(){},
        seekTo(){},reorderQueue:(ids)=>window.nativeReorders.push(JSON.parse(ids)),
        moveQueueItem(){},requestCoverPalette(){}};
    }''')
    page.add_script_tag(content=js)
    page.evaluate('''() => {
      const songs=[];
      for(let i=0;i<1100;i++)songs.push({id:'s'+i,title:'Одиночный трек '+i,
        artist:'Артист '+i,album:'Сингл '+i,albumId:String(10000+i),
        coverUri:'',duration:220,uri:'content://media/external/audio/media/'+(i+1)});
      for(let a=0;a<10;a++)for(let n=0;n<40;n++)songs.push({id:'a'+a+'_'+n,
        title:'Трек '+(n+1),artist:'Группа '+a,album:'Альбом '+a,albumId:String(100+a),
        coverUri:'',duration:230,uri:'content://media/external/audio/media/'+(1101+a*40+n)});
      window.nativeLibraryLoaded(songs);
    }''')
    assert page.evaluate('tracks.length')==1500
    summary=page.evaluate('''() => ({groups:groupLibrary('albums').length,
        first:groupLibrary('albums')[0].length,groupsArtists:groupLibrary('artists').length,
        defaultAlbums:visibleGroups('albums').length})''')
    assert summary=={'groups':1110,'first':40,'groupsArtists':1110,'defaultAlbums':10},summary
    page.locator('[data-tab="Библиотека"]').click()
    page.wait_for_timeout(150)
    assert page.locator('#libraryConfig.open').count()==1
    assert page.locator('.config-group-row').count()==60
    assert page.locator('.config-group-row').first.locator('.config-name').inner_text().startswith('Альбом')
    page.screenshot(path='/mnt/data/TG013_select_preview.png')
    page.locator('#configSave').click()
    page.screenshot(path='/mnt/data/TG013_album_preview.png')
    assert page.locator('.album-tile').count()==10
    assert page.evaluate("JSON.parse(localStorage.getItem('tg.library.visibility.v1')).albums.length")==10
    # Make sure singles still appear in raw Tracks and search.
    page.locator('.lib-tab[data-mode="tracks"]').click()
    assert page.locator('.library-row').count()==65
    page.locator('#librarySearch').fill('Одиночный трек 1099')
    assert page.locator('.library-row').count()==1
    assert 'Одиночный трек 1099' in page.locator('.lib-track-info strong').first.inner_text()
    assert 'Артист 1099' in page.locator('.lib-track-info small').first.inner_text()
    page.locator('#clearSearch').click()
    page.locator('.lib-tab[data-mode="albums"]').click()
    page.locator('#libraryManage').click()
    page.locator('#configAll').click()
    page.locator('#configSave').click()
    assert page.evaluate('visibleGroups("albums").length')==1110
    assert page.locator('.album-tile').count()==30
    page.locator('[data-tab="Плеер"]').click()
    # Stress: only one native call per reorder; JS and queue DOM stay bounded.
    page.evaluate('nativeQueueReady=true')
    page.locator('#queueOpen').click()
    page.wait_for_timeout(150)
    duration=page.evaluate('''() => {
      const started=performance.now();shuffleUpcoming();return performance.now()-started;
    }''')
    assert page.evaluate('window.nativeReorders.length')==1
    assert page.evaluate('window.nativeReorders[0].length')==1500
    assert page.evaluate('window.nativeReorders[0][0]')==page.evaluate('current')
    assert page.locator('#queueList .queue-item').count()==65
    assert page.evaluate('shuffleActive') is True
    duration2=page.evaluate('''() => {
      const started=performance.now();shuffleUpcoming();return performance.now()-started;
    }''')
    assert page.evaluate('window.nativeReorders.length')==2
    assert page.evaluate('shuffleActive') is False
    assert page.evaluate('window.nativeReorders[1][0]')==page.evaluate('current')
    # Screen title uses two independent lines, not artist + title in one text node.
    assert page.locator('#titleArtist').count()==1
    assert page.locator('#titleInner').count()==1
    assert not errors,errors
    print(f'PASS 1500 tracks, group selection, 1110 album groups, 65 visible rows, reversible shuffle. JS: {duration:.1f}ms/{duration2:.1f}ms')
    browser.close()
