(() => {
'use strict';
// Store disjoint UTF-16 intervals parallel to the plain-text and media blocks.
// Offsets use the same units as textarea.selectionStart and selectionEnd.
function append(out, a, b, bits) {
  if (!bits || b <= a) return;
  const last = out.at(-1);
  if (last && last[1] === a && last[2] === bits) last[1] = b;
  else out.push([a,b,bits]);
}
function covered(runs, a, b, bit) {
  for (const [start,end,mask] of runs) {
    if (end <= a) continue;
    if (start > a || !(mask & bit)) return false;
    a = end;
    if (a >= b) return true;
  }
  return false;
}
function toggle(runs, a, b, bit) {
  const remove = covered(runs,a,b,bit);
  const out = [];
  let cursor = a;
  for (const [start,end,mask] of runs) {
    if (end <= a) { append(out,start,end,mask); continue; }
    if (start >= b) {
      append(out,cursor,b,bit);
      cursor = b;
      append(out,start,end,mask);
      continue;
    }
    append(out,start,Math.min(a,end),mask);
    append(out,cursor,Math.min(start,b),bit);
    cursor = Math.min(b,end);
    append(out,Math.max(start,a),cursor,!bit ? 0 : remove ? mask & ~bit : mask | bit);
    append(out,Math.max(b,start),end,mask);
  }
  append(out,cursor,b,bit);
  return out;
}
function replace(runs, a, b, count) {
  const out = [];
  const delta = count - (b-a);
  for (const [start,end,mask] of runs) {
    append(out,start,Math.min(end,a),mask);
    if (start <= a && end >= b && (a !== b || (start < a && a < end)))
      append(out,a,a+count,mask);
    append(out,Math.max(start,b)+delta,end+delta,mask);
  }
  return out;
}
function split(note,i,pos) {
  if (!note.marks) return;
  const left=[], right=[];
  for (const [a,b,mask] of note.marks[i] || []) {
    append(left,a,Math.min(b,pos),mask);
    append(right,Math.max(0,a-pos),b-pos,mask);
  }
  note.marks.splice(i,1,left,null,right);
}
// Split the runs of block i at pos into two blocks (the text itself is split by the caller).
function cut(note,i,pos) {
  if (!note.marks) return;
  const left=[], right=[];
  for (const [a,b,mask] of note.marks[i] || []) {
    append(left,a,Math.min(b,pos),mask);
    append(right,Math.max(0,a-pos),b-pos,mask);
  }
  note.marks.splice(i,1,left.length ? left : null,right.length ? right : null);
}
// Join block i+1 onto block i (both plain text) and return the join offset.
function merge(note,i) {
  const at=note.blocks[i].length;
  note.blocks.splice(i,2,note.blocks[i]+note.blocks[i+1]);
  note.kinds?.splice(i,2,note.kinds[i] ?? null);
  if (note.marks) {
    const out=[];
    for (const [a,b,mask] of note.marks[i] || []) append(out,a,b,mask);
    for (const [a,b,mask] of note.marks[i+1] || []) append(out,a+at,b+at,mask);
    note.marks.splice(i,2,out.length ? out : null);
  }
  return at;
}
if (typeof document === 'undefined') {
  module.exports = {toggle,replace,covered,split,merge,cut};
  return;
}

const entries=new WeakMap();
const bar=document.createElement('div');
bar.id='selection-tools';
bar.hidden=true;
bar.setAttribute('role','toolbar');
bar.dataset.i18nLabel='sel.label';
bar.setAttribute('aria-label',tr('sel.label'));
document.body.append(bar);
const actions=[
  [1,'sel.bold','M6 4h7a4 4 0 0 1 0 8H6zm0 8h8a4 4 0 0 1 0 8H6z'],
  [2,'sel.underline','M6 3v8a6 6 0 0 0 12 0V3M4 21h16'],
  [4,'sel.strike','M17 7c-1-5-11-5-11 0 0 2 2 3 5 4m4 2c6 3 1 8-3 8-3 0-5-1-6-3M3 12h18'],
  [8,'sel.highlight','M9 12l8-9 5 5-9 9zM9 12l-4 5 3 2 5-2M3 21h15'],
  [16,'sel.accent','M5 17L12 3l7 14M8 12h8M4 21h16'],
  [0,'sel.clear','M4 16l10-12a2 2 0 0 1 3 0l4 4a2 2 0 0 1 0 3l-9 10H8zM9 10l7 7M11 21h10']
];
let current=null, frame=0, dragging=false, dismissed=false;
function hide() {
  bar.hidden=true;
  current=null;
  cancelAnimationFrame(frame);
  frame=0;
}
function paint(t) {
  const {layer,n,i}=entries.get(t);
  const runs=n.marks?.[i] || [];
  layer.replaceChildren();
  t.parentElement.classList.toggle('has-ink',runs.length>0);
  if (!runs.length) return;
  let offset=0;
  for (const [a,b,bits] of runs) {
    const span=document.createElement('span');
    span.className=['strong','under','strike','highlight','accent']
      .filter((_,j)=>bits & (1<<j)).map(s=>'ink-'+s).join(' ');
    span.textContent=t.value.slice(a,b);
    layer.append(t.value.slice(offset,a),span);
    offset=b;
  }
  layer.append(t.value.slice(offset));
}
function attach(t,n,i,save) {
  const block=document.createElement('div'),layer=document.createElement('div');
  block.className='writing-block';
  layer.className='ink-layer';
  layer.dir=t.dir;
  layer.setAttribute('aria-hidden','true');
  t.replaceWith(block);
  block.append(t,layer);
  const entry={n,i,save,layer};
  entries.set(t,entry);
  t.addEventListener('beforeinput',()=>{entry.before=[t.selectionStart,t.selectionEnd]});
  t.addEventListener('blur',()=>{if (!bar.contains(document.activeElement)) hide()});
  t.addEventListener('select',schedule);
  paint(t);
}
function edit(t) {
  hide();
  const entry=entries.get(t);
  const {n,i,before}=entry;
  entry.before=null;
  if (!n.marks?.[i]?.length) return;
  const prev=n.blocks[i], next=t.value;
  if (prev===next) return;
  let a=0,b=prev.length,end=next.length;
  const limit=before ? Math.min(before[0],t.selectionStart) : next.length;
  while (a<limit && a<b && prev[a]===next[a]) a++;
  while (end>a && b>a && prev[b-1]===next[end-1]) { b--;end--; }
  n.marks[i]=replace(n.marks[i],a,b,end-a);
  paint(t);
}
function selectionRect(t,a,b) {
  // A file's field has no formatting layer to measure.
  if(!entries.has(t))return null;
  const {layer,n,i}=entries.get(t);
  if (!n.marks?.[i]?.length && layer.textContent!==t.value) layer.textContent=t.value;
  const walker=document.createTreeWalker(layer,NodeFilter.SHOW_TEXT);
  const range=document.createRange();
  let pos=0;
  for(let node=walker.nextNode();node;node=walker.nextNode()){
    const end=pos+node.length;
    if (a>=pos && a<end) range.setStart(node,a-pos);
    if (b<=end) { range.setEnd(node,b-pos);break; }
    pos=end;
  }
  const pane=t.closest('section').getBoundingClientRect();
  const rects=Array.from(range.getClientRects()).filter(r=>r.bottom>pane.top && r.top<pane.bottom && r.width);
  if (!rects.length) return;
  const first=rects[0];
  const line=rects.filter(r=>Math.abs(r.top-first.top)<2);
  return {top:first.top,bottom:first.bottom,x:(Math.min(...line.map(r=>r.left))+Math.max(...line.map(r=>r.right)))/2};
}
function show() {
  frame=0;
  const t=bar.contains(document.activeElement)?current:document.activeElement;
  if (dragging || dismissed || !entries.has(t) || !t.isConnected || t.selectionStart===t.selectionEnd) return hide();
  const a=t.selectionStart,b=t.selectionEnd;
  const rect=selectionRect(t,a,b);
  if (!rect) return hide();
  const {n,i}=entries.get(t);
  current=t;
  for(const btn of bar.children){
    const bit=Number(btn.dataset.bit);
    if(bit) btn.setAttribute('aria-pressed',String(covered(n.marks?.[i]||[],a,b,bit)));
  }
  bar.hidden=false;
  const w=bar.offsetWidth,h=bar.offsetHeight;
  bar.style.left=Math.max(8,Math.min(innerWidth-w-8,rect.x-w/2))+'px';
  bar.style.top=(rect.top>h+65?rect.top-h-10:Math.min(innerHeight-h-8,rect.bottom+10))+'px';
}
function schedule(){if(!frame) frame=requestAnimationFrame(show)}
function apply(bit) {
  const t=current;
  if (!t?.isConnected || t.selectionStart===t.selectionEnd) return hide();
  const {n,i,save}=entries.get(t);
  const a=t.selectionStart,b=t.selectionEnd,dir=t.selectionDirection;
  n.marks ??= n.blocks.map(()=>null);
  n.marks[i]=toggle(n.marks[i]||[],a,b,bit);
  n.updated=Date.now();
  paint(t);
  t.focus({preventScroll:true});
  t.setSelectionRange(a,b,dir);
  save();
  show();
}
// "Aa" opens the block style menu for the block that holds the selection.
const aa=document.createElement('button');
aa.type='button';
aa.className='aa';
aa.dataset.i18nTitle='blk.menu';
aa.title=tr('blk.menu');
aa.setAttribute('aria-label',tr('blk.menu'));
aa.setAttribute('aria-haspopup','menu');
aa.innerHTML='<b>Aa</b>';
aa.onclick=e=>{e.stopPropagation();window.yadBlocksOpen?.(aa)};
bar.append(aa);
for (const [bit,key,path] of actions) {
  const btn=document.createElement('button');
  btn.type='button';
  btn.dataset.i18nTitle=key;
  btn.title=tr(key);
  btn.setAttribute('aria-label',tr(key));
  btn.dataset.bit=String(bit);
  btn.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>';
  btn.onclick=()=>apply(bit);
  bar.append(btn);
}
bar.addEventListener('mousedown',e=>e.preventDefault());
document.addEventListener('pointerdown',e=>{
  if(bar.contains(e.target))return;
  dragging=entries.has(e.target);
  dismissed=false;
  hide();
},true);
function release(){dragging=false;schedule()}
document.addEventListener('pointerup',release,true);
document.addEventListener('pointercancel',release,true);
document.addEventListener('selectionchange',()=>{dismissed=false;schedule()});
document.addEventListener('scroll',schedule,true);
window.addEventListener('resize',schedule);
window.addEventListener('blur',()=>{dragging=false;hide()});
// code -> [mark bit, needs Shift]. Bit 0 clears formatting.
const HOTKEYS={KeyB:[1,false],KeyU:[2,false],KeyX:[4,true],KeyH:[8,true],KeyE:[16,true],Space:[0,false]};
document.addEventListener('keydown',e=>{
  if (!current || bar.hidden) return;
  if (e.key==='Escape') {
    current.focus({preventScroll:true});
    dismissed=true;
    hide();
  } else if ((e.ctrlKey || e.metaKey) && !e.altKey && HOTKEYS[e.code]?.[1]===e.shiftKey) {
    e.preventDefault();
    apply(HOTKEYS[e.code][0]);
  }
});
// What the AI actions work on: the block, offsets and text of the current selection.
function context(){
  const t=current;
  if(!t?.isConnected||bar.hidden||t.selectionStart===t.selectionEnd||!entries.has(t)) return null;
  const {n,i}=entries.get(t),a=t.selectionStart,b=t.selectionEnd;
  return {t,n,i,a,b,text:t.value.slice(a,b)};
}
// Formatting asked for from outside the bar, such as the right-click menu.
function mark(t,bit){current=t;apply(bit)}
window.maksSelection={mark,attach,edit,hide,split,merge,cut,replace,context,rect:selectionRect};
})();
