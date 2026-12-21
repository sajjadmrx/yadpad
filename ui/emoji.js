(() => {
'use strict';
// Custom emoji: each one is a private-use character (U+E000..U+E3FF) in the note text.
// emoji.ttf gives those characters a blank slot one em wide, and an overlay paints the
// picture over the slot, so the caret, selection and wrapping stay those of plain text.
// U+E000..U+E0FF are the built-in set. Emoji the user adds start at U+E100.
const FIRST=0xE100, LAST=0xE3FF, MAX_BYTES=256*1024, MAX_SIDE=128;
const ANY=/[\uE000-\uE3FF]/g;
const BUILTIN=['smile','laugh','smirk','cool','sad','angry','heart','star','spark','fire','rocket','coffee','check','bolt','moon','thumb','gem','cat','watermelon','pomegranate']
  .map((name,i)=>({id:'b:'+name,name,cp:0xE000+i,src:'emoji/'+name+'.svg',builtin:true}));

function slug(file) {
  const s=String(file).replace(/\.[^.]*$/,'').toLowerCase().replace(/[^\p{L}\p{N}_]+/gu,'_').replace(/^_+|_+$/g,'').slice(0,24);
  return s || 'emoji';
}
function unique(list,base) {
  let name=base,i=2;
  while (list.some(e=>e.name===name)) name=base+'_'+i++;
  return name;
}
function nextCode(list) {
  const used=new Set(list.map(e=>e.cp));
  for (let c=FIRST;c<=LAST;c++) if (!used.has(c)) return c;
  return -1;
}
// The ":name" being typed right before the caret, or null.
function query(text,caret) {
  const before=text.slice(0,caret);
  const m=/(^|[^\p{L}\p{N}_:])(:([\p{L}\p{N}_]{1,24}))$/u.exec(before);
  return m ? {start:before.length-m[2].length,name:m[3].toLowerCase()} : null;
}
function find(list,name,limit=6) {
  const starts=list.filter(e=>e.name.startsWith(name));
  const rest=list.filter(e=>!e.name.startsWith(name) && e.name.includes(name));
  return [...starts,...rest].slice(0,limit);
}
// Text for clipboards and exports: the picture can't travel, so use :name:.
function plain(text,list) {
  return text.replace(ANY,c=>{
    const e=list.find(x=>x.cp===c.charCodeAt(0));
    return e ? ':'+e.name+':' : '';
  });
}
if (typeof document === 'undefined') {
  module.exports={slug,unique,nextCode,query,find,plain,BUILTIN};
  return;
}

let api,pop,sug,box,grid,msg,nameOut,search,files;
const layers=new WeakMap(), urls=new Map(), sheet=document.createElement('style');
let target=null, items=[], at=0, range=null;
const list=()=>api.state().emojis||(api.state().emojis=[]);
const all=()=>[...BUILTIN,...list()];
const byCode=c=>all().find(e=>e.cp===c);
const bubble=cp=>'e'+cp.toString(16);

function css() {
  sheet.textContent=all().filter(e=>e.src||urls.has(e.id))
    .map(e=>'.emo[data-c="'+bubble(e.cp)+'"]{background-image:url("'+(e.src||urls.get(e.id))+'")}').join('\n');
}
async function load(e) {
  if (urls.has(e.id)) return;
  try {
    const [kind,data]=await api.invoke('media',{id:e.id});
    urls.set(e.id,URL.createObjectURL(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:kind})));
  } catch { return; }
  css();
  if (pop && !pop.hidden) drawGrid();
}
function emoji(e) {
  const s=document.createElement('span');
  s.className='emo';
  s.dataset.c=bubble(e.cp);
  s.textContent=String.fromCharCode(e.cp);
  return s;
}

function paint(t) {
  const layer=layers.get(t);
  if (!layer) return;
  const text=t.value;
  if (!layer.firstChild && !ANY.test(text)) { ANY.lastIndex=0; return; }
  ANY.lastIndex=0;
  layer.replaceChildren();
  let last=0,any=false;
  for (const m of text.matchAll(ANY)) {
    const e=byCode(m[0].charCodeAt(0));
    if (!e) continue;
    any=true;
    layer.append(text.slice(last,m.index),emoji(e));
    last=m.index+1;
  }
  layer.append(text.slice(last));
  t.parentElement.classList.toggle('has-emoji',any);
}
function repaint() {
  for (const t of document.querySelectorAll('article textarea')) paint(t);
}
function insert(t,from,to,text) {
  t.focus({preventScroll:true});
  t.setSelectionRange(from,to);
  t.dispatchEvent(new InputEvent('beforeinput',{inputType:'insertText',data:text}));
  t.setRangeText(text,from,to,'end');
  t.dispatchEvent(new InputEvent('input',{inputType:'insertText',data:text,bubbles:true}));
}

/* ---------- suggestions while typing :name ---------- */
function caretRect(t,pos) {
  const layer=layers.get(t);
  if (!layer) return null;
  const walker=document.createTreeWalker(layer,NodeFilter.SHOW_TEXT);
  const r=document.createRange();
  let seen=0,ok=false;
  for (let n=walker.nextNode();n;n=walker.nextNode()) {
    const end=seen+n.length;
    if (!ok && pos-1>=seen && pos-1<end) { r.setStart(n,pos-1-seen); ok=true; }
    if (ok && pos<=end) { r.setEnd(n,pos-seen); break; }
    seen=end;
  }
  const rects=ok ? r.getClientRects() : [];
  return rects.length ? rects[rects.length-1] : t.getBoundingClientRect();
}
function closeSug() { sug.hidden=true; range=null; }
function drawSug() {
  sug.replaceChildren();
  items.forEach((e,i)=>{
    const b=document.createElement('button');
    b.type='button';
    b.setAttribute('role','option');
    b.setAttribute('aria-selected',String(i===at));
    const code=document.createElement('code');
    code.textContent=':'+e.name+':';
    b.append(emoji(e),code);
    b.onmousedown=ev=>ev.preventDefault();
    b.onclick=()=>accept(e);
    sug.append(b);
  });
}
function accept(e) {
  if (!range) return;
  const {t,start,end}=range;
  closeSug();
  insert(t,start,end,String.fromCharCode(e.cp));
  remember(e);
}
function suggest(t) {
  if (t.selectionStart!==t.selectionEnd) return closeSug();
  const q=query(t.value,t.selectionStart);
  const hits=q ? find(all(),q.name) : [];
  if (!hits.length) return closeSug();
  items=hits;
  at=Math.min(at,hits.length-1);
  range={t,start:q.start,end:t.selectionStart};
  drawSug();
  sug.hidden=false;
  const r=caretRect(t,t.selectionStart),w=sug.offsetWidth,h=sug.offsetHeight;
  const below=r.bottom+8+h<innerHeight;
  sug.style.left=Math.max(8,Math.min(innerWidth-w-8,(r.left+r.right)/2-w/2))+'px';
  sug.style.top=(below ? r.bottom+8 : Math.max(8,r.top-h-8))+'px';
}

function attach(t) {
  const layer=document.createElement('div');
  layer.className='emoji-layer';
  layer.dir=t.dir;
  layer.setAttribute('aria-hidden','true');
  t.parentElement.append(layer);
  layers.set(t,layer);
  paint(t);
  t.addEventListener('input',()=>{paint(t);suggest(t)});
  t.addEventListener('blur',()=>{if (range?.t===t) closeSug();});
  t.addEventListener('click',()=>suggest(t));
  t.addEventListener('keydown',e=>{
    if (sug.hidden || range?.t!==t || e.isComposing) return;
    if (e.key==='ArrowDown' || e.key==='ArrowUp') {
      e.preventDefault();
      at=(at+(e.key==='ArrowDown'?1:items.length-1))%items.length;
      drawSug();
    } else if (e.key==='Enter' || e.key==='Tab') {
      e.preventDefault();
      e.stopPropagation();
      accept(items[at]);
    } else if (e.key==='Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeSug();
    }
  },true);
  const copy=e=>{
    const a=t.selectionStart,b=t.selectionEnd,text=t.value.slice(a,b);
    if (a===b || !ANY.test(text)) { ANY.lastIndex=0; return; }
    ANY.lastIndex=0;
    e.preventDefault();
    e.clipboardData.setData('text/plain',plain(text,all()));
    if (e.type==='cut') insert(t,a,b,'');
  };
  t.addEventListener('copy',copy);
  t.addEventListener('cut',copy);
}

/* ---------- picker ---------- */
function remember(e) {
  const s=api.state();
  s.emojiRecent=[e.id,...(s.emojiRecent||[]).filter(x=>x!==e.id)].slice(0,8);
  api.save();
}
function tile(e) {
  const b=document.createElement('button');
  b.type='button';
  b.className='cell';
  b.setAttribute('aria-label',':'+e.name+':');
  b.append(emoji(e));
  const del=document.createElement('span');
  del.className='del';
  del.textContent='×';
  del.title=tr('emoji.delete');
  if (!e.builtin) b.append(del);
  b.onmouseenter=b.onfocus=()=>{nameOut.textContent=':'+e.name+':'};
  b.onclick=ev=>{
    if (ev.target===del) return remove(e);
    place(e,ev.shiftKey);
  };
  return b;
}
function place(e,keepOpen) {
  const t=target;
  if (!t?.isConnected) return;
  const a=t.selectionStart,b=t.selectionEnd;
  insert(t,a,b,String.fromCharCode(e.cp));
  remember(e);
  if (keepOpen) { drawGrid(); search.focus(); }
  else closePicker();
}
function remove(e) {
  const used=Object.values(api.state().notes).some(n=>n.blocks.some(x=>typeof x==='string' && x.includes(String.fromCharCode(e.cp))));
  if (used && !confirm(tr('emoji.deleteAsk'))) return;
  const s=api.state();
  s.emojis=list().filter(x=>x!==e);
  s.emojiRecent=(s.emojiRecent||[]).filter(x=>x!==e.id);
  URL.revokeObjectURL(urls.get(e.id));
  urls.delete(e.id);
  css();repaint();drawGrid();api.save();
}
function drawGrid() {
  const q=search.value.trim().toLowerCase().replace(/^:|:$/g,'');
  grid.replaceChildren();
  const rows=all().filter(e=>e.name.includes(q));
  if (!rows.length) {
    const p=document.createElement('p');
    p.className='empty';
    p.textContent=tr('emoji.none');
    grid.append(p);
    return;
  }
  const section=(title,rows)=>{
    if (!rows.length) return;
    const h=document.createElement('h3'),g=document.createElement('div');
    h.textContent=title;
    g.className='cells';
    for (const e of rows) g.append(tile(e));
    grid.append(h,g);
  };
  if (!q) section(tr('emoji.recent'),(api.state().emojiRecent||[]).map(id=>all().find(e=>e.id===id)).filter(Boolean));
  if (q) return section(tr('emoji.results'),rows);
  section(tr('emoji.defaults'),rows.filter(e=>e.builtin));
  section(tr('emoji.yours'),rows.filter(e=>!e.builtin));
}
function openPicker() {
  target=api.active();
  if (!target?.isConnected) return;
  pop.hidden=false;
  document.getElementById('emoji').setAttribute('aria-expanded','true');
  document.getElementById('emoji').classList.add('on');
  msg.textContent='';
  search.value='';
  drawGrid();
  search.focus();
}
function closePicker(focus=true) {
  if (pop.hidden) return;
  pop.hidden=true;
  document.getElementById('emoji').setAttribute('aria-expanded','false');
  document.getElementById('emoji').classList.remove('on');
  if (focus) target?.focus({preventScroll:true});
}

function read(blob) {
  return new Promise((ok,bad)=>{
    const r=new FileReader();
    r.onload=()=>ok(r.result.split(',')[1]);
    r.onerror=bad;
    r.readAsDataURL(blob);
  });
}
// Animated formats stay as they are. Still images are shrunk to a small square-ish size.
async function prepare(file) {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw Error(tr('emoji.type'));
  let blob=file,kind=file.type;
  if (kind==='image/png' || kind==='image/jpeg') {
    const bmp=await createImageBitmap(file);
    const k=Math.min(1,MAX_SIDE/Math.max(bmp.width,bmp.height));
    if (k<1) {
      const c=document.createElement('canvas');
      c.width=Math.max(1,Math.round(bmp.width*k));
      c.height=Math.max(1,Math.round(bmp.height*k));
      c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);
      blob=await new Promise(ok=>c.toBlob(ok,'image/png'));
      kind='image/png';
    }
    bmp.close?.();
  }
  if (!blob || blob.size>MAX_BYTES) throw Error(tr('emoji.big',{name:file.name}));
  return {kind,data:await read(blob)};
}
async function add(chosen) {
  const problems=[];
  for (const file of chosen) {
    try {
      if (nextCode(list())<0) throw Error(tr('emoji.full'));
      const {kind,data}=await prepare(file);
      const id=await api.invoke('attach',{kind,data});
      const e={id,name:unique(all(),slug(file.name)),cp:nextCode(list())};
      list().push(e);
      await load(e);
      api.save();
    } catch (err) { problems.push(String(err.message||err)); }
  }
  msg.textContent=problems.join(tr('emoji.join'));
  drawGrid();
}

function build() {
  const root=document.getElementById('emojipop');
  pop=root;
  search=root.querySelector('#emojiq');
  grid=root.querySelector('#emojigrid');
  msg=root.querySelector('#emojimsg');
  nameOut=root.querySelector('#emojiname');
  files=root.querySelector('#emojifile');
  sug=document.getElementById('emojisug');
  const button=document.getElementById('emoji');
  button.onmousedown=e=>e.preventDefault();
  button.onclick=()=>pop.hidden ? openPicker() : closePicker();
  search.oninput=drawGrid;
  root.querySelector('#emojiadd').onclick=()=>files.click();
  files.onchange=()=>{add([...files.files]);files.value='';};
  root.ondragover=e=>{if (e.dataTransfer.types.includes('Files')) e.preventDefault();};
  root.ondrop=e=>{e.preventDefault();add([...e.dataTransfer.files]);};
  root.addEventListener('keydown',e=>{
    if (e.key==='Escape') { e.preventDefault(); e.stopPropagation(); closePicker(); }
  });
  document.addEventListener('pointerdown',e=>{
    if (!pop.hidden && !pop.contains(e.target) && !button.contains(e.target)) closePicker(false);
    if (!sug.hidden && !sug.contains(e.target)) closeSug();
  },true);
}
function init(options) {
  api=options;
  document.head.append(sheet);
  build();
  closeSug();
  css();
  for (const e of list()) load(e);
}
window.yadEmoji={init,attach,paint,repaint,relocalize:()=>{if (pop && !pop.hidden) drawGrid();},plain:text=>plain(text,api?all():[])};
})();
