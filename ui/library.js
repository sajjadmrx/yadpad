(() => {
'use strict';
// The notes library: search across every note, pinned notes, dates, and a recently-deleted view.
const DAY=864e5, KEEP_DAYS=30;

// Same length as the input, so offsets found in the result also fit the original text.
function norm(s) {
  return String(s)
    .replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/ۀ/g,'ه').replace(/ە/g,'ه')
    .replace(/[\u200c\u200f\u200e\uE000-\uE3FF]/g,' ')
    .replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-0x06F0))
    .replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-0x0660))
    .toLowerCase();
}
const lines=n=>n.blocks.map(x=>typeof x==='string'?x:x.table?x.table.map(r=>r.join(' ')).join('\n'):x.json??null).filter(x=>x!==null).join('\n').split('\n');
function heading(n) {
  const first=lines(n).map(l=>l.replace(/[\uE000-\uE3FF]/g,'').trim()).find(Boolean);
  return first ? first.slice(0,80) : (typeof tr==='function' ? tr('untitled') : 'Untitled');
}
function body(n) {
  const all=lines(n).map(l=>l.replace(/[\uE000-\uE3FF]/g,'').trim()).filter(Boolean);
  return all.slice(1).join(' ');
}
const terms=q=>norm(q).split(/\s+/).filter(Boolean);
// [text, isHit] pieces for highlighting every occurrence of every term.
function pieces(text,q) {
  const ts=terms(q);
  if (!ts.length) return [[text,false]];
  const n=norm(text), hit=new Array(text.length).fill(false);
  for (const t of ts) for (let i=n.indexOf(t);i>=0;i=n.indexOf(t,i+t.length)) for (let k=i;k<i+t.length;k++) hit[k]=true;
  const out=[];
  for (let i=0;i<text.length;) {
    let j=i;
    while (j<text.length && hit[j]===hit[i]) j++;
    out.push([text.slice(i,j),hit[i]]);
    i=j;
  }
  return out;
}
// A short excerpt of the body around the first match, or the start of the body.
function excerpt(n,q,width=90) {
  const text=body(n);
  const ts=terms(q);
  if (!ts.length) return text.slice(0,width);
  const flat=norm(text);
  const at=ts.map(t=>flat.indexOf(t)).filter(i=>i>=0).sort((a,b)=>a-b)[0];
  if (at===undefined) return text.slice(0,width);
  const from=Math.max(0,at-Math.floor(width/3));
  return (from>0?'…':'')+text.slice(from,from+width);
}
// A note as a short list of lines, pictures, tables and JSON, for drawing a small copy of it.
function leaves(n,whole=true) {
  const out=[], short=t=>whole ? t : t.slice(0,4000);
  let count=0;
  n.blocks.forEach((x,i)=>{
    const kind=(typeof x==='string' && n.kinds?.[i]) || '';
    count=kind==='number' ? count+1 : 0;
    if (x.table) out.push({table:x.table});
    else if (typeof x.json==='string') out.push({json:short(x.json)});
    else if (typeof x!=='string') out.push({media:x.id});
    else for (const line of kind ? [x] : short(x).split('\n')) {
      const text=line.replace(/[\uE000-\uE3FF]/g,'').trim();
      if (text) out.push({kind,text,count});
    }
  });
  return out;
}
const TITLE=60, LINE=280;
const leafText=x=>x.text ?? x.json ?? (x.table ? x.table.map(r=>r.join(' ')).join('\n') : '');
// What the small copy shows. A short first line is its title; a search skips to the first line it hits.
function preview(n,q='',max=12) {
  const ts=terms(q), all=leaves(n,ts.length>0);
  const at=all.findIndex(x=>x.media===undefined), first=all[at];
  const titled=!!first?.text && ['','h1','h2'].includes(first.kind) && first.text.length<=TITLE;
  let items=all.filter((x,i)=>!titled || i!==at);
  const has=text=>{const flat=norm(text);return ts.find(t=>flat.includes(t))};
  const hit=ts.length ? items.findIndex(x=>has(leafText(x))) : -1;
  // Pictures above the title stay above it.
  let lead=titled ? at : 0;
  if (hit>2) { items=items.slice(hit-1);lead=0; }
  items=items.slice(0,max).map(x=>{
    if (!x.text || x.text.length<=LINE) return x;
    const found=has(x.text), from=found ? Math.max(0,norm(x.text).indexOf(found)-40) : 0;
    return {...x,text:(from ? '…' : '')+x.text.slice(from,from+LINE)};
  });
  return {title:titled ? first.text : '',lead:Math.min(lead,items.length),items};
}
// Whether there is anything in a note: text, a picture, a table.
const written=n=>!n.deletedAt && n.blocks.some(x=>typeof x!=='string' || x.trim()!=='');
// Live notes matching every word of the query: pinned first, then title hits, then newest edit.
function search(notes,q) {
  const ts=terms(q);
  const rows=[];
  for (const n of notes) {
    if (n.deletedAt) continue;
    const title=norm(heading(n)), all=norm(lines(n).join('\n'));
    if (!ts.every(t=>all.includes(t))) continue;
    rows.push({n,inTitle:ts.length>0 && ts.every(t=>title.includes(t))});
  }
  rows.sort((a,b)=>
    (!!b.n.pinned-!!a.n.pinned) || (b.inTitle-a.inTitle) || ((b.n.updated||0)-(a.n.updated||0)));
  return rows.map(r=>r.n);
}
function deleted(notes) {
  return notes.filter(n=>n.deletedAt).sort((a,b)=>b.deletedAt-a.deletedAt);
}
function expired(notes,now) {
  return notes.filter(n=>n.deletedAt && now-n.deletedAt>KEEP_DAYS*DAY).map(n=>n.id);
}
// "today", "yesterday", "3 days ago", "2 weeks ago"... in the given language.
function rel(ts,now=Date.now(),locale=typeof yadLang==='string'?yadLang:'en') {
  if (!ts) return '';
  const day=t=>{const d=new Date(t);return new Date(d.getFullYear(),d.getMonth(),d.getDate()).getTime()};
  const n=Math.max(0,Math.round((day(now)-day(ts))/DAY));
  const f=new Intl.RelativeTimeFormat(locale,{numeric:'auto'});
  if (n<7) return f.format(-n,'day');
  if (n<30) return f.format(-Math.floor(n/7),'week');
  if (n<365) return f.format(-Math.floor(n/30),'month');
  return f.format(-Math.floor(n/365),'year');
}
if (typeof document === 'undefined') {
  module.exports={written,preview,norm,heading,body,pieces,excerpt,search,deleted,expired,rel,KEEP_DAYS};
  return;
}

let api,dialog,input,box,view,menu,trashBtn,trash=false,sel=0,ids=[],left=null,held=false;
const el=id=>document.getElementById(id);
const state=()=>api.state();
// Open files are not notes of the library.
const all=()=>Object.values(state().notes).filter(n=>!n.file);

function svg(path) {
  const ns='http://www.w3.org/2000/svg',s=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');
  s.setAttribute('viewBox','0 0 24 24');
  s.setAttribute('aria-hidden','true');
  p.setAttribute('d',path);
  s.append(p);
  return s;
}
const PIN='M9 3h6l-1 6 4 4H6l4-4ZM12 13v8';
const CLOSE='M6 6l12 12M18 6 6 18';
const BELL='M6 10a6 6 0 0 1 12 0q0 5 2 7H4q2-2 2-7ZM10 20q2 2 4 0';
const DOTS='M12 5.5h.01M12 12h.01M12 18.5h.01';
const BACK='m15 6-6 6 6 6';
const CLIP='M20 11l-8.500 8.500a5 5 0 0 1-7-7L13 4a3.500 3.500 0 0 1 5 5l-8.500 8.500a2 2 0 0 1-3-3L14 7';
const BIN='M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3';
function marked(el,text,q) {
  for (const [piece,hit] of pieces(text,q)) {
    if (!hit) { el.append(piece); continue; }
    const m=document.createElement('mark');
    m.textContent=piece;
    el.append(m);
  }
}
function iconButton(label,path,fn,on=false) {
  const b=document.createElement('button');
  b.type='button';
  b.title=label;
  b.setAttribute('aria-label',label);
  b.classList.toggle('on',on);
  b.append(svg(path));
  b.onclick=e=>{e.stopPropagation();fn()};
  return b;
}
function heading3(text) {
  const h=document.createElement('h4');
  h.textContent=text;
  return h;
}
const onPhone=()=>!!window.yadPhone?.on;
const make=(tag,cls)=>{const e=document.createElement(tag);if (cls) e.className=cls;return e};
const label=n=>n.file ? window.yadFiles.label(n) : heading(n);
const toggle=n=>{n.pinned=!n.pinned;api.save();draw()};
const drop=n=>{api.remove(n.id);draw()};
const dirOf=text=>window.yadBlocks.dirOf('auto',text,document.documentElement.dir);

// Pictures are read when they come into view and kept small: a grid of full photos would not fit a phone's memory.
const thumbs=new Map();
function thumb(id) {
  if (!thumbs.has(id)) thumbs.set(id,(async()=>{
    const [kind,data]=await window.__TAURI__.core.invoke('media',{id});
    if (!kind.startsWith('image')) return '';
    const whole=new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:kind});
    const url=URL.createObjectURL(whole), img=new Image();
    img.src=url;
    try {
      await img.decode();
      const by=Math.min(1,560/img.naturalWidth), c=document.createElement('canvas');
      c.width=Math.max(1,Math.round(img.naturalWidth*by));c.height=Math.max(1,Math.round(img.naturalHeight*by));
      c.getContext('2d').drawImage(img,0,0,c.width,c.height);
      return URL.createObjectURL(await new Promise(ok=>c.toBlob(ok,'image/webp',.8)));
    } finally { URL.revokeObjectURL(url); }
  })().catch(()=>''));
  return thumbs.get(id);
}
const seen=new IntersectionObserver(list=>{
  for (const {isIntersecting,target} of list) {
    if (!isIntersecting) continue;
    seen.unobserve(target);
    thumb(target.media).then(url=>{
      if (!url) { target.append(svg(CLIP));return; }
      const img=new Image();
      img.alt='';img.src=url;target.append(img);
    });
  }
},{rootMargin:'200px'});

// A small copy of the note on its own sheet, in the note's own font and direction.
function sheet(n,q,max) {
  const s=make('div','lsheet'), {title,lead,items}=preview(n,q,max);
  const line=(e,text)=>{e.dir=dirOf(text);marked(e,text,q);s.append(e)};
  if (n.file) line(make('b'),label(n));
  const name=()=>{if (title) line(make(n.file ? 'p' : 'b'),title)};
  if (!lead) name();
  items.forEach((x,i)=>{
    if (x.media!==undefined) { const pic=make('div','lpic');pic.media=x.media;seen.observe(pic);s.append(pic); }
    else if (x.table) {
      const t=make('div','ltable');
      t.dir=dirOf(leafText(x));
      for (const cells of x.table.slice(0,5)) {
        const row=make('div');
        for (const cell of cells.slice(0,3)) { const c=make('span');marked(c,cell,q);row.append(c); }
        t.append(row);
      }
      s.append(t);
    } else if (x.json!==undefined) {
      const pre=make('pre');
      let text=x.json;
      try { if (text.length<4000) text=JSON.stringify(JSON.parse(text),null,2); } catch {}
      pre.dir='ltr';marked(pre,text.split('\n').slice(0,max).join('\n'),q);s.append(pre);
    } else {
      const p=make('p');
      if (x.kind) p.dataset.kind=x.kind;
      if (x.kind==='number') p.dataset.n=yadNumber(x.count);
      line(p,x.text);
    }
    if (i===lead-1) name();
  });
  return s;
}

// Pin and delete for one card, from its button or a long press.
// The bell and its time, on a note that has a reminder.
function bell(n) {
  if (!window.yadRemind?.live(n)) return '';
  const b=make('span','lbell'), t=make('bdi');
  t.textContent=window.yadRemind.written(n.remind);
  b.append(svg(BELL),t);
  return b;
}
function openMenu(n,x,y,card) {
  window.maksUI?.closeMenus();
  menu.replaceChildren();
  for (const [text,path,fn] of [[n.pinned?tr('lib.unpin'):tr('lib.pin'),PIN,toggle],[tr('remind.title'),BELL,window.yadRemind.open],[tr('lib.delete'),BIN,drop]]) {
    const b=make('button'), t=make('span');
    b.type='button';b.setAttribute('role','menuitem');
    t.textContent=text;b.append(svg(path),t);
    b.onclick=()=>{window.maksUI?.closeMenus();fn(n)};
    menu.append(b);
  }
  box.querySelector('.lrow.held')?.classList.remove('held');
  card.classList.add('held');
  menu.style.left=Math.max(8,Math.min(innerWidth-menu.offsetWidth-8,x-menu.offsetWidth/2))+'px';
  menu.style.top=Math.max(8,Math.min(dialog.clientHeight-menu.offsetHeight-8,y))+'px';
  menu.classList.add('open');
}
function cardFor(n,q,index,open) {
  const r=make('div','lrow lcard'+(index===sel?' sel':'')), foot=make('div','lcf'), time=make('time');
  r.setAttribute('role','option');
  r.setAttribute('aria-selected',String(index===sel));
  r.setAttribute('aria-label',label(n));
  time.textContent=rel(n.updated);
  foot.append(bell(n) || time);
  if (open) foot.append(iconButton(tr('tab.close'),CLOSE,async()=>{await api.closeTab(n.id);draw()}));
  else {
    const more=iconButton(tr('lib.more'),DOTS,()=>{const at=more.getBoundingClientRect();openMenu(n,at.left+at.width/2,at.bottom,r)});
    more.setAttribute('aria-haspopup','menu');
    foot.append(more);
  }
  r.append(sheet(n,q,9),foot);
  let timer=0,from=null;
  const stop=()=>clearTimeout(timer);
  r.onpointerdown=e=>{
    stop();
    if (open || e.target.closest('button')) return;
    from=[e.clientX,e.clientY];
    timer=setTimeout(()=>{held=true;openMenu(n,from[0],from[1]+12,r)},450);
  };
  r.onpointermove=e=>{if (from && Math.hypot(e.clientX-from[0],e.clientY-from[1])>10) stop()};
  r.onpointerup=r.onpointercancel=r.onpointerleave=stop;
  r.oncontextmenu=e=>e.preventDefault();
  r.onclick=()=>choose(n);
  return r;
}
// Cards keep their own height, so each one is told how many of the grid's thin rows it covers.
function lay() {
  const cards=[...box.querySelectorAll('.lcard')];
  if (!cards.length || !dialog.open) return;
  const sheets=cards.map(c=>c.firstChild), long=sheets.map(s=>s.scrollHeight>s.clientHeight+2);
  sheets.forEach((s,i)=>s.classList.toggle('long',long[i]));
  const heights=cards.map(c=>c.offsetHeight);
  cards.forEach((c,i)=>{c.style.gridRowEnd='span '+Math.ceil((heights[i]+10)/2)});
}
function rowFor(n,q,index,open=false) {
  if (onPhone()) return cardFor(n,q,index,open);
  const r=document.createElement('div');
  r.className='lrow'+(index===sel?' sel':'');
  r.setAttribute('role','option');
  r.setAttribute('aria-selected',String(index===sel));
  if (n.pinned) { const p=svg(PIN);p.classList.add('pin');r.append(p); }
  const main=document.createElement('div'),title=document.createElement('b'),sub=document.createElement('small');
  main.className='main';
  marked(title,heading(n),q);
  marked(sub,excerpt(n,q),q);
  main.append(title,sub);
  const time=document.createElement('time');
  time.textContent=rel(n.updated);
  const acts=document.createElement('span');
  acts.className='acts';
  acts.append(
    iconButton(n.pinned?tr('lib.unpin'):tr('lib.pin'),PIN,()=>toggle(n),!!n.pinned),
    iconButton(tr('remind.title'),BELL,()=>window.yadRemind.open(n),!!n.remind),
    iconButton(tr('lib.delete'),BIN,()=>drop(n))
  );
  r.append(main,bell(n),time,acts);
  r.onmouseenter=()=>select(index);
  r.onclick=()=>choose(n);
  return r;
}
function trashRow(n) {
  const r=document.createElement('div'),main=document.createElement('div'),title=document.createElement('b'),sub=document.createElement('small');
  r.className='lrow';
  main.className='main';
  title.textContent=heading(n);
  sub.textContent=tr('lib.deletedWhen',{when:rel(n.deletedAt)});
  main.append(title,sub);
  const back=document.createElement('button');
  back.type='button';
  back.className='text';
  back.textContent=tr('lib.restore');
  back.onclick=()=>{close();api.restore(n.id)};
  const gone=iconButton(tr('lib.purge'),BIN,()=>{
    if (confirm(tr('lib.purgeAsk'))) { api.purge(n.id); draw(); }
  });
  r.append(main,back,gone);
  r.onmouseenter=()=>show(n);
  return r;
}
// On a wide screen the chosen note lies on the desk beside the list.
function show(n,q='') {
  if (onPhone() || view.note===n && view.q===q) return;
  view.note=n;view.q=q;
  view.replaceChildren();
  if (!n) return;
  const s=sheet(n,q,24);
  if (!s.firstChild) { const e=make('p');e.textContent=tr('untitled');s.append(e); }
  view.append(s);
  s.classList.toggle('long',s.scrollHeight>s.clientHeight+2);
}
function select(i) {
  if (i===sel && view.note) return;
  sel=i;
  show(state().notes[ids[i]],input.value.trim());
  [...box.querySelectorAll('.lrow[role=option]')].forEach((x,j)=>{
    x.classList.toggle('sel',j===i);
    x.setAttribute('aria-selected',String(j===i));
  });
}
function heads(count) {
  el('ltitle').firstElementChild.textContent=trash ? tr('lib.deleted') : tr('lib.title');
  el('lcount').textContent=count ? yadNumber(count) : '';
  el('lback').hidden=!trash;
  el('lset').hidden=trash;
}
function draw(top=box.scrollTop) {
  box.replaceChildren();
  view.note=undefined;
  // The copies are written in the font of the notes.
  dialog.style.setProperty('--hand',state().cdn ? 'MaksCustom, Tahoma' : fontStack(state().font));
  dialog.classList.toggle('bin',trash);
  const q=input.value.trim();
  const gone=deleted(all());
  trashBtn.textContent=trash ? tr('lib.back') : gone.length ? tr('lib.trash',{n:yadNumber(gone.length)}) : '';
  trashBtn.hidden=!trash && !gone.length;
  el('lbin').hidden=trash || !gone.length;
  el('lbin').lastChild.textContent=yadNumber(gone.length);
  el('lclose').hidden=!input.value;
  input.hidden=trash;
  if (trash) {
    heads(gone.length);
    box.removeAttribute('role');
    box.append(heading3(onPhone() ? tr('lib.kept',{days:yadNumber(KEEP_DAYS)}) : tr('lib.trashHead',{days:yadNumber(KEEP_DAYS)})));
    if (!gone.length) { const e=document.createElement('p');e.className='empty';e.textContent=tr('lib.emptyTrash');box.append(e); }
    for (const n of gone) box.append(trashRow(n));
    show(gone[0]);
    return;
  }
  box.setAttribute('role','listbox');
  // Open documents are not notes, so a phone lists them here to get back to them. Empty notes are left out.
  const tabs=onPhone() && !q ? state().tabs.map(id=>state().notes[id]).filter(n=>n?.file) : [];
  const rows=search(all(),q).filter(n=>!onPhone() || n.pinned || written(n));
  const pinned=rows.filter(n=>n.pinned), rest=rows.filter(n=>!n.pinned);
  heads(rows.length);
  ids=[...tabs,...pinned,...rest].map(n=>n.id);
  sel=Math.min(sel,Math.max(0,ids.length-1));
  if (!ids.length) {
    const e=document.createElement('p');
    e.className='empty';
    e.textContent=q ? tr('lib.noMatch',{q}) : tr('lib.none');
    box.append(e);
    show(null);
    return;
  }
  let index=0;
  const section=(title,list,open)=>{
    if (!list.length) return;
    const part=make('div','lpart'), head=heading3(title);
    part.setAttribute('role','group');
    part.setAttribute('aria-label',title);
    if (list===pinned) head.prepend(svg(PIN));
    // Alone on a phone, "All" says nothing the title does not.
    if (!onPhone() || q || tabs.length || pinned.length) box.append(head);
    for (const n of list) part.append(rowFor(n,q,index++,open));
    box.append(part);
  };
  section(tr('lib.openNow'),tabs,true);
  section(tr('lib.pinned'),pinned);
  section(q?tr('lib.results'):tr('lib.all'),rest);
  show(state().notes[ids[sel]],q);
  if (onPhone()) { lay();box.scrollTop=top; }
  else box.querySelector('.lrow.sel')?.scrollIntoView({block:'nearest'});
}
function close() { dialog.open && dialog.close(); }
function choose(n) {
  left={top:box.scrollTop,ids:ids.join()};
  close();
  api.openNote(n.id);
}
function create() {
  const text=input.value.trim();
  close();
  api.create(text);
}
function open() {
  trash=false;sel=0;input.value='';
  if (!dialog.open) dialog.showModal();
  draw(0);
  // On a phone the keyboard would cover half the list, so it waits for a tap on the search box.
  if (!onPhone()) { input.focus();return; }
  document.activeElement?.blur();
  // Back from a note that was only read, the list is where it was left.
  if (left?.ids===ids.join()) box.scrollTop=left.top;
}
function init(options) {
  api=options;
  dialog=document.getElementById('list');
  input=document.getElementById('lq');
  box=document.getElementById('lres');
  trashBtn=document.getElementById('ltrash');
  view=el('lview');
  menu=el('lmenu');
  el('lback').append(svg(BACK));
  el('lbin').append(svg(BIN),document.createElement('bdi'));
  input.oninput=()=>{sel=0;draw(0)};
  dialog.addEventListener('pointerdown',()=>{held=false},true);
  // Letting go after a long press is not a tap, and a tap outside a card's menu only closes the menu.
  dialog.addEventListener('click',e=>{
    if (held) { held=false;e.stopPropagation();e.preventDefault();return; }
    if (!menu.classList.contains('open') || menu.contains(e.target)) return;
    e.stopPropagation();e.preventDefault();
    window.maksUI?.closeMenus();
  },true);
  let width=0;
  new ResizeObserver(()=>{if (box.clientWidth!==width) { width=box.clientWidth;lay(); }}).observe(box);
  document.fonts?.addEventListener('loadingdone',lay);
  input.onkeydown=e=>{
    if (e.isComposing) return;
    const n=ids.length;
    if (e.key==='ArrowDown' && n) { e.preventDefault();select((sel+1)%n);box.querySelector('.lrow.sel')?.scrollIntoView({block:'nearest'}); }
    else if (e.key==='ArrowUp' && n) { e.preventDefault();select((sel-1+n)%n);box.querySelector('.lrow.sel')?.scrollIntoView({block:'nearest'}); }
    else if (e.key==='Enter') {
      e.preventDefault();
      if (n) choose(state().notes[ids[sel]]);
      else if (input.value.trim()) create();
    }
  };
  const fresh=document.getElementById('lnew');
  if (fresh) fresh.onclick=()=>{input.value='';create()};
  el('lset').onclick=()=>el('settings').click();
  el('lback').onclick=back;
  el('lclose').onclick=()=>{input.value='';sel=0;draw(0);input.focus()};
  el('lbin').onclick=trashBtn.onclick=()=>{trash=!trash;draw(0);if (!trash && !onPhone()) input.focus();};
}
// The back button steps out of the deleted notes and out of a search before anything else.
function back() {
  if (!trash && !input.value) return false;
  trash=false;input.value='';sel=0;
  draw(0);
  return true;
}
window.yadLibrary={init,open,expired,written,back,relocalize:()=>{if (dialog?.open) draw();}};
})();
