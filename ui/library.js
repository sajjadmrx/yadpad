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
  module.exports={norm,heading,body,pieces,excerpt,search,deleted,expired,rel,KEEP_DAYS};
  return;
}

let api,dialog,input,box,trashBtn,trash=false,sel=0,ids=[];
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
function rowFor(n,q,index) {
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
    iconButton(n.pinned?tr('lib.unpin'):tr('lib.pin'),PIN,()=>{n.pinned=!n.pinned;api.save();draw()},!!n.pinned),
    iconButton(tr('lib.delete'),BIN,()=>{api.remove(n.id);draw()})
  );
  r.append(main,time,acts);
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
  return r;
}
function select(i) {
  sel=i;
  [...box.querySelectorAll('.lrow[role=option]')].forEach((x,j)=>{
    x.classList.toggle('sel',j===i);
    x.setAttribute('aria-selected',String(j===i));
  });
}
function draw() {
  box.replaceChildren();
  const q=input.value.trim();
  const gone=deleted(all());
  trashBtn.textContent=trash ? tr('lib.back') : gone.length ? tr('lib.trash',{n:yadNumber(gone.length)}) : '';
  trashBtn.hidden=!trash && !gone.length;
  input.hidden=trash;
  if (trash) {
    box.removeAttribute('role');
    box.append(heading3(tr('lib.trashHead',{days:yadNumber(KEEP_DAYS)})));
    if (!gone.length) { const e=document.createElement('p');e.className='empty';e.textContent=tr('lib.emptyTrash');box.append(e); }
    for (const n of gone) box.append(trashRow(n));
    return;
  }
  box.setAttribute('role','listbox');
  const rows=search(all(),q);
  ids=rows.map(n=>n.id);
  sel=Math.min(sel,Math.max(0,ids.length-1));
  if (!rows.length) {
    const e=document.createElement('p');
    e.className='empty';
    e.textContent=q ? tr('lib.noMatch',{q}) : tr('lib.none');
    box.append(e);
    return;
  }
  let index=0;
  const section=(title,list)=>{
    if (!list.length) return;
    box.append(heading3(title));
    for (const n of list) box.append(rowFor(n,q,index++));
  };
  section(tr('lib.pinned'),rows.filter(n=>n.pinned));
  section(q?tr('lib.results'):tr('lib.all'),rows.filter(n=>!n.pinned));
  box.querySelector('.lrow.sel')?.scrollIntoView({block:'nearest'});
}
function close() { dialog.open && dialog.close(); }
function choose(n) {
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
  draw();
  if (!dialog.open) dialog.showModal();
  input.focus();
}
function init(options) {
  api=options;
  dialog=document.getElementById('list');
  input=document.getElementById('lq');
  box=document.getElementById('lres');
  trashBtn=document.getElementById('ltrash');
  input.oninput=()=>{sel=0;draw()};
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
  trashBtn.onclick=()=>{trash=!trash;draw();if (!trash) input.focus();};
}
window.yadLibrary={init,open,expired,relocalize:()=>{if (dialog?.open) draw();}};
})();
