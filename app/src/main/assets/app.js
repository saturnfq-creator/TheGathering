'use strict';
// The Gathering 0.27: smoother rhythmic WebGL fluid with frame-cadence correction
// surfacing on top, compositor-only transitions and pinned library bulk actions.
// Native Media3 remains the sole source of playback position and state.
// Keep the four permanent cover layers; paint only transforms while dragging.
const $ = selector => document.querySelector(selector);
const deckReturn=$('#deckReturn');
const native = window.AndroidBridge || null;
const audio = $('#audio');
const DEFAULT_COLORS = ['#a48ca5', '#918e78'];
const coverData = 'file:///android_asset/demo_cover.png';
// Save image-processing and continuously composited glass effects on modest devices.
// WebView often does not expose deviceMemory, so treat it only as an optional hint.
const PERF_SAVER_KEY='tg.performance.saver.v1';
let perfSaver=false;
try{perfSaver=localStorage.getItem(PERF_SAVER_KEY)==='true';}catch(_){}
const automaticLowPower = (Number(navigator.deviceMemory) > 0 && Number(navigator.deviceMemory) <= 3) ||
  (Number(navigator.hardwareConcurrency) > 0 && Number(navigator.hardwareConcurrency) <= 4) ||
  !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
  !!(native && typeof native.isLowRamDevice==='function' && native.isLowRamDevice());
let lowPowerDevice=automaticLowPower || perfSaver;
document.documentElement.classList.toggle('lite-motion',lowPowerDevice);
const liquidLight = window.TheGatheringLiquid ? new window.TheGatheringLiquid($('#screen')) : null;
liquidLight?.setPowerSaver(lowPowerDevice);
window.__TG_LIQUID_LIGHT__=liquidLight;
function setPowerSaver(enabled){
  perfSaver=!!enabled;
  lowPowerDevice=automaticLowPower||perfSaver;
  document.documentElement.classList.toggle('lite-motion',lowPowerDevice);
  liquidLight?.setPowerSaver(lowPowerDevice);
  $('#powerSaverToggle')?.setAttribute('aria-checked',String(perfSaver));
  try{localStorage.setItem(PERF_SAVER_KEY,String(perfSaver));}catch(_){}
  // Canvas is not needed for the default static timeline. Lite mode also
  // avoids GPU-expensive backdrop filters and moving secondary shadows.
}

// v0.18: saved per-device visual preferences. No audio capture until opted in.
const CLASSIC_TIMELINE_KEY='tg.timeline.classic.v1';
const REACTIVE_GLOW_KEY='tg.ambient.reactive.v1';
const TRACK_BUTTONS_KEY='tg.player.trackbuttons.v1';
let trackButtonsEnabled=false;
try{trackButtonsEnabled=localStorage.getItem(TRACK_BUTTONS_KEY)==='true';}catch(_){}
function applyTrackButtonPreference(){
  $('#trackPrevious').hidden=!trackButtonsEnabled;
  $('#trackNext').hidden=!trackButtonsEnabled;
  $('#trackButtonsToggle')?.setAttribute('aria-checked',String(trackButtonsEnabled));
}
function setTrackButtons(enabled){
  trackButtonsEnabled=!!enabled;
  try{localStorage.setItem(TRACK_BUTTONS_KEY,String(trackButtonsEnabled));}catch(_){}
  applyTrackButtonPreference();
}

let classicTimeline=false;let reactiveGlow=false;
try{classicTimeline=localStorage.getItem(CLASSIC_TIMELINE_KEY)==='true';
 reactiveGlow=localStorage.getItem(REACTIVE_GLOW_KEY)==='true';}catch(_){}
function applyTimelinePreference(){
  document.documentElement.classList.toggle('modern-timeline',!classicTimeline);
  $('#classicTimelineToggle')?.setAttribute('aria-checked',String(classicTimeline));
  const wave=$('#wave');
  if(wave)wave.setAttribute('aria-hidden','true'); // Both glass timelines are now static
  updateTimes();
}
let reactiveAvailable=false;
// v0.24: an independent light engine. It does not reuse any earlier beat timers.
// A slow, programme-level envelope controls the atmosphere; spectral novelty
// gives the artwork a bounded elastic accent. Both paint ONLY opacity/transform.
const beatLight=$('#beatAura');
const edgeLight=$('#edgeAura');
const clamp01=n=>Math.max(0,Math.min(1,n));
let meterVisibleSent=null;
let lightTime=0,lightReady=0,lightFloor=.35,lightTop=.65,lightBody=.35;
let lightEnergy=0,lightBeat=0,lightMid=0;
let lightBass={previous:0,average:0,noise:.03,last:-100};
let lightMids={previous:0,average:0,noise:.03,last:-100};
let lightPaint={energy:-1,beat:-1,mid:-1};
function isPlayerActuallyVisible(){
  return !document.hidden && !$('#libraryPanel')?.classList.contains('open') &&
    $('#settingsPanel')?.hidden !== false && !$('#overlay')?.classList.contains('open') &&
    !$('#libraryConfig')?.classList.contains('open') && !$('#trackMenu')?.classList.contains('open');
}
function resetReactiveLight(preserveVisual=false){
  liquidLight?.resetAudio?.(preserveVisual);
  lightTime=0;lightReady=0;lightFloor=.35;lightTop=.65;lightBody=.35;
  if(!preserveVisual){lightEnergy=0;lightBeat=0;lightMid=0;}
  lightBass={previous:0,average:0,noise:.03,last:-100};
  lightMids={previous:0,average:0,noise:.03,last:-100};
  if(preserveVisual)return;
  lightPaint={energy:-1,beat:-1,mid:-1};
  if(beatLight){beatLight.style.opacity='0';beatLight.style.transform='translate3d(0,0,0) scale(.91)';}
  if(edgeLight){edgeLight.style.opacity='0';edgeLight.style.transform='translate3d(0,0,0) scale(.99)';}
}
function setReactiveVisual(enabled){
  const active=!!enabled && reactiveAvailable && playing && isPlayerActuallyVisible();
  document.documentElement.classList.toggle('reactive-glow-on',active);
  document.documentElement.classList.toggle('ui-obscured',!isPlayerActuallyVisible());
  liquidLight?.setActive(active);
  if(active!==meterVisibleSent){
    meterVisibleSent=active;
    native?.setReactiveMeterVisible?.(active);
  }
  if(!active && lightPaint.energy!==-1)resetReactiveLight();
}
function setReactiveGlow(enabled,fromNative=false){
  reactiveGlow=!!enabled;
  try{localStorage.setItem(REACTIVE_GLOW_KEY,String(reactiveGlow));}catch(_){}
  $('#reactiveGlowToggle')?.setAttribute('aria-checked',String(reactiveGlow));
  if(!reactiveGlow){reactiveAvailable=false;setReactiveVisual(false);}
  if(!fromNative){
    if(reactiveGlow && !native?.setReactiveGlow){
      toast('Реакция на музыку доступна в Android-приложении');
      reactiveGlow=false;
      try{localStorage.setItem(REACTIVE_GLOW_KEY,'false');}catch(_){}
      $('#reactiveGlowToggle')?.setAttribute('aria-checked','false');
    }else if(native?.setReactiveGlow)native.setReactiveGlow(reactiveGlow);
  }
}
window.nativeReactiveStatus=(available,message)=>{
  reactiveAvailable=!!available;
  if(!available && reactiveGlow){
    setReactiveGlow(false,true);
    if(message)toast(String(message));
  }
  setReactiveVisual(reactiveGlow);
};
// Spectral novelty rather than arbitrary flash timers. A steady distorted
// guitar or loud compressor cannot repeatedly retrigger the same attack.
function detectLightAttack(state,raw,now,dt,minimum,cooldown){
  const v=clamp01(Number(raw)||0);
  if(lightReady<9){state.previous=v;state.average+=(v-state.average)*.3;return 0;}
  const rise=Math.max(0,v-state.previous);
  state.average+=(v-state.average)*(1-Math.exp(-dt/(v<state.average?.30:1.55)));
  state.noise+=(Math.abs(v-state.previous)-state.noise)*.07;
  state.previous=v;
  const significant=Math.max(minimum,state.noise*1.25);
  if(v<rhythmTuning.deadZone)return 0;
  if(rise<=significant || now-state.last<cooldown || v<state.average+.065)return 0;
  state.last=now;
  return clamp01((rise-significant)*5.0 + (v-state.average-.065)*1.5);
}
// Samples arrive at the selected target rate from Android FFT/RMS, only on the
// visible playing screen. No DOM creation, no canvas or SVG filter per sample.
window.nativeAudioSpectrum=(level,bass,mids,highs)=>{
  liquidLight?.ingest(level,bass,mids,highs);
  if(liquidLight?.ready)return; // Never repaint hidden legacy effects with active GPU shader.
  if(!reactiveGlow || !reactiveAvailable || !playing || !isPlayerActuallyVisible())return;
  const now=performance.now()/1000;
  const dt=lightTime?Math.max(.004,Math.min(.24,now-lightTime)):.075;
  lightTime=now;
  const value=clamp01(Number(level)||0);
  if(lightReady<9){
    lightReady++;
    lightFloor+=(value-lightFloor)*.35;
    lightTop+=(value-lightTop)*.35;
    lightBody+=(value-lightBody)*.35;
  }else{
    // Quiet reference recovers quickly in a break but does not follow a chorus.
    lightFloor+=(value-lightFloor)*(1-Math.exp(-dt/(value<lightFloor?1.5:18)));
    lightTop+=(value-lightTop)*(1-Math.exp(-dt/(value>lightTop?.55:10)));
    lightBody+=(value-lightBody)*(1-Math.exp(-dt/(value>lightBody?.72:1.45)));
  }
  const bassAttack=detectLightAttack(lightBass,bass,now,dt,.032,.27);
  const midAttack=detectLightAttack(lightMids,mids,now,dt,.055,.34);
  // Attack quickly, relax with an elastic tail. Hits remain visibly distinct.
  lightBeat=Math.max(bassAttack,lightBeat*Math.exp(-dt/.29));
  lightMid=Math.max(midAttack,lightMid*Math.exp(-dt/.33));
  // Compare recent musical intensity with the song's own quiet baseline.
  // The range floor is intentional: loud, compressed material must not pin 1.
  const dynamic=Math.max(.12,lightTop-lightFloor);
  const relative=clamp01((lightBody-lightFloor-.018)/dynamic);
  const sustained=clamp01((lightBody-.31)*1.45);
  const target=clamp01(relative*.66+sustained*.50)*(rhythmTuning.deadZone>0?clamp01((Math.max(+bass||0,+mids||0,+highs||0)-rhythmTuning.deadZone)/.08):1);
  const smoothTau=target>lightEnergy?.76:1.65;
  lightEnergy+=(target-lightEnergy)*(1-Math.exp(-dt/smoothTau));
  const muted=!!$('#stack')?.matches('.gesture-active,.is-sliding,.deck-mode,.depth-drag');
  const energy=muted?lightEnergy*.48:lightEnergy;
  const beat=muted?lightBeat*.30:lightBeat;
  const mid=muted?lightMid*.35:lightMid;
  // Each CSS gradient is painted once per palette; on music samples only the
  // already-composited layer's transform and alpha are changed.
  if(beatLight && (Math.abs(energy-lightPaint.energy)>.012 || Math.abs(mid-lightPaint.mid)>.05)){
    beatLight.style.opacity=(lowPowerDevice ? .08+.47*energy : .10+.76*energy+.08*mid).toFixed(3);
    const scale=.90+energy*(lowPowerDevice?.18:.30)+mid*.036;
    beatLight.style.transform=`translate3d(${(mid*1.5).toFixed(2)}%,0,0) scale(${scale.toFixed(3)})`;
    lightPaint.energy=energy;lightPaint.mid=mid;
  }
  if(edgeLight && (Math.abs(beat-lightPaint.beat)>.035 || Math.abs(energy-lightPaint.edgeEnergy||0)>.045)){
    const level=.17+energy*.32+beat*(lowPowerDevice?.27:.46);
    edgeLight.style.opacity=Math.min(.91,level).toFixed(3);
    const scale=1+energy*.055+beat*(lowPowerDevice?.085:.155);
    edgeLight.style.transform=`translate3d(0,0,0) scale(${scale.toFixed(3)})`;
    lightPaint.beat=beat;lightPaint.edgeEnergy=energy;
  }
};
// Browser smoke tests can inject amplitude without pretending to recognise
// bass/drums. Real Android playback always supplies the independent FFT bands.
window.nativeAudioLevel=level=>window.nativeAudioSpectrum(level,level,level,level);

let tracks = [
  {id:'demo:1',title:'Alien Blues',artist:'Vundabar',album:'Gawk',cover:coverData,duration:258,colors:['#8c8068','#c4a990']},
  {id:'demo:2',title:'Reptilia',artist:'The Strokes',album:'',duration:219,colors:['#ad5c50','#574547']},
  {id:'demo:3',title:'No Surprises',artist:'Radiohead',album:'',duration:229,colors:['#718d83','#c6a58b']},
  {id:'demo:4',title:'Space Song',artist:'Beach House',album:'',duration:320,colors:['#a47cba','#696b9a']},
  {id:'demo:5',title:'Chamber of Reflection',artist:'Mac DeMarco',album:'',duration:231,colors:['#b9a778','#668a8b']}
];
// Hidden tracks are removed from every app view and from the native playback
// playlist, but never deleted from Android MediaStore. Persist by URI where possible.
const HIDDEN_TRACKS_KEY='tg.library.hiddenTracks.v1';
let hiddenTrackKeys=new Set();
try {const persisted=JSON.parse(localStorage.getItem(HIDDEN_TRACKS_KEY)||'[]');
  if(Array.isArray(persisted))hiddenTrackKeys=new Set(persisted.filter(x=>typeof x==='string'));}catch(_){}
let allTracks=tracks;
let selectingTracks=false;
let selectedTrackIds=new Set();
let suppressLongClickId=null;
let hiddenView=false;
let hiddenQueueSyncPending=false;
function persistentTrackKey(t){return t?.uri || ('id:'+String(t?.id));}
function isHiddenTrack(t){return hiddenTrackKeys.has(persistentTrackKey(t));}
function persistHiddenTracks(){try{localStorage.setItem(HIDDEN_TRACKS_KEY,JSON.stringify([...hiddenTrackKeys]));}catch(_){}}
let lookup = new Map(tracks.map(t => [String(t.id), t]));
let order = tracks.map(t => String(t.id));
let current = order[0];
const SOURCE_KEY='tg.playback.source.v1';
let playbackSource={kind:'queue',key:'',name:''};
try{const saved=JSON.parse(localStorage.getItem(SOURCE_KEY)||'null');if(saved&&['album','artist'].includes(saved.kind)&&typeof saved.key==='string'&&typeof saved.name==='string')playbackSource=saved;}catch(_){}
function setPlaybackSource(kind='queue',item=null){
  playbackSource=kind==='album'&&item?{kind,key:albumKey(item),name:item.album||'Без альбома'}:
    kind==='artist'&&item?{kind,key:artistName(item),name:artistName(item)}:{kind:'queue',key:'',name:''};
  updatePlaybackSource();
}
function updatePlaybackSource(){
  const t=track();
  if(t && !String(t.id).startsWith('demo:') && ((playbackSource.kind==='album'&&albumKey(t)!==playbackSource.key)||(playbackSource.kind==='artist'&&artistName(t)!==playbackSource.key)))playbackSource={kind:'queue',key:'',name:''};
  const label=playbackSource.kind==='album'?'Альбом · '+playbackSource.name:playbackSource.kind==='artist'?'Исполнитель · '+playbackSource.name:'Очередь';
  $('#device').textContent=label;$('#device').setAttribute('title',label);
  $('#queueSourceCaption').textContent='СЕЙЧАС ИГРАЕТ · '+label;
  try{localStorage.setItem(SOURCE_KEY,JSON.stringify(playbackSource));}catch(_){}
}

let playing = false;
let nativeQueueReady = false;
let pendingNativeId = null;
let playerState = null;
let lastNativeState = null;
let currentPosition = 0;
// This is *playback history*, not the previous index of the sorted library.
// A jump to track 20 must return to the last track actually HEARD.
let history = [];
const MAX_PLAY_HISTORY = 256;
function rememberPlayed(id){
  id=String(id||'');
  if(!id || history[history.length-1]===id)return;
  history.push(id);
  if(history.length>MAX_PLAY_HISTORY)history.splice(0,history.length-MAX_PLAY_HISTORY);
}
// The displayed left-side preview must match what Back will ACTUALLY play.
// This function is called when constructing the stack, never during a frame.
function previousPlayableId(forId=current){
  const selected=String(forId);
  for(let i=history.length-1;i>=0;i--){
    const id=String(history[i]);
    if(id!==selected && lookup.has(id))return id;
  }
  const pos=order.indexOf(selected);
  return pos<0 || !order.length ? selected : order[(pos-1+order.length)%order.length];
}
let secondaryRefreshTimer=0;
function scheduleSecondaryRefresh(immediate=false,delay=530){
  clearTimeout(secondaryRefreshTimer);
  if(immediate){renderQueue();syncLibraryPlayingMarkers();return;}
  // Avoid creating dozens of album thumbnails and doing library DOM work in
  // the *same frame* as a touch-up/horizontal card transition.
  secondaryRefreshTimer=setTimeout(()=>{
    secondaryRefreshTimer=0;
    renderQueue();syncLibraryPlayingMarkers();
  },530);
}
let libraryMode = 'albums';
let activeArtistKey = null;
let artistPageItems = null;
let albumBeforeArtist = null;
let artistSortMode = 'album';
let libraryGroupCache = Object.create(null);
let libraryLoaded = false;
const LIBRARY_PREF_KEY = 'tg.library.visibility.v1';
let librarySelections = {albums:null,artists:null};
let hasLibraryPrefs = false;
let libraryConfigMode = 'albums';
let libraryConfigShown = 60;
let editingVisibility = {albums:new Set(), artists:new Set()};
try {const saved=JSON.parse(localStorage.getItem(LIBRARY_PREF_KEY) || 'null');
  if(saved && Array.isArray(saved.albums) && Array.isArray(saved.artists)){librarySelections=saved;hasLibraryPrefs=true;}
}catch(_){}
let searchTerm = '';
let stackAnimating = false;
let playerSceneDirty=false;
let scrub = null;
let pendingSeek = null;
let lastWaveTime = 0;
let lastNativeStamp = 0;
let stackCards = null;
let stackTimer = null;
let queuedNavigation = 0;
let stackNeedsRebuild = false;
let activeAlbumKey = null;
let trackMenuId = null;
let lastDisplayedSecond = -1;
let lastTimelineAriaSecond=-1;
let lastTimelineAriaDuration=-1;
let importedCounter = 0;
let queueDisplayLimit = 65;
let titleMeasureFrame = 0;
let titleMeasureTimer = 0;
let glowWakeTimer = 0;
// The glow casts several shadows. The expensive shadow stays invisible while a
// card is changing position and returns only after the compositor transition.
function muteCoverGlow(){
  clearTimeout(glowWakeTimer);
  glowWakeTimer=0;
  $('#stack').classList.add('glow-muted');
}
function wakeCoverGlow(delay=250){
  clearTimeout(glowWakeTimer);
  glowWakeTimer=setTimeout(()=>{
    glowWakeTimer=0;
    if(!stackAnimating && !swipe && !deckMode){
      $('#stack').classList.remove('glow-muted');
    }
  },delay);
}

function track(id = current) { return lookup.get(String(id)); }
function index() { return order.indexOf(String(current)); }
function fmt(seconds) {
  const s = Math.max(0, Number.isFinite(Number(seconds)) ? Math.floor(Number(seconds)) : 0);
  return Math.floor(s/60) + ':' + String(s%60).padStart(2,'0');
}
function esc(input) {
  return String(input == null ? '' : input).replace(/[&<>"']/g,
    c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.style.display = 'block';
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { el.style.display = 'none'; }, 2400);
}
function art(t, eager = false) {
  const colors = t.colors || DEFAULT_COLORS;
  const backing = '<div class="art" style="--a:' + esc(colors[0]) + ';--b:' + esc(colors[1]) + '"><span>♫</span></div>';
  const cover = t.cover || t.coverUri;
  return backing + (cover ? '<img loading="' + (eager ? 'eager' : 'lazy') + '" decoding="async" src="' + esc(cover) + '" alt="" onerror="this.remove()">' : '');
}
let lastPlayIconState=null;
function updatePlay() {
  if(lastPlayIconState===playing){setReactiveVisual(reactiveGlow);return;}
  lastPlayIconState=playing;
  $('#play').innerHTML = playing ? '<svg class="tg-transport-icon" xmlns="http://www.w3.org/2000/svg" viewBox="238.70 304.10 108.16 145.17" fill="currentColor" aria-hidden="true"><path d="M260.53 447.27 L257.55 447.27 C248.25 447.27 240.70 439.73 240.70 430.42 L240.70 322.95 C240.70 313.65 248.25 306.10 257.55 306.10 L260.53 306.10 C269.84 306.10 277.38 313.65 277.38 322.95 L277.38 430.42 C277.38 439.73 269.84 447.27 260.53 447.27" opacity="0.8"/><path d="M328.01 447.27 L325.03 447.27 C315.73 447.27 308.18 439.73 308.18 430.42 L308.18 322.95 C308.18 313.65 315.73 306.10 325.03 306.10 L328.01 306.10 C337.32 306.10 344.87 313.65 344.87 322.95 L344.87 430.42 C344.87 439.73 337.32 447.27 328.01 447.27" opacity="0.8"/></svg>' : '<svg class="tg-transport-icon" xmlns="http://www.w3.org/2000/svg" viewBox="238.90 300.88 129.18 151.85" fill="currentColor" aria-hidden="true"><path d="M261.84 308.37 L357.04 364.89 C366.09 370.26 366.09 383.35 357.04 388.73 L261.84 445.25 C252.60 450.73 240.90 444.07 240.90 433.33 L240.90 320.28 C240.90 309.54 252.60 302.88 261.84 308.37" opacity="0.96"/></svg>';
  $('#play').setAttribute('aria-label', playing ? 'Пауза' : 'Воспроизвести');
  document.documentElement.classList.toggle('is-playing', !!playing);
  setReactiveVisual(reactiveGlow);
}
function activeDuration() {
  const t = track();
  return Math.max(0,Number(playerState?.id === String(current) && playerState.duration > 0
    ? playerState.duration : (t?.duration || 0)) || 0);
}
function visiblePosition(now = performance.now()) {
  if (scrub) return scrub.progress * activeDuration();
  if (track()?.url && Number.isFinite(audio.currentTime)) return audio.currentTime;
  let pos = currentPosition;
  if (track()?.uri && playerState?.id === String(current) &&
      playerState.playWhenReady && playerState.ready && !playerState.buffering && lastNativeStamp) {
    pos += Math.max(0,Math.min(2,(now-lastNativeStamp)/1000));
  }
  const duration = activeDuration();
  return Math.max(0,duration>0 ? Math.min(duration,pos) : pos);
}
function updateTimes(now = performance.now()) {
  const t = track();if (!t) return;
  const duration = activeDuration();
  const seconds = visiblePosition(now);
  const wholeSecond = Math.floor(seconds);
  if (wholeSecond !== lastDisplayedSecond) {
    $('#elapsed').textContent = fmt(seconds);
    lastDisplayedSecond = wholeSecond;
  }
  // Avoid re-setting identical ARIA attributes on every progress tick.
  if(wholeSecond!==lastTimelineAriaSecond){
    $('#timeline').setAttribute('aria-valuenow',String(wholeSecond));
    lastTimelineAriaSecond=wholeSecond;
  }
  if(duration!==lastTimelineAriaDuration){
    $('#timeline').setAttribute('aria-valuemax',String(Math.floor(duration)));
    $('#duration').textContent=fmt(duration);
    lastTimelineAriaDuration=duration;
  }
  const progress=duration>0?Math.max(0,Math.min(1,seconds/duration)):0;
  $('#timelineStaticFill').style.transform='scaleX('+progress.toFixed(5)+')';
}
function updatePlayerChrome(deferOverflow=false) {
  updatePlaybackSource();
  const t = track();if (!t) return;
  const label = $('#titleInner');
  label.textContent = t.title;
  $('#titleArtist').textContent = t.artist;
  $('#title').classList.remove('marquee');
  label.style.removeProperty('--title-overflow');
  if (titleMeasureFrame) cancelAnimationFrame(titleMeasureFrame);
  if (titleMeasureTimer) clearTimeout(titleMeasureTimer);
  // Avoid reading text layout in the same frame that four covers transition.
  if(deferOverflow){
    titleMeasureTimer=setTimeout(()=>{titleMeasureTimer=0;titleMeasureFrame=requestAnimationFrame(updateTitleOverflow);},550);
  }else titleMeasureFrame=requestAnimationFrame(updateTitleOverflow);
  lastDisplayedSecond=-1;
  updateTimes();
}
function updateTitleOverflow() {
  titleMeasureFrame = 0;
  const container=$('#title'), label=$('#titleInner');
  if(!container || !label)return;
  const excess=Math.max(0,label.scrollWidth-container.clientWidth);
  container.classList.toggle('marquee',excess>2);
  if(excess>2){
    label.style.setProperty('--title-overflow',excess+'px');
    label.style.animationDuration=Math.max(7,Math.min(16,6+excess/25))+'s';
  }
}
window.addEventListener('resize',()=>{
  if(titleMeasureFrame)cancelAnimationFrame(titleMeasureFrame);
  titleMeasureFrame=requestAnimationFrame(updateTitleOverflow);
});
// The rim belongs to each physical cover, not to the stationary stack.
// Image clipping is inside the artwork child so that the outside halo can
// move with a transformed card instead of being cut at its edges.
function fillStackCard(card,item,eager=false){
  card.innerHTML='<div class="cover-image">'+art(item,eager)+'</div><div class="deck-veil" aria-hidden="true"></div><div class="cover-rim" aria-hidden="true"></div>';
}
function makeStackCard(id,role) {
  const card=document.createElement('div');
  card.className='album '+role;
  const item=track(id);
  if(item){card.dataset.id=String(item.id);fillStackCard(card,item,role!=='back2');}
  return card;
}
// A virtualised depth deck: only the focus and a few neighbouring covers exist
// in the DOM. Absolute offsets are relative to the currently playing track.
let deckMode=false;
let deckDepth=0;
let deckPaintDepth=0;
let deckCards=new Map();
let deckLabelNodes=new Map();
let deckHorizontalTimer=0;
let deckTransitioning=false;
let lastAuraId='';
let lastBeatTrack='';
const paletteCache=new Map();
const requestedPalettes=new Set();
// Enhance a colour only when a cover changes. Never recolour on animation frames.
function vividAlbumColor(hex){
  if(!/^#[a-f0-9]{6}$/i.test(String(hex)))return '#a88679';
  const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
  const max=Math.max(...rgb),min=Math.min(...rgb),delta=max-min;
  let h=0,s=0,l=(max+min)/2;
  if(delta>0){
    s=delta/(1-Math.abs(2*l-1));
    switch(max){
      case rgb[0]:h=((rgb[1]-rgb[2])/delta)%6;break;
      case rgb[1]:h=(rgb[2]-rgb[0])/delta+2;break;
      default:h=(rgb[0]-rgb[1])/delta+4;
    }
    h=(h*60+360)%360;
  }
  // Neutral album artwork stays neutral; saturated artwork gains presence.
  s=Math.min(.84,s<.13?Math.max(.09,s*1.35):Math.max(.44,s*1.32));
  l=Math.max(.46,Math.min(.67,l*1.08+.1));
  const a=s*Math.min(l,1-l),f=n=>{
    const k=(n+h/30)%12;
    return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1))));
  };
  return '#'+[f(0),f(8),f(4)].map(n=>n.toString(16).padStart(2,'0')).join('');
}
let ambientFront=0;
let ambientColors='';
function paintAmbientLight(colors){
  const a=vividAlbumColor(colors[0]),b=vividAlbumColor(colors[1]);
  // Static light shared by queue and library, updated only when a playing
  // artwork palette actually changes. No separate animated overlay layers.
  const screen=$('#screen');
  screen?.style.setProperty('--panel-light-a',a+'64');
  screen?.style.setProperty('--panel-light-b',b+'45');
  liquidLight?.setPalette([a,b]);
  const fingerprint=a+'|'+b;
  if(fingerprint===ambientColors)return;
  ambientColors=fingerprint;
  const layers=[$('#ambientA'),$('#ambientB')];
  const inactive=1-ambientFront;
  const next=layers[inactive];
  if(!next)return;
  next.style.setProperty('--ambient-one',a+'c8');
  next.style.setProperty('--ambient-two',b+'be');
  next.style.setProperty('--liquid-one',a);
  next.style.setProperty('--liquid-two',b);
  // Only change gradient paint when the ACTUAL playing track changes.
  if(beatLight){beatLight.style.setProperty('--beat-one',a+'f5');beatLight.style.setProperty('--beat-two',b+'ec');}
  if(edgeLight){edgeLight.style.setProperty('--halo-one',a+'fa');edgeLight.style.setProperty('--halo-two',b+'f0');}
  next.classList.add('visible');
  layers[ambientFront]?.classList.remove('visible');
  ambientFront=inactive;
}
function paintCoverAura(id,requestPalette=true) {
  // Browsing the vertical deck must NEVER recolour the surrounding interface.
  // Only the currently playing track owns the background and the rim palette.
  id=String(current);
  if(!id)return;
  lastAuraId=id;
  const item=track(id);
  const colors=paletteCache.get(String(id))||item?.colors||DEFAULT_COLORS;
  const stack=$('#stack');
  const a=vividAlbumColor(colors[0])+'c9',b=vividAlbumColor(colors[1])+'bd';
  if(stack.style.getPropertyValue('--aura-a')!==a)stack.style.setProperty('--aura-a',a);
  if(stack.style.getPropertyValue('--aura-b')!==b)stack.style.setProperty('--aura-b',b);
  if(!native?.requestCoverPalette || !item?.coverUri || paletteCache.has(id) || !ambientColors)paintAmbientLight(colors);
  // Reset the onset detector on actual song changes, not on deck browsing.
  if(lastBeatTrack!==id){lastBeatTrack=id;resetReactiveLight(true);}
  // Native samples a tiny cover in a background thread, once per ID.
  if(requestPalette && native?.requestCoverPalette && item?.coverUri &&
     (!lowPowerDevice || String(id)===String(current)) && !requestedPalettes.has(String(id))){
    if(requestedPalettes.size>120)requestedPalettes.clear();
    requestedPalettes.add(String(id));
    native.requestCoverPalette(String(id),String(item.coverUri));
    // Missing embedded artwork must eventually use the normal fallback.
    setTimeout(()=>{if(!paletteCache.has(id)){paletteCache.set(id,colors);if(String(current)===id)paintAmbientLight(colors);}},900);
  }
}
window.nativeCoverPalette=(id,a,b)=>{
  if(!/^#[0-9a-f]{6}$/i.test(String(a))||!/^#[0-9a-f]{6}$/i.test(String(b)))return;
  paletteCache.set(String(id),[a,b]);
  // Repaint only the selected artwork's aura. Late responses from another
  // track must never flash the whole screen in the wrong album colour.
  if(String(id)===lastAuraId)paintCoverAura(id,false);
};
const DECK_DOWN_STEP_RATIO=.52;
const DECK_UP_IMPACT=1.55;
const MAX_DOWN_ADVANCE=4;
const MAX_UP_ADVANCE=9;
let deckMotionFrame=0;
function deckSwipeStep(){return Math.max(120,$('#stack').clientHeight*DECK_DOWN_STEP_RATIO);}
function clampDeckDepth(depth){return Math.max(0,Math.min(order.length-1,depth));}
function depthFromGesture(g){
  const ratio=g.dy/deckSwipeStep();
  const multiplied=ratio<0?ratio*DECK_UP_IMPACT:ratio;
  return clampDeckDepth(g.startDepth+Math.max(-MAX_UP_ADVANCE,Math.min(MAX_DOWN_ADVANCE,multiplied)));
}
function projectedDeckDepth(g){
  const projected=depthFromGesture(g);
  const velocity=Number.isFinite(g.velocity)?g.velocity:0; // pixels/ms
  const impulse=(velocity*245/deckSwipeStep())*(velocity<0?DECK_UP_IMPACT*1.15:1);
  const advance=Math.max(-MAX_UP_ADVANCE,Math.min(MAX_DOWN_ADVANCE,projected-g.startDepth+impulse));
  return clampDeckDepth(Math.round(g.startDepth+advance));
}
function stopDeckMotion(){
  if(deckMotionFrame){cancelAnimationFrame(deckMotionFrame);deckMotionFrame=0;}
  deckTransitioning=false;
}
function animateDeckTo(target){
  if(!deckMode)return;
  stopDeckMotion();
  target=clampDeckDepth(Math.round(target));
  deckDepth=target;
  const start=deckPaintDepth;
  const distance=Math.abs(target-start);
  if(distance<.02 || lowPowerDevice && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){
    paintDeck(target,false);
    if(target===0)requestAnimationFrame(()=>{if(deckMode && deckDepth===0)restorePlayingCover();});
    return;
  }
  deckTransitioning=true;
  const duration=Math.min(840,350+140*Math.sqrt(distance));
  const begin=performance.now();
  const ease=t=>1-Math.pow(1-t,3); // momentum with gradually diminishing speed
  function step(now){
    if(!deckMode){stopDeckMotion();return;}
    const t=Math.max(0,Math.min(1,(now-begin)/duration));
    paintDeck(start+(target-start)*ease(t),true);
    if(t<1){deckMotionFrame=requestAnimationFrame(step);return;}
    deckMotionFrame=0;deckTransitioning=false;
    paintDeck(target,false);
    if(target===0)requestAnimationFrame(()=>{if(deckMode && deckDepth===0)restorePlayingCover();});
    // Browsing is visual only; the palette stays with the playing song.
  }
  deckMotionFrame=requestAnimationFrame(step);
}
// Native callbacks and direct selections are never allowed to clone full
// album scenes. An actual Back history jump is handled by transitionHistoryBack.
function crossfadeAlbumScene(){}
let historyHandoffTimer=0;
let historyStaggerTimer=0;
function transitionHistoryBack(){
  const stack=$('#stack');
  const old=stackCards;
  if(!old || old.prev?.dataset.id!==String(current)){
    // Recover deterministically rather than animating the WRONG cover.
    stackMarkup();return;
  }
  if(stackTimer){clearTimeout(stackTimer);stackTimer=null;}
  if(historyHandoffTimer){clearTimeout(historyHandoffTimer);historyHandoffTimer=0;}
  if(historyStaggerTimer){clearTimeout(historyStaggerTimer);historyStaggerTimer=0;}
  stack.classList.remove('history-stagger-active');
  if(swipeFrame){cancelAnimationFrame(swipeFrame);swipeFrame=0;}
  stackAnimating=true;
  muteCoverGlow();
  stack.classList.add('is-sliding','history-switching');
  stack.classList.remove('gesture-active','preview-prev','gesture-settling');
  const p=index(),n=order.length;
  const backs=[];
  // Prepare only four incoming covers. No duplicated six-card scene, no
  // per-layer stagger/flash; all of them fade into place together.
  for(let k=4;k>=1;k--){
    const id=order[(p+k)%n];
    const card=makeStackCard(id,'back'+k);
    card.classList.add('history-new-back');
    card.style.setProperty('--history-depth',String(k-1));
    backs[k]=card;
    stack.appendChild(card);
  }
  // The actual previously played cover was PRELOADED on the left before the
  // swipe started. It can therefore follow the finger and become the front.
  setCardRole(old.prev,'front');
  setCardRole(old.front,'leaving-right');
  // Keep the old blue covers underneath only while the new yellow covers
  // cross-fade; do not rebuild or recolour their bitmaps during pointermove.
  for(const key of ['back1','back2','back3','back4']){
    old[key].classList.add('history-old-back');
    old[key].style.pointerEvents='none';
  }
  stackCards={front:old.prev,back1:backs[1],back2:backs[2],
    back3:backs[3],back4:backs[4],prev:null};
  const expected=stackCards.front;
  // The hero cover settles first. Then reveal the restored queue 1->4,
  // with a short stagger; only four artwork layers are animated.
  historyStaggerTimer=setTimeout(()=>{
    historyStaggerTimer=0;
    if(stackCards?.front===expected)stack.classList.add('history-stagger-active');
  },250);
  historyHandoffTimer=setTimeout(()=>{
    historyHandoffTimer=0;
    if(stackCards?.front!==expected)return;
    for(const key of ['back1','back2','back3','back4'])old[key].remove();
    old.front.remove();
    // Remove any surviving temporary album from an interrupted history handoff.
    for(const extra of stack.querySelectorAll('.album.history-old-back,.album.leaving-right'))extra.remove();
    for(const key of ['back1','back2','back3','back4'])
      stackCards[key]?.classList.remove('history-new-back');
    const previous=makeStackCard(previousPlayableId(),'prev-card');
    stack.appendChild(previous);
    stackCards.prev=previous;
    stack.classList.remove('history-switching','history-stagger-active','is-sliding');
    stackAnimating=false;
    if(stackCards.front.dataset.id!==String(current))stackMarkup();
    else{paintCoverAura(current);wakeCoverGlow(230);}
    if(queuedNavigation){const d=queuedNavigation;queuedNavigation=0;
      requestAnimationFrame(()=>d>0?next():prev());}
  },1050);
}

function deckIdAt(offset){
  const p=index();
  return p<0||offset<0||offset>=order.length?null:order[(p+offset)%order.length];
}
function clearDeckTitles(immediate=false){
  deckLabelNodes.clear();
  const caption=$('#deckTitle');
  caption.replaceChildren();
  caption.style.removeProperty('opacity');
  caption.setAttribute('aria-hidden','true');
  // Restore opacity before leaving deck mode. Cancel any in-flight CSS opacity
  // interpolation so WebView cannot resurrect the last browsing frame.
  const playingTitle=$('#title');
  if(immediate){
    playingTitle.style.transition='none';
    for(const animation of playingTitle.getAnimations?.() || [])animation.cancel();
  }
  playingTitle.style.opacity='1';
  if(immediate)requestAnimationFrame(()=>playingTitle.style.removeProperty('transition'));
}
function leaveDeckMode(){
  if(deckHorizontalTimer){clearTimeout(deckHorizontalTimer);deckHorizontalTimer=0;}
  stopDeckMotion();
  deckMode=false;
  $('#deckReturn').hidden=true;
  deckDepth=0;deckPaintDepth=0;
  deckCards.clear();
  clearDeckTitles();
  $('#stack').classList.remove('deck-mode','depth-drag','deck-handoff');
}
// At depth zero the same decoded cover and its neighbouring DOM elements
// become the ordinary player stack. Never replace the front image with an
// equivalent *new* image: doing so created a bright/dark flash and a jank.
function restorePlayingCover(){
  if(!deckMode)return;
  stopDeckMotion();
  const n=order.length,p=index(),stack=$('#stack');
  const ids=Array.from({length:5},(_,offset)=>order[(p+offset)%n]);
  const cards=ids.map((id,offset)=>{
    const existing=deckCards.get(offset);
    return existing?.dataset.id===String(id)?existing:makeStackCard(id,'deck-card');
  });
  const oldPrev=stackCards?.prev;
  const prevId=previousPlayableId();
  const prev=oldPrev?.dataset.id===String(prevId)?oldPrev:makeStackCard(prevId,'prev-card');
  for(const [offset,card] of deckCards){if(offset>4)card.remove();}
  if(!prev.isConnected)stack.appendChild(prev);
  deckMode=false;$('#deckReturn').hidden=true;deckDepth=0;deckPaintDepth=0;
  clearDeckTitles(true);
  stack.classList.remove('deck-mode','depth-drag','is-sliding','preview-prev','gesture-active','gesture-settling');
  for(let i=4;i>=0;i--)setCardRole(cards[i],i===0?'front':'back'+i);
  setCardRole(prev,'prev-card',true);
  stackCards={front:cards[0],back1:cards[1],back2:cards[2],back3:cards[3],back4:cards[4],prev};
  deckCards.clear();
  wakeCoverGlow(160);
  requestAnimationFrame(()=>{if(prev.isConnected)prev.classList.remove('recycle');});
}

function enterDeckMode(){
  if(deckMode)return true;
  if(stackAnimating||order.length<2||!stackCards)return false;
  deckMode=true;
  deckCards=new Map();
  const stack=$('#stack');stack.classList.add('deck-mode');
  $('#deckTitle').setAttribute('aria-hidden','false');
  // Reuse five already-decoded layers so browsing starts without extra cards flashing in.
  [stackCards.front,stackCards.back1,stackCards.back2,stackCards.back3,stackCards.back4].forEach((card,i)=>{
    if(i>=order.length)return;
    card.className='album deck-card';
    card.dataset.offset=String(i);
    deckCards.set(i,card);
  });
  stack.replaceChildren(edgeLight,...deckCards.values(),$('#deckReturn') || deckReturn);
  stackCards=null;
  deckDepth=0;deckPaintDepth=0;
  // Enter browsing at precisely the normal-player visual state. The title and
  // dark veil fade progressively only as depth leaves zero.
  paintDeck(0,false);
  return true;
}
function paintDeckTitle(depth){
  // Each title keeps its own DOM node and offset across depth boundaries.
  // This prevents the text flashing when the cover at depth N becomes front.
  const low=Math.max(0,Math.floor(depth)-1);
  const high=Math.min(order.length-1,Math.ceil(depth)+2);
  const root=$('#deckTitle');
  for(const [offset,node] of deckLabelNodes){
    if(offset<low||offset>high){node.remove();deckLabelNodes.delete(offset);}
  }
  const fragment=document.createDocumentFragment();
  for(let offset=low;offset<=high;offset++){
    if(deckLabelNodes.has(offset))continue;
    const t=track(deckIdAt(offset));
    if(!t)continue;
    const node=document.createElement('span');
    node.className='deck-caption-line';
    node.dataset.offset=String(offset);
    node.innerHTML='<strong class="deck-song-title">'+esc(t.title)+'</strong><small class="deck-song-artist">'+esc(t.artist)+'</small>';
    deckLabelNodes.set(offset,node);
    fragment.append(node);
  }
  root.append(fragment);
  for(const [offset,node] of deckLabelNodes){
    const difference=offset-depth;
    node.style.opacity=String(Math.max(0,1-Math.abs(difference)));
    node.style.transform=`translate3d(0,${7*difference}px,0)`;
  }
}
function paintDeck(depth,isDragging){
  if(!deckMode)return;
  depth=clampDeckDepth(depth);
  deckPaintDepth=depth;
  $('#deckReturn').hidden=depth<.5;
  const stack=$('#stack');
  // Never measure the stack during a moving gesture. Measuring between style
  // writes forced an Android WebView synchronous layout on some frames.
  stack.classList.toggle('depth-drag',!!isDragging);
  const low=Math.max(0,Math.floor(depth)-1);
  const high=Math.min(order.length-1,Math.ceil(depth)+4);
  // Keep a bounded seven-layer virtual window around the focus.
  for(const [offset,card] of deckCards){
    // Retain the currently playing image even when far away in the virtual deck.
    // Its opacity is zero at distant depths, but preserving the decoded node
    // prevents a new texture upload on the final swipe back to depth zero.
    if(offset!==0 && (offset<low||offset>high)){card.remove();deckCards.delete(offset);}
  }
  const fragment=document.createDocumentFragment();
  for(let offset=low;offset<=high;offset++){
    const id=deckIdAt(offset);
    if(!id)continue;
    let card=deckCards.get(offset);
    if(!card){
      card=makeStackCard(id,'deck-card');
      card.dataset.offset=String(offset);
      deckCards.set(offset,card);
      fragment.append(card);
    }else if(card.dataset.id!==String(id)){
      card.dataset.id=String(id);
      fillStackCard(card,track(id),offset<=depth+1);
    }
  }
  stack.append(fragment);
  for(const [offset,card] of deckCards){
    const relative=offset-depth;
    let y,scale,opacity;
    if(relative>=0){
      // Covers rise gently out of the stack. The next card is translucent until
      // it reaches the front rather than appearing fully opaque at once.
      const r=Math.min(5,relative);
      y=-(7.8*r-.25*r*r);
      scale=Math.max(.76,1-.049*r);
      // Match the normal stack at zero: no abrupt change in back-card opacity
      // when beginning/end browsing, then gently thin out deeper covers.
      opacity=Math.min(1,Math.max(0,5-r));
    }else{
      // The outgoing front cover moves only a little DOWN while fading away.
      const r=Math.min(1,-relative);
      y=17*r;
      scale=1-.024*r;
      opacity=Math.max(0,1-r);
    }
    card.style.zIndex=String(200-offset);
    card.style.transform=`translate3d(0,${y}%,0) scale(${scale})`;
    card.style.opacity=String(opacity);
    card.style.pointerEvents=(relative>=-.1 && relative<=2.7)?'auto':'none';
    // The current album gradually brightens as it approaches depth zero.
    // Only the front card needs this per-frame opacity change, not a live blur.
    const veil=card.querySelector('.deck-veil');
    if(veil)veil.style.opacity=String(offset===0 ? Math.min(.20,Math.max(0,depth*.24)) :
      Math.min(.45,Math.max(0,.12+relative*.07)));
  }
  // A continuous title crossfade avoids the final one-frame jump from the
  // queue caption back to the playing title.
  const normal=Math.max(0,Math.min(1,1-depth*1.45));
  $('#title').style.opacity=String(normal);
  $('#deckTitle').style.opacity=String(1-normal);
  paintDeckTitle(depth);
  // Palette changes only when the finger has stopped, not on every frame.
  // Browsing depth must not trigger palette changes or artwork analysis.
}
function focusDeckOffset(){return Math.max(0,Math.min(order.length-1,Math.round(deckDepth)));}
function selectDeckCover(offset){
  if(!deckMode || !Number.isInteger(offset))return;
  stopDeckMotion();
  const id=deckIdAt(offset);
  if(!id)return;
  if(id===String(current)){
    restorePlayingCover();return;
  }
  // Jumping to a viewed album cover is explicit. A vertical swipe never plays.
  choose(id,1,false,{instantDeckSelect:true});
}
function settleDeckDepth(depth){
  // The deck stays on the selected song. A vertical gesture never starts audio.
  animateDeckTo(depth);
}
function onDeckPlaybackAdvance(oldIndex,newIndex){
  if(!deckMode)return false;
  const advanced=(oldIndex+1)%order.length===newIndex;
  if(!advanced){leaveDeckMode();stackMarkup();return true;}
  // Keep the browsed visual focus in place while the background music advances.
  const depth=Math.max(0,deckDepth-1);
  stopDeckMotion();
  deckDepth=depth;
  paintDeck(depth,false);
  // The playing song may advance while the user is browsing other covers.
  // The ambient palette follows THAT new playing song, not the viewed depth.
  paintCoverAura(current);
  if(depth===0)restorePlayingCover();
  updatePlayerChrome();
  return true;
}

function stackMarkup() {
  if(deckMode)leaveDeckMode();
  if(stackTimer){clearTimeout(stackTimer);stackTimer=null;}
  stackAnimating=false;stackNeedsRebuild=false;
  const n=order.length,p=index();
  if(!n || p<0)return;
  const at=offset=>order[(p+offset+n)%n];
  const cards={front:makeStackCard(current,'front'),
    back1:makeStackCard(at(1),'back1'),back2:makeStackCard(at(2),'back2'),
    back3:makeStackCard(at(3),'back3'),back4:makeStackCard(at(4),'back4'),
    prev:makeStackCard(previousPlayableId(),'prev-card')};
  const stack=$('#stack');
  // Cancel any unfinished history handoff when the entire scene is rebuilt.
  // Without this, a delayed callback could remove freshly assigned cards.
  if(historyHandoffTimer){clearTimeout(historyHandoffTimer);historyHandoffTimer=0;}
  if(historyStaggerTimer){clearTimeout(historyStaggerTimer);historyStaggerTimer=0;}
  stack.classList.remove('gesture-active','is-sliding','preview-prev','gesture-settling',
    'history-switching','history-stagger-active');
  stack.replaceChildren(edgeLight,cards.back4,cards.back3,cards.back2,cards.back1,cards.front,cards.prev,deckReturn);
  stackCards=cards;
  paintCoverAura(current);
  updatePlayerChrome();
  if(stack.classList.contains('glow-muted') && !stackAnimating)wakeCoverGlow(390);
}
function setCardRole(card,role,recycle=false) {
  // Role changes must erase EVERY transient gesture/deck value. Old z-index
  // values (200-offset) survived conversion back from depth browsing and put
  // a previous/end-of-queue cover ABOVE the currently playing artwork.
  card.className='album '+role+(recycle?' recycle':'');
  card.style.removeProperty('transform');
  card.style.removeProperty('opacity');
  card.style.removeProperty('z-index');
  card.style.removeProperty('pointer-events');
  card.style.removeProperty('will-change');
  card.removeAttribute('data-offset');
  card.querySelector('.cover-rim')?.style.removeProperty('opacity');
  card.querySelector('.deck-veil')?.style.removeProperty('opacity');
}
function recycleCardInstant(card,id,role) {
  // Never animate a reassigned album cover from its previous physical slot.
  // Keep this card hidden while its artwork and destination are replaced.
  const t=track(id);
  setCardRole(card,role,true);
  if(t && card.dataset.id!==String(t.id)) {
    card.dataset.id=String(t.id);
    fillStackCard(card,t,role==='prev-card');
  }
  // Visibility is restored only after the next paint; there is no travel from
  // the old position and no duplicate high-z artwork crossing the deck.
  if(role==='back4'){
    card.classList.add('right-enter');
    requestAnimationFrame(()=>{
      if(!card.isConnected)return;
      card.classList.remove('recycle');
      requestAnimationFrame(()=>card.classList.remove('right-enter'));
    });
  } else {
    requestAnimationFrame(()=>{if(card.isConnected)card.classList.remove('recycle');});
  }
}
function updateStack(direction=0) {
  if(deckMode){leaveDeckMode();stackMarkup();return;}
  if(!direction || !stackCards || order.length<2){stackMarkup();return;}
  // Text measurement and marquee setup must not compete with swipe release.
  setTimeout(()=>{if(!deckMode)updatePlayerChrome(true);},75);
  if(stackAnimating){stackNeedsRebuild=true;return;}
  const old=stackCards;
  const match=direction>0 ? old.back1.dataset.id===String(current) : old.prev.dataset.id===String(current);
  if(!match){stackMarkup();return;}
  stackAnimating=true;
  if(swipeFrame){cancelAnimationFrame(swipeFrame);swipeFrame=0;}
  const stack=$('#stack');
  // One layout flush at release (NEVER during pointermove) captures the exact
  // finger-driven pose. Previously .album.gesture survived the role change,
  // leaving transition:none on the cover and causing visible jumps.
  // Do not force a synchronous layout immediately after a rapid touch gesture.
  // Compositor keeps the last finger pose while roles transition.
  stack.classList.add('is-sliding');
  stack.classList.remove('gesture-active','preview-prev');
  const pos=index(),n=order.length;
  const at=offset=>order[(pos+offset+n)%n];
  let parkingCard,parkingId,parkingRole;
  if(direction>0){
    // Forward: front exits left; preloaded next/back artwork moves forward.
    setCardRole(old.front,'leaving-left');
    setCardRole(old.back1,'front');
    setCardRole(old.back2,'back1');
    setCardRole(old.back3,'back2');
    setCardRole(old.back4,'back3');
    // The old previous (often the LAST song in the queue) is NOT allowed to
    // enter the visible stack until movement completes. It used to fly through
    // every other card when recycled during the same CSS transition.
    parkingCard=old.prev;parkingId=at(4);parkingRole='back4';
    stackCards={front:old.back1,back1:old.back2,back2:old.back3,
      back3:old.back4,back4:old.prev,prev:old.front};
  }else{
    // Reverse: previous returns FROM THE LEFT, maintaining continuity with
    // the pointer pose. The outgoing deepest card is parked offscreen.
    setCardRole(old.prev,'front');
    setCardRole(old.front,'back1');
    setCardRole(old.back1,'back2');
    setCardRole(old.back2,'back3');
    setCardRole(old.back3,'back4');
    parkingCard=old.back4;parkingId=at(-1);parkingRole='prev-card';
    stackCards={front:old.prev,back1:old.front,back2:old.back1,
      back3:old.back2,back4:old.back3,prev:old.back4};
  }
  // A transitionend could be missed by WebView when the app is backgrounded.
  // A single guarded timeout makes the handoff deterministic in both cases.
  const expectedFront=stackCards.front;
  stackTimer=setTimeout(()=>{
    stackTimer=null;
    if(stackCards?.front!==expectedFront)return;
    stack.classList.remove('is-sliding');
    if(direction>0){
      setCardRole(stackCards.prev,'prev-card');
      // Do not repurpose the old LEFT-side history preview as a right-side
      // card. A newly created back card starts at the right edge only AFTER
      // the outgoing front has finished transitioning.
      const arriving=makeStackCard(parkingId,'back4');
      arriving.classList.add('recycle','right-enter');
      stack.appendChild(arriving);
      parkingCard.remove();
      stackCards.back4=arriving;
      requestAnimationFrame(()=>{
        if(!arriving.isConnected)return;
        arriving.classList.remove('recycle');
        requestAnimationFrame(()=>arriving.classList.remove('right-enter'));
      });
    }else{
      recycleCardInstant(parkingCard,previousPlayableId(),'prev-card');
    }
    stackAnimating=false;
    if(stackNeedsRebuild || stackCards.front.dataset.id!==String(current)){
      stackNeedsRebuild=false;stackMarkup();
    }
    paintCoverAura(current);
    wakeCoverGlow(250);
    if(queuedNavigation){const dir=queuedNavigation;queuedNavigation=0;
      setTimeout(()=>dir>0?next():prev(),0);}
  },400);
}
function nativePlaylist() {
  return order.map(id => track(id)).filter(t => t && t.uri).map(t => ({
    id:String(t.id),uri:t.uri,title:t.title,artist:t.artist,album:t.album || ''
  }));
}
function choose(id, direction = 1, fromNative = false, options = {}) {
  id = String(id);
  if (!lookup.has(id)) return;
  const old = String(current);
  const changed = id !== old;
  const oldPos=order.indexOf(old),newPos=order.indexOf(id),total=order.length;
  const near=total>1 && (newPos===(oldPos+1)%total || oldPos===(newPos+1)%total);
  const historyJump=changed && options.historyReturn &&
    newPos!==(oldPos-1+total)%total;
  // A deliberate tap in the vertical deck is NOT a horizontal transition.
  // Its selected card should be the front instantly, with no phantom album
  // scene or staggered arriving covers.
  const instantDeck=!!options.instantDeckSelect;
  if (changed) {
    const oldTrack=track(old), newTrack=track(id);
    const oldAlbum=oldTrack?.albumId || oldTrack?.album || oldTrack?.coverUri || '';
    const newAlbum=newTrack?.albumId || newTrack?.album || newTrack?.coverUri || '';
    // The adjacent cards are already in the stack. Cloning the complete stack
    // on every album boundary doubled texture memory and stalled some WebViews.
    // Only non-adjacent selections need an inter-album scene crossfade.
    // Record a song that was truly heard, including jumps from the library.
    // Never push a history-return onto itself or use the library's sort order.
    if (!fromNative && !options.historyReturn && direction >= 0) rememberPlayed(old);
    current = id;
    currentPosition = 0;
    pendingSeek=null;
    lastNativeStamp=0;
    playerState = null;
  }
  const t = track();
  if(options.source)setPlaybackSource(options.source,t);else updatePlaybackSource();
  if (!fromNative) {
    if (t.uri && native) {
      pendingNativeId = id;
      audio.pause();
      audio.removeAttribute('src');
      if (!nativeQueueReady) {
        nativeQueueReady = true;
        native.playQueue(JSON.stringify(nativePlaylist()), id);
      } else {
        native.selectTrack(id);
      }
      playing = true; // provisional until Media3 reports its actual state
    } else if (t.url) {
      pendingNativeId = null;
      if (native) native.setPlaying(false);
      nativeQueueReady=false;
      audio.src = t.url;
      audio.load();
      playing = true;
      audio.play().catch(() => { playing = false; updatePlay(); toast('Не удалось открыть аудиофайл'); });
    } else {
      playing = false;
      toast('Демо-обложка. Выбери настоящую музыку из библиотеки');
    }
  }
  if (changed) {
    if($('#libraryPanel').classList.contains('open') && !instantDeck){
      // Do not animate/rebuild hidden GPU artwork while choosing in the list.
      playerSceneDirty=true;
    }else if(instantDeck){
      leaveDeckMode();stackMarkup();
    }else if(historyJump){
      updatePlayerChrome(true);
      transitionHistoryBack();
    }else updateStack(direction);
  } else updateTimes();
  updatePlay();
  // Queue and library may contain hundreds of rows. Never paint them during
  // a fast swipe animation. If the library is actually open, update promptly.
  scheduleSecondaryRefresh(
    $('#libraryPanel').classList.contains('open') || $('#overlay').classList.contains('open'),
    historyJump ? 530 : 530
  );
}
function next() {
  if(stackAnimating){queuedNavigation=1;return;}
  if(order.length<2)return;
  // The displayed queue is authoritative, including after Shuffle Queue.
  choose(order[(index()+1)%order.length],1);
}
function prev() {
  if(stackAnimating){queuedNavigation=-1;return;}
  if (order.length < 2) return;
  const actualPrevious=history.length ? history.pop() : null;
  const candidate = actualPrevious && lookup.has(String(actualPrevious))
    ? actualPrevious : order[(index()-1+order.length)%order.length];
  choose(candidate,-1,false,{historyReturn:!!actualPrevious});
}
// The optional buttons call precisely the same history-aware navigation as
// a completed horizontal swipe. If the vertical queue was being browsed,
// restore the normal deck before navigating so cards cannot remain in depth mode.
function jumpTrack(direction){
  if(deckMode){leaveDeckMode();stackMarkup();}
  if(direction>0)next();else prev();
}
$('#trackPrevious').addEventListener('click',()=>jumpTrack(-1));
$('#trackNext').addEventListener('click',()=>jumpTrack(1));
function upcomingIds() {
  const pos = index();
  if (pos < 0) return [];
  return order.slice(pos+1).concat(order.slice(0,pos));
}
function queueItem(t, isCurrent = false) {
  const row = document.createElement('div');
  row.className = 'queue-item' + (isCurrent ? ' queue-current' : '');
  row.dataset.id = String(t.id);
  row.innerHTML = '<div class="queue-cover">' + art(t) + '</div>' +
    '<div class="queue-label"><strong>' + esc(t.title) +
    '</strong><small>' + esc(t.artist) + '</small></div>' +
    (isCurrent ? '<span class="queue-playing">◖))</span>' : '<span class="handle" aria-label="Перетащить для изменения порядка">≡</span>');
  if (!isCurrent) row.querySelector('.queue-label').addEventListener('click', () => {
    choose(row.dataset.id,1);
    setQueueSheet('closed');
  });
  return row;
}
function renderQueue() {
  if(dragQueue) return; // Pointer capture and dragged placeholder must survive.
  // Do not create/decode hundreds of cover images while the sheet is closed.
  if (!$('#overlay').classList.contains('open')) return;
  const now = $('#queueNow');
  const list = $('#queueList');
  const t = track();
  if (!t) return;
  now.replaceChildren(queueItem(t,true));
  list.replaceChildren();
  const upcoming = upcomingIds();
  const fragment = document.createDocumentFragment();
  upcoming.slice(0,queueDisplayLimit).forEach(id => {
    const item = track(id); if (item) fragment.appendChild(queueItem(item));
  });
  if (upcoming.length > queueDisplayLimit) {
    const more = document.createElement('button');
    more.className = 'queue-more';
    more.textContent = 'Показать ещё (' + (upcoming.length - queueDisplayLimit) + ')';
    more.onclick = () => { queueDisplayLimit += 75; renderQueue(); };
    fragment.appendChild(more);
  }
  list.appendChild(fragment);
  $('#queueCount').textContent = 'В очереди: ' + upcoming.length;
  const shuffleButton=$('#shuffleQueue');
  if(shuffleButton)shuffleButton.disabled=upcoming.length<2;
  updateShuffleButton();
}
function refreshStackForQueue() {
  if(deckMode){paintDeck(deckDepth,false);return;}
  if(stackAnimating)stackNeedsRebuild=true;else stackMarkup();
}
// Only the future Media3 items are replaced. The current decoder is never
// stopped/prepared again, even with 1500+ tracks in the library.
// Shuffle must NOT call stackMarkup() or queueList.replaceChildren().
let shuffledStackDirty=false;
// Reuse existing image nodes to avoid flashes and expensive WebView decoding.
function refreshShuffledArtworkInPlace(force=false){
  if(!force && $('#overlay').classList.contains('open')){shuffledStackDirty=true;return;}
  if(deckMode){paintDeck(deckDepth,false);return;}
  if(stackAnimating){stackNeedsRebuild=true;return;}
  if(!stackCards || stackCards.front?.dataset.id!==String(current))return;
  const pos=index(),n=order.length;
  if(pos<0 || !n)return;
  for(let offset=1;offset<=4;offset++){
    const card=stackCards['back'+offset];
    const id=order[(pos+offset)%n];
    if(!card || card.dataset.id===id)continue;
    const item=track(id);
    if(!item)continue;
    card.dataset.id=id;
    fillStackCard(card,item,false);
  }
  // The hero and its bright travelling rim are intentionally untouched.
}
// Row-slot recycling is intentional: detaching/reinserting 65 <img> nodes
// made Android WebView flash the whole queue during Shuffle. Keep the actual
// DOM rows and their image compositor surfaces at fixed positions.
const queueThumbObserver=typeof IntersectionObserver==='function'
  ?new IntersectionObserver(entries=>{
      for(const entry of entries){
        if(!entry.isIntersecting)continue;
        queueThumbObserver.unobserve(entry.target);
        loadShuffledThumbnail(entry.target);
      }
    },{root:$('#queueList'),rootMargin:'120px'}):null;
function loadShuffledThumbnail(row){
  const uri=row.dataset.newCoverUri||'';
  const targetId=row.dataset.id;
  const cover=row.querySelector('.queue-cover');
  if(!cover)return;
  if(!uri){cover.querySelector('img')?.remove();return;}
  const img=typeof Image==='function'?new Image():document.createElement('img');
  img.alt='';img.decoding='async';
  img.onload=()=>{
    // Async cover from an older shuffle must NEVER appear over a newer row.
    if(!row.isConnected || row.dataset.id!==targetId || row.dataset.newCoverUri!==uri)return;
    const old=cover.querySelector('img');
    if(old)old.replaceWith(img);else cover.appendChild(img);
  };
  img.onerror=()=>{if(row.dataset.id===targetId)cover.querySelector('img')?.remove();};
  img.src=uri;
}
function refreshQueueRowSlot(row,id){
  id=String(id);
  if(row.dataset.id===id)return;
  const t=track(id);if(!t)return;
  row.dataset.id=id;
  row.querySelector('.queue-label strong').textContent=t.title;
  row.querySelector('.queue-label small').textContent=t.artist;
  const cover=row.querySelector('.queue-cover');
  const colors=t.colors||DEFAULT_COLORS;
  const backing=cover?.querySelector('.art');
  if(backing){backing.style.setProperty('--a',colors[0]);backing.style.setProperty('--b',colors[1]);}
  row.dataset.newCoverUri=t.cover||t.coverUri||'';
  queueThumbObserver?.unobserve(row);
  if(queueThumbObserver && row.dataset.newCoverUri)queueThumbObserver.observe(row);
  else loadShuffledThumbnail(row);
}
function renderShuffledQueueInPlace(){
  if(dragQueue || !$('#overlay').classList.contains('open'))return;
  const list=$('#queueList'),future=upcomingIds();
  const visible=future.slice(0,queueDisplayLimit);
  const rows=Array.from(list.querySelectorAll('.queue-item'));
  for(let i=0;i<visible.length;i++){
    let row=rows[i];
    if(!row){const t=track(visible[i]);if(!t)continue;
      row=queueItem(t);list.insertBefore(row,list.querySelector('.queue-more'));}
    else refreshQueueRowSlot(row,visible[i]);
  }
  for(let i=visible.length;i<rows.length;i++){queueThumbObserver?.unobserve(rows[i]);rows[i].remove();}
  let more=list.querySelector('.queue-more');
  if(future.length>visible.length){
    if(!more){more=document.createElement('button');more.className='queue-more';
      more.onclick=()=>{queueDisplayLimit+=75;renderQueue();};list.appendChild(more);}
    more.textContent='Показать ещё ('+(future.length-visible.length)+')';
  }else if(more)more.remove();
  $('#queueCount').textContent='В очереди: '+future.length;
  updateShuffleButton();
}
function syncShuffleFutureToNative(){
  if(!native || !nativeQueueReady || !track()?.uri)return;
  if(native.replaceUpcomingQueue){
    const future=upcomingIds().filter(id=>track(id)?.uri);
    native.replaceUpcomingQueue(JSON.stringify(future));
  }else syncQueueToNative();
}
function syncQueueToNative() {
  if(!native || !nativeQueueReady || !track()?.uri)return;
  const ids=order.filter(id=>!!track(id)?.uri);
  // Native 0.13 performs ONE atomic playlist replacement, never 1500 moves.
  native.reorderQueue(JSON.stringify(ids));
}
function putNext(id) {
  id=String(id);
  if(!lookup.has(id))return false;
  if(id===String(current)){toast('Этот трек уже играет');return false;}
  const rest=upcomingIds().filter(x=>x!==id);
  order=[String(current),id,...rest];
  refreshStackForQueue();
  // Do NOT replace Media3's full playlist here. setMediaItems()+prepare()
  // briefly pauses audio even if position is restored. A single move doesn't.
  if(nativeQueueReady && native?.moveNextWithoutPause && track(id)?.uri){
    native.moveNextWithoutPause(id);
  }else if(nativeQueueReady){
    syncQueueToNative();
  }
  renderQueue();
  toast('Будет играть следующим');
  return true;
}
function sortAlbumItems(items) {
  return [...items].sort((a,b)=>(a.trackNumber||0)-(b.trackNumber||0)||
    a.title.localeCompare(b.title,'ru',{numeric:true}));
}
function moveAlbumNext(ids) {
  const unique=[...new Set(ids.map(String))].filter(id=>lookup.has(id)&&id!==String(current));
  if(!unique.length)return;
  const rest=upcomingIds().filter(id=>!unique.includes(id));
  order=[String(current),...unique,...rest];
  refreshStackForQueue();
  syncQueueToNative();
  renderQueue();
  toast('Альбом добавлен следующим в очередь');
}
function playEntireAlbum(ids) {
  const unique=[...new Set(ids.map(String))].filter(id=>lookup.has(id));
  if(!unique.length)return;
  resetShuffleMode();
  const rest=order.filter(id=>!unique.includes(id));
  order=[...unique,...rest];
  current=unique[0];currentPosition=0;lastNativeStamp=0;playerState=null;pendingSeek=null;
  setPlaybackSource('album',track());
  pendingNativeId=String(current);
  stackMarkup();
  updatePlay();
  renderQueue();
  const t=track();
  if(t?.uri && native){
    audio.pause();
    nativeQueueReady=true;
    native.playQueue(JSON.stringify(nativePlaylist()),String(current));
    playing=true;
  }else if(t?.url){
    nativeQueueReady=false;
    if(native)native.setPlaying(false);
    audio.pause();audio.src=t.url;audio.load();
    audio.play().then(()=>{playing=true;updatePlay();}).catch(()=>{playing=false;updatePlay();toast('Не удалось открыть альбом');});
  }
  updatePlay();
  syncLibraryPlayingMarkers();
}
function commitUpcomingOrder(future,options={}) {
  const expected=upcomingIds();
  const expectedSet=new Set(expected);
  if(future.length!==expected.length || new Set(future).size!==expected.length ||
    future.some(id=>!expectedSet.has(id)))return false;
  if(future.every((id,i)=>id===expected[i]))return false;
  order=[String(current),...future];
  // The visible list already has the correct DOM order after a drag.
  // Rebuilding it here would cause a freeze and can destroy pointer capture.
  if(options.preserveQueueDOM){
    // This artwork is behind the sheet. Defer its DOM rebuild until the row
    // has visibly landed; audio order is updated with a single native move.
    setTimeout(refreshStackForQueue,90);
    $('#queueCount').textContent='В очереди: '+future.length;
  }else{
    refreshStackForQueue();
    renderQueue();
  }
  if(options.movedId && native?.moveQueueItem && nativeQueueReady){
    const beforeId=String(options.beforeId || current);
    setTimeout(()=>native.moveQueueItem(String(options.movedId),beforeId),30);
  }else syncQueueToNative();
  // Intentionally no toast: the queue itself confirms the change.
  return true;
}
function reorderUpcoming(draggedId, hoveredId) {
  const future=upcomingIds();
  const from=future.indexOf(String(draggedId));
  const to=future.indexOf(String(hoveredId));
  if(from<0||to<0||from===to)return false;
  future.splice(to,0,future.splice(from,1)[0]);
  return commitUpcomingOrder(future);
}
const queueList=$('#queueList');
let dragQueue=null;
const queueRowSelector='.queue-item';
function queueRows(){return Array.from(queueList.querySelectorAll(queueRowSelector));}
function expandQueueForDrag(){
  const more=queueList.querySelector('.queue-more');
  if(!more)return;
  const upcoming=upcomingIds(),from=queueRows().length;
  const until=Math.min(upcoming.length,from+65);
  const fragment=document.createDocumentFragment();
  for(let i=from;i<until;i++){
    const t=track(upcoming[i]);if(t)fragment.appendChild(queueItem(t));
  }
  queueList.insertBefore(fragment,more);
  queueDisplayLimit=Math.max(queueDisplayLimit,until);
  if(until>=upcoming.length)more.remove();
  else more.textContent='Показать ещё ('+(upcoming.length-until)+')';
}
function animateQueueShift(before){
  for(const row of queueRows()){
    if(row===dragQueue?.row)continue;
    const first=before.get(row);if(!first)continue;
    const delta=first.top-row.getBoundingClientRect().top;
    if(Math.abs(delta)<.5)continue;
    if(typeof row.animate==='function')row.animate([
      {transform:`translateY(${delta}px)`},{transform:'translateY(0)'}
    ],{duration:150,easing:'cubic-bezier(.2,.75,.2,1)'});
  }
}
function repositionQueueGap(){
  const drag=dragQueue;if(!drag)return;
  const all=queueRows();
  const others=all.filter(row=>row!==drag.row);
  const firstOffset=all.length?all[0].offsetTop:0;
  const listTop=queueList.getBoundingClientRect().top-queueList.scrollTop;
  let target=null;
  for(const row of others){
    const center=listTop+(row.offsetTop-firstOffset)+row.offsetHeight/2;
    if(drag.y<center){target=row;break;}
  }
  if(target===drag.row.nextElementSibling||(!target&&drag.row===all[all.length-1]))return;
  for(const row of all)row.getAnimations?.().forEach(a=>a.cancel());
  const before=new Map(all.map(row=>[row,row.getBoundingClientRect()]));
  queueList.insertBefore(drag.row,target||queueList.querySelector('.queue-more'));
  animateQueueShift(before);
}
function boundedDragY(y){
  const r=queueList.getBoundingClientRect();
  const half=Math.min(35,Math.max(18,dragQueue?.height/2||25));
  return Math.max(r.top+half,Math.min(r.bottom-half,y));
}
function paintQueueGhost(){
  const d=dragQueue;if(!d)return;
  d.y=boundedDragY(d.rawY);
  const delta=d.y-d.startY;
  d.ghost.style.transform=`translate3d(0,${delta}px,0) scale(1.018)`;
}
function queueScrollTick(){
  const d=dragQueue;if(!d)return;
  const rect=queueList.getBoundingClientRect();
  const edge=Math.min(90,rect.height*.23);
  let velocity=0;
  if(d.rawY<rect.top+edge)velocity=-Math.min(23,3+(rect.top+edge-d.rawY)/edge*17);
  else if(d.rawY>rect.bottom-edge)velocity=Math.min(23,3+(d.rawY-(rect.bottom-edge))/edge*17);
  if(velocity){
    const old=queueList.scrollTop;
    queueList.scrollTop+=velocity;
    if(velocity>0 && queueList.scrollHeight-queueList.clientHeight-queueList.scrollTop<170)
      expandQueueForDrag();
    if(old!==queueList.scrollTop)repositionQueueGap();
  }
  d.frame=requestAnimationFrame(queueScrollTick);
}
function startQueueDrag(e,row){
  if(dragQueue)return;
  const r=row.getBoundingClientRect(),bounds=queueList.getBoundingClientRect();
  const ghost=row.cloneNode(true);
  ghost.classList.add('queue-drag-ghost');
  Object.assign(ghost.style,{
    left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'
  });
  $('#overlay').appendChild(ghost);
  dragQueue={id:row.dataset.id,pointer:e.pointerId,row,ghost,height:r.height,
    rawY:e.clientY,y:Math.max(bounds.top,Math.min(bounds.bottom,e.clientY)),
    startY:e.clientY,frame:0};
  row.classList.add('drop-gap');
  // Pointer capture belongs to a STABLE node. The row is reparented while sorting.
  // Capturing on the moved row previously caused lost pointerup and a stuck ghost.
  queueList.setPointerCapture(e.pointerId);
  dragQueue.frame=requestAnimationFrame(queueScrollTick);
}
queueList.addEventListener('pointerdown',e=>{
  const handle=e.target.closest?.('.handle');
  if(!handle||dragQueue)return;
  const row=handle.closest('.queue-item');if(!row)return;
  startQueueDrag(e,row);
  e.preventDefault();
});
queueList.addEventListener('pointermove',e=>{
  if(!dragQueue||dragQueue.pointer!==e.pointerId)return;
  dragQueue.rawY=e.clientY;
  paintQueueGhost();
  repositionQueueGap();
  e.preventDefault();
});
function finishQueueDrag(cancelled=false){
  const d=dragQueue;if(!d)return;
  // Set state to null BEFORE releasePointerCapture; lostpointercapture may fire now.
  dragQueue=null;
  cancelAnimationFrame(d.frame);
  try{if(queueList.hasPointerCapture?.(d.pointer))queueList.releasePointerCapture(d.pointer);}catch(_){/* WebView detached */}
  queueRows().forEach(row=>row.getAnimations?.().forEach(a=>a.cancel()));
  d.row.classList.remove('drop-gap');
  if(cancelled){d.ghost.remove();renderQueue();return;}
  const visibleIds=queueRows().map(row=>row.dataset.id);
  const expected=upcomingIds();
  const visibleSet=new Set(visibleIds);
  const remaining=expected.filter(id=>!visibleSet.has(id));
  // Commit the audio queue without replacing the dragged DOM on pointerup.
  // The placeholder has already moved under the finger. Reveal it now,
  // before *any* costly Android queue command or artwork update.
  const nextOrder=[...visibleIds,...remaining];
  const movedIndex=nextOrder.indexOf(String(d.id));
  const nextId=nextOrder[movedIndex+1] || String(current);
  d.ghost.remove();
  commitUpcomingOrder(nextOrder,{preserveQueueDOM:true,movedId:d.id,beforeId:nextId});
}
queueList.addEventListener('pointerup',e=>{
  if(dragQueue?.pointer===e.pointerId)finishQueueDrag(false);
});
queueList.addEventListener('pointercancel',e=>{
  if(dragQueue?.pointer===e.pointerId)finishQueueDrag(true);
});
queueList.addEventListener('lostpointercapture',e=>{
  if(dragQueue?.pointer===e.pointerId)finishQueueDrag(true);
});
// Lost focus / app backgrounding must never leave a suspended dragged row.
window.addEventListener('blur',()=>finishQueueDrag(true));
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)finishQueueDrag(true);
});
window.addEventListener('pointerup',e=>{
  if(dragQueue?.pointer===e.pointerId)finishQueueDrag(false);
},true);
window.addEventListener('pointercancel',e=>{
  if(dragQueue?.pointer===e.pointerId)finishQueueDrag(true);
},true);
// A drag never changes state until pointerup; Android receives the same seek time.
function relativeScrub(e) {
  const rect = $('#timeline').getBoundingClientRect();
  return Math.max(0,Math.min(1,(e.clientX-rect.left)/Math.max(1,rect.width)));
}
const timeline = $('#timeline');
timeline.addEventListener('pointerdown', e => {
  scrub = {pointer:e.pointerId,progress:relativeScrub(e)};
  timeline.setPointerCapture(e.pointerId);
  updateTimes();
  e.preventDefault();
});
timeline.addEventListener('pointermove', e => {
  if (!scrub || e.pointerId !== scrub.pointer) return;
  scrub.progress = relativeScrub(e);
  lastDisplayedSecond = -1;
  updateTimes();
});
timeline.addEventListener('pointerup', e => {
  if (!scrub || e.pointerId !== scrub.pointer) return;
  const duration = (playerState?.id === String(current) && playerState.duration > 0)
    ? playerState.duration : (track()?.duration || 0);
  const seconds = Math.max(0,Math.min(duration,scrub.progress * duration));
  scrub = null;
  currentPosition = seconds;
  pendingSeek={id:String(current),target:seconds,until:performance.now()+1600};
  lastNativeStamp=performance.now();
  if (track()?.uri && native) native.seekTo(seconds);
  else if (track()?.url && Number.isFinite(audio.duration)) audio.currentTime = seconds;
  lastDisplayedSecond = -1;
  updateTimes();
});
timeline.addEventListener('pointercancel', () => { scrub = null; updateTimes(); });

$('#play').onclick = () => {
  const t = track(); if (!t) return;
  if (t.uri && native) {
    if (!nativeQueueReady) {
      nativeQueueReady = true;
      native.playQueue(JSON.stringify(nativePlaylist()),String(current));
      playing = true;
    } else {
      native.setPlaying(!playing);
      playing = !playing;
    }
  } else if (t.url) {
    if (audio.paused) {
      playing = true;
      audio.play().catch(() => { playing = false; updatePlay(); toast('Не удалось воспроизвести'); });
    } else { audio.pause(); playing = false; }
  } else toast('Открой «Библиотека» и выбери песню');
  updatePlay();
};
// Shuffle is a visible, reversible mode, not an unlabeled one-shot action.
// Both transitions update the real Media3 playlist, preserving current audio.
let shuffleActive=false;
let shuffleReferenceOrder=null;
function updateShuffleButton(){
  const button=$('#shuffleQueue');
  if(!button)return;
  button.classList.toggle('is-active',shuffleActive);
  button.setAttribute('aria-pressed',String(shuffleActive));
  const label=shuffleActive?'Выключить перемешивание':'Включить перемешивание';
  button.setAttribute('aria-label',label);
  button.title=label;
}
function resetShuffleMode(){
  shuffleActive=false;
  shuffleReferenceOrder=null;
  updateShuffleButton();
}
function shuffleUpcoming(){
  if(shuffleActive){
    const original=shuffleReferenceOrder||[];
    const live=new Set(order.map(String));
    const reference=original.filter(id=>live.has(id));
    const referenced=new Set(reference);
    const untracked=order.filter(id=>!referenced.has(id));
    const restored=[...reference,...untracked];
    const position=restored.indexOf(String(current));
    const rotated=position>=0
      ?[...restored.slice(position),...restored.slice(0,position)]
      :[String(current),...restored.filter(id=>id!==String(current))];
    order=rotated;
    resetShuffleMode();
    syncShuffleFutureToNative();
    refreshShuffledArtworkInPlace();
    renderShuffledQueueInPlace();
    return true;
  }
  const future=upcomingIds();
  if(future.length<2)return false;
  shuffleReferenceOrder=order.slice();
  const mixed=future.slice();
  for(let i=mixed.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [mixed[i],mixed[j]]=[mixed[j],mixed[i]];
  }
  if(mixed.every((id,i)=>id===future[i]))mixed.push(mixed.shift());
  order=[String(current),...mixed];
  shuffleActive=true;updateShuffleButton();
  // Playback history is independent of the order of upcoming songs.
  syncShuffleFutureToNative();
  refreshShuffledArtworkInPlace();
  renderShuffledQueueInPlace();
  return true;
}
$('#shuffleQueue').onclick=shuffleUpcoming;
$('#device').onclick = () => toast('Воспроизведение на этом устройстве');
// Interactive two-stage sheet: the top edge moves WITH the finger, not after
// pointerup. Only the grab/header/now-playing zones own this gesture.
let sheetStage = 'closed';
let sheetSwipe = null;
function setQueueSheet(stage){
  if(!['closed','partial','full'].includes(stage))return;
  if(stage==='closed' && shuffledStackDirty){
    // Replace future covers while still obscured by the queue sheet.
    shuffledStackDirty=false;
    refreshShuffledArtworkInPlace(true);
  }
  if(stage==='closed' && dragQueue)finishQueueDrag(true);
  sheetStage=stage;
  const overlay=$('#overlay');
  overlay.classList.toggle('open',stage!=='closed');
  overlay.classList.toggle('expanded',stage==='full');
  overlay.setAttribute('aria-hidden',stage==='closed'?'true':'false');
  if(stage!=='closed' && !overlay.dataset.rendered){
    queueDisplayLimit=65;
    renderQueue();
    overlay.dataset.rendered='yes';
  }
  if(stage==='closed')delete overlay.dataset.rendered;
}
$('#queueOpen').onclick=()=>setQueueSheet('partial');
$('#overlay').addEventListener('click',e=>{
  if(e.target===$('#overlay'))setQueueSheet('closed');
});
const queueGrab=$('#queueGrab');
const queueSheet=$('#queueSheet');
function maxSheetHeight(){return Math.max(220,$('#screen').clientHeight-10);}
function partialSheetHeight(){return Math.max(220,$('#screen').clientHeight*.73);}
function sheetCurrentOffset(){
  const rect=queueSheet.getBoundingClientRect();
  const screenRect=$('#screen').getBoundingClientRect();
  return Math.max(0,rect.top-screenRect.top-10);
}
function startSheetSwipe(e){
  // Controls in the header are real buttons, not drag handles.
  if(e.target.closest?.('button, input, a, [role=button]'))return;
  if(e.isPrimary===false || dragQueue || sheetSwipe || sheetStage==='closed')return;
  sheetSwipe={pointer:e.pointerId,startY:e.clientY,lastY:e.clientY,
    lastTime:performance.now(),velocity:0,dy:0,stage:sheetStage,
    initialOffset:sheetCurrentOffset()};
  queueSheet.setPointerCapture?.(e.pointerId);
  queueSheet.classList.add('sheet-following');
  e.preventDefault();
}
[queueGrab,queueSheet.querySelector('.sheet-header'),$('#queueNow'),
  ...queueSheet.querySelectorAll('.queue-caption'),queueSheet.querySelector('.foot')]
  .filter(Boolean).forEach(el=>el.addEventListener('pointerdown',startSheetSwipe));
function updateSheetSwipe(e){
  const g=sheetSwipe;
  if(!g || e.pointerId!==g.pointer)return;
  const now=performance.now();
  const dt=Math.max(1,now-g.lastTime);
  const speed=(e.clientY-g.lastY)/dt;
  g.velocity=.6*g.velocity+.4*speed;
  g.lastY=e.clientY;g.lastTime=now;
  g.dy=e.clientY-g.startY;
  // The full-size sheet moves as ONE GPU layer: changing height here forced
  // WebView to reflow/repaint album art and occasionally flash a white frame.
  const maxOffset=maxSheetHeight()-52;
  const offset=Math.max(0,Math.min(maxOffset,g.initialOffset+g.dy));
  queueSheet.style.transform=`translate3d(0,${offset}px,0)`;
  e.preventDefault();
}
function finishSheetSwipe(e,cancelled=false){
  const g=sheetSwipe;
  if(!g||g.pointer!==e.pointerId)return;
  sheetSwipe=null;
  try{if(queueSheet.hasPointerCapture?.(e.pointerId))queueSheet.releasePointerCapture(e.pointerId);}catch(_){}
  const dy= cancelled ? 0 : e.clientY-g.startY;
  const v=g.velocity;
  let destination=g.stage;
  if(g.stage==='partial'){
    if(dy< -Math.min(75,$('#screen').clientHeight*.1)||v<-.6)destination='full';
    else if(dy>Math.min(105,$('#screen').clientHeight*.17)||v>.85)destination='closed';
  }else if(g.stage==='full' && (dy>65 || v>.7)){
    destination=(dy>$('#screen').clientHeight*.48 || v>2.2)?'closed':'partial';
  }
  // CSS now animates ONLY compositor transform, never the layout height.
  queueSheet.getBoundingClientRect();
  queueSheet.classList.remove('sheet-following');
  setQueueSheet(destination);
  queueSheet.style.transform='';
}
queueSheet.addEventListener('pointermove',updateSheetSwipe);
queueSheet.addEventListener('pointerup',e=>finishSheetSwipe(e));
queueSheet.addEventListener('pointercancel',e=>finishSheetSwipe(e,true));
queueSheet.addEventListener('lostpointercapture',e=>finishSheetSwipe(e,true));
window.addEventListener('blur',()=>{if(sheetSwipe)finishSheetSwipe({pointerId:sheetSwipe.pointer,clientY:sheetSwipe.startY},true);});

// A downward pull on the track list at scrollTop=0 transfers to the SAME
// live sheet recogniser. Upward gestures remain ordinary list scrolling.
let listSwipe=null;
queueList.addEventListener('touchstart',e=>{
  if(dragQueue||sheetStage==='closed'||queueList.scrollTop>1||e.touches.length!==1||
     e.target.closest?.('.handle')){listSwipe=null;return;}
  listSwipe={y:e.touches[0].clientY,active:false};
},{passive:true});
queueList.addEventListener('touchmove',e=>{
  const l=listSwipe;
  if(!l||dragQueue||e.touches.length!==1)return;
  const y=e.touches[0].clientY;
  const delta=y-l.y;
  const canMoveSheet=delta>12 || (delta< -16 && sheetStage==='partial');
  if(!l.active && canMoveSheet && queueList.scrollTop<=1 && !sheetSwipe){
    l.active=true;
    sheetSwipe={pointer:'list-touch',startY:l.y,lastY:y,lastTime:performance.now(),
      velocity:0,dy:0,stage:sheetStage,
      initialOffset:sheetCurrentOffset()};
    queueSheet.classList.add('sheet-following');
  }
  if(l.active){
    e.preventDefault();
    updateSheetSwipe({pointerId:'list-touch',clientY:y,preventDefault(){}});
  }
},{passive:false});
queueList.addEventListener('touchend',e=>{
  if(!listSwipe)return;
  if(listSwipe.active){
    finishSheetSwipe({pointerId:'list-touch',clientY:e.changedTouches[0].clientY});
  }
  listSwipe=null;
},{passive:true});
queueList.addEventListener('touchcancel',()=>{
  if(listSwipe?.active)finishSheetSwipe({pointerId:'list-touch',clientY:listSwipe.y},true);
  listSwipe=null;
},{passive:true});


const stack = $('#stack');
deckReturn.addEventListener('pointerdown',e=>e.stopPropagation());
deckReturn.addEventListener('click',e=>{e.stopPropagation();if(deckMode)settleDeckDepth(0);});
let swipe=null;
let swipeFrame=0;
function paintCoverGesture(){
  swipeFrame=0;
  const g=swipe;
  if(!g || stackAnimating || !stackCards)return;
  // Geometry does not change during a gesture. Read it once on pointerdown
  // instead of forcing a layout query on every animation frame.
  const width=Math.max(1,g.width);
  const dx=Math.max(-width*1.15,Math.min(width*1.15,g.dx));
  const progress=Math.min(1,Math.abs(dx)/width);
  const front=stackCards.front,back1=stackCards.back1,back2=stackCards.back2,prevCard=stackCards.prev;
  // Install the pointer-motion class only once per swipe.
  if(!g.painted){
    g.painted=true;
    stack.classList.add('gesture-active');
    for(const panel of [front,back1,back2,stackCards.back3,stackCards.back4,prevCard])panel.classList.add('gesture');
  }
  // Rim shadows are muted by a single class, not repainted every frame.
  stack.classList.toggle('preview-prev',dx>0);
  if(dx<0){
    // Next: finger pulls current artwork left; the next artwork emerges beneath it.
    front.style.transform=`translate3d(${dx}px,0,0) rotate(${-progress*8}deg) scale(${1-.06*progress})`;
    front.style.opacity='1';
    back1.style.transform=`translate3d(0,${-8*(1-progress)}%,0) scale(${.95+.05*progress})`;
    back1.style.opacity='1';
    back2.style.transform=`translate3d(0,${-15+7*progress}%,0) scale(${.89+.06*progress})`;
    prevCard.style.transform='';prevCard.style.opacity='';
  }else{
    // Previous: the incoming cover enters from the LEFT and travels right with the finger.
    const incoming=prevCard;
    incoming.style.transform=`translate3d(${-(1-progress)*105}%,0,0) rotate(${-(1-progress)*8}deg) scale(${.94+.06*progress})`;
    incoming.style.opacity='1';
    front.style.transform=`translate3d(0,${-8*progress}%,0) scale(${1-.05*progress})`;
    front.style.opacity='1';
    back1.style.transform=`translate3d(0,${-8-7*progress}%,0) scale(${.95-.06*progress})`;
    back1.style.opacity='1';
    back2.style.transform='';back2.style.opacity='';
  }
}
let resetGestureTimer=0;
function resetCoverGesture(){
  if(swipeFrame){cancelAnimationFrame(swipeFrame);swipeFrame=0;}
  if(resetGestureTimer){clearTimeout(resetGestureTimer);resetGestureTimer=0;}
  if(!stackCards)return;
  const panels=Object.values(stackCards);
  const returningPrev=stack.classList.contains('preview-prev');
  // Capture the last finger pose just once on release; the main animation is
  // then handled by the compositor (transform only, no new artwork decode).
  stack.classList.remove('gesture-active');
  stack.classList.add('gesture-settling');
  panels.forEach(card=>{
    card.classList.remove('gesture');
    card.style.removeProperty('transform');
    if(!(returningPrev && card===stackCards.prev))card.style.removeProperty('opacity');
    card.querySelector('.cover-rim')?.style.removeProperty('opacity');
  });
  resetGestureTimer=setTimeout(()=>{
    resetGestureTimer=0;
    stack.classList.remove('preview-prev','gesture-settling');
    if(stackCards?.prev){stackCards.prev.style.removeProperty('opacity');}
  },390);
  wakeCoverGlow(660);
}
// A single pointer recogniser owns the cover. Lock an axis only after a small
// movement, so vertical depth browsing cannot trigger horizontal song changes.
function deckDragStep(g){
  g.depthValue=depthFromGesture(g);
  paintDeck(g.depthValue,true);
}
stack.addEventListener('pointerdown',e=>{
  if(e.isPrimary===false || stackAnimating || stack.classList.contains('gesture-settling'))return;
  if(deckMode && deckTransitioning)stopDeckMotion();
  swipe={pointer:e.pointerId,x:e.clientX,y:e.clientY,dx:0,dy:0,axis:null,
    width:stack.clientWidth,lastY:e.clientY,lastX:e.clientX,lastTime:performance.now(),started:performance.now(),velocity:0,velocityX:0,
    startDepth:deckMode?deckPaintDepth:0,depthValue:deckPaintDepth,painted:false,
    tapOffset:deckMode?Number(e.target.closest?.('.deck-card')?.dataset.offset):NaN};
  stack.setPointerCapture(e.pointerId);
});
stack.addEventListener('pointermove',e=>{
  const g=swipe;
  if(!g||g.pointer!==e.pointerId||stackAnimating)return;
  g.dx=e.clientX-g.x;g.dy=e.clientY-g.y;
  const now=performance.now(),dt=Math.max(1,now-g.lastTime);
  if(dt>5){g.velocity=.55*g.velocity+.45*((e.clientY-g.lastY)/dt);
    g.velocityX=.45*g.velocityX+.55*((e.clientX-g.lastX)/dt);
    g.lastX=e.clientX;g.lastY=e.clientY;g.lastTime=now;}
  if(!g.axis){
    if(Math.max(Math.abs(g.dx),Math.abs(g.dy))<11)return;
    if(Math.abs(g.dy)>Math.abs(g.dx)*1.17){
      if(!enterDeckMode())return;
      g.axis='vertical';g.startDepth=deckDepth;
    }else if(Math.abs(g.dx)>Math.abs(g.dy)*1.17){g.axis='horizontal';if(!deckMode)muteCoverGlow();}
    else return;
  }
  if(g.axis==='vertical'){
    if(swipeFrame)cancelAnimationFrame(swipeFrame);
    swipeFrame=requestAnimationFrame(()=>{swipeFrame=0;if(swipe===g)deckDragStep(g);});
  }else if(deckMode){
    // Once depth browsing begins, a horizontal swipe must NEVER select music.
    // Only a deliberate tap on a cover can leave the browsing mode.
    return;
  }else if(!swipeFrame){
    swipeFrame=requestAnimationFrame(paintCoverGesture);
  }
});
stack.addEventListener('pointerup',e=>{
  const g=swipe;
  if(!g||g.pointer!==e.pointerId)return;
  g.dx=e.clientX-g.x;g.dy=e.clientY-g.y;
  if(swipeFrame){cancelAnimationFrame(swipeFrame);swipeFrame=0;}
  // A fast 1-cm flick can complete before the next requestAnimationFrame.
  // Commit its LAST pointer position before handing transforms to CSS, with
  // no synchronous layout reads or artwork changes.
  if(g.axis==='horizontal' && !deckMode)paintCoverGesture();
  swipe=null;
  // Re-enable rim opacity easing before the gesture commits a new playing cover.
  stack.classList.remove('gesture-active');
  if(g.axis==='vertical'){
    settleDeckDepth(projectedDeckDepth(g));
    return;
  }
  if(g.axis==='horizontal'){
    const recentVelocity=(e.clientX-g.lastX)/Math.max(1,performance.now()-g.lastTime);
    const flingSpeed=Math.max(Math.abs(g.velocityX),Math.abs(recentVelocity));
    const distance=Math.abs(g.dx);
    const accepted=(distance>Math.max(45,g.width*.16) ||
       (distance>Math.max(20,g.width*.065) && flingSpeed>.48)) &&
      distance>Math.abs(g.dy)*1.15;
    stack.style.setProperty('--swipe-duration', Math.round(flingSpeed>.7?290:385)+'ms');
    if(deckMode){
      paintDeck(deckDepth,false);
      return;
    }
    if(accepted){
      // Let WebView COMMIT the finger pose for one paint before swapping DOM
      // roles. For short fast flicks, otherwise both writes were coalesced and
      // the card appeared to teleport into its final position.
      stack.classList.add('gesture-settling');
      requestAnimationFrame(()=>{
        stack.classList.remove('gesture-settling');
        if(g.dx<0)next();else prev();
      });
    }else resetCoverGesture();
    return;
  }
  // A tap on a visible depth cover selects that song; tapping during playback
  // never jumps to a different track by accident without an explicit target.
  if(deckMode){
    // Pointer capture retargets pointerup to #stack. Remember the original card.
    if(Number.isInteger(g.tapOffset))selectDeckCover(g.tapOffset);
  }
});
stack.addEventListener('pointercancel',e=>{
  if(!swipe||swipe.pointer!==e.pointerId)return;
  const old=swipe;swipe=null;
  if(old.axis==='vertical'||deckMode)settleDeckDepth(old.startDepth);
  else resetCoverGesture();
});
stack.addEventListener('lostpointercapture',e=>{
  if(swipe?.pointer===e.pointerId){
    swipe=null;
    if(deckMode)settleDeckDepth(deckDepth);
    else resetCoverGesture();
  }
});
document.addEventListener('keydown', e => {
  if ($('#overlay').classList.contains('open')) return;
  if (!deckMode && e.key==='ArrowLeft') next();
  if (!deckMode && e.key==='ArrowRight') prev();
  if (e.key===' ' && !['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)) {
    e.preventDefault();$('#play').click();
  }
});

function nativePlaybackState(state) {
  if (!state || typeof state !== 'object') return;
  lastNativeState = state;
  const itemId = String(state.id || '');
  // Ignore stale callbacks from an older selection during rapid swipe commands.
  if (pendingNativeId && itemId !== pendingNativeId) return;
  if (pendingNativeId && itemId === pendingNativeId) pendingNativeId = null;
  if(itemId && libraryLoaded && !track(itemId) && hiddenTrackKeys.size &&
      !hiddenQueueSyncPending && native?.replaceVisibleQueue && order.length){
    hiddenQueueSyncPending=true;
    nativeQueueReady=true;
    native.replaceVisibleQueue(JSON.stringify(nativePlaylist()),String(current));
  }
  if (itemId && track(itemId)) {
    hiddenQueueSyncPending=false;
    nativeQueueReady = true;
    if (current !== itemId && !track()?.url) {
      const oldIndex=index();
      const newIndex=order.indexOf(itemId);
      // Media3 auto-advance is also a real listening-history event.
      // JS-initiated transitions have pendingNativeId and were handled in choose.
      if(current && newIndex!==oldIndex)rememberPlayed(current);
      const direction=(newIndex===(oldIndex+1)%order.length)?1:
        (oldIndex===(newIndex+1)%order.length)?-1:0;
      const oldAlbum=track(current)?.albumId || track(current)?.album || '';
      const incomingAlbum=track(itemId)?.albumId || track(itemId)?.album || '';
      // Native auto-next also uses preloaded neighbouring cards, not a cloned
      // four-image snapshot while the user is swiping.
      if(!deckMode && direction===0 && oldAlbum && incomingAlbum && oldAlbum!==incomingAlbum)crossfadeAlbumScene();
      current = itemId;
      updatePlaybackSource();
      currentPosition = 0;
      playerState = null;
      pendingSeek=null;
      if($('#libraryPanel').classList.contains('open'))playerSceneDirty=true;
      else if(!onDeckPlaybackAdvance(oldIndex,newIndex))
        updateStack(direction); // auto-next animates only when not browsing the deck
      if(dragQueue)finishQueueDrag(true);
      renderQueue();
      syncLibraryPlayingMarkers();
    }
  }
  if (track()?.uri && itemId === String(current)) {
    playerState = {...state,id:itemId};
    if (!scrub) {
      const incoming=Math.max(0,Number(state.position)||0);
      const seeking=pendingSeek?.id===itemId && performance.now()<pendingSeek.until &&
        Math.abs(incoming-pendingSeek.target)>1.75;
      if(!seeking){pendingSeek=null;currentPosition=incoming;lastNativeStamp=performance.now();}
    }
    playing = !!state.playWhenReady;
    updatePlay();
    updateTimes();
  }
}
function nativePlaybackError(message) {
  playing = false;
  updatePlay();
  toast(String(message || 'Ошибка воспроизведения'));
}
window.nativePlaybackState = nativePlaybackState;
window.nativePlaybackError = nativePlaybackError;

// Unified library: search above Albums / Artists / Tracks, with a tile-based album browser.
function applyHiddenLibraryChange(){
  const previous=String(current);
  const previousPos=Math.max(0,order.indexOf(previous));
  tracks=allTracks.filter(t=>!isHiddenTrack(t));
  lookup=new Map(tracks.map(t=>[String(t.id),t]));
  const active=new Set(lookup.keys());
  const retained=order.filter(id=>active.has(String(id)));
  const used=new Set(retained);
  for(const t of tracks){const id=String(t.id);if(!used.has(id)){retained.push(id);used.add(id);}}
  order=retained;
  libraryGroupCache=Object.create(null);
  // Preserve existing album choices: a hidden MP3 does not delete preferences.
  if(!order.length){
    current='';playing=false;nativeQueueReady=false;
    audio.pause();if(native?.clearVisibleQueue)native.clearVisibleQueue();
    else if(native?.setPlaying)native.setPlaying(false);
    $('#stack').replaceChildren(edgeLight,deckReturn);
  }else{
    if(!active.has(previous))current=order[Math.min(previousPos,order.length-1)];
    history=history.filter(id=>active.has(String(id)));
    if(native){
      // Remove hidden songs from Android's *real* Media3 playlist too.
      // The native method preserves current position when the playing ID stays.
      if(native.replaceVisibleQueue && nativeQueueReady){
        hiddenQueueSyncPending=true;
        native.replaceVisibleQueue(JSON.stringify(nativePlaylist()),String(current));
      }else if(nativeQueueReady && native.playQueue){
        native.playQueue(JSON.stringify(nativePlaylist()),String(current));
      }
    }
    if(current!==previous){currentPosition=0;lastNativeStamp=0;playerState=null;}
    stackMarkup();
  }
  renderQueue();updatePlay();
  if($('#libraryPanel').classList.contains('open'))renderNativeLibrary(libraryMode);
}
function hideSelectedTracks(){
  if(!selectedTrackIds.size)return;
  const hidden=[...selectedTrackIds].map(id=>lookup.get(id)).filter(Boolean);
  for(const t of hidden)hiddenTrackKeys.add(persistentTrackKey(t));
  persistHiddenTracks();exitTrackSelection();
  applyHiddenLibraryChange();
  toast('Скрыто треков: '+hidden.length);
}
function showHiddenTracks(){
  hiddenView=true;exitTrackSelection();renderNativeLibrary('tracks');
}
function restoreHiddenTracks(ids){
  const wanted=new Set(ids.map(String));
  for(const t of allTracks){if(wanted.has(String(t.id)))hiddenTrackKeys.delete(persistentTrackKey(t));}
  persistHiddenTracks();applyHiddenLibraryChange();
}
function updateTrackSelectionUI(){
  const bar=$('#trackSelectionBar');
  // Detach from the library scroller so bulk actions remain reachable even
  // after scrolling 1,500 tracks down. The action bar is pinned to #screen.
  if(bar.parentElement!==$('#screen'))$('#screen').appendChild(bar);
  bar.hidden=!selectingTracks;
  $('#trackSelectionCount').textContent='Выбрано: '+selectedTrackIds.size;
  const tools=$('#libraryTrackTools');
  if(tools)tools.hidden=selectingTracks || libraryMode!=='tracks' || !!activeAlbumKey;
  document.querySelectorAll('.library-row[data-id]').forEach(row=>{
    row.classList.toggle('selected-for-hide',selectedTrackIds.has(String(row.dataset.id)));
  });
}
function exitTrackSelection(){
  selectingTracks=false;selectedTrackIds.clear();
  updateTrackSelectionUI();
}
function toggleTrackSelection(id){
  id=String(id);
  if(selectedTrackIds.has(id))selectedTrackIds.delete(id);else selectedTrackIds.add(id);
  selectingTracks=selectedTrackIds.size>0;
  updateTrackSelectionUI();
}
function libraryRow(t) {
  const row=document.createElement('div');row.className='library-row';
  row.dataset.id=String(t.id);
  const main=document.createElement('button');main.className='lib-row-main';
  main.innerHTML='<span class="lib-cover">'+art(t)+'</span><span class="lib-track-info"><strong>'+esc(t.title)+
    '</strong><small>'+esc(t.artist)+'</small></span>';
  let longTimer=0,startX=0,startY=0;
  const clearLong=()=>{if(longTimer){clearTimeout(longTimer);longTimer=0;}};
  main.addEventListener('pointerdown',e=>{
    if(e.isPrimary===false || libraryMode!=='tracks' || !!activeAlbumKey || hiddenView)return;
    startX=e.clientX;startY=e.clientY;
    clearLong();
    longTimer=setTimeout(()=>{
      longTimer=0;
      suppressLongClickId=String(t.id);
      if(!selectingTracks){selectingTracks=true;selectedTrackIds.clear();}
      selectedTrackIds.add(String(t.id));
      updateTrackSelectionUI();
    },460);
  });
  main.addEventListener('pointermove',e=>{
    if(Math.hypot(e.clientX-startX,e.clientY-startY)>12)clearLong();
  });
  main.addEventListener('pointerup',clearLong);
  main.addEventListener('pointercancel',clearLong);
  main.addEventListener('contextmenu',e=>{
    if(libraryMode!=='tracks'||hiddenView)return;
    e.preventDefault();clearLong();
    suppressLongClickId=String(t.id);
    if(!selectingTracks){selectingTracks=true;selectedTrackIds.clear();}
    selectedTrackIds.add(String(t.id));updateTrackSelectionUI();
  });
  main.onclick=()=>{
    if(suppressLongClickId===String(t.id)){suppressLongClickId=null;return;}
    if(selectingTracks){toggleTrackSelection(t.id);return;}
    if(hiddenView)return;
    choose(t.id,1,false,{source:activeAlbumKey?'album':activeArtistKey?'artist':'queue'});
  };
  const menu=document.createElement('button');menu.className='lib-more';menu.type='button';
  menu.setAttribute('aria-label','Действия с треком '+t.title);menu.textContent='⋮';
  menu.onclick=e=>{e.stopPropagation();if(selectingTracks){toggleTrackSelection(t.id);return;}openTrackMenu(t.id);};
  const indicator=document.createElement('span');
  indicator.className='lib-playing-marker';indicator.setAttribute('aria-hidden','true');
  indicator.textContent='▶';
  row.append(main,indicator,menu);
  markLibraryRow(row);
  if(selectingTracks)row.classList.toggle('selected-for-hide',selectedTrackIds.has(String(t.id)));
  return row;
}

function markLibraryRow(row){
  const isCurrent=row.dataset.id===String(current);
  row.classList.toggle('is-current',isCurrent);
  const main=row.querySelector('.lib-row-main');
  if(main){
    if(isCurrent)main.setAttribute('aria-current','true');
    else main.removeAttribute('aria-current');
  }
}
function syncLibraryPlayingMarkers(){
  const panel=$('#libraryPanel');
  if(!panel?.classList.contains('open'))return;
  panel.querySelectorAll('.library-row[data-id]').forEach(markLibraryRow);
  const playingAlbum=track() ? albumKey(track()) : '';
  panel.querySelectorAll('.album-tile[data-album-key]').forEach(tile=>{
    tile.classList.toggle('is-current-album',tile.dataset.albumKey===playingAlbum);
  });
}
function albumKey(t){
  const title=String(t.album||'').trim();
  if(!title || /^(?:без альбома|unknown album|<unknown>|неизвестный альбом)$/i.test(title))return 'single:'+t.id;
  return Number(t.albumId)>0?'album:'+t.albumId:'fallback:'+t.artist+'::'+title;
}
function groupKey(mode,t){return mode==='albums'?albumKey(t):String(t.artist||'Неизвестный исполнитель');}
function groupLibrary(mode) {
  if(libraryGroupCache[mode])return libraryGroupCache[mode];
  const groups=new Map();
  for(const t of tracks){
    if(!t.uri&&!t.url)continue;
    const key=groupKey(mode,t);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(t);
  }
  const output=[...groups.values()];
  const collator=new Intl.Collator('ru',{numeric:true,sensitivity:'base'});
  output.sort((a,b)=>b.length-a.length||collator.compare(
    mode==='albums'?(a[0].album||'Без альбома'):a[0].artist,
    mode==='albums'?(b[0].album||'Без альбома'):b[0].artist));
  libraryGroupCache[mode]=output;
  return output;
}
function prepareVisibility(){
  for(const mode of ['albums','artists']){
    if(librarySelections[mode]===null){
      // The first-run selection starts with multi-track groups, but users can
      // explicitly enable single-track albums/artists in the configurator.
      librarySelections[mode]=groupLibrary(mode).filter(g=>g.length>1).map(g=>groupKey(mode,g[0]));
    }
  }
}
function visibleGroups(mode){
  prepareVisibility();
  const keys=new Set(librarySelections[mode]);
  return groupLibrary(mode).filter(g=>keys.has(groupKey(mode,g[0])));
}
function openLibraryConfig(force=false){
  if(!libraryLoaded || !tracks.some(t=>t.uri||t.url))return;
  if(!force && hasLibraryPrefs)return;
  prepareVisibility();
  editingVisibility={albums:new Set(librarySelections.albums),artists:new Set(librarySelections.artists)};
  libraryConfigMode=libraryMode==='artists'?'artists':'albums';
  libraryConfigShown=60;
  $('#libraryConfig').classList.add('open');
  $('#libraryConfig').setAttribute('aria-hidden','false');
  $('#configSearch').value='';
  renderLibraryConfig();
}
function closeLibraryConfig(save=true){
  if(save){
    librarySelections={albums:[...editingVisibility.albums],artists:[...editingVisibility.artists]};
    try{localStorage.setItem(LIBRARY_PREF_KEY,JSON.stringify(librarySelections));}catch(_){}
    hasLibraryPrefs=true;
  }
  $('#libraryConfig').classList.remove('open');
  $('#libraryConfig').setAttribute('aria-hidden','true');
  if(save && $('#libraryPanel').classList.contains('open'))renderNativeLibrary(libraryMode);
}
function renderLibraryConfig(){
  const mode=libraryConfigMode, all=groupLibrary(mode);
  const term=$('#configSearch').value.trim().toLocaleLowerCase('ru');
  const groups=term?all.filter(g=>(mode==='albums'?(g[0].album||'Без альбома'):g[0].artist).toLocaleLowerCase('ru').includes(term)):all;
  document.querySelectorAll('.config-tab').forEach(button=>button.classList.toggle('active',button.dataset.configMode===mode));
  const list=$('#configGroups');list.replaceChildren();
  const fragment=document.createDocumentFragment(), selected=editingVisibility[mode];
  for(const g of groups.slice(0,libraryConfigShown)){
    const key=groupKey(mode,g[0]);
    const label=document.createElement('label');label.className='config-group-row';
    const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=selected.has(key);
    checkbox.addEventListener('change',()=>{if(checkbox.checked)selected.add(key);else selected.delete(key);updateConfigCount();});
    const artNode=document.createElement('span');artNode.className='config-cover';
    const representative=g.find(x=>x.cover||x.coverUri)||g[0];
    artNode.innerHTML=art(representative);
    const name=document.createElement('span');name.className='config-name';
    name.textContent=mode==='albums'?(g[0].album||'Без альбома'):g[0].artist;
    const count=document.createElement('small');count.textContent=g.length+' тр.';
    label.append(checkbox,artNode,name,count);fragment.append(label);
  }
  list.append(fragment);
  if(groups.length>libraryConfigShown){
    const more=document.createElement('button');more.className='queue-more';
    more.textContent='Показать ещё ('+(groups.length-libraryConfigShown)+')';
    more.onclick=()=>{libraryConfigShown+=60;renderLibraryConfig();};list.append(more);
  }
  updateConfigCount();
}
function updateConfigCount(){
  const groups=groupLibrary(libraryConfigMode);
  $('#configCount').textContent='Выбрано '+editingVisibility[libraryConfigMode].size+' из '+groups.length;
}
document.querySelectorAll('.config-tab').forEach(button=>button.addEventListener('click',()=>{
  libraryConfigMode=button.dataset.configMode;libraryConfigShown=60;$('#configSearch').value='';renderLibraryConfig();
}));
$('#configSearch').addEventListener('input',()=>{libraryConfigShown=60;renderLibraryConfig();});
$('#configMulti').onclick=()=>{editingVisibility[libraryConfigMode]=new Set(groupLibrary(libraryConfigMode)
  .filter(g=>g.length>1).map(g=>groupKey(libraryConfigMode,g[0])));renderLibraryConfig();};
$('#configAll').onclick=()=>{editingVisibility[libraryConfigMode]=new Set(groupLibrary(libraryConfigMode)
  .map(g=>groupKey(libraryConfigMode,g[0])));renderLibraryConfig();};
$('#configNone').onclick=()=>{editingVisibility[libraryConfigMode].clear();renderLibraryConfig();};
$('#configSave').onclick=()=>closeLibraryConfig(true);
$('#libraryManage').onclick=()=>openLibraryConfig(true);
$('#libraryHiddenToggle').onclick=()=>{
  if(hiddenView){hiddenView=false;renderNativeLibrary('tracks');}
  else showHiddenTracks();
};
$('#trackSelectionCancel').onclick=exitTrackSelection;
$('#trackSelectionHide').onclick=()=>hideSelectedTracks();

function createAlbumTile(items) {
  const t=items[0];
  const tile=document.createElement('button');tile.className='album-tile';tile.type='button';
  tile.dataset.albumKey=albumKey(t);
  tile.classList.toggle('is-current-album',tile.dataset.albumKey===(track()?albumKey(track()):''));
  tile.innerHTML='<span class="album-tile-art">'+art(t)+'</span><strong>'+esc(t.album||'Без альбома')+
    '</strong><small>'+esc(t.artist)+' · '+items.length+' тр.</small>';
  tile.onclick=()=>openAlbum(items);
  return tile;
}
// Prevent detached search results from retaining observers and artwork nodes.
// A new library render explicitly releases prior pagination observers.
const libraryBatchObservers=new Set();
function releaseLibraryBatchObservers(){
  for(const entry of libraryBatchObservers){
    if(typeof entry==='function')entry();
    else entry.disconnect();
  }
  libraryBatchObservers.clear();
}
function appendBatched(box,items,make,chunk=65) {
  let shown=0;
  const sentinel=document.createElement('div');
  sentinel.className='library-load-sentinel';
  sentinel.setAttribute('aria-hidden','true');
  let observer=null,loading=false;
  const appendNext=()=>{
    if(loading || shown>=items.length || !box.isConnected)return;
    loading=true;
    const fragment=document.createDocumentFragment();
    const until=Math.min(items.length,shown+chunk);
    for(;shown<until;shown++)fragment.appendChild(make(items[shown]));
    sentinel.remove();box.append(fragment);
    if(shown<items.length)box.append(sentinel);
    else if(observer){observer.disconnect();libraryBatchObservers.delete(observer);}
    loading=false;
  };
  // Render first batch immediately; follow-up batches are appended only when
  // scroll reaches the sentinel. 1,500 thumbnails never render in one frame.
  // The actual scroll owner is #libraryPanel (not the document).
  box.append(sentinel);
  appendNext();
  if(shown>=items.length)return;
  if('IntersectionObserver' in window){
    observer=new IntersectionObserver(entries=>{
      if(!entries.some(x=>x.isIntersecting))return;
      if(!box.isConnected){observer.disconnect();return;}
      requestAnimationFrame(appendNext);
    },{root:$('#libraryPanel'),rootMargin:'500px 0px',threshold:0});
    observer.observe(sentinel);
    libraryBatchObservers.add(observer);
  }else{
    const panel=$('#libraryPanel');
    const onScroll=()=>{
      if(!box.isConnected || shown>=items.length){panel.removeEventListener('scroll',onScroll);return;}
      if(panel.scrollHeight-panel.scrollTop-panel.clientHeight<750)appendNext();
    };
    panel.addEventListener('scroll',onScroll,{passive:true});
    libraryBatchObservers.add(()=>panel.removeEventListener('scroll',onScroll));
  }
}

function artistName(t){return String(t?.artist || 'Неизвестный исполнитель');}
function artistTrackOrder(items){
  const alpha=(a,b)=>a.title.localeCompare(b.title,'ru',{numeric:true});
  return [...items].sort((a,b)=>artistSortMode==='alpha'?alpha(a,b):
    (String(a.album||'Без альбома').localeCompare(String(b.album||'Без альбома'),'ru') ||
     (Number(a.trackNumber||0)-Number(b.trackNumber||0)) || alpha(a,b)));
}
function openArtist(name,returnAlbum=null){
  const songs=tracks.filter(t=>artistName(t)===name && (t.uri||t.url));
  if(!songs.length)return;
  releaseLibraryBatchObservers();
  albumBeforeArtist=returnAlbum?.length?returnAlbum:null;
  activeAlbumKey=null;
  activeArtistKey=name;
  artistPageItems=songs;
  $('#libraryBrowse').hidden=true;
  $('#albumDetail').hidden=false;
  $('#albumBack').textContent='‹ Назад';
  renderArtistPage();
  $('#libraryPanel').scrollTop=0;
}
function renderArtistPage(){
  if(!activeArtistKey || !artistPageItems)return;
  releaseLibraryBatchObservers();
  const root=$('#albumDetailBody');root.replaceChildren();
  const songs=artistTrackOrder(artistPageItems);
  const t=songs.find(t=>t.cover||t.coverUri)||songs[0];
  const hero=document.createElement('div');hero.className='album-hero';
  hero.innerHTML='<span class="album-tile-art">'+art(t,true)+'</span><div><h3>'+esc(activeArtistKey)+
    '</h3><p>'+songs.length+' треков</p></div>';
  const tools=document.createElement('div');tools.className='artist-page-tools';
  const sort=document.createElement('button');sort.type='button';sort.className='artist-sort-trigger';
  sort.textContent='Сортировка ▾';sort.setAttribute('aria-expanded','false');
  const menu=document.createElement('div');menu.className='artist-sort-menu';menu.hidden=true;
  for(const [mode,label] of [['alpha','По алфавиту'],['album','По альбомам']]){
    const choice=document.createElement('button');choice.type='button';
    choice.className='artist-sort-choice'+(artistSortMode===mode?' active':'');
    choice.textContent=label;
    choice.onclick=()=>{artistSortMode=mode;renderArtistPage();};
    menu.append(choice);
  }
  sort.onclick=()=>{menu.hidden=!menu.hidden;sort.setAttribute('aria-expanded',String(!menu.hidden));};
  tools.append(sort,menu);
  const list=document.createElement('div');list.className='album-tracks artist-track-list';
  root.append(hero,tools,list);
  if(artistSortMode==='album'){
    const rows=[];let lastAlbum=null;
    for(const song of songs){
      const name=song.album||'Без альбома';
      if(name!==lastAlbum){rows.push({kind:'heading',title:name});lastAlbum=name;}
      rows.push({kind:'track',song});
    }
    // One observer, one bounded list even with 1000 single-song albums.
    appendBatched(list,rows,entry=>{
      if(entry.kind==='track')return libraryRow(entry.song);
      const heading=document.createElement('h4');heading.className='artist-album-heading';
      heading.textContent=entry.title;return heading;
    },65);
  }else appendBatched(list,songs,libraryRow,65);
}
function closeDetail(){
  if(activeArtistKey && albumBeforeArtist){const back=albumBeforeArtist;albumBeforeArtist=null;
    activeArtistKey=null;artistPageItems=null;openAlbum(back);return;}
  activeArtistKey=null;artistPageItems=null;albumBeforeArtist=null;
  closeAlbum();
}
function openAlbum(items) {
  const songs=sortAlbumItems(items);
  if(!songs.length)return;
  activeAlbumKey=albumKey(songs[0]);
  activeArtistKey=null;artistPageItems=null;
  $('#albumBack').textContent='‹ Все альбомы';
  $('#libraryBrowse').hidden=true;
  $('#albumDetail').hidden=false;
  const root=$('#albumDetailBody');root.replaceChildren();
  const t=songs[0];
  const hero=document.createElement('div');hero.className='album-hero';
  hero.innerHTML='<span class="album-tile-art">'+art(t,true)+'</span><div><h3>'+esc(t.album||'Без альбома')+
    '</h3><p><button class="album-artist-link" type="button">'+esc(t.artist)+'</button><br>'+songs.length+' треков</p></div>';
  hero.querySelector('.album-artist-link').onclick=()=>openArtist(artistName(t),songs);
  const actions=document.createElement('div');actions.className='album-detail-actions';
  const play=document.createElement('button');play.className='album-play';play.textContent='▶ Слушать альбом';
  play.onclick=()=>playEntireAlbum(songs.map(x=>x.id));
  const nextButton=document.createElement('button');nextButton.className='album-queue';
  nextButton.textContent='＋ Играть следующим';nextButton.onclick=()=>moveAlbumNext(songs.map(x=>x.id));
  actions.append(play,nextButton);
  const list=document.createElement('div');list.className='album-tracks';
  root.append(hero,actions,list);
  appendBatched(list,songs,libraryRow,65);
  $('#libraryPanel').scrollTop=0;
}
function closeAlbum(){activeAlbumKey=null;activeArtistKey=null;artistPageItems=null;albumBeforeArtist=null;$('#albumDetail').hidden=true;$('#libraryBrowse').hidden=false;}
function renderSearchMatches() {
  releaseLibraryBatchObservers();
  const box=$('#nativeLibraryList');box.replaceChildren();
  const term=searchTerm.trim().toLocaleLowerCase('ru');
  $('#libraryTabs').hidden=!!term;
  $('#libraryGroupTools').hidden=!!term||libraryMode==='tracks';
  if(!term){renderNativeLibrary(libraryMode);return;}
  const matches=tracks.filter(t=>(t.uri||t.url)&&((t.title||'')+' '+(t.artist||'')+' '+(t.album||''))
    .toLocaleLowerCase('ru').includes(term));
  if(!matches.length){box.innerHTML='<p class="muted">Ничего не найдено. Попробуй другой запрос.</p>';return;}
  const header=document.createElement('p');header.className='muted';
  header.textContent='Найдено треков: '+matches.length;box.append(header);
  appendBatched(box,matches,t=>libraryRow(t),65);
}
function renderNativeLibrary(mode=libraryMode) {
  releaseLibraryBatchObservers();
  if(mode!=='tracks')exitTrackSelection();
  libraryMode=mode;
  const tools=$('#libraryTrackTools');if(tools)tools.hidden=mode!=='tracks';
  const hiddenCount=allTracks.filter(isHiddenTrack).length;
  const hiddenToggle=$('#libraryHiddenToggle');
  hiddenToggle.classList.toggle('is-open',hiddenView);
  hiddenToggle.title=hiddenView?'Вернуться ко всем трекам':'Скрытые треки: '+hiddenCount;
  hiddenToggle.setAttribute('aria-label',hiddenToggle.title);
  $('#hiddenTrackCount').textContent=hiddenCount ? String(hiddenCount) : '';
  $('#panelHeading').textContent='Библиотека';
  if(activeAlbumKey || activeArtistKey)closeAlbum();
  $('#libraryTabs').hidden=!!searchTerm.trim();
  $('#libraryGroupTools').hidden=!!searchTerm.trim()||mode==='tracks';
  document.querySelectorAll('.lib-tab').forEach(b=>b.classList.toggle('active',b.dataset.mode===mode));
  if(searchTerm.trim()){renderSearchMatches();return;}
  const box=$('#nativeLibraryList');box.replaceChildren();
  const available=tracks.filter(t=>t.uri||t.url);
  if(!available.length && !hiddenView){box.innerHTML='<p class="muted">Музыка не найдена. Проверь разрешение на аудиофайлы.</p>';return;}
  if(mode==='tracks'){
    if(hiddenView){
      const hidden=allTracks.filter(t=>isHiddenTrack(t));
      const heading=document.createElement('p');heading.className='muted';
      heading.textContent='Скрытые треки: '+hidden.length+'. Они не появляются в поиске и очереди.';
      box.append(heading);
      appendBatched(box,hidden,t=>{
        const row=document.createElement('div');row.className='library-row';
        row.innerHTML='<span class="lib-cover">'+art(t)+'</span><span class="lib-track-info"><strong>'+esc(t.title)+'</strong><small>'+esc(t.artist)+'</small></span>';
        const restore=document.createElement('button');restore.className='restore-track';restore.textContent='Вернуть';
        restore.onclick=()=>restoreHiddenTracks([t.id]);row.append(restore);return row;
      },65);
      updateTrackSelectionUI();return;
    }
    const sorted=[...available].sort((a,b)=>(a.artist+' '+a.title).localeCompare(b.artist+' '+b.title,'ru'));
    appendBatched(box,sorted,libraryRow,65);updateTrackSelectionUI();return;
  }
  const groups=visibleGroups(mode);
  $('#libraryGroupStats').textContent='Показано '+groups.length+' из '+groupLibrary(mode).length;
  if(mode==='albums'){
    const grid=document.createElement('div');grid.className='album-grid';box.append(grid);
    appendBatched(grid,groups,createAlbumTile,30);return;
  }
  // Artist rows open a dedicated page, like albums; never expand a giant inline list.
  appendBatched(box,groups,items=>{
    const t=items[0];
    const button=document.createElement('button');
    button.className='library-group artist-group-button';
    button.type='button';
    button.innerHTML='<span class="lib-cover">'+art(t)+'</span><span class="group-label"><strong>'+esc(t.artist)+
      '</strong><small>'+items.length+' треков</small></span><span class="group-arrow">›</span>';
    button.onclick=()=>openArtist(artistName(t));
    return button;
  },30);
}
function openTrackMenu(id){
  if(selectingTracks)return;
  const t=track(id);if(!t)return;
  trackMenuId=String(id);
  $('#menuTrackHeading').innerHTML='<strong>'+esc(t.title)+'</strong><small>'+esc(t.artist)+'</small>';
  $('#trackMenu').classList.add('open');
  $('#trackMenu').setAttribute('aria-hidden','false');
}
function closeTrackMenu(){
  trackMenuId=null;$('#trackMenu').classList.remove('open');$('#trackMenu').setAttribute('aria-hidden','true');
}
$('#menuClose').onclick=closeTrackMenu;
$('#trackMenu').addEventListener('click',e=>{if(e.target===$('#trackMenu'))closeTrackMenu();});
$('#menuPlayNext').onclick=()=>{const id=trackMenuId;closeTrackMenu();if(id)putNext(id);};
$('#menuPlayNow').onclick=()=>{const id=trackMenuId;closeTrackMenu();if(id)choose(id,1,false,{source:activeAlbumKey?'album':activeArtistKey?'artist':'queue'});};
function currentNavTab(){
  if(!$('#settingsPanel').hidden)return 'Настройки';
  if($('#libraryPanel').classList.contains('open'))return 'Библиотека';
  return 'Плеер';
}
function setActiveNav(tab){
  document.querySelectorAll('.nav-item').forEach(b=>
    b.classList.toggle('active',b.dataset.tab===tab));
}
function closeSettings(){
  $('#settingsPanel').hidden=true;
  setActiveNav($('#libraryPanel').classList.contains('open')?'Библиотека':'Плеер');
}
function showPlayer(){
  if(!$('#settingsPanel').hidden)closeSettings();
  if($('#libraryPanel').classList.contains('open'))closeLibrary();
  setActiveNav('Плеер');
}
function closeLibrary(){
  exitTrackSelection();hiddenView=false;closeTrackMenu();closeAlbum();
  // Finish the player scene behind the opaque library, THEN expose it.
  if(playerSceneDirty){stackMarkup();updatePlayerChrome(true);playerSceneDirty=false;}
  $('#libraryPanel').classList.remove('open');
  $('#screen').classList.remove('library-visible');
  setActiveNav(!$('#settingsPanel').hidden?'Настройки':'Плеер');
}
function openLibrary(reset=false){
  if(sheetStage!=='closed')setQueueSheet('closed');
  if(!$('#settingsPanel').hidden)$('#settingsPanel').hidden=true;
  const open=$('#libraryPanel').classList.contains('open');
  $('#libraryPanel').classList.add('open');
  $('#screen').classList.add('library-visible');
  if(reset){
    exitTrackSelection();hiddenView=false;closeTrackMenu();
    closeAlbum();
    $('#librarySearch').value='';searchTerm='';$('#clearSearch').hidden=true;
    renderNativeLibrary('albums');
    $('#libraryPanel').scrollTo({top:0,behavior:'smooth'});
  }else if(!open){
    renderNativeLibrary();
    if(libraryLoaded && !hasLibraryPrefs)openLibraryConfig();
  }
  setActiveNav('Библиотека');
  setReactiveVisual(reactiveGlow);
}
function showSettings(){
  if(sheetStage!=='closed')setQueueSheet('closed');
  $('#settingsPanel').hidden=false;
  setActiveNav('Настройки');
  applyTimelinePreference();
  $('#reactiveGlowToggle').setAttribute('aria-checked',String(reactiveGlow));
  setReactiveVisual(reactiveGlow);
}
function appNavigateBack(){
  if(!$('#settingsPanel').hidden){closeSettings();return true;}
  if(selectingTracks){exitTrackSelection();return true;}
  if(hiddenView && $('#libraryPanel').classList.contains('open')){hiddenView=false;renderNativeLibrary('tracks');return true;}
  if($('#libraryConfig').classList.contains('open')){closeLibraryConfig(true);return true;}
  if($('#trackMenu').classList.contains('open')){closeTrackMenu();return true;}
  if(sheetStage!=='closed'){setQueueSheet('closed');return true;}
  if(activeAlbumKey || activeArtistKey){closeDetail();return true;}
  if($('#libraryPanel').classList.contains('open')){closeLibrary();return true;}
  if(deckMode){leaveDeckMode();stackMarkup();return true;}
  return false;
}
window.appNavigateBack=appNavigateBack;
document.querySelectorAll('.nav-item').forEach(button=>button.addEventListener('click',()=>{
  const tab=button.dataset.tab;
  if(tab==='Библиотека')openLibrary($('#libraryPanel').classList.contains('open') && $('#settingsPanel').hidden);
  else if(tab==='Плеер')showPlayer();
  else showSettings();
}));
$('#classicTimelineToggle').onclick=()=>{
  classicTimeline=!classicTimeline;
  try{localStorage.setItem(CLASSIC_TIMELINE_KEY,String(classicTimeline));}catch(_){}
  applyTimelinePreference();
};
$('#trackButtonsToggle').onclick=()=>setTrackButtons(!trackButtonsEnabled);
$('#reactiveGlowToggle').onclick=()=>setReactiveGlow(!reactiveGlow);
const rhythmKeys=['bass','mid','drums','pulse','attack','decay','motion','brightness'];
const rhythmStorage='tg.rhythm.tuning.v1';
const rhythmRates=[24,30,60,120];
const rhythmDefaults=()=>({...Object.fromEntries(rhythmKeys.map(k=>[k,1])),deadZone:0,rate:60});
let rhythmTuning=rhythmDefaults();
try{const saved=JSON.parse(localStorage.getItem(rhythmStorage)||'{}');for(const k of rhythmKeys){if(Number.isFinite(saved?.[k]))rhythmTuning[k]=Math.max(k==='drums'?0:.25,Math.min(2,saved[k]));}
 if(Number.isFinite(saved?.deadZone))rhythmTuning.deadZone=Math.max(0,Math.min(.95,saved.deadZone));
 if(rhythmRates.includes(saved?.rate))rhythmTuning.rate=saved.rate;
}catch(_){}
let sentSpectrumRate=null;
function applyRhythmTuning(){
  liquidLight?.setTuning(rhythmTuning);
  for(const k of [...rhythmKeys,'deadZone']){const v=Math.round(rhythmTuning[k]*100);$('#rhythm-'+k).value=String(v);$('#rhythm-'+k+'-value').textContent=v+'%';}
  $('#rhythm-rate').value=String(rhythmTuning.rate);
  if(sentSpectrumRate!==rhythmTuning.rate){sentSpectrumRate=rhythmTuning.rate;native?.setSpectrumRate?.(rhythmTuning.rate);}
  try{localStorage.setItem(rhythmStorage,JSON.stringify(rhythmTuning));}catch(_){}
}
for(const k of [...rhythmKeys,'deadZone'])$('#rhythm-'+k).addEventListener('input',e=>{rhythmTuning[k]=Number(e.target.value)/100;applyRhythmTuning();});
$('#rhythm-rate').addEventListener('change',e=>{const rate=Number(e.target.value);if(rhythmRates.includes(rate)){rhythmTuning.rate=rate;applyRhythmTuning();}});
$('#rhythmReset').onclick=()=>{rhythmTuning=rhythmDefaults();applyRhythmTuning();};
applyRhythmTuning();

$('#powerSaverToggle').onclick=()=>setPowerSaver(!perfSaver);
$('#powerSaverToggle').setAttribute('aria-checked',String(perfSaver));
$('#systemEqualizer').onclick=()=>{
  if(native?.openSystemEqualizer)native.openSystemEqualizer();
  else toast('Системный эквалайзер доступен в Android-приложении');
};
// Swipe navigation only across unused background space, never covers, rows,
// controls, queue, system-back edge, or while the library scrolls vertically.
const passiveNavigationTargets='button,a,input,textarea,select,svg,.stack,.timeline,.play,.bottom-nav,.album-tile,.library-row,.album-tracks,.track-menu-sheet,.library-config-sheet,.sheet,.track-title,.deck-track-title,.settings-group';
let surfaceSwipe=null;
const rootScreen=$('#screen');
rootScreen.addEventListener('touchstart',e=>{
  surfaceSwipe=null;
  if(e.touches.length!==1 || sheetStage!=='closed' ||
     !$('#settingsPanel').hidden || $('#trackMenu').classList.contains('open') ||
     $('#libraryConfig').classList.contains('open'))return;
  const touch=e.touches[0];
  const rect=rootScreen.getBoundingClientRect();
  if(touch.clientX-rect.left<26 || rect.right-touch.clientX<26)return;
  if(e.target.closest?.(passiveNavigationTargets))return;
  surfaceSwipe={x:touch.clientX,y:touch.clientY,tab:currentNavTab(),cancelled:false};
},{passive:true});
rootScreen.addEventListener('touchmove',e=>{
  if(!surfaceSwipe || e.touches.length!==1)return;
  const dy=Math.abs(e.touches[0].clientY-surfaceSwipe.y);
  const dx=Math.abs(e.touches[0].clientX-surfaceSwipe.x);
  if(dy>22 && dy>dx*.75)surfaceSwipe.cancelled=true;
},{passive:true});
rootScreen.addEventListener('touchend',e=>{
  const g=surfaceSwipe;surfaceSwipe=null;
  if(!g || g.cancelled || e.changedTouches.length!==1)return;
  const dx=e.changedTouches[0].clientX-g.x;
  const dy=e.changedTouches[0].clientY-g.y;
  if(Math.abs(dx)<68 || Math.abs(dx)<Math.abs(dy)*1.6)return;
  if(g.tab==='Плеер' && dx<0)openLibrary();
  else if(g.tab==='Библиотека' && dx>0)showPlayer();
},{passive:true});
rootScreen.addEventListener('touchcancel',()=>{surfaceSwipe=null;},{passive:true});
document.querySelectorAll('.lib-tab').forEach(button=>button.onclick=()=>{hiddenView=false;exitTrackSelection();renderNativeLibrary(button.dataset.mode);});
$('#albumBack').onclick=closeDetail;
$('#librarySearch').addEventListener('input',e=>{
  exitTrackSelection();hiddenView=false;searchTerm=e.target.value;
  $('#clearSearch').hidden=!searchTerm;
  renderSearchMatches();
});
$('#clearSearch').onclick=()=>{
  $('#librarySearch').value='';searchTerm='';$('#clearSearch').hidden=true;
  renderNativeLibrary(libraryMode);$('#librarySearch').focus();
};
function nativeLibraryLoaded(items) {
  if (!Array.isArray(items) || !items.length) {
    toast('Не найдены аудиофайлы — проверь разрешение');
    return;
  }
  libraryGroupCache=Object.create(null);libraryLoaded=true;
  allTracks = items.map(item=>({
    id:String(item.id),title:item.title||'Без названия',artist:item.artist||'Неизвестный исполнитель',
    album:item.album||'Без альбома',albumId:item.albumId,trackNumber:Number(item.trackNumber)||0,
    duration:Number(item.duration)||0,uri:item.uri,coverUri:item.coverUri||'',colors:DEFAULT_COLORS
  }));
  tracks=allTracks.filter(t=>!isHiddenTrack(t));
  lookup = new Map(tracks.map(t=>[String(t.id),t]));
  resetShuffleMode();
  order = tracks.map(t=>String(t.id));
  if (!lookup.has(current)) current=order[0] || '';
  if (lastNativeState?.id && lookup.has(String(lastNativeState.id))) {
    current=String(lastNativeState.id);nativeQueueReady=true;
  }
  currentPosition=0;history=[];pendingNativeId=null;
  if(stackTimer)clearTimeout(stackTimer);
  stackAnimating=false;
  stackMarkup();
  renderQueue();
  updatePlay();
  if ($('#libraryPanel').classList.contains('open')) {
    if(activeAlbumKey){const items=groupLibrary('albums').find(g=>albumKey(g[0])===activeAlbumKey);if(items)openAlbum(items);else renderNativeLibrary();}
    else renderNativeLibrary();
  }
  if(hiddenTrackKeys.size && native && lastNativeState?.id){
    if(order.length && native.replaceVisibleQueue){
      nativeQueueReady=true;hiddenQueueSyncPending=true;
      native.replaceVisibleQueue(JSON.stringify(nativePlaylist()),String(current));
    }else if(!order.length && native.clearVisibleQueue)native.clearVisibleQueue();
  }
  if (lastNativeState) nativePlaybackState(lastNativeState);
  if($('#libraryPanel').classList.contains('open') && !hasLibraryPrefs)openLibraryConfig();
  toast('Найдено треков: '+tracks.length);
}
window.nativeLibraryLoaded=nativeLibraryLoaded;

// Keep file picker compatibility for tracks imported from the browser.
async function readID3(file) {
  const meta={};try{
    const buf=await file.slice(0,Math.min(file.size,5*1024*1024)).arrayBuffer(),a=new Uint8Array(buf);
    if(String.fromCharCode(...a.slice(0,3))!=='ID3')return meta;
    const ver=a[3],sizeAt=o=>((a[o]&127)<<21)|((a[o+1]&127)<<14)|((a[o+2]&127)<<7)|(a[o+3]&127);
    const end=Math.min(a.length,10+sizeAt(6));let p=10;
    const decode=(bytes,enc)=>{try{return new TextDecoder(enc===0?'windows-1252':enc===1?'utf-16':enc===2?'utf-16be':'utf-8').decode(bytes).replace(/\0/g,'').replace(/^\uFEFF/,'').trim()}catch{return ''}};
    while(p+10<=end){const id=String.fromCharCode(...a.slice(p,p+4));if(!/^[A-Z0-9]{4}$/.test(id))break;
      const n=ver===4?sizeAt(p+4):((a[p+4]<<24)|(a[p+5]<<16)|(a[p+6]<<8)|a[p+7]);if(!n||p+10+n>end)break;
      const b=a.slice(p+10,p+10+n);
      if(['TIT2','TPE1','TALB'].includes(id))meta[{TIT2:'title',TPE1:'artist',TALB:'album'}[id]]=decode(b.slice(1),b[0]);
      if(id==='APIC'&&b.length>10){let i=1;while(i<b.length&&b[i])i++;const mime=decode(b.slice(1,i),0)||'image/jpeg';i+=2;if(b[0]===0||b[0]===3){while(i<b.length&&b[i])i++;i++}else{while(i+1<b.length&&(b[i]||b[i+1]))i+=2;i+=2}if(i<b.length)meta.cover=URL.createObjectURL(new Blob([b.slice(i)],{type:mime}))}
      p+=10+n;
    }
  }catch(err){console.warn('ID3 read failed',err)}return meta;
}
// MP3 files are discovered by Android MediaStore. No extra library '+' button.
$('#files').onchange=async event=>{
  const files=[...event.target.files].filter(f=>f.type.startsWith('audio/')||/\.(mp3|m4a|wav|flac|ogg)$/i.test(f.name));
  for(const file of files){
    const id='import:'+ (++importedCounter);
    const name=file.name.replace(/\.[^.]+$/,'');
    const parts=name.split(/\s+[-–—]\s+/);
    const artist=parts.length>1?parts.shift():'Моя музыка',title=parts.length?parts.join(' — '):name;
    const url=URL.createObjectURL(file),meta=await readID3(file);
    const t={id,title:meta.title||title,artist:meta.artist||artist,album:meta.album||'Без альбома',
      cover:meta.cover||'',duration:0,url,colors:DEFAULT_COLORS};
    allTracks.push(t);tracks.push(t);lookup.set(id,t);order.push(id);libraryGroupCache=Object.create(null);
    const probe=document.createElement('audio');probe.preload='metadata';probe.src=url;
    probe.onloadedmetadata=()=>{t.duration=Number.isFinite(probe.duration)?probe.duration:0;probe.removeAttribute('src');probe.load();};
    probe.onerror=()=>{probe.removeAttribute('src');};
  }
  renderQueue();
  if ($('#libraryPanel').classList.contains('open'))renderNativeLibrary();
  toast('Добавлено файлов: '+files.length);
  event.target.value='';
};
audio.ontimeupdate=()=>{
  if (!track()?.url) return;
  currentPosition=audio.currentTime;
  if (Number.isFinite(audio.duration) && audio.duration>0) track().duration=audio.duration;
  updateTimes();
};
audio.onended=next;

// 0.6: interpolate Media3 time, using a limited canvas refresh on modest devices.
// Native 1024-point FFT supplies three compact bands; never render FFT arrays or blur each frame.
function frame(now){
  const obscured=$('#libraryPanel').classList.contains('open') ||
    $('#settingsPanel').hidden===false || $('#overlay').classList.contains('open') ||
    $('#trackMenu').classList.contains('open');
  // Both glass timelines are static. Only the progress fill moves, at ~5 Hz.
  // No Canvas work, no 60-Hz perpetual requestAnimationFrame on the player.
  const delay=document.hidden?1500:obscured?950:scrub?45:playing?200:650;
  setTimeout(()=>frame(performance.now()),delay);
  if(!document.hidden && !obscured)updateTimes(now);
}

stackMarkup();
updatePlay();
applyTimelinePreference();
applyTrackButtonPreference();
$('#reactiveGlowToggle').setAttribute('aria-checked',String(reactiveGlow));
// Do not prompt for RECORD_AUDIO during startup; Android silently activates
// an already-granted permission, or reports unavailable until toggled again.
if(reactiveGlow && native?.resumeReactiveGlow)native.resumeReactiveGlow();
renderQueue();
// Observe only high-level visibility changes: no polling the DOM for overlays.
if(typeof MutationObserver!=='undefined'){
  const reactiveVisibilityObserver=new MutationObserver(()=>setReactiveVisual(reactiveGlow));
  for(const el of [$('#libraryPanel'),$('#settingsPanel'),$('#overlay'),$('#libraryConfig'),$('#trackMenu')]){
    if(el)reactiveVisibilityObserver.observe(el,{attributes:true,attributeFilter:['class','hidden']});
  }
}
document.addEventListener('visibilitychange',()=>setReactiveVisual(reactiveGlow));
requestAnimationFrame(frame);
// MainActivity requests permission and scans only after the WebView is ready.
