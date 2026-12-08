import {SCENES,projectAt} from './scenario.mjs';
import {DemoClock} from './clock.mjs';
import {createRenderer} from './core.js';

const $=id=>document.getElementById(id),clock=new DemoClock();
let unavailable=false,projection=projectAt(0),lastScene='',renderer;
const provider={store:{frame:projection.frame,observerLost:false,state:'SIM'},dynamics:projection.dynamics};
const motion=matchMedia('(prefers-reduced-motion: reduce)');
const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
function render(){
  projection=projectAt(clock.time,{unavailable});provider.store.frame=projection.frame;Object.assign(provider.dynamics,projection.dynamics);
  // Semantic state uses full demo time; reduced motion freezes decorative phases.
  renderer?.draw(motion.matches?0:clock.time,clock.time*1000,{reducedMotion:motion.matches});
  const scene=projection.scene,ended=clock.time===50&&!unavailable;
  const key=unavailable?'unavailable':ended?'ended':String(scene.at);
  if(key!==lastScene){lastScene=key;
    $('scene-number').textContent=unavailable?'OPTIONAL SCENE / UNAVAILABLE':ended?'50 SECONDS / COMPLETE':`SCENE ${String(SCENES.indexOf(scene)+1).padStart(2,'0')} / 07`;
    $('scene-title').textContent=unavailable?'No observation, no assumption':ended?'All work finished. Back to calm.':scene.title;
    $('scene-caption').textContent=unavailable?'Memory observations are unavailable. A muted sector and unknown values show missing data; they do not indicate a confirmed fault or an empty queue.':ended?'All three fictional runs have finished. Replay the story or choose any scene to look again.':scene.caption;
  }
  $('play').textContent=clock.playing?'Pause':ended?'Play again':'Play';
  $('unavailable').setAttribute('aria-pressed',String(unavailable));
  $('elapsed').textContent=`${clock.time.toFixed(1).padStart(4,'0')} / 50s`;
  $('position').value=clock.time;$('position').setAttribute('aria-valuetext',`${clock.time.toFixed(1)} seconds of 50`);
  $('playback-state').textContent=ended?'Complete · paused':clock.playing?'Playing':'Paused';
  $('runs').textContent=projection.frame.paperclip.liveRunsCount;
  $('queue').textContent=projection.frame.honcho.pendingUnits??'—';
  $('memory').textContent=unavailable?'Unavailable':projection.frame.sectors[2].fault?'Fault':'Healthy';
  $('memory').style.color=unavailable?'#b7cdd6':projection.frame.sectors[2].fault?'#ff8799':'#d2f0f5';
  $('motion-note').textContent=motion.matches?'Reduced motion is enabled.':'';
  document.querySelectorAll('#scenes button').forEach((button,i)=>{if(!unavailable&&SCENES[i]===scene)button.setAttribute('aria-current','step');else button.removeAttribute('aria-current');});
}
function seek(seconds){unavailable=false;clock.seek(seconds);render();return debug();}
function replay(){unavailable=false;clock.replay();render();}
function debug(){return freeze({time:clock.time,playing:clock.playing,hidden:clock.hidden,unavailable,reducedMotion:motion.matches,scene:unavailable?'unavailable':projection.scene.title,
  frame:structuredClone(projection.frame),events:structuredClone(projection.events),dynamics:{activity:provider.dynamics.activity,tension:provider.dynamics.tension,release:provider.dynamics.release,flights:structuredClone(provider.dynamics.flights),eventApplications:provider.dynamics.eventApplications},
  renderer:renderer?{webgl:renderer.debug.webgl,geometry:renderer.debug.geometry??null,compileResults:renderer.debug.compileResults??[],glError:renderer.debug.glError??null,text:[...renderer.debug.hud.text,...renderer.debug.hud.staticText]}:null});}
for(const [i,scene] of SCENES.entries()){
  const button=document.createElement('button');button.type='button';button.setAttribute('aria-label',`Seek to ${scene.at} seconds: ${scene.title}`);
  const time=document.createElement('span');time.textContent=`${String(i+1).padStart(2,'0')} / ${String(scene.at).padStart(2,'0')}s`;
  button.append(time,document.createTextNode(scene.title));button.addEventListener('click',()=>seek(scene.at));$('scenes').append(button);
}
$('play').addEventListener('click',()=>{if(clock.playing)clock.pause();else if(clock.time===50||unavailable)replay();else clock.play();render();});
$('replay').addEventListener('click',replay);
$('position').addEventListener('input',event=>seek(event.target.value));
$('unavailable').addEventListener('click',()=>{if(unavailable){seek(29);return;}clock.seek(32);unavailable=true;render();});
document.addEventListener('visibilitychange',()=>{clock.visibility(document.hidden);render();});
motion.addEventListener('change',render);
renderer=createRenderer({provider,onResize:render});
Object.defineProperty(window,'__nebulaDemo',{value:Object.freeze({get debug(){return debug();},seek}),writable:false,configurable:false});
clock.visibility(document.hidden);clock.play();render();
let lastPaint=null;
function loop(timestamp){
  requestAnimationFrame(loop);
  const changed=clock.tick(timestamp);
  // Render at most 30Hz. Paused canvases are left untouched.
  if(changed&&(lastPaint===null||timestamp-lastPaint>=32||!clock.playing)){render();lastPaint=timestamp;}
}
requestAnimationFrame(loop);
