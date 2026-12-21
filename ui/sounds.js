(() => {
'use strict';
function renderTap(kind,seed,rate=24000) {
  const erase=kind==='erase', wide=kind==='space'||kind==='enter';
  const out=new Float32Array(Math.ceil(rate*(erase ? .145:.122)));
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const scale=(.94+.12*random())*(erase ? .77:kind==='enter' ? .71:wide ? .83:1);
  // Damped keycap and case resonances, with a quieter spring return.
  function strike(start,pitch,level) {
    const offset=Math.round(start*rate);
    for (const [freq,decay,amp] of [[248,.019,.38],[456,.009,.36],[702,.007,.24],
      [1147,.005,.18],[1635,.003,.12],[2356,.003,.06],[3411,.002,.035]]) {
      const phase=random()*2*Math.PI;
      const w=2*Math.PI*freq*pitch*(.97+.06*random());
      for(let j=offset;j<out.length;j++){
        const t=(j-offset)/rate;
        if(t>decay*7)break;
        out[j]+=level*amp*(1-Math.exp(-t*2450))*Math.exp(-t/decay)*Math.sin(w*t+phase);
      }
    }
  }
  strike(0,scale*1.35,.33);
  strike(.003+random()*.002,scale,1);
  strike(.033+random()*.019,scale*1.29,.37);
  if(wide)strike(.009,scale*.95,.32);
  let low=0,high=0,peak=.001;
  for(let i=0;i<out.length;i++){
    const t=i/rate;
    const noise=2*random()-1;
    high+=.32*(noise-high);
    low+=.045*(high-low);
    const brush=erase ? .12*Math.exp(-(((t-.037)/.026)**2)):0;
    const texture=(high-low)*(.42*Math.exp(-t/.007)+brush+.08*Math.exp(-Math.abs(t-.046)/.005));
    out[i]=(out[i]+texture)*Math.min(1,i/15,(out.length-1-i)/120);
    peak=Math.max(peak,Math.abs(out[i]));
  }
  const volume=(erase ? .51:.58)*(.88+random()*.12)/peak;
  for(let i=0;i<out.length;i++)out[i]*=volume;
  return out;
}
function tapKind(e) {
  if (e.isComposing) return;
  switch(e.inputType){
    case 'deleteContentBackward':case 'deleteContentForward':
    case 'deleteWordBackward':case 'deleteWordForward':return 'erase';
    case 'insertLineBreak':case 'insertParagraph':return 'enter';
    case 'insertText':return e.data===' '?'space':'type';
  }
}
if (typeof document==='undefined') {
  module.exports={renderTap,tapKind};
  return;
}
const writing=document.getElementById('writing');
if (!writing) return;
const panel=document.createElement('div');
panel.innerHTML=`
  <div class="field">
    <label for="tapOn">صدای تایپ و پاک کردن</label>
    <input id="tapOn" type="checkbox" role="switch">
  </div>
  <div class="field" id="tapControls">
    <button type="button" id="tapPreview">شنیدن نمونه</button>
    <input id="tapLevel" type="range" min="1" max="100" dir="ltr" aria-label="بلندی صدای تایپ">
  </div>`;
writing.append(panel);
const on=panel.querySelector('#tapOn'),level=panel.querySelector('#tapLevel');
const controls=panel.querySelector('#tapControls');
const preview=panel.querySelector('#tapPreview');
let ctx,master,last=-Infinity,previous=-1,previewTimers=[];
const buffers=new Map();
// Recorded ASMR samples (Lexika). Synthesized taps remain the fallback until they load.
const files={type:['type1','type2','type3','type4'],erase:['delete1','delete2'],space:['space'],enter:['enter']};
const samples=new Map(),lastPick=new Map();
let loading=false;
function load(){
  if(loading||!ctx)return;
  loading=true;
  for(const [kind,names] of Object.entries(files))for(const name of names)(async()=>{
    try{
      const res=await fetch('sounds/'+name+'.wav');
      if(!res.ok)return;
      const buffer=await ctx.decodeAudioData(await res.arrayBuffer());
      const data=buffer.getChannelData(0);
      let peak=.001;
      for(let i=0;i<data.length;i++)peak=Math.max(peak,Math.abs(data[i]));
      // The files are pre-trimmed to start on the hit and end after its first decay.
      if(!samples.has(kind))samples.set(kind,[]);
      samples.get(kind).push({buffer,level:.5/peak,from:0,length:buffer.duration});
    }catch{/* Missing samples fall back to synthesized taps. */}
  })();
}
function sync() {
  controls.hidden=!on.checked;
  level.setAttribute('aria-valuetext',Number(level.value).toLocaleString('fa-IR')+' درصد');
  if(master)master.gain.setTargetAtTime(on.checked?Number(level.value)*.006:0,ctx.currentTime,.008);
}
function persist() {
  sync();
  state.sounds={enabled:on.checked,volume:Number(level.value)};
  save();
}
function ready(){
  if(!on.checked)return;
  try{
    if(!ctx){
      const Audio=window.AudioContext||window.webkitAudioContext;
      if(!Audio)return;
      ctx=new Audio({latencyHint:'interactive'});
      master=ctx.createGain();
      master.gain.value=Number(level.value)*.006;
      master.connect(ctx.destination);
    }
    if(ctx.state==='suspended')ctx.resume().catch(()=>{});
    load();
    return true;
  }catch{return false}
}
function play(kind){
  if(!kind||!ready())return;
  const now=ctx.currentTime;
  if(now-last<.034)return;
  try {
    const source=ctx.createBufferSource(),gain=ctx.createGain();
    const recorded=samples.get(kind);
    const crowd=now-last<.085 ? .58 : 1;
    if(recorded?.length){
      let pick=Math.floor(Math.random()*recorded.length);
      if(recorded.length>1&&pick===lastPick.get(kind))pick=(pick+1)%recorded.length;
      lastPick.set(kind,pick);
      source.buffer=recorded[pick].buffer;
      source.playbackRate.value=.97+Math.random()*.06;
      const pickAt=recorded[pick],volume=crowd*pickAt.level;
      gain.gain.setValueAtTime(volume,now);
      gain.gain.linearRampToValueAtTime(0,now+pickAt.length);
      source.connect(gain);
      gain.connect(master);
      source.start(now,pickAt.from,pickAt.length);
      last=now;
      return;
    }else{
      const v=(previous+1+Math.floor(Math.random()*6))%7;
      previous=v;
      const key=kind+v;
      if(!buffers.has(key)){
        const data=renderTap(kind,1729+v*7919);
        const buffer=ctx.createBuffer(1,data.length,24000);
        buffer.copyToChannel(data,0);
        buffers.set(key,buffer);
      }
      source.buffer=buffers.get(key);
      gain.gain.value=crowd;
    }
    source.connect(gain);
    gain.connect(master);
    source.start(now);
    last=now;
  }catch{/* Audio must never interfere with writing or saving. */}
}
function stopPreview(){
  previewTimers.forEach(clearTimeout);
  previewTimers=[];
}
function sample(){
  stopPreview();
  play('type');
  previewTimers=[setTimeout(()=>play('type'),158),setTimeout(()=>play('erase'),405)];
}
window.yadSoundsInit=()=>{
  on.checked=state.sounds?.enabled===true;
  level.value=String(state.sounds?.volume??32);
  sync();
};
on.onchange=()=>{stopPreview();persist();if(on.checked)sample()};
level.oninput=sync;
level.onchange=()=>{persist();play('type')};
preview.onclick=sample;
document.getElementById('prefs').addEventListener('close',stopPreview);
window.addEventListener('blur',stopPreview);
const editor=e=>e.target.matches?.('article textarea');
document.addEventListener('keydown',e=>{if(editor(e)&&on.checked&&!e.repeat)ready()},true);
document.addEventListener('input',e=>{
  if(!on.checked||!editor(e))return;
  stopPreview();
  play(tapKind(e));
});
})();
