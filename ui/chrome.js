const paths={
 panel:'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM15 4v16M18 8h.1M18 11h.1',
 split:'M4 4h16q1 0 1 1v14q0 1-1 1H4q-1 0-1-1V5q0-1 1-1ZM12 4v16',
 plus:'M5 12h14M12 5v14',x:'M6 6l12 12M18 6 6 18',
 spark:'M10 4Q9 12 2 13q7 1 8 9 1-8 8-9-7-1-8-9ZM19 2v6m-3-3h6',
 gear:'M10 2.5h4l.7 2.3 2 .9 2.1-1.1 2.3 3.7-1.8 1.8v3.8l1.8 1.8-2.3 3.7-2.1-1.1-2 .9-.7 2.3h-4l-.7-2.3-2-.9-2.1 1.1-2.3-3.7 1.8-1.8v-3.8L2.9 8.3l2.3-3.7 2.1 1.1 2-.9ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Z',
 clip:'M20 11 11 20a6 6 0 0 1-8-9l9-9a4 4 0 0 1 6 6l-9 9a2 2 0 0 1-3-3l8-8',
 focus:'M3 9V5q0-2 2-2h4M15 3h4q2 0 2 2v4M21 15v4q0 2-2 2h-4M9 21H5q-2 0-2-2v-4M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 type:'M2 19 7 5l5 14M4 14h6M15 11q6-3 6 2v6m0-5q-7-1-7 3 1 4 7 0',
 auto:'M4 6h16M8 12h8M4 18h16',rtl:'M4 6h16m-9 6h9M4 18h16',ltr:'M4 6h16M4 12h9M4 18h16',
 note:'M6 3h12a2 2 0 0 1 2 2v10l-6 6H6a2 2 0 0 1-2-2V5q0-2 2-2ZM14 21v-4q0-2 2-2h4M8 8h8m-8 4h4',
 keyboard:'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM6 9h.2m3.8 0h.2m3.8 0h.2m3.8 0h.2M6 12h.2m3.8 0h.2m3.8 0h.2m3.8 0h.2M8 15h8',
 sync:'M20 9a8 8 0 0 0-14-3L3 9m0-5v5h5m-4 6a8 8 0 0 0 14 3l3-3m0 5v-5h-5',
 min:'M6 12h12',max:'M6 6h12v12H6Z',restore:'M9 9V6h9v9h-3M6 9h9v9H6Z',
 upload:'M12 16V3M7 8l5-5 5 5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
 send:'M12 20V4M5 11l7-7 7 7',insert:'M21 5v8H4m6-6-6 6 6 6'
};
function decorate(el,id,label){
 const ns='http://www.w3.org/2000/svg';
 const svg=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
 p.setAttribute('d',paths[id]);svg.append(p);
 el.querySelector('svg')?.remove();el.prepend(svg);
 if(label)el.title=label;
 if(el.title)el.setAttribute('aria-label',el.title)
}
for(const el of document.querySelectorAll('[data-icon]'))decorate(el,el.dataset.icon);
function tabAppearance(tab,close,label){
 const text=document.createElement('bdi');text.textContent=label;tab.replaceChildren(text);
 decorate(tab,'note',label);close.replaceChildren();decorate(close,'x','بستن تب')
}
function directionIcon(dir){
 decorate($('dir'),dir,'جهت متن • '+({auto:'خودکار',rtl:'راست به چپ',ltr:'چپ به راست'})[dir]);
 $('dir').classList.toggle('on',dir!=='auto')
}
function preview(){
 const size=+$('size').value,leading=+$('leading').value;
 $('sizeOut').value=size.toLocaleString('fa');
 $('leadingOut').value=leading.toLocaleString('fa');
 $('sampleText').style.fontSize=size+'px';
 $('sampleText').style.lineHeight=leading;
 $('sampleText').style.fontFamily=($('cdn').value===state.cdn&&state.cdn?'MaksCustom':$('font').value)+', Segoe UI, sans-serif'
}
function page(id){
 for(const tab of document.querySelectorAll('[data-page]')){
   const on=tab.dataset.page===id;
   tab.classList.toggle('on',on);tab.setAttribute('aria-pressed',on);
   $(tab.dataset.page).hidden=!on;
   if(on)$('heading').textContent=tab.textContent
 }
 $('info').textContent=''
}
function preferences(id){
 for(const k of ['font','size','cdn'])$(k).value=state[k];
 $('leading').value=state.leading||1.85;
 $('remote').open=!!state.cdn;
 page(id);preview();$('prefs').showModal()
}
function providers(){
 $('keyLabel').hidden=$('key').hidden;
 for(const el of $('providers').children){
   const current=el.textContent===state.service;
   el.classList.toggle('on',current);el.setAttribute('aria-pressed',current)
 }
}
function windowControls(){
 const w=window.__TAURI__?.window?.getCurrentWindow?.();if(!w)return;
 const sync=async()=>{const m=await w.isMaximized();decorate($('wmax'),m?'restore':'max',m?'بازگردانی':'بزرگ کردن')};
 $('wmin').onclick=()=>w.minimize();
 $('wmax').onclick=()=>w.toggleMaximize();
 $('wclose').onclick=()=>w.close();
 w.onResized(sync);sync()
}
function initChrome(){
 windowControls();
 for(const tab of document.querySelectorAll('[data-page]'))tab.onclick=()=>page(tab.dataset.page);
 for(const k of ['size','leading','cdn'])$(k).oninput=preview;
 $('font').onchange=()=>{$('cdn').value='';preview()};
 $('reset').onclick=()=>{$('size').value=30;$('leading').value=1.85;$('font').value='Vazirmatn';$('cdn').value='';preview()};
 for(const item of $('service').options){
   button($('providers'),item.value,()=>{if(state.service!==item.value){$('service').value=item.value;resetProvider()}})
 }
 for(const [label,key] of [['تب جدید','T'],['بستن تب','W'],['تقسیم صفحه','\\'],['دستیار','J']]){
   const row=document.createElement('div');row.className='field';row.textContent=label;
   const k=document.createElement('kbd');k.dir='ltr';k.textContent=(navigator.platform.includes('Mac')?'⌘':'Ctrl')+' + '+key;
   row.append(k);$('shortcuts').append(row)
 }
 $('tabs').onwheel=e=>{if(Math.abs(e.deltaY)>Math.abs(e.deltaX))$('tabs').scrollLeft-=e.deltaY}
}
window.maksUI={tabAppearance,directionIcon,initChrome,providers,preferences,decorate};
