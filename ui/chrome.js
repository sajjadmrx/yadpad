const paths={
 panel:'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM15 4v16M18 8h.1M18 11h.1',
 split:'M4 4h16q1 0 1 1v14q0 1-1 1H4q-1 0-1-1V5q0-1 1-1ZM12 4v16',
 grid:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
 plus:'M5 12h14M12 5v14',x:'M6 6l12 12M18 6 6 18',
 spark:'M10 4Q9 12 2 13q7 1 8 9 1-8 8-9-7-1-8-9ZM19 2v6m-3-3h6',
 mic:'M12 3q3 0 3 3v5q0 3-3 3t-3-3V6q0-3 3-3ZM6 11q0 6 6 6t6-6M12 17v4M8 21h8',
 globe:'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18ZM3 12h18M12 3q4.5 4.5 0 18M12 3q-4.5 4.5 0 18',
 gear:'M10 2.5h4l.7 2.3 2 .9 2.1-1.1 2.3 3.7-1.8 1.8v3.8l1.8 1.8-2.3 3.7-2.1-1.1-2 .9-.7 2.3h-4l-.7-2.3-2-.9-2.1 1.1-2.3-3.7 1.8-1.8v-3.8L2.9 8.3l2.3-3.7 2.1 1.1 2-.9ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Z',
 clip:'M20 11 11 20a6 6 0 0 1-8-9l9-9a4 4 0 0 1 6 6l-9 9a2 2 0 0 1-3-3l8-8',
 focus:'M3 9V5q0-2 2-2h4M15 3h4q2 0 2 2v4M21 15v4q0 2-2 2h-4M9 21H5q-2 0-2-2v-4M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 type:'M2 19 7 5l5 14M4 14h6M15 11q6-3 6 2v6m0-5q-7-1-7 3 1 4 7 0',
 center:'M4 6h16M8 12h8M4 18h16',auto:'M4 8h16m-3.500-3.500L20 8l-3.500 3.500M20 16H4m3.500-3.500L4 16l3.500 3.500',rtl:'M4 6h16m-9 6h9M4 18h16',ltr:'M4 6h16M4 12h9M4 18h16',
 note:'M6 3h12a2 2 0 0 1 2 2v10l-6 6H6a2 2 0 0 1-2-2V5q0-2 2-2ZM14 21v-4q0-2 2-2h4M8 8h8m-8 4h4',
 keyboard:'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM6 9h.2m3.8 0h.2m3.8 0h.2m3.8 0h.2M6 12h.2m3.8 0h.2m3.8 0h.2m3.8 0h.2M8 15h8',
 sync:'M20 9a8 8 0 0 0-14-3L3 9m0-5v5h5m-4 6a8 8 0 0 0 14 3l3-3m0 5v-5h-5',
 min:'M6 12h12',max:'M6 6h12v12H6Z',restore:'M9 9V6h9v9h-3M6 9h9v9H6Z',
 upload:'M12 16V3M7 8l5-5 5 5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
 chat:'M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM8 9h8M8 12.5h5',
 eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
 chevron:'m6 9 6 6 6-6',
 menu:['M8.500 6H20M10 18H20','M20 12H6.500Q3 12 4 16.500'],
 search:'M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14ZM20 20l-4-4',
 up:'m6 15 6-6 6 6',down:'m6 9 6 6 6-6',
 list:'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
 bell:'M6 10a6 6 0 0 1 12 0q0 5 2 7H4q2-2 2-7ZM10 20q2 2 4 0',
 smile:'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18ZM8.5 14.5q3.5 3.5 7 0M9 9.5h.01M15 9.5h.01',
 check:'m5 12.5 4.5 4.5L19 7.5',
 netx:'M4.500 4 19.500 20M19 4 5 20',
 netthreads:'M18 8.500Q17 3 12 3 5 3 5 12t7 9q6 0 6-4.500 0-5-6-5-3.500 0-3.500 2.700 0 2.300 3 2.300 3.500 0 3.500-5 0-3.500-3-3.500-2 0-2.700 1.500',
 netbluesky:'M12 11C10.500 8 7 4.500 4.500 4 2.500 3.700 3 9.500 4 11.500q1 2 4 1.700-4.500 1-2.500 4 3.500 4 6.500-2 3 6 6.500 2 2-3-2.500-4 3 .3 4-1.700C21 9.500 21.500 3.700 19.500 4 17 4.500 13.500 8 12 11Z',
 nettelegram:'M21 4 3 11.500l5.500 2L11 20l3.200-4.200L18.500 19ZM8.500 13.500 21 4',
 netlinkedin:'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5q0-2 2-2ZM7.500 11v6M7.500 7.500h.01M11.500 17v-6m0 3q0-3 2.500-3t2.500 3v3',
 netinstagram:'M8 3h8a5 5 0 0 1 5 5v8a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5V8a5 5 0 0 1 5-5ZM16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM17 7h.01',
 share:'M12 15V4M8 8l4-4 4 4M6 12H5v8h14v-8h-1',send:'M12 20V4M5 11l7-7 7 7',insert:'M21 5v8H4m6-6-6 6 6 6'
};
function decorate(el,id,label){
 const ns='http://www.w3.org/2000/svg';
 const svg=document.createElementNS(ns,'svg');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
 // A second path is the ink stroke, drawn in the accent colour.
 [].concat(paths[id]).forEach((d,i)=>{
  const p=document.createElementNS(ns,'path');p.setAttribute('d',d);if(i)p.setAttribute('class','ink');svg.append(p)
 });
 el.querySelector('svg')?.remove();el.prepend(svg);
 if(label)el.title=label;
 if(el.title)el.setAttribute('aria-label',el.title)
}
for(const el of document.querySelectorAll('[data-icon]'))decorate(el,el.dataset.icon);
function tabAppearance(tab,close,label){
 const text=document.createElement('bdi');text.textContent=label;tab.replaceChildren(text);
 decorate(tab,'note',label);close.replaceChildren();decorate(close,'x',tr('tab.close'))
}
function directionIcon(dir){
 decorate($('dir'),dir,tr('tools.dir')+' • '+tr('dir.'+dir));
 $('dir').classList.toggle('on',dir!=='auto')
}
const pages={
 general:['page.general','page.general.lead'],
 writing:['page.writing','page.writing.lead'],
 voice:['page.voice','page.voice.lead'],
 snippets:['page.snippets','page.snippets.lead'],
 intelligence:['page.ai','page.ai.lead'],
 memory:['page.memory','page.memory.lead'],
 shortcuts:['page.shortcuts','page.shortcuts.lead']
};
let shownPage='writing';
const baseFonts=['Vazirmatn','Dastkhat','Estedad','Sahel','Segoe UI','Tahoma','Arial','Georgia'];
const fa=n=>yadNumber(n,{maximumFractionDigits:2});
const fill=el=>el.style.setProperty('--p',((el.value-el.min)/(el.max-el.min)*100)+'%');
const fontCss=()=>state.cdn?'MaksCustom, Tahoma':fontStack(state.font);
// Push the saved look to every open note.
function look(){
 for(const a of document.querySelectorAll('section article')){
   a.style.setProperty('--leading',state.leading||1.85);a.style.fontSize=state.size+'px';
   a.style.fontWeight=state.weight||400;a.style.fontFamily=fontCss()
 }
 resize()
}
function paint(){
 const weight=state.weight||400,step=Math.min(9,Math.max(1,Math.round(weight/100))),leading=state.leading||1.85;
 $('weight').value=step;$('size').value=state.size;$('leading').value=leading;
 $('weightOut').value=tr('weight.'+step)+' '+fa(step*100);
 $('focusNew').checked=!!state.focusNew;
 $('sizeOut').value=fa(state.size);$('leadingOut').value=fa(leading);
 for(const r of [$('weight'),$('size'),$('leading')])fill(r);
 [...$('weightTicks').children].forEach((t,i)=>t.classList.toggle('on',i+1===step));
 $('fname').textContent=state.cdn?tr('font.web'):state.font;
 const css=fontCss(),p=$('paper').style;
 $('fb').style.fontFamily=css;
 p.setProperty('--paper-font',css);p.setProperty('--paper-weight',step*100);
 p.setProperty('--paper-size',state.size+'px');p.setProperty('--paper-lh',leading)
}
function page(id){
 for(const tab of document.querySelectorAll('[data-page]')){
   const on=tab.dataset.page===id;
   tab.setAttribute('aria-selected',on);
   $(tab.dataset.page).hidden=!on;
   if(on){shownPage=id;$('heading').textContent=tr(pages[id][0]);$('lead').textContent=tr(pages[id][1])}
 }
 closeFonts();$('info').textContent=''
 if(id==='voice'){window.yadVoice?.paintSettings();window.yadMic?.paintSettings()}
if(id==='snippets')window.yadSnippets?.paint();
}
let systemFonts=null;
async function loadSystemFonts(){
 if(systemFonts||!window.queryLocalFonts)return;
 systemFonts=[];
 try{
   const families=new Set((await window.queryLocalFonts()).map(f=>f.family));
   systemFonts=[...families].sort((a,b)=>a.localeCompare(b));
   if(!$('pop').hidden)drawFonts()
 }catch{/* Permission denied or unsupported: typing a font name still works. */}
}
function drawFonts(){
 const q=$('fq').value.trim().toLowerCase(),ul=$('flist');
 const list=[...new Set([...baseFonts,...(systemFonts||[])])].filter(n=>n.toLowerCase().includes(q)).slice(0,150);
 ul.replaceChildren();
 if(!list.length){
   const li=document.createElement('li');li.className='sep';
   li.textContent=q?tr('font.notFound'):tr('font.empty');ul.append(li);return
 }
 for(const name of list){
   const li=document.createElement('li'),b=document.createElement('button');
   b.type='button';b.setAttribute('role','option');b.setAttribute('aria-selected',!state.cdn&&name===state.font);
   b.style.fontFamily=fontStack(name);
   const sample=document.createElement('span'),label=document.createElement('small');
   sample.textContent=tr('sample.1');label.textContent=name;
   b.append(sample,label);b.onclick=()=>chooseFont(name);li.append(b);ul.append(li)
 }
}
function openFonts(){
 $('pop').hidden=false;$('fb').setAttribute('aria-expanded','true');
 $('fq').value='';drawFonts();$('fq').focus();loadSystemFonts()
}
function closeFonts(){$('pop').hidden=true;$('fb').setAttribute('aria-expanded','false')}
function chooseFont(name){
 state.font=name;state.cdn='';$('cdn').value='';
 closeFonts();look();paint();save();$('fb').focus()
}
function preferences(id){
 $('cdn').value=state.cdn||'';
 page(id);paint();$('prefs').showModal();
 document.querySelector('[data-page='+id+']').focus()
}
function providers(){window.yadAI?.paintSettings()}
const faNum=n=>yadNumber(n);
let lastTabs=null;
function closeMenus(){
 for(const id of ['mainpop','overflow','blockpop','modelpop','aipop','ctxpop','lmenu'])$(id).classList.remove('open');
 $('modelBtn').setAttribute('aria-expanded','false');
 $('mainmenu').setAttribute('aria-expanded','false');$('more').setAttribute('aria-expanded','false')
}
// Text tabs. Tabs shrink to a minimum width, the rest go into the +N menu; the current tab always stays visible.
function drawTabs(titles,current,go,close){
 lastTabs=[titles,current,go,close];
 const bar=$('tabs'),min=innerWidth<=640?94:106;
 const room=bar.parentNode.clientWidth-20-34-60-16;
 let fit=Math.max(1,Math.floor(room/min));
 if(titles.length*min<=room+60)fit=titles.length;
 // A phone shows the open note; the others are behind the count.
 if(window.yadPhone?.on)fit=1;
 const shown=titles.map((_,i)=>i).slice(0,fit);
 if(!shown.includes(current)&&shown.length)shown[shown.length-1]=current;
 bar.replaceChildren();
 for(const i of shown){
  const b=document.createElement('button');b.className='tab';b.setAttribute('role','tab');b.title=titles[i];
  b.setAttribute('aria-selected',String(i===current));b.dataset.i=i;
  if(i<9){const n=document.createElement('span');n.className='num';n.textContent=faNum(i+1);b.append(n)}
  const t=document.createElement('bdi');t.textContent=titles[i];b.append(t);
  const x=document.createElement('span');x.className='x';x.setAttribute('role','button');x.title=tr('tab.close')+'  Ctrl+W';x.setAttribute('aria-label',tr('tab.close'));
  decorate(x,'x');b.append(x);
  // On a phone, tapping the note you are on lists the others.
  b.onclick=e=>{if(e.target.closest('.x'))close(i);else if(i===current&&window.yadPhone?.on)window.yadLibrary?.open();else go(i)};
  b.onauxclick=e=>{if(e.button===1)close(i)};
  bar.append(b);
  if(i===current)b.scrollIntoView?.({block:'nearest',inline:'nearest'})
 }
 const hidden=titles.map((_,i)=>i).filter(i=>!shown.includes(i));
 const more=$('more');more.hidden=!hidden.length;more.replaceChildren();
 const count=document.createElement('bdi');count.dir='ltr';count.textContent='+'+faNum(hidden.length);more.append(count);
 more.title=tr('tab.more',{n:faNum(hidden.length)});
 // A phone always has this button instead: the way back to all the notes.
 if(window.yadPhone?.on){more.hidden=false;count.remove();more.title=tr('lib.title');decorate(more,'grid')}
 more.setAttribute('aria-label',more.title);
 $('overflow').replaceChildren();
 for(const i of hidden){
  const b=document.createElement('button');b.setAttribute('role','menuitem');
  const t=document.createElement('bdi');t.textContent=titles[i];b.append(t);
  if(i<9){const k=document.createElement('kbd');k.textContent='Ctrl+'+(i+1);b.append(k)}
  b.onclick=()=>{closeMenus();go(i)};$('overflow').append(b)
 }
}
function menus(){
 // Only the mouse gets opening motion (paper.css): what a key opens is there at once.
 const by=how=>{if(document.documentElement.dataset.by!==how)document.documentElement.dataset.by=how};
 document.addEventListener('keydown',()=>by('keys'),true);
 document.addEventListener('pointerdown',()=>by('pointer'),true);
 $('mainmenu').onclick=e=>{
  e.stopPropagation();const open=!$('mainpop').classList.contains('open');
  closeMenus();$('mainpop').classList.toggle('open',open);$('mainmenu').setAttribute('aria-expanded',String(open))
 };
 $('mainpop').onclick=()=>closeMenus();
 $('more').onclick=e=>{
  if(window.yadPhone?.on){closeMenus();window.yadLibrary?.open();return}
  e.stopPropagation();const open=!$('overflow').classList.contains('open');closeMenus();
  const r=$('more').getBoundingClientRect();$('overflow').style.left=Math.max(8,Math.min(innerWidth-238,r.right-230))+'px';
  $('overflow').classList.toggle('open',open);$('more').setAttribute('aria-expanded',String(open))
 };
 document.addEventListener('click',e=>{if(!e.target.closest('.popmenu'))closeMenus()});
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&document.querySelector('.popmenu.open')){e.preventDefault();closeMenus()}
  if(e.key==='Control')document.body.classList.add('ctrl')
 },true);
 document.addEventListener('keyup',e=>{if(e.key==='Control')document.body.classList.remove('ctrl')});
 window.addEventListener('blur',()=>document.body.classList.remove('ctrl'));
 window.addEventListener('resize',()=>{if(lastTabs)drawTabs(...lastTabs)})
}
let maximized=false;
const wmaxIcon=()=>decorate($('wmax'),maximized?'restore':'max',maximized?tr('win.restore'):tr('win.max'));
function windowControls(){
 const w=window.__TAURI__?.window?.getCurrentWindow?.();// A phone's window has no buttons of its own.
 if(!w||window.yadDroid)return;
 const sync=async()=>{maximized=await w.isMaximized();wmaxIcon()};
 $('wmin').onclick=()=>w.minimize();
 $('wmax').onclick=()=>w.toggleMaximize();
 $('wclose').onclick=()=>w.close();
 w.onResized(sync);sync()
}
function ticks(){
 $('weightTicks').replaceChildren();
 for(let i=1;i<=9;i++){const t=document.createElement('span');t.textContent=tr('tick');t.style.fontWeight=i*100;$('weightTicks').append(t)}
}
function shortcutList(){
 $('shortcuts').replaceChildren();
 const mac=navigator.platform.includes('Mac'),mod=mac?'⌘':'Ctrl',alt=mac?'⌥':'Alt',shift=mac?'⇧':'Shift';
 const rows=[
  ['note.new',[mod,'N']],['sc.close',[mod,'W']],['menu.library',[mod,'K']],['menu.find',[mod,'F']],['find.all',[mod,'H']],['sc.undo',[mod,'Z']],['sc.redo',[mod,'Y']],['slash.title',['/']],['sc.split',[mod,'\\']],['sc.chat',[mod,'J']],
  ['blk.menu',[mod,'/']],['sc.ai',[mod,shift,'A']],
  ['sel.bold',[mod,'B']],['sel.underline',[mod,'U']],['sel.strike',[mod,shift,'X']],['sel.highlight',[mod,shift,'H']],['sel.accent',[mod,shift,'E']],['sel.clear',[mod,'Space']],
  ['blk.text',[mod,alt,'0']],['blk.h1',[mod,alt,'1']],['blk.h2',[mod,alt,'2']],['blk.bullet',[mod,shift,'8']],['blk.number',[mod,shift,'7']],['blk.todo',[mod,shift,'9']],['blk.quote',[mod,shift,'Q']],['blk.table',[mod,alt,'T']]
 ];
 for(const [label,keys] of rows){
   const row=document.createElement('div');row.className='k';
   const name=document.createElement('span');name.textContent=tr(label);
   const caps=document.createElement('span');caps.className='caps';
   for(const text of keys){const k=document.createElement('kbd');k.textContent=text;caps.append(k)}
   row.append(name,caps);$('shortcuts').append(row)
 }
}
// One button per language, each named in its own script, plus automatic.
function languages(){
 const box=$('langs');box.replaceChildren();
 const choices=[['auto',tr('lang.auto')],...Object.entries(yadLocales).map(([code,l])=>[code,l.name])];
 for(const [code,label] of choices){
   const b=document.createElement('button');b.type='button';b.textContent=label;
   if(code!=='auto')b.lang=code;
   const on=(state.lang||'auto')===code;b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));
   b.onclick=()=>setLanguage(code);box.append(b)
 }
}
function themes(){
 window.yadTheme?.picker($('themes'),state.theme,id=>{state.theme=id;window.yadTheme.apply(id);themes();save()})
}
// Everything built from script (not from data-i18n attributes) is rebuilt after a language change.
function relocalize(){
 page(shownPage);paint();providers();ticks();shortcutList();languages();themes();wmaxIcon();
 if(!$('pop').hidden)drawFonts();
 window.yadLibrary?.relocalize();window.yadRemind?.paint();window.yadRemind?.changed();window.yadEmoji?.relocalize();window.yadAI?.relocalize()
}
function initChrome(){
 windowControls();menus();
 for(const tab of document.querySelectorAll('[data-page]'))tab.onclick=()=>page(tab.dataset.page);
 $('closePrefs').onclick=()=>{$('prefs').close();resumeEditing()};
 decorate($('fb'),'chevron');
 ticks();
 $('weight').oninput=()=>{state.weight=$('weight').value*100;look();paint()};
 $('size').oninput=()=>{state.size=+$('size').value;look();paint()};
 $('leading').oninput=()=>{state.leading=+$('leading').value;look();paint()};
 for(const k of ['weight','size','leading'])$(k).onchange=save;
 $('focusNew').onchange=()=>{focusNew($('focusNew').checked);draw()};
 $('fb').onclick=()=>$('pop').hidden?openFonts():closeFonts();
 $('fq').oninput=drawFonts;
 $('fq').onkeydown=e=>{
   const typed=$('fq').value.trim();
   if(e.key==='Enter'&&typed){
     e.preventDefault();
     const known=[...new Set([...baseFonts,...(systemFonts||[])])].find(n=>n.toLowerCase()===typed.toLowerCase());
     chooseFont(known||typed)
   }
 };
 $('prefs').addEventListener('keydown',e=>{
   if(e.key==='Escape'&&!$('pop').hidden){e.preventDefault();e.stopPropagation();closeFonts();$('fb').focus()}
 },true);
 $('prefs').addEventListener('pointerdown',e=>{if(!$('pop').hidden&&!e.target.closest('.combo'))closeFonts()});
 $('cdn').onchange=async()=>{
   const url=$('cdn').value.trim();
   try{
     await font(url);
     state.cdn=url;$('info').textContent='';look();paint();save()
   }catch(e){
     $('info').textContent=tr('font.loadFail');$('cdn').value=state.cdn||''
   }
 };
 shortcutList();languages();themes();
 $('tabs').onwheel=e=>{if(Math.abs(e.deltaY)>Math.abs(e.deltaX))$('tabs').scrollLeft-=e.deltaY}
}
window.maksUI={closeMenus,relocalize,drawTabs,tabAppearance,directionIcon,initChrome,providers,preferences,decorate};
