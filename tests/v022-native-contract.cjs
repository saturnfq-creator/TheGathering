const fs=require('node:fs');const path=require('node:path');const assert=require('node:assert/strict');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const html=read('app/src/main/assets/index.html');
const js=read('app/src/main/assets/app.js');
const native=read('app/src/main/java/com/thegathering/player/PlaybackService.kt');
const activity=read('app/src/main/java/com/thegathering/player/MainActivity.kt');
assert(html.includes('id="beatAura"')&&html.includes('id="edgeAura"'));
assert(!html.includes('id="chordAura"')&&!html.includes('id="kickHalo"'));
// The v0.20 light geometry is retained, no v0.21 scattered spots.
assert(html.includes('left:-5%;top:7%;width:110%;height:65%'));
assert(html.includes('ellipse 46% 41% at 44% 43%'));
assert(html.includes('ellipse 45% 37% at 62% 55%'));
assert(html.includes('.stack::before{animation:none!important;will-change:auto!important;}'));
assert(html.includes('inset:-26% -25% -24%'));
assert(js.includes('stack.replaceChildren(edgeLight,...deckCards.values())'));
assert(js.includes('stack.replaceChildren(edgeLight,cards.back4'));
assert(js.includes('cooldown:.24')&&js.includes('cooldown:.31'));
assert(js.includes('band.decay*=Math.exp(-dt/.29)'));
assert(js.includes('reactiveLastDraw < (lowPowerDevice?.12:.082)'));
assert(js.includes('native?.setReactiveMeterVisible?.(shouldMeter)'));
assert(native.includes('meter.getFft(fft)')&&native.includes('band(45f,185f)'));
assert(activity.includes('120L else 72L'));
// Navigation is opt-in. The old cover swipe gestures and true playback history
// remain the single implementation used by the new buttons.
assert(html.includes('id="trackButtonsToggle"'));
assert(html.includes('id="trackPrevious"')&&html.includes('id="trackNext"'));
assert(html.includes('class="track-jump previous"')&&html.includes('class="track-jump next"'));
assert(js.includes("const TRACK_BUTTONS_KEY='tg.player.trackbuttons.v1'"));
assert(js.includes("trackButtonsEnabled=localStorage.getItem(TRACK_BUTTONS_KEY)==='true'"));
assert(js.includes("$('#trackPrevious').hidden=!trackButtonsEnabled"));
assert(js.includes("$('#trackNext').hidden=!trackButtonsEnabled"));
assert(js.includes("if(direction>0)next();else prev();"));
console.log('PASS v0.22 balanced light + optional buttons + original navigation history');
