const $=id=>document.getElementById(id),invoke=window.__TAURI__.core.invoke;
const win=window.__TAURI__.window.getCurrentWindow();
let state,q,active,timer,closing=false,uploads=new Set(),urls=[],token=0;
yadSetLanguage('auto');
const note=()=>state.notes[state.tabs[state.current]];
const blank=()=>({blocks:[''],focus:!!state?.focusNew,dir:'auto',cursor:[0,0],created:Date.now(),updated:Date.now()});
// Whether new notes open in focus mode. Notes with nothing in them yet follow along.
function focusNew(on){
 state.focusNew=on;
 for(const n of Object.values(state.notes))if(!n.file&&n.blocks.every(b=>b===''))n.focus=on
}
const title=n=>n.file?window.yadFiles.label(n):(n.blocks.filter(x=>typeof x==='string').join('\n').replace(/[\uE000-\uE3FF]/g,'').split('\n').map(l=>l.trim()).find(Boolean)||'').slice(0,25)||tr('untitled');
function button(parent,label,fn,on=false){
 const b=document.createElement('button');b.textContent=label;b.onclick=fn;b.classList.toggle('on',on);parent.append(b);return b
}
function save(){
 const H=window.yadHistory;if(H)for(const id of state.tabs)H.record(state.notes[id]);
 q.push(JSON.stringify(state));window.yadRemind?.changed()
}
function current(n,t,i){
 active=t;claim(n);
 n.cursor=[i,t.selectionEnd];tabs();tools();save()
}
// Make n the current note; focusing the other pane swaps the panes.
function claim(n){
 const next=state.tabs.indexOf(n.id);
 if(next===state.other){state.other=state.current;state.reversed=!state.reversed}
 state.current=next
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
 // A phone's list of notes is a whole screen, so whatever opens a note leaves it.
 if(window.yadPhone?.on&&$('list').open)$('list').close();
 if(!state.tabs.includes(id))state.tabs.push(id);
 if(state.other!==null&&state.tabs[state.other]===id) state.other=state.current;
 state.current=state.tabs.indexOf(id);draw()
}
function add(){
 const id=crypto.randomUUID();state.notes[id]={...blank(),id};openNote(id)
}
// A file with unsaved changes asks first; everything else closes at once.
function closeTab(i){
 const id=state.tabs[i],n=state.notes[id];
 const answer=n?.file?window.yadFiles.mayClose(n):true;
 if(answer===true)return dropTab(id);
 if(answer)return answer.then(ok=>{if(ok)dropTab(id)})
}
function dropTab(id){
 const i=state.tabs.indexOf(id);if(i<0)return;
 // A file lives on disk, so its tab does not stay behind in the library.
 if(state.notes[id]?.file){delete state.notes[id];window.yadHistory?.forget(id)}
 state.tabs.splice(i,1);state.other=null;
 if(!state.tabs.length)return add();
 state.current=Math.max(0,Math.min(state.current-(i<state.current?1:0),state.tabs.length-1));draw()
}
// Notes and clean files close together, then each changed file asks in turn.
async function closeOtherTabs(i){
 const keep=state.tabs[i];
 state.tabs=state.tabs.filter(id=>{
   const n=state.notes[id];
   if(id===keep||n.file?.dirty)return true;
   if(n.file){delete state.notes[id];window.yadHistory?.forget(id)}
   return false
 });
 state.current=state.tabs.indexOf(keep);state.other=null;draw();
 for(const id of state.tabs.filter(x=>x!==keep))await closeTab(state.tabs.indexOf(id))
}
function tools(){
 document.body.classList?.toggle('file',!!note().file);
 document.body.classList?.toggle('viewer',!!note().file&&!state.other&&window.yadFiles.isJson(note().file.path));
 $('align').classList.toggle('on',!!note().centered);
 $('align').ariaPressed=String(!!note().centered);
 $('align').title=$('align').ariaLabel=note().centered?tr('tools.uncenter'):tr('tools.center');
 window.yadRemind?.paint();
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
// `at` centres on that height in the pane instead of the caret's.
function center(t,smooth=false,at){
 if(!t?.isConnected)return;
 if(t.selectionStart!==t.selectionEnd||t===dragEditor)return;
 const pane=t.closest('section');
 const line=parseFloat(getComputedStyle(t).lineHeight);
 const y=at??t.getBoundingClientRect().top-pane.getBoundingClientRect().top+measure(t,t.value.slice(0,t.selectionEnd))-line/2;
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
// Remove block i; two plain text blocks that end up side by side are joined again.
function dropBlock(n,i){
 n.marks?.splice(i,1);n.kinds?.splice(i,1);n.blocks.splice(i,1);n.cursor=[0,0];
 if(i>0&&typeof n.blocks[i-1]==='string'&&typeof n.blocks[i]==='string'&&!window.yadBlocks?.kindOf(n,i)&&window.maksSelection?.merge)n.cursor=[i-1,window.maksSelection.merge(n,i-1)];
 active=null;draw()
}
// An empty note shows today's date and the ink stroke, drawn by paper.css while the placeholder is up.
function blankPage(t,n){
 const w=t.parentElement;if(!w?.dataset)return;
 w.dataset.side=n.dir==='auto'?document.documentElement.dir:n.dir;
 w.dataset.day=new Intl.DateTimeFormat(yadLang,{weekday:'long',day:'numeric',month:'long'}).format()
}
let cellFocus=null;
const lineHeight=t=>parseFloat(getComputedStyle(t).lineHeight)||24;
const onFirstLine=t=>measure(t,t.value.slice(0,t.selectionStart))<=lineHeight(t)*1.5;
const onLastLine=t=>measure(t,t.value)-measure(t,t.value.slice(0,t.selectionStart))<lineHeight(t)*.5;
// Markers, indents and quote bars follow the text's own direction, not the app's.
const blockDir=(n,text)=>window.yadBlocks.dirOf(n.dir,text,document.documentElement.dir);
function styleBlock(t,n,i){
 const B=window.yadBlocks,kind=B?.kindOf(n,i);if(!kind)return;
 const w=t.parentElement;w.dataset.kind=kind;w.dir=blockDir(n,t.value);
 if(kind==='number')w.dataset.n=yadNumber(B.numberFor(n,i));
 if(kind!=='todo'&&kind!=='todo-done')return;
 const box=document.createElement('button');box.type='button';box.className='chk';box.tabIndex=-1;
 box.setAttribute('role','checkbox');box.setAttribute('aria-label',tr('todo.check'));
 const paint=()=>{const done=B.kindOf(n,i)==='todo-done';w.dataset.kind=done?'todo-done':'todo';box.setAttribute('aria-checked',String(done))};
 box.onmousedown=e=>e.preventDefault();
 box.onclick=()=>{B.setKind(n,i,B.kindOf(n,i)==='todo-done'?'todo':'todo-done');n.updated=Date.now();paint();save()};
 paint();w.prepend(box)
}
// A table block: one textarea per cell, Tab / Enter / arrows move between cells, a small bar edits rows and columns.
function renderTable(a,n,i,els){
 const B=window.yadBlocks,grid=n.blocks[i].table;
 const wrap=document.createElement('div');wrap.className='tblwrap';
 const redir=()=>{wrap.dir=blockDir(n,B.tableText(grid))};redir();
 const table=document.createElement('table'),body=document.createElement('tbody'),cells=[];
 let at={r:0,c:0};
 const focusCell=(r,col)=>{
   if(r<0||col<0||r>=grid.length||col>=grid[0].length)return false;
   cells[r][col].focus();return true
 };
 const addRowAndFocus=col=>{B.tableOp(grid,'row',grid.length-1,0);cellFocus={i,r:grid.length-1,c:col};n.updated=Date.now();draw()};
 grid.forEach((row,r)=>{
   const rowEl=document.createElement('tr');cells[r]=[];
   row.forEach((value,col)=>{
     const cell=document.createElement(r?'td':'th'),f=document.createElement('textarea');
     f.rows=1;f.value=value;f.dir='auto';f.spellcheck=false;cells[r][col]=f;
     f.onfocus=()=>{at={r,c:col};const was=state.current;claim(n);active=null;if(state.current!==was){tabs();tools();save()}};
     f.oninput=()=>{grid[r][col]=f.value;redir();n.updated=Date.now();fit(f);save()};
     f.onkeydown=e=>{
       if(e.isComposing||e.ctrlKey||e.metaKey||e.altKey)return;
       if(e.key==='Tab'){
         e.preventDefault();
         let r2=r,c2=col+(e.shiftKey?-1:1);
         if(c2<0){r2--;c2=row.length-1}else if(c2>=row.length){r2++;c2=0}
         if(r2>=grid.length)addRowAndFocus(0);else focusCell(r2,c2)
       }else if(e.key==='Enter'&&!e.shiftKey){
         e.preventDefault();
         if(r+1<grid.length)focusCell(r+1,col);else addRowAndFocus(col)
       }else if(e.key==='ArrowUp'&&!e.shiftKey&&onFirstLine(f)){
         e.preventDefault();if(r>0)focusCell(r-1,col);else jump(n,els,i,-1)
       }else if(e.key==='ArrowDown'&&!e.shiftKey&&onLastLine(f)){
         e.preventDefault();if(r+1<grid.length)focusCell(r+1,col);else jump(n,els,i,1)
       }
     };
     cell.append(f);rowEl.append(cell)
   });
   body.append(rowEl)
 });
 table.append(body);wrap.append(table);
 const bar=document.createElement('div');bar.className='tblbar';bar.setAttribute('role','toolbar');bar.setAttribute('aria-label',tr('tbl.label'));
 for(const [op,key] of [['row','tbl.row'],['col','tbl.col'],['delrow','tbl.delrow'],['delcol','tbl.delcol'],['deltable','tbl.delete']]){
   const b=document.createElement('button');b.type='button';b.textContent=tr(key);b.dataset.op=op;
   if(op.startsWith('del'))b.classList.add('rm');
   b.onmousedown=e=>e.preventDefault();
   b.onclick=()=>{
     if(op==='deltable')return dropBlock(n,i);
     const p=B.tableOp(grid,op,at.r,at.c);cellFocus={i,r:p.r,c:p.c};n.updated=Date.now();draw()
   };
   bar.append(b)
 }
 wrap.append(bar);a.append(wrap);
 els[i]={cells,wrap}
}
// A JSON block draws itself (json.js); here it is only tied to its note.
function renderJson(a,n,i,els){
 const view=window.yadJson.render(n.blocks[i],{
   focused:()=>{const was=state.current;claim(n);active=null;if(state.current!==was){tabs();tools();save()}},
   changed:()=>{n.updated=Date.now();save()},
   remove:()=>dropBlock(n,i),
   leave:dir=>jump(n,els,i,dir)
 });

 a.append(view.element);els[i]=view
}
// Pasted JSON becomes a JSON block by itself. Ctrl+Z straight after turns it back into plain text.
let autoJson=null;
function pasteJson(t,n,i,text){
 const B=window.yadBlocks,json=window.yadJson?.detect(text);
 if(!json||!B||B.kindOf(n,i))return false;

 const start=t.selectionStart;n.blocks[i]=t.value;B.remove(n,i,start,t.selectionEnd);

 const plain=structuredClone({blocks:n.blocks,kinds:n.kinds,marks:n.marks}),s=n.blocks[i];
 plain.blocks[i]=s.slice(0,start)+json+s.slice(start);
 if(plain.marks?.[i])plain.marks[i]=window.maksSelection.replace(plain.marks[i],start,start,json.length);

 const at=B.insertJson(n,i,start);
 n.blocks[at].json=json;n.cursor=[at+1,0];n.updated=Date.now();
 autoJson={n,at,json,plain,cursor:[i,start+json.length],stamp:n.updated};
 cellFocus={i:at};active=null;draw();
 return true
}
document.addEventListener('keydown',e=>{
 const last=autoJson;
 if(!last||!(e.ctrlKey||e.metaKey)||e.shiftKey||e.altKey||e.code!=='KeyZ')return;
 // Any later edit hands Ctrl+Z back to the text field.
 if(note()!==last.n||last.n.updated!==last.stamp||last.n.blocks[last.at]?.json!==last.json)return;
 e.preventDefault();autoJson=null;
 Object.assign(last.n,last.plain,{cursor:last.cursor,updated:Date.now()});window.yadHistory?.amend(last.n);active=null;draw()
},true);
// Undo and redo come from the note's own history (history.js), which outlives the text boxes.
function travel(t,redo){
 const n=state.notes[t.closest('section')?.dataset.note]||note();
 if(!window.yadHistory?.[redo?'redo':'undo'](n))return;
 autoJson=null;claim(n);active=null;draw();center(active)
}
const editorTarget=t=>t?.matches?.('main textarea')?t:null;
document.addEventListener('keydown',e=>{
 if(e.defaultPrevented||!(e.ctrlKey||e.metaKey)||e.altKey||document.querySelector('dialog[open]'))return;
 const redo=(e.code==='KeyZ'&&e.shiftKey)||(e.code==='KeyY'&&!e.shiftKey),undo=e.code==='KeyZ'&&!e.shiftKey;
 // A JSON tree or its buttons can have the focus while the text box is hidden.
 const t=editorTarget(e.target)||e.target.closest?.('main .jsonblock')?.querySelector('textarea')||(e.target===document.body?active:null);
 if(!(undo||redo)||!t)return;
 e.preventDefault();travel(t,redo)
},true);
document.addEventListener('beforeinput',e=>{
 const t=editorTarget(e.target);
 if(!t||!/^history(Undo|Redo)$/.test(e.inputType))return;
 e.preventDefault();travel(t,e.inputType==='historyRedo')
},true);
// Move the caret to the nearest focusable block above (-1) or below (1) block i.
function jump(n,els,i,dir){
 for(let j=i+dir;j>=0&&j<n.blocks.length;j+=dir){
   const el=els[j];if(!el)continue;
   if(el.cells){const row=el.cells[dir>0?0:el.cells.length-1];row[0].focus()}
   else if(el.enter)el.enter(dir);
   else{el.focus();const at=dir>0?0:el.value.length;el.setSelectionRange(at,at)}
   return true
 }
 return false
}
function render(p,n){
 scrollTargets.delete(p);
 // Returning false from a DOM handler cancels native selection and wheel scrolling.
 p.onwheel=p.onpointerdown=()=>{scrollTargets.delete(p)};
 p.replaceChildren();p.classList.toggle('focus',n.focus);if(p.dataset)p.dataset.note=n.id;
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
 if(n.file){window.yadFiles.render(a,n,n===note());return}
 const els=[];
 n.blocks.forEach((x,i)=>{
 if(x.table){renderTable(a,n,i,els);return}
 if(typeof x.json==='string'){renderJson(a,n,i,els);return}
 if(typeof x!=='string'){
 const fig=document.createElement('figure');a.append(fig);
 button(fig,'×',()=>{
   dropBlock(n,i)
 });
 invoke('media',{id:x.id}).then(([kind,data])=>{
 if(!fig.isConnected)return;
 const tag=document.createElement(kind.startsWith('image')?'img':kind.split('/')[0]);
 const src=URL.createObjectURL(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:kind}));
 urls.push(src);tag.controls=true;tag.onload=tag.onloadedmetadata=()=>center(target);tag.src=src;fig.prepend(tag)
 }).catch(()=>fig.append(tr('attach.failed')));return
 }
 const t=document.createElement('textarea');t.rows=1;t.dir=n.dir;t.value=x;t.spellcheck=false;t.blockIndex=i;
 t.placeholder=n.blocks.length===1?tr('editor.placeholder'):'';a.append(t);fit(t);
 if(i===n.cursor[0])target=t;
 t.onfocus=()=>{if(!closing)current(n,t,i)};
 t.onblur=()=>{
   if(!closing&&active===t&&t.isConnected&&n.cursor[1]!==t.selectionEnd){
     n.cursor=[i,t.selectionEnd];save()
   }
 };
 window.maksSelection?.attach(t,n,i,save);
 window.yadEmoji?.attach(t);
 styleBlock(t,n,i);els[i]=t;
 if(n.blocks.length===1)blankPage(t,n);
 t.oninput=ev=>{window.maksSelection?.edit(t);n.blocks[i]=t.value;n.updated=Date.now();
 const B=window.yadBlocks;
 // "# ", "- ", "[] " and friends at the start of a line turn it into a heading, list item, checklist item...
 if(B&&ev?.data===' '&&!B.kindOf(n,i)){const m=B.shortcut(t.value,t.selectionStart);if(m){const r=B.convertLine(n,i,t.selectionStart,m.length,m.kind);n.cursor=[r.index,r.offset];active=null;draw();return}} if(B&&t.parentElement.dataset.kind)t.parentElement.dir=blockDir(n,t.value);
 fit(t);current(n,t,i);if(window.requestAnimationFrame)window.requestAnimationFrame(()=>center(t,true));else center(t,true);
 document.body.classList.add('quiet');clearTimeout(timer);timer=setTimeout(wake,2000)};
 t.onclick=()=>{n.cursor=[i,t.selectionEnd];save()};
 t.onkeydown=e=>{
 const B=window.yadBlocks;
 if(B&&!e.isComposing&&!e.shiftKey&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&t.selectionStart===t.selectionEnd){
   const pos=t.selectionStart,kind=B.kindOf(n,i);
   if(e.key==='Enter'&&kind){e.preventDefault();n.blocks[i]=t.value;const r=B.enter(n,i,pos);n.cursor=[r.index,r.offset];n.updated=Date.now();active=null;draw();return}
   if(e.key==='Backspace'&&!pos&&kind){e.preventDefault();B.setKind(n,i,'');n.cursor=[i,0];active=null;draw();return}
   if((e.key==='ArrowUp'&&onFirstLine(t)||e.key==='ArrowDown'&&onLastLine(t))&&jump(n,els,i,e.key==='ArrowUp'?-1:1)){e.preventDefault();return}
 }
 if(e.isComposing||e.shiftKey||e.altKey||e.ctrlKey||e.metaKey||t.selectionStart!==t.selectionEnd||!window.maksSelection?.merge)return;
 // Backspace at the start of a text block joins it to the text block before it, and Delete at the end joins the next one.
 const join=e.key==='Backspace'&&!t.selectionStart&&typeof n.blocks[i-1]==='string'?i-1:e.key==='Delete'&&t.selectionStart===t.value.length&&typeof n.blocks[i+1]==='string'&&!B?.kindOf(n,i+1)?i:-1;
 if(join<0)return;
 e.preventDefault();n.blocks[i]=t.value;
 n.cursor=[join,window.maksSelection.merge(n,join)];active=null;draw()
 };
 t.onkeyup=e=>{if(/^(Arrow|Home|End|Page)/.test(e.key)){t.onclick();center(t,true)}};
 t.onpointerdown=e=>{if(e.button===0){dragEditor=t;scrollTargets.delete(p)}};
 t.onselect=()=>{p.classList.toggle('selecting',t.selectionStart!==t.selectionEnd)};
 t.onpaste=e=>{if(e.clipboardData.files.length){e.preventDefault();upload(e.clipboardData.files[0])}else if(pasteJson(t,n,i,e.clipboardData.getData('text/plain')))e.preventDefault()};
 t.yadPasteJson=text=>pasteJson(t,n,i,text);
 t.ondragover=e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()};
 t.ondrop=e=>{if(e.dataTransfer.files.length){e.preventDefault();t.focus();upload(e.dataTransfer.files[0])}}
 });
 target=target||a.querySelector('.writing-block textarea');
 target.setSelectionRange(n.cursor[1],n.cursor[1]);if(n===note()){active=target;target.focus({preventScroll:true})}
 if(cellFocus&&n===note()){
   const el=els[cellFocus.i],f=el?.cells?.[cellFocus.r]?.[cellFocus.c];cellFocus=null;
   if(f){f.focus();return}
   if(el?.enter){el.enter(1);return}
 }
 center(target)
}
function draw(){
 window.maksSelection?.hide();
 window.yadAI?.noteChanged();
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
 tabs();tools();save();window.yadFind?.refresh()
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
 active?.closest('article').classList.toggle('centered',n.centered);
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
// Text styles, lists, checklists and tables: one menu, opened from the footer or the selection bar.
function applyBlock(kind){
 const n=note(),B=window.yadBlocks,t=active;
 if(!n||n.file||!B||!t?.isConnected)return;
 const i=n.cursor[0],pos=t.selectionStart;n.blocks[i]=t.value;
 if(kind==='table'){const at=B.insertTable(n,i,pos);cellFocus={i:at,r:0,c:0}}
 else if(kind==='json')cellFocus={i:B.insertJson(n,i,pos)};
 else{
   const now=B.kindOf(n,i),want=kind===now?'':kind;
   if(now||!want){B.setKind(n,i,want);n.cursor=[i,pos]}
   else{const r=B.convertLine(n,i,pos,0,want);n.cursor=[r.index,r.offset]}
 }
 n.updated=Date.now();active=null;draw()
}
window.yadBlocksOpen=(anchor,byKeyboard)=>{const n=note();if(n&&!n.file&&active)window.yadBlocks?.openMenu(anchor,window.yadBlocks.kindOf(n,n.cursor[0]),applyBlock,byKeyboard)};
// Styles from the keyboard: Ctrl+Alt+0/1/2 text, heading, subheading; Ctrl+Shift+7/8/9/Q numbered, bullets, checklist, quote;
// Ctrl+Alt+T table; Ctrl+/ opens the whole menu. Formatting marks (Ctrl+B and friends) live in selection.js.
const BLOCK_KEYS={alt:{Digit0:'',Digit1:'h1',Digit2:'h2',KeyT:'table'},shift:{Digit7:'number',Digit8:'bullet',Digit9:'todo',KeyQ:'quote'}};
document.addEventListener('keydown',e=>{
 if(!(e.ctrlKey||e.metaKey)||e.isComposing||!active?.isConnected)return;
 if((e.code==='Slash'||e.key==='/')&&!e.altKey&&!e.shiftKey){e.preventDefault();window.yadBlocksOpen(active,true);return}
 const kind=e.altKey&&!e.shiftKey?BLOCK_KEYS.alt[e.code]:e.shiftKey&&!e.altKey?BLOCK_KEYS.shift[e.code]:undefined;
 if(kind===undefined)return;
 e.preventDefault();applyBlock(kind)
},true);
$('blocks').onclick=e=>{e.stopPropagation();window.yadBlocksOpen($('blocks'))};
// The language also decides the layout direction (set on <html> by yadSetLanguage).
function setLanguage(pref){state.lang=pref;yadSetLanguage(pref);window.maksUI?.relocalize();draw();save()}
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
 if(closing||note().file)return;
 const n=note(),[index,pos]=n.cursor;
 const task=(async()=>{
 if(file.size>20*1024*1024)throw Error(tr('attach.tooBig'));
 const data=await new Promise((ok,bad)=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.onerror=bad;r.readAsDataURL(file)});
 const id=await invoke('attach',{kind:file.type,data});
 const i=typeof n.blocks[index]==='string'?index:n.blocks.length-1;
 window.maksSelection?.split(n,i,pos);n.kinds?.splice(i,1,n.kinds[i]??null,null,null);
 const s=n.blocks[i];n.blocks.splice(i,1,s.slice(0,pos),{id},s.slice(pos));n.cursor=[i+2,0];n.updated=Date.now();draw()
 })();
 uploads.add(task);task.catch(e=>alert(tr('attach.error',{e:String(e)}))).finally(()=>uploads.delete(task))
}
$('chat').onclick=$('hide').onclick=()=>{state.ai=!state.ai;state.other=null;draw()};
$('settings').onclick=$('type').onclick=()=>window.maksUI.preferences('writing');
function fontStack(name){
 const family=String(name||'').replace(/["\\\x00-\x1f]/g,'').trim();
 return 'YadEmoji, '+(family?'"'+family+'", ':'')+'Segoe UI, Tahoma, sans-serif'
}
async function font(url){
 if(!url)return document.fonts?.load?.('16px Vazirmatn','\u06cc');
 if(new URL(url).protocol!=='https:')throw Error('HTTPS');
 const f=new FontFace('MaksCustom','url('+JSON.stringify(url)+')');
 await f.load();for(const old of document.fonts)if(old.family==='MaksCustom')document.fonts.delete(old);
 document.fonts.add(f)
}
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
 if(state.focusNew===undefined)focusNew(false);
 const now=Date.now();
 for(const n of Object.values(state.notes)){n.created??=now;n.updated??=n.created}
 for(const id of window.yadLibrary?.expired(Object.values(state.notes),now)||[])delete state.notes[id];
 state.tabs=state.tabs.filter(id=>state.notes[id]&&!state.notes[id].deletedAt);
 if(!state.tabs.length){const id=crypto.randomUUID();state.notes[id]={...blank(),id};state.tabs=[id]}
 state.current=Math.max(0,Math.min(state.current||0,state.tabs.length-1));
 if(state.other!==null&&state.other!==undefined&&(state.other>=state.tabs.length||state.other===state.current))state.other=null;
 yadSetLanguage(state.lang||'auto');
 window.yadTheme?.apply(state.theme);
 window.maksUI?.initChrome();q=writer(rev,(rev,body)=>invoke('save',{rev,body}),(s,e)=>{if(e)showStorageError(s,e);else if(!s)$('status').hidden=true});
 window.yadSoundsInit?.();
 window.yadLibrary?.init({state:()=>state,openNote,remove:deleteNote,restore:restoreNote,purge:purgeNote,create:createNote,save,closeTab:id=>closeTab(state.tabs.indexOf(id))});
 window.yadEmoji?.init({state:()=>state,save,invoke,active:()=>active});
 $('status').onclick=()=>{resumeEditing();q.drain().catch(e=>alert(e))};
 $('size').value=state.size;$('cdn').value=state.cdn;
 window.yadAI?.init({state:()=>state,note,save,draw,invoke,settings:()=>window.maksUI.preferences('intelligence')});
 await win.onCloseRequested(async e=>{
 e.preventDefault();if(closing)return;closing=true;document.body.inert=true;
 try{await Promise.all([...uploads]);await q.drain();await win.destroy()}
 catch(err){closing=false;document.body.inert=false;alert(tr('save.failed',{e:String(err)}))}
 });
 document.body.inert=false;
 // The stroke is drawn once, when the app opens on an empty note.
 document.body.classList.add('arriving');setTimeout(()=>document.body.classList.remove('arriving'),1200);
 draw();window.yadVoice?.init();
 // A phone starts on its notes, unless there are none yet. A shared text or a file then opens over them.
 if(window.yadPhone?.on&&Object.values(state.notes).some(window.yadLibrary?.written||(()=>false)))window.yadLibrary.open();
 window.yadFiles?.init().catch(e=>alert(e));window.yadRemind?.init().catch(e=>alert(e));font(state.cdn).then(resize).catch(()=>{$('info').textContent=tr('font.offline')})
}
function showStorageError(s,e){
 wake();$('status').hidden=false;$('status').classList.toggle('error',true);
 $('status').textContent=s;$('status').title=String(e)
}
document.body.inert=true;start().then(()=>document.body.inert=false).catch(e=>showStorageError(tr('restore.failed'),e));







