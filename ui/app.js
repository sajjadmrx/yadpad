const $=id=>document.getElementById(id),invoke=window.__TAURI__.core.invoke;
const win=window.__TAURI__.window.getCurrentWindow();
let state,q,active,timer,closing=false,uploads=new Set(),urls=[],token=0;
const note=()=>state.notes[state.tabs[state.current]];
const blank=()=>({blocks:[''],focus:true,dir:'auto',cursor:[0,0],created:Date.now(),updated:Date.now()});
const title=n=>n.blocks.filter(x=>typeof x==='string').join(' ').replace(/[\uE000-\uE3FF]/g,'').trim().split('\n')[0].slice(0,25)||'بدون عنوان';
function button(parent,label,fn,on=false){
 const b=document.createElement('button');b.textContent=label;b.onclick=fn;b.classList.toggle('on',on);parent.append(b);return b
}
function save(){q.push(JSON.stringify(state))}
function current(n,t,i){
 if(active!==t){selected='';$('context').checked=false;$('excerpt').textContent='';}
 active=t;const next=state.tabs.indexOf(n.id);
 if(next===state.other){state.other=state.current;state.reversed=!state.reversed}
 state.current=next;
 n.cursor=[i,t.selectionEnd];tabs();tools();save()
}
function tabs(){
 if(window.maksUI?.drawTabs)return window.maksUI.drawTabs(state.tabs.map(id=>title(state.notes[id])),state.current,i=>openNote(state.tabs[i]),closeTab);
 const bar=$('tabs');bar.replaceChildren();
 state.tabs.forEach((id,i)=>{
 const s=document.createElement('span');bar.append(s);s.classList.toggle('on',i===state.current);
 const label=title(state.notes[id]);
 const tab=button(s,label,()=>openNote(id)),close=button(s,'x',()=>closeTab(i));
 window.maksUI?.tabAppearance(tab,close,label);
 if(i===state.current)s.scrollIntoView?.({block:'nearest',inline:'nearest'})
 })
}
function openNote(id){
 if(!state.tabs.includes(id))state.tabs.push(id);
 if(state.other!==null&&state.tabs[state.other]===id) state.other=state.current;
 state.current=state.tabs.indexOf(id);draw()
}
function add(){
 const id=crypto.randomUUID();state.notes[id]={...blank(),id};openNote(id)
}
function closeTab(i){
 state.tabs.splice(i,1);state.other=null;
 if(!state.tabs.length)return add();
 state.current=Math.max(0,Math.min(state.current-(i<state.current?1:0),state.tabs.length-1));draw()
}
function tools(){
 $('align').classList.toggle('on',!!note().centered);
 $('align').ariaPressed=String(!!note().centered);
 $('align').title=note().centered?'لغو وسط‌چین':'وسط‌چین';
 $('focus').classList.toggle('on',note().focus);window.maksUI?.directionIcon(note().dir)
}
function measure(t,text){
 const m=document.createElement('div');m.className='mirror';m.style.width=t.clientWidth+'px';m.dir=t.dir;
 m.textContent=text+'\u200b';t.parentNode.append(m);
 const height=m.offsetHeight;m.remove();return height
}
function fit(t){
 // Never collapse the live textarea: doing so clamps its parent's scrollTop.
 if(window.CSS?.supports('field-sizing','content'))return;
 const height=measure(t,t.value)+'px';
 if(t.style.height!==height)t.style.height=height
}
const scrollTargets=new WeakMap();
function center(t,smooth=false){
 if(!t?.isConnected)return;
 if(t.selectionStart!==t.selectionEnd||t===dragEditor)return;
 const pane=t.closest('section');
 const line=parseFloat(getComputedStyle(t).lineHeight);
 const y=t.getBoundingClientRect().top-pane.getBoundingClientRect().top+measure(t,t.value.slice(0,t.selectionEnd))-line/2;
 if(!pane.classList.contains('focus')&&y>=line/2&&y<=pane.clientHeight-line/2)return;
 const delta=y-pane.clientHeight/2;
 if(!(Math.abs(delta)>3)){scrollTargets.delete(pane);return}
 const top=Math.max(0,Math.min(pane.scrollHeight-pane.clientHeight,pane.scrollTop+delta));
 const prior=scrollTargets.get(pane);
 if(smooth&&prior&&Math.abs(prior.top-top)<1)return;
 scrollTargets.delete(pane);
 if(!smooth||window.matchMedia('(prefers-reduced-motion: reduce)').matches){
   pane.scrollTop=top;return
 }
 // Browser caret reveal can cancel a native smooth scroll between keystrokes.
 const motion={top},start=pane.scrollTop,begin=performance.now();
 scrollTargets.set(pane,motion);
 function frame(now){
   if(scrollTargets.get(pane)!==motion)return;
   const progress=Math.max(0,Math.min(1,(now-begin)/155));
   pane.scrollTop=start+(top-start)*(1-(1-progress)**3);
   if(progress<1)requestAnimationFrame(frame);
   else scrollTargets.delete(pane)
 }
 requestAnimationFrame(frame)
}
function render(p,n){
 scrollTargets.delete(p);
 // Returning false from a DOM handler cancels native selection and wheel scrolling.
 p.onwheel=p.onpointerdown=()=>{scrollTargets.delete(p)};
 p.replaceChildren();p.classList.toggle('focus',n.focus);
 const a=document.createElement('article');p.append(a);
 p.classList.toggle('selecting',false);
 a.classList.toggle('centered',!!n.centered);
 a.style.setProperty?.('--leading',state.leading||1.85);a.style.fontSize=state.size+'px';a.style.fontWeight=state.weight||400;a.style.fontFamily=state.cdn?'YadEmoji, MaksCustom, Tahoma':fontStack(state.font);
 let target;
 p.onclick=e=>{
   if(e.target!==p&&e.target!==a)return;
   const editor=a.contains(active)?active:target;
   editor?.focus({preventScroll:true})
 };
 n.blocks.forEach((x,i)=>{
 if(typeof x!=='string'){
 const fig=document.createElement('figure');a.append(fig);
 button(fig,'×',()=>{
   n.marks?.splice(i,1);n.blocks.splice(i,1);n.cursor=[0,0];
   // Removing media must not leave two text blocks that look like one continuous note.
   if(i>0&&typeof n.blocks[i-1]==='string'&&typeof n.blocks[i]==='string'&&window.maksSelection?.merge)n.cursor=[i-1,window.maksSelection.merge(n,i-1)];
   active=null;draw()
 });
 invoke('media',{id:x.id}).then(([kind,data])=>{
 if(!fig.isConnected)return;
 const tag=document.createElement(kind.startsWith('image')?'img':kind.split('/')[0]);
 const src=URL.createObjectURL(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:kind}));
 urls.push(src);tag.controls=true;tag.onload=tag.onloadedmetadata=()=>center(target);tag.src=src;fig.prepend(tag)
 }).catch(()=>fig.append('پیوست بارگذاری نشد'));return
 }
 const t=document.createElement('textarea');t.rows=1;t.dir=n.dir;t.value=x;t.spellcheck=false;
 t.placeholder=n.blocks.length===1?'شروع به نوشتن کن…':'';a.append(t);fit(t);
 if(i===n.cursor[0])target=t;
 t.onfocus=()=>{if(!closing)current(n,t,i)};
 t.onblur=()=>{
   if(!closing&&active===t&&t.isConnected&&n.cursor[1]!==t.selectionEnd){
     n.cursor=[i,t.selectionEnd];save()
   }
 };
 window.maksSelection?.attach(t,n,i,save);
 window.yadEmoji?.attach(t);
 t.oninput=()=>{window.maksSelection?.edit(t);n.blocks[i]=t.value;n.updated=Date.now();fit(t);current(n,t,i);if(window.requestAnimationFrame)window.requestAnimationFrame(()=>center(t,true));else center(t,true);
 document.body.classList.add('quiet');clearTimeout(timer);timer=setTimeout(wake,2000)};
 t.onclick=()=>{n.cursor=[i,t.selectionEnd];save()};
 t.onkeydown=e=>{
 if(e.isComposing||e.shiftKey||e.altKey||e.ctrlKey||e.metaKey||t.selectionStart!==t.selectionEnd||!window.maksSelection?.merge)return;
 // Backspace at the start of a text block joins it to the text block before it, and Delete at the end joins the next one.
 const join=e.key==='Backspace'&&!t.selectionStart&&typeof n.blocks[i-1]==='string'?i-1:e.key==='Delete'&&t.selectionStart===t.value.length&&typeof n.blocks[i+1]==='string'?i:-1;
 if(join<0)return;
 e.preventDefault();n.blocks[i]=t.value;
 n.cursor=[join,window.maksSelection.merge(n,join)];active=null;draw()
 };
 t.onkeyup=e=>{if(/^(Arrow|Home|End|Page)/.test(e.key)){t.onclick();center(t,true)}};
 t.onpointerdown=e=>{if(e.button===0){dragEditor=t;scrollTargets.delete(p)}};
 t.onselect=()=>{p.classList.toggle('selecting',t.selectionStart!==t.selectionEnd)};
 t.onpaste=e=>{if(e.clipboardData.files.length){e.preventDefault();upload(e.clipboardData.files[0])}};
 t.ondragover=e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()};
 t.ondrop=e=>{if(e.dataTransfer.files.length){e.preventDefault();t.focus();upload(e.dataTransfer.files[0])}}
 });
 target=target||a.querySelector('textarea');
 target.setSelectionRange(n.cursor[1],n.cursor[1]);if(n===note()){active=target;target.focus({preventScroll:true})}
 center(target)
}
function draw(){
 window.maksSelection?.hide();
 selected='';$('context').checked=false;$('excerpt').textContent='';
 for(const u of urls)URL.revokeObjectURL(u);urls=[];
 const other=state.other;
 if(other===null)state.reversed=false;
 document.body.classList.toggle('dual',other!==null);document.body.classList.toggle('ai',state.ai);
 $('chat').classList.toggle('on',state.ai);$('split').classList.toggle('on',other!==null);
 $('grip').parentNode.style.setProperty('--ratio',state.ratio+'%');
 (document.querySelector('aside').hidden=!state.ai);
 $('b').replaceChildren();
 if(other!==null)render($(state.reversed?'a':'b'),state.notes[state.tabs[other]]);
 render($(state.reversed?'b':'a'),note());
 tabs();tools();save()
}
function wake(){document.body.classList.remove('quiet')}
document.onpointermove=wake;
function resize(){document.querySelectorAll('article textarea').forEach(fit);center(active)}
window.onresize=resize;
$('grip').onpointerdown=e=>{
 $('grip').setPointerCapture(e.pointerId);
 $('grip').onpointermove=ev=>{state.ratio=Math.max(25,Math.min(75,100-100*ev.clientX/innerWidth));$('grip').parentNode.style.setProperty('--ratio',state.ratio+'%');resize()};
 $('grip').onlostpointercapture=()=>{$('grip').onpointermove=null;save()}
}
$('new').onclick=add;
let dragEditor=null;
function finishDrag(){dragEditor=null}
document.addEventListener('pointerup',finishDrag,true);
document.addEventListener('pointercancel',finishDrag,true);
window.addEventListener?.('blur',finishDrag);
$('align').onmousedown=e=>e.preventDefault();
$('align').onclick=()=>{
 const n=note();n.centered=!n.centered;
 active.closest('article').classList.toggle('centered',n.centered);
 tools();resumeEditing();save()
};
function resumeEditing(){
 if(!closing && active?.isConnected && !document.querySelector('dialog[open]')){
   active.focus({preventScroll:true})
 }
}
for(const dialog of [$('prefs'),$('list')]){
 const dismiss=event=>{
   event.preventDefault();
   dialog.close();
   resumeEditing()
 };
 dialog.onsubmit=dismiss;
 dialog.oncancel=dismiss;
 dialog.onclick=event=>{
   if(event.target!==dialog)return;
   const r=dialog.getBoundingClientRect();
   if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dismiss(event)
 };
}
$('upload').oncancel=resumeEditing;
$('split').onclick=()=>{
 state.ai=false;
 if(state.other!==null)state.other=null;
 else{
 if(state.tabs.length===1){const id=crypto.randomUUID();state.notes[id]={...blank(),id};state.tabs.push(id)}
 state.other=(state.current+1)%state.tabs.length
 }
 draw()
}
$('library').onclick=()=>window.yadLibrary?.open();
// Deleting only marks a note; the library keeps it for 30 days.
function deleteNote(id){
 const n=state.notes[id];if(!n)return;
 n.deletedAt=Date.now();n.pinned=false;
 const i=state.tabs.indexOf(id);
 if(i>=0)closeTab(i);else save()
}
function restoreNote(id){const n=state.notes[id];if(!n)return;delete n.deletedAt;n.updated=Date.now();openNote(id)}
function purgeNote(id){delete state.notes[id];save()}
function createNote(text){
 const id=crypto.randomUUID();
 state.notes[id]={...blank(),id,blocks:[text],cursor:[0,text.length]};openNote(id)
}
$('focus').onclick=()=>{note().focus=!note().focus;draw()};
$('dir').onclick=()=>{note().dir={auto:'rtl',rtl:'ltr',ltr:'auto'}[note().dir];draw()};
$('add').onclick=()=>$('upload').click();
$('upload').onchange=e=>{if(e.target.files.length)upload(e.target.files[0]);e.target.value=''};
function upload(file){
 if(closing)return;
 const n=note(),[index,pos]=n.cursor;
 const task=(async()=>{
 if(file.size>20*1024*1024)throw Error('حداکثر ۲۰ مگابایت');
 const data=await new Promise((ok,bad)=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.onerror=bad;r.readAsDataURL(file)});
 const id=await invoke('attach',{kind:file.type,data});
 const i=typeof n.blocks[index]==='string'?index:n.blocks.length-1;
 window.maksSelection?.split(n,i,pos);
 const s=n.blocks[i];n.blocks.splice(i,1,s.slice(0,pos),{id},s.slice(pos));n.cursor=[i+2,0];n.updated=Date.now();draw()
 })();
 uploads.add(task);task.catch(e=>alert('خطای پیوست '+e)).finally(()=>uploads.delete(task))
}
let selected='',reply='',history=[],busy=false;
document.addEventListener('selectionchange',()=>{
 if(active&&document.activeElement===active){
   active.closest('section').classList.toggle('selecting',active.selectionStart!==active.selectionEnd)
 }
 if(document.activeElement===active&&active&&active.selectionStart!==active.selectionEnd){
 selected=active.value.slice(active.selectionStart,active.selectionEnd);
 $('excerpt').textContent=selected;$('context').checked=false
 }
});
$('chat').onclick=$('hide').onclick=()=>{state.ai=!state.ai;state.other=null;draw()};
$('settings').onclick=$('type').onclick=$('config').onclick=e=>window.maksUI.preferences(e.currentTarget.id==='config'?'intelligence':'writing');
function fontStack(name){
 const family=String(name||'').replace(/["\\\x00-\x1f]/g,'').trim();
 return 'YadEmoji, '+(family?'"'+family+'", ':'')+'Segoe UI, Tahoma, sans-serif'
}
async function font(url){
 if(!url)return;
 if(new URL(url).protocol!=='https:')throw Error('HTTPS');
 const f=new FontFace('MaksCustom','url('+JSON.stringify(url)+')');
 await f.load();for(const old of document.fonts)if(old.family==='MaksCustom')document.fonts.delete(old);
 document.fonts.add(f)
}
function models(){
 $('model').replaceChildren();$('models').replaceChildren();
 for(const id of state.models){
 $('model').add(new Option(id,id));
 button($('models'),id,()=>{state.model=id;models();save()},id===state.model)
 }
 $('model').value=state.model;$('base').hidden=state.service!=='Custom';$('key').hidden=state.service==='Ollama';window.maksUI?.providers()
}
function resetProvider(){
 token++;state.service=$('service').value;state.base=$('base').value.trim();$('key').value='';state.models=[];state.model='';history=[];reply='';$('insert').hidden=true;$('answer').textContent='';$('info').textContent='';models();save()
}
$('service').onchange=$('base').onchange=resetProvider;
$('model').onchange=()=>{state.model=$('model').value;models();save()};
function merge(ids){
 const valid=ids.filter(x=>typeof x==='string'&&x.trim()).map(x=>x.trim());
 if(!valid.length)throw Error('مدلی پیدا نشد');
 state.models=[...new Set([...state.models,...valid])];state.model||=state.models[0];models();save()
}
function provider(prompt){return invoke('provider',{service:state.service,model:state.model,key:$('key').value,base:state.base,prompt})}
$('fetch').onclick=async()=>{
 const id=token;$('info').textContent='در حال دریافت…';
 try{const ids=await provider('');if(id!==token)return;merge(ids);$('info').textContent='اتصال برقرار شد'}
 catch(e){$('info').textContent=String(e)}
};
$('plus').onclick=()=>{if($('manual').value.trim()){merge([$ ('manual').value]);$('manual').value=''}};
$('import').onclick=()=>$('json').click();
$('json').onchange=async e=>{
 try{const x=JSON.parse(await e.target.files[0].text());merge((Array.isArray(x)?x:x.models||[x]).map(o=>typeof o==='string'?o:o.id||o.model))}
 catch(e){$('info').textContent='JSON نامعتبر'}e.target.value=''
};
$('ask').onclick=async()=>{
 const msg=$('question').value.trim();if(!msg||busy)return;
 if(!state.model)return window.maksUI.preferences('intelligence');
 const prompt=msg+($('context').checked?'\n\n'+selected:'');
 const id=token;busy=true;$('insert').hidden=true;$('answer').textContent='…';
 try{
 const result=await provider(prompt);if(id!==token)return;
 reply=result;history.push(msg,reply);$('answer').textContent=history.join('\n\n');$('answer').scrollTop=$('answer').scrollHeight;
 $('context').checked=false;$('question').value='';$('insert').hidden=false
 }catch(e){$('answer').textContent=String(e)}finally{busy=false}
};
$('insert').onclick=()=>{const n=note(),i=n.blocks.length-1;n.blocks[i]+='\n'+reply;n.cursor=[i,n.blocks[i].length];n.updated=Date.now();draw()};
document.addEventListener('keydown',e=>{
 if(!(e.ctrlKey||e.metaKey)||document.querySelector('dialog[open]'))return;
 if(!state)return;
 // Ctrl+Tab cycles the open notes and Ctrl+1..9 jumps to one (9 is the last).
 if(!e.altKey&&!e.isComposing&&e.key==='Tab'){e.preventDefault();const n=state.tabs.length;openNote(state.tabs[(state.current+(e.shiftKey?n-1:1))%n]);return}
 if(!e.altKey&&!e.shiftKey&&!e.isComposing&&/^[1-9]$/.test(e.key)){e.preventDefault();const i=e.key==='9'?state.tabs.length-1:+e.key-1;if(i<state.tabs.length)openNote(state.tabs[i]);return}if(e.altKey||e.shiftKey||e.isComposing)return;const map={KeyN:'new',KeyK:'library',Comma:'settings','\u0641':'new','\u062a':'chat','\u0635':'close','\u067e':'split','\\':'split',KeyT:'new',KeyJ:'chat',KeyW:'close',t:'new',j:'chat',Backslash:'split',w:'close'};
 const cmd=map[e.code]||map[e.key.toLowerCase()];if(!cmd)return;e.preventDefault();
 if(cmd==='close')closeTab(state.current);else $(cmd).click()
},true); async function start(){
 const [rev,body]=await invoke('restore');
 state=JSON.parse(body)??{notes:{first:{...blank(),id:'first'}},tabs:['first'],current:0,other:null,ratio:50,ai:false,font:'Vazirmatn',size:30,cdn:'',service:'OpenAI',models:[],model:'',base:''};
 const now=Date.now();
 for(const n of Object.values(state.notes)){n.created??=now;n.updated??=n.created}
 for(const id of window.yadLibrary?.expired(Object.values(state.notes),now)||[])delete state.notes[id];
 state.tabs=state.tabs.filter(id=>state.notes[id]&&!state.notes[id].deletedAt);
 if(!state.tabs.length){const id=crypto.randomUUID();state.notes[id]={...blank(),id};state.tabs=[id]}
 state.current=Math.max(0,Math.min(state.current||0,state.tabs.length-1));
 if(state.other!==null&&state.other!==undefined&&(state.other>=state.tabs.length||state.other===state.current))state.other=null;
 window.maksUI?.initChrome();q=writer(rev,(rev,body)=>invoke('save',{rev,body}),(s,e)=>{if(e)showStorageError(s,e);else if(!s)$('status').hidden=true});
 window.yadSoundsInit?.();
 window.yadLibrary?.init({state:()=>state,openNote,remove:deleteNote,restore:restoreNote,purge:purgeNote,create:createNote,save});
 window.yadEmoji?.init({state:()=>state,save,invoke,active:()=>active});
 $('status').onclick=()=>{resumeEditing();q.drain().catch(e=>alert(e))};
 for(const k of ['size','cdn','service','base'])$(k).value=state[k];
 models();
 await win.onCloseRequested(async e=>{
 e.preventDefault();if(closing)return;closing=true;document.body.inert=true;
 try{await Promise.all([...uploads]);await q.drain();await win.destroy()}
 catch(err){closing=false;document.body.inert=false;alert('ذخیره کامل نشد. '+err)}
 });
 document.body.inert=false;draw();font(state.cdn).then(resize).catch(()=>{$('info').textContent='فونت اینترنتی در دسترس نیست'})
}
function showStorageError(s,e){
 wake();$('status').hidden=false;$('status').classList.toggle('error',true);
 $('status').textContent=s;$('status').title=String(e)
}
document.body.inert=true;start().then(()=>document.body.inert=false).catch(e=>showStorageError('خطا در بازیابی',e));







