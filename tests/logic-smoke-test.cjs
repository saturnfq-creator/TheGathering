// Run: node tests/logic-smoke-test.cjs
// Lightweight smoke check for the JS queue and stale-event guard, without Android.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const code = fs.readFileSync(__dirname+'/../app/src/main/assets/app.js','utf8');
const fake = () => ({
  style:{setProperty(){},removeProperty(){},getPropertyValue(){return ""}}, dataset:{}, children:[], classList:{add(){},remove(){},toggle(){},contains(){return false}},
  textContent:'',innerHTML:'',value:'',hidden:true,clientHeight:300,clientWidth:300,attributes:{},
  setAttribute(){},removeAttribute(){},addEventListener(){},setPointerCapture(){},pause(){},load(){},
  replaceChildren(...els){this.children=els},appendChild(el){this.children.push(el)},append(){},remove(){},
  querySelector(){return null},querySelectorAll(){return []},
  getBoundingClientRect(){return {left:0,top:0,width:100,height:50}},
  getContext(){return {fillRect(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},fill(){},createLinearGradient(){return {addColorStop(){}}}}}
});
const nodes = {};
const get = s => nodes[s] ??= fake();
const calls = [];
const native = {
  setSpectrumRate:hz=>calls.push(['setSpectrumRate',hz]),
  playQueue:(a,b)=>calls.push(['playQueue',a,b]),
  selectTrack:id=>calls.push(['selectTrack',id]),
  setPlaying:playing=>calls.push(['setPlaying',playing]),
  seekTo:seconds=>calls.push(['seekTo',seconds]),
  reorderQueue:json=>calls.push(['reorderQueue',json]),
  replaceUpcomingQueue:json=>calls.push(['replaceUpcomingQueue',json])
};
let testClock=10000;
const sandbox = {
  document:{querySelector:get,querySelectorAll:()=>[],createElement:()=>fake(),createDocumentFragment:()=>fake(),documentElement:fake(),hidden:false,activeElement:fake(),addEventListener(){}},
  window:{AndroidBridge:native,devicePixelRatio:1,addEventListener(){}},
  navigator:{hardwareConcurrency:8,deviceMemory:8},
  localStorage:{getItem:()=>null,setItem(){}},
  requestAnimationFrame(){return 1},cancelAnimationFrame(){},clearTimeout(){},setTimeout(){return 1},
  console,Intl,Map,Set,Math,Number,String,JSON,Date,URL,performance:{now:()=>testClock},
};
sandbox.window.document=sandbox.document;
vm.createContext(sandbox);
vm.runInContext(code,sandbox);
vm.runInContext(`
  tracks = [
   {id:'a',artist:'X',title:'A',album:'One',uri:'content://a',duration:60,colors:DEFAULT_COLORS},
   {id:'b',artist:'X',title:'B',album:'One',uri:'content://b',duration:60,colors:DEFAULT_COLORS},
   {id:'c',artist:'Y',title:'C',album:'Two',uri:'content://c',duration:60,colors:DEFAULT_COLORS},
   {id:'d',artist:'Y',title:'D',album:'Two',uri:'content://d',duration:60,colors:DEFAULT_COLORS}
  ];
  lookup = new Map(tracks.map(t => [t.id,t]));
  order=['a','b','c','d'];current='b';nativeQueueReady=true;
  renderQueue=()=>{};toast=()=>{};
`,sandbox);
const expr = expression => vm.runInContext(expression,sandbox);
assert.equal(JSON.stringify(expr('upcomingIds()')),JSON.stringify(['c','d','a']));
expr('reorderUpcoming("a","c")');
assert.equal(JSON.stringify(expr('order')),JSON.stringify(['b','a','c','d']));
assert.deepEqual(calls.pop(),['reorderQueue',JSON.stringify(['b','a','c','d'])]);
// A callback from the previously selected track must not make the UI jump back.
expr('pendingNativeId="c";current="c";nativePlaybackState({id:"b",position:12,playWhenReady:true});');
assert.equal(expr('current'),'c');
assert.equal(expr('pendingNativeId'),'c');
expr('nativePlaybackState({id:"c",position:15,playWhenReady:true,duration:60});');
assert.equal(expr('pendingNativeId'),null);
assert.equal(expr('currentPosition'),15);
// Insert a single song next without stopping currently playing song.
expr('current="b";order=["b","a","c","d"];pendingNativeId=null;nativeQueueReady=true;');
calls.length=0;
assert.equal(expr('putNext("d")'),true);
assert.equal(JSON.stringify(expr('order')),JSON.stringify(['b','d','a','c']));
assert.deepEqual(calls.pop(),['reorderQueue',JSON.stringify(['b','d','a','c'])]);
// Move an entire album block immediately after the current track.
expr('moveAlbumNext(["c","a"])');
assert.equal(JSON.stringify(expr('order')),JSON.stringify(['b','c','a','d']));
assert.deepEqual(calls.pop(),['reorderQueue',JSON.stringify(['b','c','a','d'])]);
// Album playback must start on its first song and place the rest first.
expr('playEntireAlbum(["a","b"])');
assert.equal(expr('current'),'a');
assert.equal(JSON.stringify(expr('order')),JSON.stringify(['a','b','c','d']));
assert.equal(calls.pop()[0],'playQueue');
// Position between backend updates advances in fractional steps, not 650 ms jumps.
expr('pendingNativeId=null;nativePlaybackState({id:"a",position:4,playWhenReady:true,ready:true,buffering:false,duration:60})');
testClock+=420;
assert(Math.abs(expr('visiblePosition()')-4.42)<.01);
assert.equal(expr('groupLibrary("albums").length'),2);
// No favorites or blue focus ring: generated app must not retain obsolete UX.
const html=fs.readFileSync(__dirname+'/../app/src/main/assets/index.html','utf8');
assert(!html.includes('menuFavorite')&&!html.includes('id="favorite"'));
assert(!html.includes('ПЕРЕТАСКИВАЙ ЗА')&&!html.includes('Главная'));
assert(html.includes('data-tab="Плеер"'));
assert(html.includes('queue-drag-ghost'));

// Bottom-sheet states and Android back contract.
assert.equal(expr('sheetStage'),'closed');
expr('setQueueSheet("partial")');
assert.equal(expr('sheetStage'),'partial');
expr('setQueueSheet("full")');
assert.equal(expr('sheetStage'),'full');
assert.equal(expr('appNavigateBack()'),true);
assert.equal(expr('sheetStage'),'closed');
assert.equal(expr('appNavigateBack()'),false); // root is delegated to Android Activity
// The virtual deck maps depth offsets forward from the currently playing track.
expr('current="a";order=["a","b","c","d"];');
assert.equal(expr('deckIdAt(0)'),'a');
assert.equal(expr('deckIdAt(2)'),'c');
assert.equal(expr('deckIdAt(-1)'),null);
assert.equal(expr('deckIdAt(4)'),null);
expr('deckMode=true;deckDepth=1;');
assert.equal(expr('appNavigateBack()'),true); // escape depth browse without exiting Android
assert.equal(expr('deckMode'),false);
// UI contract: the classic X closures are gone, depth deck and native back exist.
assert(html.includes('id="queueGrab"'));
assert(!html.includes('id="close"'));
assert(!html.includes('id="closeLibrary"'));
assert(html.includes('.album.prev-card{transform:translate3d(-105%'));
const java=fs.readFileSync(__dirname+'/../app/src/main/java/com/thegathering/player/MainActivity.kt','utf8');
assert(java.includes('onBackPressedDispatcher.addCallback'));
assert(java.includes('window.appNavigateBack'));
assert(code.includes('queueList.setPointerCapture(e.pointerId)'));
assert(code.includes("queueList.addEventListener('lostpointercapture'"));
assert(code.includes('function paintDeck('));

// v0.7: multiple covers per flick and stronger upward return.
expr('order=["a","b","c","d"];current="a";');
assert(expr('depthFromGesture({startDepth:0,dy:420})')>1);
assert.equal(expr('projectedDeckDepth({startDepth:0,dy:2000,velocity:8})'),3);
assert.equal(expr('projectedDeckDepth({startDepth:3,dy:-2000,velocity:-8})'),0);
assert(expr('depthFromGesture({startDepth:3,dy:-140})')<expr('depthFromGesture({startDepth:0,dy:140})')+1);
assert(code.includes('if(deckMode){\n      paintDeck(deckDepth,false);\n      return;'));
assert(!code.includes('function paintDeckHorizontal('));
assert(code.includes('tapOffset:deckMode?Number('));
assert(code.includes('selectDeckCover(g.tapOffset)'));
assert(html.includes('id="deckTitle"') && code.includes('deckLabelNodes=new Map()'));
assert(!html.includes('filter:blur(19px);opacity:.55;\n  background:radial-gradient'));
assert(code.includes('scrub?45:playing?200:650')); // v0.23 both timelines are static
assert(code.includes('setReactiveMeterVisible')); // native polling is gated by UI visibility
assert(code.includes('native.moveQueueItem('));
assert(code.includes('function updateSheetSwipe('));
assert(code.includes('function crossfadeAlbumScene('));
assert(code.includes('window.nativeCoverPalette='));
assert(java.includes('fun moveQueueItem('));
assert(java.includes('fun requestCoverPalette('));
assert(html.includes('gatheringAuraBreath'));
// v0.9: shuffle mutates the actual queue, the next track follows it, and
// the native playlist gets that exact order (not a hidden random-next flag).
expr('deckMode=false;tracks.forEach(t=>{t.album="Same";t.albumId="same";});order=["a","b","c","d"];current="a";nativeQueueReady=true;history=["b"];');
calls.length=0;
assert.equal(expr('shuffleUpcoming()'),true);
assert.equal(expr('current'),'a');
assert.equal(expr('history.length'),1); // Playback history survives shuffle.
const shuffled=expr('order.slice()');
assert.equal(shuffled[0],'a');
assert.equal(JSON.stringify([...shuffled].sort()),JSON.stringify(['a','b','c','d']));
assert.notEqual(JSON.stringify(shuffled),JSON.stringify(['a','b','c','d']));
assert.deepEqual(calls.at(-1),['replaceUpcomingQueue',JSON.stringify(shuffled.slice(1))]);
const expectedNext=shuffled[1];
expr('next()');
assert.equal(expr('current'),expectedNext);
assert.deepEqual(calls.at(-1),['selectTrack',expectedNext]);
assert(!html.includes('id="shuffle"'));
assert(html.includes('id="shuffleQueue"'));
assert(html.includes('class="cover-rim"')||code.includes('class="cover-rim"'));
assert(!code.includes('wave.getContext(')); // v0.23 removes Canvas rendering
// v0.11: prevent the performance regressions that prompted this release.
assert(code.includes("classList.add('glow-muted')"));
assert(!code.includes('rim.style.opacity=String(Math.max(0,1-progress))'));
assert(!code.includes("getContext('2d',{alpha:true})"));
assert(!code.includes('c.clearRect(0,0,w,h)')); 
assert(html.includes('.library-panel{\n  top:0!important;bottom:0!important'));
assert(!html.includes('id="add"'));
assert(java.includes('fun isLowRamDevice()'));
assert(!code.includes("classList.add('shuffle-pulse')"));
console.log('PASS v0.11: deferred glow, transparent timeline, full library background, no +, no shuffle spin, low RAM mode');

// v0.13: a 1500-song Shuffle must send ONE native command, not O(N^2)
// incremental native moves. This CI test does not require a browser or SDK.
vm.runInContext(`
  tracks=Array.from({length:1500},(_,i)=>({id:'big'+i,uri:'content://media/audio/'+i,
    title:'Song '+i,artist:i<1000?'Solo '+i:'Band '+Math.floor((i-1000)/50),
    album:i<1000?'Single '+i:'Album '+Math.floor((i-1000)/50),
    albumId:i<1000?String(10000+i):String(100+Math.floor((i-1000)/50)),
    duration:200,colors:DEFAULT_COLORS}));
  lookup=new Map(tracks.map(t=>[t.id,t]));order=tracks.map(t=>t.id);
  current=order[0];libraryGroupCache=Object.create(null);nativeQueueReady=true;
  resetShuffleMode();renderQueue=()=>{};
`,sandbox);
assert.equal(expr('groupLibrary("albums")[0].length'),50);
assert.equal(expr('visibleGroups("albums").length'),10);
const beforeLarge=Date.now();
calls.length=0;
assert.equal(expr('shuffleUpcoming()'),true);
assert.equal(calls.length,1);
assert.equal(calls[0][0],'replaceUpcomingQueue');
assert.equal(JSON.parse(calls[0][1]).length,1499);
assert.equal(expr('shuffleUpcoming()'),true);
assert.equal(calls.length,2);
assert.equal(JSON.parse(calls[1][1]).length,1499);
assert(Date.now()-beforeLarge<5000);
const nativeReorder=java.slice(java.indexOf('fun reorderQueue('),java.indexOf('override fun onResume()'));
assert(nativeReorder.includes('player.setMediaItems(reordered'));
assert(!nativeReorder.includes('player.moveMediaItem('));
const futureMethod=java.slice(java.indexOf('fun replaceUpcomingQueue('),java.indexOf('fun reorderQueue('));
assert(futureMethod.includes('player.replaceMediaItems('));
assert(!futureMethod.includes('player.setMediaItems(')&&!futureMethod.includes('player.prepare('));
assert(html.includes('id="libraryConfig"')&&html.includes('id="titleArtist"'));
console.log('PASS v0.13: 1500 tracks, sorted grouping, atomic native Shuffle contract, two-line title');

// v0.30 playback source is not the title of the track, and is cleared outside the chosen group.
vm.runInContext(`
  tracks=[{id:'one',title:'A',artist:'Band',album:'Record',albumId:'12',uri:'content://one',colors:DEFAULT_COLORS},
  {id:'two',title:'B',artist:'Band',album:'Record',albumId:'12',uri:'content://two',colors:DEFAULT_COLORS},
  {id:'three',title:'C',artist:'Other',album:'Other record',albumId:'13',uri:'content://three',colors:DEFAULT_COLORS}];
  lookup=new Map(tracks.map(t=>[t.id,t]));order=['one','two','three'];current='one';
  setPlaybackSource('album',track());
`,sandbox);
assert.equal(get('#device').textContent,'Альбом · Record');
expr("current='two';updatePlaybackSource()");assert.equal(get('#device').textContent,'Альбом · Record');
expr("current='three';updatePlaybackSource()");assert.equal(get('#device').textContent,'Очередь');
expr("current='one';setPlaybackSource('artist',track())");assert.equal(get('#device').textContent,'Исполнитель · Band');
expr("setPlaybackSource('queue')");assert.equal(get('#queueSourceCaption').textContent,'СЕЙЧАС ИГРАЕТ · Очередь');
assert.equal(expr('rhythmTuning.rate'),60);calls.length=0;
expr('rhythmTuning.rate=120;rhythmTuning.deadZone=.3;applyRhythmTuning()');assert.deepEqual(calls.at(-1),['setSpectrumRate',120]);
assert.equal(get('#rhythm-deadZone-value').textContent,'30%');
expr("$('#rhythmReset').onclick()");assert.equal(expr('rhythmTuning.deadZone'),0);assert.equal(expr('rhythmTuning.rate'),60);
console.log('PASS v0.30: album/artist/queue source, rate bridge, dead-zone setting, reset');
