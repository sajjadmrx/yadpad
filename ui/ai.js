(function(root){
// ---------- pure helpers (also used by the tests) ----------
const CHAT_SYSTEM='You are the writing assistant inside a notes app. Answer briefly and directly. Reply in the language the user writes in. When your reply contains text the user could put into their note (a rewrite, a draft, a list), wrap exactly that text in <insert></insert> tags and keep questions, explanations and small talk outside the tags. If nothing in the reply belongs in the note, use no tags.';
const EDIT_SYSTEM='You edit text inside a notes app. Follow the instruction and reply with only the resulting text: no preface, no explanation, no quotes, no markdown.';
const ACTIONS=[
  {id:'rewrite',key:'act.rewrite',icon:'M4 16l10-12a2 2 0 0 1 3 0l4 4a2 2 0 0 1 0 3l-9 10H8z',ask:()=>'Rewrite the text so it reads better. Keep the meaning and the language.'},
  {id:'shorter',key:'act.shorter',icon:'M5 8h14M5 12h8M5 16h10',ask:()=>'Make the text clearly shorter. Keep the meaning and the language.'},
  {id:'longer',key:'act.longer',icon:'M5 6h14M5 10h14M5 14h14M5 18h9',ask:()=>'Expand the text with a little more detail. Keep the tone and the language.'},
  {id:'fix',key:'act.fix',icon:'M5 13l4 4L19 7',ask:()=>'Fix spelling, grammar and punctuation. Change nothing else.'},
  {id:'translate',key:'act.translate',icon:'M3 5h10M8 3v2m-3 8q4-2 5-8M6 11q3 3 6 3M14 21l4-10 4 10m-6.5-3h5',ask:lang=>'Translate the text. If it is already in '+lang+', translate it to English; otherwise translate it to '+lang+'.'},
  {id:'continue',key:'act.continue',icon:'M5 12h14m-5-5 5 5-5 5',append:true,ask:()=>'Continue writing from where the text ends. Return only the new continuation, in the same language and tone.'}
];

function parse(text){
  const out=[];let code=null;
  for(const raw of String(text??'').replace(/\r/g,'').split('\n')){
    if(/^\s*```/.test(raw)){if(code){out.push({type:'code',text:code.join('\n')});code=null}else code=[];continue}
    if(code){code.push(raw);continue}
    const line=raw.trimEnd();if(!line.trim())continue;
    let m;
    if((m=line.match(/^\s*#\s+(.*)/)))out.push({type:'h1',text:m[1]});
    else if((m=line.match(/^\s*#{2,6}\s+(.*)/)))out.push({type:'h2',text:m[1]});
    else if((m=line.match(/^\s*[-*•]\s+(.*)/)))out.push({type:'bullet',text:m[1]});
    else if((m=line.match(/^\s*\d+[.)]\s+(.*)/)))out.push({type:'number',text:m[1]});
    else if((m=line.match(/^\s*>\s?(.*)/)))out.push({type:'quote',text:m[1]});
    else out.push({type:'p',text:line.trim()});
  }
  if(code)out.push({type:'code',text:code.join('\n')});
  return out;
}
// **bold** and `code` only; everything else stays as typed.
function inline(s){
  const parts=[],re=/\*\*(.+?)\*\*|`([^`]+)`/g;let last=0,m;
  while((m=re.exec(s))){
    if(m.index>last)parts.push({t:'text',s:s.slice(last,m.index)});
    parts.push(m[1]!==undefined?{t:'b',s:m[1]}:{t:'code',s:m[2]});
    last=re.lastIndex;
  }
  if(last<s.length)parts.push({t:'text',s:s.slice(last)});
  return parts;
}
// A reply as note blocks: one block per paragraph or list item, bold turned into marks.
function toBlocks(text){
  const blocks=[],kinds=[],marks=[];
  for(const b of parse(text)){
    let out='',runs=[];
    if(b.type==='code')out=b.text;
    else for(const p of inline(b.text)){
      if(p.t==='b')runs.push([out.length,out.length+p.s.length,1]);
      out+=p.s;
    }
    blocks.push(out);
    kinds.push(['h1','h2','bullet','number','quote'].includes(b.type)?b.type:null);
    marks.push(runs.length?runs:null);
  }
  return {blocks,kinds,marks};
}
function plain(text){
  const {blocks,kinds}=toBlocks(text);let n=0;
  return blocks.map((t,i)=>{
    n=kinds[i]==='number'?n+1:0;
    return kinds[i]==='bullet'?'- '+t:kinds[i]==='number'?n+'. '+t:t;
  }).join('\n');
}
const words=s=>(String(s||'').trim().match(/\S+/g)||[]).length;
function noteText(n){
  return (n?.blocks||[]).map(b=>typeof b==='string'?b:b?.table?b.table.map(r=>r.join(' | ')).join('\n'):b?.json??'')
    .join('\n').replace(/[\uE000-\uE3FF]/g,'').replace(/\n{3,}/g,'\n\n').trim();
}
const REMEMBER='If the user states a lasting preference, or a lasting fact about themselves or how they write, add one last line to your reply in the form [[remember: short statement]]. Use it rarely and only for things worth keeping.';
// Rules and memory are lists of {text,on}; only the ones switched on are sent.
const enabled=list=>(list||[]).filter(x=>x&&x.on!==false&&String(x.text||'').trim()).slice(0,40).map(x=>String(x.text).trim());
function personal(rules,memory){
  const r=enabled(rules),m=enabled(memory);
  let s='';
  if(r.length)s+='\n\nRules from the user (always follow them):\n'+r.map(x=>'- '+x).join('\n');
  if(m.length)s+='\n\nWhat you know about the user and how they write:\n'+m.map(x=>'- '+x).join('\n');
  return s;
}
function systemFor({rules,memory,mode,selection,note}){
  let s=CHAT_SYSTEM+personal(rules,memory)+'\n\n'+REMEMBER;
  if(mode==='selection'&&selection)s+='\n\nThe user selected this text in their note:\n<selection>\n'+selection+'\n</selection>';
  else if(mode==='note'&&note)s+='\n\nThe user\'s current note:\n<note>\n'+note.slice(0,60000)+'\n</note>';
  return s;
}
function editRequest(instruction,text,who){
  return {system:EDIT_SYSTEM+personal(who?.rules,who?.memory),turns:[{role:'user',content:instruction+'\n\n<text>\n'+text+'\n</text>'}]};
}
// Puts a reply after block `at`. An empty plain paragraph is replaced instead of left behind.
function insertAfter(n,at,text){
  // A file tab holds plain text only.
  if(n.file)return -1;
  const add=toBlocks(text);
  if(!add.blocks.length)return -1;
  n.marks??=n.blocks.map(()=>null);
  n.kinds??=n.blocks.map(()=>null);
  const clamp=Math.max(0,Math.min(at,n.blocks.length-1));
  const empty=n.blocks[clamp]===''&&!n.kinds[clamp];
  const pos=empty?clamp:clamp+1;
  n.blocks.splice(pos,empty?1:0,...add.blocks);
  n.kinds.splice(pos,empty?1:0,...add.kinds);
  n.marks.splice(pos,empty?1:0,...add.marks);
  n.cursor=[pos+add.blocks.length-1,add.blocks.at(-1).length];
  n.updated=Date.now();
  return pos;
}
// [[remember: …]] lines the model adds; an unfinished one is hidden while the reply streams.
function takeRemember(text){
  const items=[];
  let clean=String(text||'').replace(/\[\[remember:\s*([\s\S]*?)\]\]/gi,(_,t)=>{if(t.trim())items.push(t.trim().slice(0,300));return ''});
  const open=clean.lastIndexOf('[[');
  if(open>=0&&!clean.includes(']]',open))clean=clean.slice(0,open);
  return {text:clean.replace(/\s+$/,''),items};
}
// <insert>…</insert> marks what may go into the note. Returns the reply without the tags and the marked parts.
function takeInsert(text){
  const parts=[];
  let clean=String(text||'').replace(/<insert>([\s\S]*?)<\/insert>/gi,(_,t)=>{if(t.trim())parts.push(t.trim());return t});
  clean=clean.replace(/<\/?insert>/gi,'');
  const cut=clean.search(/<\/?i(n(s(e(r(t)?)?)?)?)?$/i);
  if(cut>=0)clean=clean.slice(0,cut);
  return {text:clean,parts};
}
// What the thread shows while and after a reply streams.
const shown=text=>takeInsert(takeRemember(text).text).text.replace(/\s+$/,'');
function sampleNotes(notes,now=Date.now()){
  return Object.values(notes||{}).filter(n=>!n.deletedAt&&!n.file).sort((a,b)=>(b.updated||0)-(a.updated||0))
    .map(noteText0).filter(t=>t.length>=80).slice(0,6).map(t=>t.slice(0,1200));
}
function noteText0(n){return noteText(n)}
function styleRequest(samples){
  return {system:'You study how a person writes. From the samples, describe their writing in at most 70 words of plain sentences: language(s), tone, sentence length, vocabulary, formatting habits. Write it as notes for an assistant who must imitate them. No preface, no lists, no quotes from the samples.',
    turns:[{role:'user',content:samples.map((t,i)=>'<sample '+(i+1)+'>\n'+t+'\n</sample>').join('\n')}]};
}
function addItem(list,text,extra){
  text=String(text||'').trim().slice(0,300);
  if(!text||list.some(x=>x.text.trim().toLowerCase()===text.toLowerCase()))return null;
  const item={id:Math.random().toString(36).slice(2,9),text,on:true,...extra};
  list.push(item);return item;
}
// The paragraph at the caret, or the one before it when the caret sits on an empty line.
function paragraphAt(text,caret){
  const found=[...String(text).matchAll(/[^\n]*\S[^\n]*(\n[^\n]*\S[^\n]*)*/g)];
  const hit=found.findLast(m=>m.index<=caret)??found[0];
  return hit?{a:hit.index,b:hit.index+hit[0].trimEnd().length}:null;
}
// What the free services list, with a sensible first choice.
function usableModels(service,ids){
  if(service==='OpenRouter')return ['openrouter/free',...ids.filter(id=>id.endsWith(':free'))];
  if(service==='Gemini'){
    const chat=ids.map(id=>id.replace(/^models\//,'')).filter(id=>/^(gemini|gemma)/.test(id)&&!/embedding|tts|image|audio|live/.test(id));
    const flash=chat.filter(id=>id.includes('flash')).sort().reverse();
    return [...flash,...chat.filter(id=>!id.includes('flash'))];
  }
  if(service==='Groq'){
    const chat=ids.filter(id=>!/whisper|tts|guard|orpheus/.test(id)),good=/llama-3\.3|gpt-oss|qwen/;
    return [...chat.filter(id=>good.test(id)),...chat.filter(id=>!good.test(id))];
  }
  return ids;
}
function errorKey(message){
  if(/rate.?limit|quota|too many requests|\b429\b|resource.?exhausted/i.test(message))return 'ai.err.limit';
  if(/location is not supported|not (available|supported) in your (country|region)|unsupported_country|access denied|forbidden/i.test(message))return 'ai.err.region';
  return null;
}
const api={paragraphAt,usableModels,errorKey,takeInsert,shown,takeRemember,sampleNotes,styleRequest,addItem,enabled,personal,REMEMBER,ACTIONS,CHAT_SYSTEM,EDIT_SYSTEM,parse,inline,toBlocks,plain,words,noteText,systemFor,editRequest,insertAfter};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return}

// ---------- browser part ----------
const $=id=>document.getElementById(id);
const FREE=['OpenRouter','Groq','Gemini'];
const SERVICES=['OpenAI','Anthropic',...FREE,'Ollama','Custom'];
const SUMMARY={id:'summary',key:'act.summary',append:true,ask:()=>'Summarize the text briefly, in its own language.'};
let host,state,invoke;
const keys={};
let sel='',ctxMode='selection',busy=null,lastError=null,seq=0,fetchSeq=0,live=null;
const tick=ms=>new Promise(r=>setTimeout(r,ms));
const svg=path=>{const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',path);s.append(p);return s};
const ICON={copy:'M9 9h10v10H9zM5 15V5h10',retry:'M20 9a8 8 0 0 0-14-3L3 9m0-5v5h5m-4 6a8 8 0 0 0 14 3l3-3m0 5v-5h-5',insert:'M21 5v8H4m6-6-6 6 6 6',stop:'M6 6h12v12H6z',sparkle:'M10 4Q9 12 2 13q7 1 8 9 1-8 8-9-7-1-8-9ZM19 2v6m-3-3h6',chev:'m6 9 6 6 6-6'};
function mk(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e}
function iconButton(path,label,cls,text){
  const b=mk('button',cls);b.type='button';b.append(svg(path));
  if(text)b.append(mk('span','',text));else{b.title=label;b.setAttribute('aria-label',label)}
  return b;
}
const noteNow=()=>host.note();
const plainError=e=>{const text=String(e?.message||e),key=errorKey(text);return key?tr(key):text};
const langName=()=>window.yadLocales?.[window.yadLang]?.name||'English';
const chatOf=n=>n.chat??=[];
const ready=()=>state.service==='Ollama'||keys[state.service]||(state.service==='Custom'&&!!state.base);

// ----- markdown in the thread -----
function inlineTo(parent,text){
  for(const p of inline(text)){
    if(p.t==='text')parent.append(p.s);
    else{const e=mk(p.t==='b'?'strong':'code','',p.s);parent.append(e)}
  }
}
function renderMd(hostEl,text){
  hostEl.replaceChildren();let list=null;
  for(const b of parse(text)){
    if(b.type==='bullet'||b.type==='number'){
      const tag=b.type==='bullet'?'ul':'ol';
      if(!list||list.localName!==tag){list=document.createElement(tag);list.dir='auto';hostEl.append(list)}
      const li=document.createElement('li');li.dir='auto';inlineTo(li,b.text);list.append(li);continue;
    }
    list=null;
    const node=document.createElement(b.type==='code'?'pre':b.type==='quote'?'blockquote':b.type==='p'?'p':'h4');
    node.dir='auto';
    if(b.type==='code')node.textContent=b.text;else inlineTo(node,b.text);
    hostEl.append(node);
  }
}

// ----- panel -----
function paintHead(){
  $('modelName').textContent=state.model||tr('ai.noModel');
  $('svcName').textContent=state.service==='Custom'?tr('svc.custom'):state.service;
  $('modelBtn').classList.toggle('off',!state.model);
}
function paintCtx(){
  for(const b of $('ctxseg').children)b.setAttribute('aria-pressed',String(b.dataset.ctx===ctxMode));
  const n=noteNow();
  const info=ctxMode==='selection'?(sel?tr('ai.ctx.words',{n:yadNumber(words(sel))}):tr('ai.ctx.empty')):ctxMode==='note'?tr('ai.ctx.words',{n:yadNumber(words(noteText(n)))}):'';
  $('ctxinfo').textContent=info;
}
function bubbleActions(msg,last){
  const bar=mk('div','acts');
  const copy=iconButton(ICON.copy,'','',tr('ai.copy'));
  copy.onclick=async()=>{try{await navigator.clipboard.writeText(msg.content);copy.lastChild.textContent=tr('ai.copied');setTimeout(()=>{copy.lastChild.textContent=tr('ai.copy')},1200)}catch{}};
  if(msg.insert){const ins=iconButton(ICON.insert,'','main',tr('ai.insert'));ins.onclick=()=>insertReply(msg.insert);bar.append(ins)}
  bar.append(copy);
  if(last){const r=iconButton(ICON.retry,'','',tr('ai.retry'));r.onclick=retry;bar.append(r)}
  return bar;
}
function rememberChip(msg,text){
  const chip=mk('div','remember');
  chip.append(mk('span','',tr('mem.remember',{text})));chip.lastChild.dir='auto';
  const yes=mk('button','main',tr('mem.save'));yes.type='button';
  const no=mk('button','',tr('mem.skip'));no.type='button';
  const done=()=>{msg.remember=(msg.remember||[]).filter(x=>x!==text);host.save();renderThread()};
  yes.onclick=()=>{addItem(state.memory,text,{kind:'fact'});paintMemory();done()};
  no.onclick=done;
  chip.append(yes,no);return chip;
}
function renderThread(){
  const box=$('thread');box.replaceChildren();live=null;
  const n=noteNow(),chat=n?chatOf(n):[];
  if(!chat.length&&!lastError){
    const empty=mk('div','empty');
    if(!state.model){
      empty.append(mk('p','',tr('ai.setup')));
      const go=mk('button','primary',tr('ai.setup.btn'));go.type='button';go.onclick=()=>host.settings();empty.append(go);
    }else empty.append(mk('p','',tr('ai.empty')));
    box.append(empty);return;
  }
  chat.forEach((m,i)=>{
    if(m.role==='user'){const b=mk('div','me',m.content);b.dir='auto';box.append(b);return}
    const wrap=mk('div','ai');const body=mk('div','md');body.dir='auto';
    renderMd(body,shown(m.content));wrap.append(body);
    const streaming=busy&&busy.reply===m;
    if(streaming){body.append(mk('span','caret'));live=body}
    else if(m.content){
      wrap.append(bubbleActions(m,i===chat.length-1));
      for(const t of m.remember||[])wrap.append(rememberChip(m,t));
    }
    box.append(wrap);
  });
  if(lastError&&lastError.note===n.id){
    const e=mk('div','err');e.append(mk('span','',lastError.message));
    const r=mk('button','',tr('ai.retry'));r.type='button';r.onclick=retry;e.append(r);box.append(e);
  }
  box.scrollTop=box.scrollHeight;
}
function paintSend(){
  const b=$('ask');b.classList.toggle('stop',!!busy);
  b.replaceChildren(svg(busy?ICON.stop:'M12 20V4M5 11l7-7 7 7'));
  const label=busy?tr('ai.stop'):tr('ai.send');b.title=label;b.setAttribute('aria-label',label);
}
function stream(system,turns,onText){
  const id=++seq,channel=new window.__TAURI__.core.Channel();
  channel.onmessage=onText;
  const done=invoke('chat',{id,service:state.service,base:state.base||'',model:state.model,system,turns,onEvent:channel});
  return {id,done,stop:()=>invoke('chat_stop',{id}).catch(()=>{})};
}
async function send(text,retrying){
  text=(text||'').trim();
  if(busy||!text&&!retrying)return;
  if(!state.model){host.settings();return}
  const n=noteNow(),chat=chatOf(n);
  lastError=null;
  if(!retrying)chat.push({role:'user',content:text});
  const reply={role:'assistant',content:''};chat.push(reply);
  const system=systemFor({rules:state.rules,memory:state.memory,mode:ctxMode,selection:sel,note:ctxMode==='note'?noteText(n):''});
  const turns=chat.slice(0,-1).map(({role,content})=>({role,content}));
  let frame=0;
  const paintLive=()=>{frame=0;if(noteNow()===n&&live){renderMd(live,shown(reply.content));live.append(mk('span','caret'));const box=$('thread');if(box.scrollHeight-box.scrollTop-box.clientHeight<140)box.scrollTop=box.scrollHeight}};
  const run=stream(system,turns,t=>{reply.content+=t;if(!frame)frame=requestAnimationFrame(paintLive)});
  busy={reply,stop:run.stop,note:n};paintSend();renderThread();host.save();
  let failure='';
  try{await run.done;await tick(60)}catch(e){failure=plainError(e)}
  cancelAnimationFrame(frame);
  busy=null;
  const kept=takeRemember(reply.content),ins=takeInsert(kept.text);
  reply.content=ins.text.replace(/\s+$/,'');
  if(ins.parts.length)reply.insert=ins.parts.join('\n\n');
  const known=new Set(enabled(state.memory).map(x=>x.toLowerCase()));
  const fresh=kept.items.filter(x=>!known.has(x.toLowerCase()));
  if(fresh.length)reply.remember=fresh;
  if(!reply.content){chat.splice(chat.indexOf(reply),1);if(failure)lastError={note:n.id,message:failure}}
  else if(failure)lastError={note:n.id,message:failure};
  host.save();paintSend();if(noteNow()===n)renderThread();
}
function retry(){
  if(busy)return;
  const chat=chatOf(noteNow());
  if(chat.at(-1)?.role==='assistant')chat.pop();
  if(chat.at(-1)?.role!=='user')return;
  lastError=null;send('',true);
}
function insertReply(text){
  const n=noteNow(),at=n.cursor?.[0]??n.blocks.length-1;
  if(insertAfter(n,at,text)<0)return;
  host.draw();
}
function newChat(){
  if(busy)busy.stop();
  const n=noteNow();n.chat=[];lastError=null;host.save();renderThread();$('question').focus();
}
function grow(){const q=$('question');q.style.height='auto';q.style.height=Math.min(q.scrollHeight,150)+'px'}

// ----- model picker -----
function paintModels(){
  const q=$('mq').value.trim().toLowerCase(),list=$('mlist');list.replaceChildren();
  const found=state.models.filter(m=>m.toLowerCase().includes(q));
  for(const id of found.slice(0,80)){
    const b=mk('button','',id);b.type='button';b.setAttribute('role','option');b.dir='ltr';
    b.setAttribute('aria-selected',String(id===state.model));b.classList.toggle('on',id===state.model);
    b.onclick=()=>pickModel(id);list.append(b);
  }
  const typed=$('mq').value.trim();
  if(typed&&!state.models.includes(typed)){
    const b=mk('button','use',tr('ai.models.use',{id:typed}));b.type='button';b.onclick=()=>pickModel(typed);list.append(b);
  }
  if(!list.children.length)list.append(mk('p','none',tr('ai.models.none')));
}
function pickModel(id){
  state.model=id;if(!state.models.includes(id))state.models=[...state.models,id];
  closePops();host.save();paintHead();paintSettings();$('question').focus();
}
function closePops(){window.maksUI.closeMenus()}
function openModels(){
  window.maksUI.closeMenus();
  const r=$('modelBtn').getBoundingClientRect(),p=$('modelpop');
  p.style.left=Math.max(8,r.left)+'px';p.style.top=(r.bottom+6)+'px';
  $('mq').value='';paintModels();p.classList.add('open');$('modelBtn').setAttribute('aria-expanded','true');
  $('mq').focus();
}

// ----- selection actions -----
let ctx=null,card=null,cardRun=0,cardStop=null,placeFrame=0;
function closeCard(){
  cardRun++;cardStop?.();cardStop=null;
  if(card){card.remove();card=null}
  cancelAnimationFrame(placeFrame);
}
function placeCard(){
  if(!card||!ctx)return;
  if(!ctx.t.isConnected){closeCard();return}
  const rect=window.maksSelection.rect(ctx.t,ctx.a,ctx.b),box=ctx.t.getBoundingClientRect();
  const w=Math.min(620,innerWidth-24),left=Math.max(12,Math.min(innerWidth-w-12,box.left+box.width/2-w/2));
  card.style.width=w+'px';card.style.left=left+'px';
  const h=card.offsetHeight,below=(rect?rect.bottom:box.bottom)+12;
  card.style.top=Math.max(48,Math.min(innerHeight-h-12,below))+'px';
}
function schedulePlace(){cancelAnimationFrame(placeFrame);placeFrame=requestAnimationFrame(placeCard)}
function openCard(action){
  closeCard();
  const c=ctx;
  const el=card=mk('div','aicard');el.setAttribute('role','dialog');el.setAttribute('aria-label',action.label);el.tabIndex=-1;
  const body=mk('div','body');body.dir='auto';
  const bar=mk('div','bar');const status=mk('small','',action.label);
  const discard=mk('button','',tr('card.discard'));discard.type='button';
  const again=mk('button','',tr('card.retry'));again.type='button';
  const below=mk('button','',tr('card.below'));below.type='button';
  const replace=mk('button','main',tr('card.replace'));replace.type='button';
  if(action.append)replace.hidden=true;
  // A file holds plain text, so nothing can be put below as blocks.
  if(noteNow().file)below.hidden=true;
  bar.append(status,mk('span','space'),discard,again,below,replace);
  el.append(body,bar);document.body.append(el);
  let out='';
  const enable=on=>{for(const b of [again,below,replace])b.disabled=!on};
  async function run(){
    const mine=++cardRun;out='';body.textContent='';body.append(mk('span','caret'));enable(false);status.textContent=action.label;
    const req=editRequest(action.instruction,c.text,state);
    const s=stream(req.system,req.turns,t=>{if(mine!==cardRun)return;out+=t;body.textContent=out;body.append(mk('span','caret'));schedulePlace()});
    cardStop=s.stop;
    let failure='';
    try{await s.done;await tick(60)}catch(e){failure=plainError(e)}
    if(mine!==cardRun)return;
    cardStop=null;
    out=out.trim();
    body.textContent=failure&&!out?failure:out;
    body.classList.toggle('bad',!!failure&&!out);
    status.textContent=action.label;enable(!!out);again.disabled=false;
    schedulePlace();
    if(out)(action.append?below:replace).focus();
  }
  discard.onclick=()=>{closeCard();c.t.focus({preventScroll:true})};
  again.onclick=run;
  below.onclick=()=>{
    const n=noteNow();
    if(insertAfter(n,c.i,out)>=0){closeCard();host.draw()}
  };
  replace.onclick=()=>{
    const t=c.t;
    if(!t.isConnected||t.value.slice(c.a,c.b)!==c.text){status.textContent=tr('card.changed');return}
    t.focus({preventScroll:true});t.setSelectionRange(c.a,c.b);
    // execCommand keeps the browser's own undo stack, so Ctrl+Z brings the old text back.
    if(!document.execCommand('insertText',false,plain(out))){t.setRangeText(plain(out),c.a,c.b,'end');t.dispatchEvent(new Event('input',{bubbles:true}))}
    closeCard();
  };
  el.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();discard.click()}});
  placeCard();run();
}
// A command from the "/" list: no selecting, it takes the paragraph at the caret.
function quick(t,id){
  if(!state.model){host.settings();return}
  const n=noteNow();
  if(id==='summary'){
    ctx={t,n,i:n.cursor?.[0]??0,a:t.selectionStart,b:t.selectionStart,text:noteText(n)};
    if(ctx.text)openCard({...SUMMARY,label:tr(SUMMARY.key),instruction:SUMMARY.ask()});
    return;
  }
  let field=t,range=paragraphAt(t.value,t.selectionStart);
  // Nothing in this block yet: take the one above.
  const blocks=[...(t.closest('article')?.querySelectorAll('.writing-block textarea')??[])];
  for(let k=blocks.indexOf(t)-1;!range&&k>=0;k--){field=blocks[k];range=paragraphAt(field.value,field.value.length)}
  if(!range)return;
  const got={t:field,n,i:Number(field.blockIndex??n.cursor?.[0]??0),...range,text:field.value.slice(range.a,range.b)};
  if(id==='ai'){openActions(field,true,got);return}
  const action=ACTIONS.find(a=>a.id===id);
  ctx=got;
  openCard({...action,label:tr(action.key),instruction:action.ask(langName())});
}
function openActions(anchor,byKeyboard,given){
  const got=given??window.maksSelection?.context();
  if(!got)return;
  ctx=got;
  window.maksUI.closeMenus();
  const pop=$('aipop'),items=$('aiitems');items.replaceChildren();
  const startAction=(a,instruction)=>{closeMenus();openCard({id:a.id,label:a.label,append:!!a.append,instruction})};
  const closeMenus=()=>window.maksUI.closeMenus();
  ACTIONS.forEach((a,i)=>{
    const b=mk('button');b.type='button';b.setAttribute('role','menuitem');
    b.append(svg(a.icon),mk('span','',tr(a.key)));
    if(i<3)b.append(mk('kbd','',String(i+1)));
    b.onmousedown=e=>e.preventDefault();
    b.onclick=()=>startAction({...a,label:tr(a.key)},a.ask(langName()));
    items.append(b);
  });
  const q=$('aiq');q.value='';
  q.onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing&&q.value.trim()){e.preventDefault();startAction({id:'custom',label:q.value.trim().slice(0,40)},q.value.trim())}
    else if(e.key==='ArrowDown'){e.preventDefault();e.stopPropagation();items.firstChild.focus()}
  };
  pop.onkeydown=e=>{
    const list=[...items.children],at=list.indexOf(document.activeElement);
    if(e.key==='ArrowDown'&&at>=0){e.preventDefault();list[Math.min(list.length-1,at+1)].focus()}
    else if(e.key==='ArrowUp'&&at>=0){e.preventDefault();(at?list[at-1]:q).focus()}
    else if(/^[1-3]$/.test(e.key)&&at>=0){e.preventDefault();list[+e.key-1].click()}
    else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeMenus();ctx.t.focus({preventScroll:true})}
  };
  const r=anchor.getBoundingClientRect(),w=300,h=60+ACTIONS.length*34;
  pop.style.left=Math.max(8,Math.min(innerWidth-w-8,r.left+r.width/2-w/2))+'px';
  pop.style.top=(r.top>h+16?r.top-h-8:Math.min(innerHeight-h-8,r.bottom+8))+'px';
  pop.classList.add('open');
  q.focus();
}

// ----- settings -----
async function loadKeys(){
  for(const s of SERVICES)try{keys[s]=await invoke('key_has',{service:s})}catch{keys[s]=false}
  paintSettings();
}
function statusOf(s){
  if(s==='Ollama')return tr('svc.local');
  if(s==='Custom')return keys.Custom||state.profiles?.Custom?.base||(state.service==='Custom'&&state.base)?tr('svc.connected'):tr('svc.compat');
  return keys[s]?tr('svc.connected'):tr('svc.off');
}
function paintSettings(){
  if(!$('providers'))return;
  const box=$('providers');box.replaceChildren();
  for(const s of SERVICES){
    const b=mk('button','prov');b.type='button';
    b.append(mk('b','',s==='Custom'?tr('svc.custom'):s));
    const small=mk('small'),dot=mk('i');
    const on=s==='Ollama'||keys[s]||(s==='Custom'&&(state.service==='Custom'?state.base:state.profiles?.Custom?.base));
    dot.className=on?'ok':'';small.append(dot,statusOf(s));b.append(small);
    b.classList.toggle('on',s===state.service);b.setAttribute('aria-pressed',String(s===state.service));
    b.onclick=()=>selectService(s);box.append(b);
  }
  $('baseRow').hidden=state.service!=='Custom';
  $('keyRow').hidden=state.service==='Ollama';
  $('freeRow').hidden=!FREE.includes(state.service);
  if(document.activeElement!==$('base'))$('base').value=state.base||'';
  const saved=!!keys[state.service];
  $('key').placeholder=saved?'••••••••••••':'API Key';
  $('keytag').hidden=!saved;$('keyclear').hidden=!saved;
  const list=$('modelList');list.replaceChildren();
  for(const m of state.models)list.append(new Option(m,m));
  if(document.activeElement!==$('modelPick'))$('modelPick').value=state.model||'';
  $('modelHint').textContent=state.models.length?tr('ai.model.count',{n:yadNumber(state.models.length)}):tr('ai.model.auto');
}
function selectService(name){
  if(name===state.service)return;
  state.profiles??={};
  state.profiles[state.service]={model:state.model,models:state.models,base:state.base};
  const p=state.profiles[name]||{};
  state.service=name;state.model=p.model||'';state.models=p.models||[];state.base=p.base||'';
  $('info').textContent='';fetchSeq++;
  host.save();paintHead();paintSettings();renderThread();
  if(ready()&&!state.models.length)fetchModels();
}
async function fetchModels(){
  if(!ready()){$('info').textContent=tr('ai.needKey');return}
  const mine=++fetchSeq,service=state.service;
  $('info').textContent=tr('ai.fetching');
  try{
    const ids=await invoke('models',{service,base:state.base||''});
    if(mine!==fetchSeq||service!==state.service)return;
    const usable=usableModels(service,ids);
    if(!usable.length)throw Error(tr('ai.noModels'));
    state.models=usable;
    if(!state.model)state.model=usable[0];
    $('info').textContent=tr('ai.ready',{n:yadNumber(usable.length)});
    host.save();paintHead();paintSettings();renderThread();
  }catch(e){if(mine===fetchSeq)$('info').textContent=plainError(e)}
}
async function saveKey(){
  const value=$('key').value.trim();if(!value)return;
  try{
    await invoke('key_set',{service:state.service,key:value});
    $('key').value='';keys[state.service]=true;paintSettings();fetchModels();
  }catch(e){$('info').textContent=String(e)}
}

// ----- rules and memory page -----
const X='M6 6l12 12M18 6 6 18';
function paintList(box,list,emptyKey){
  box.replaceChildren();
  if(!list.length){box.append(mk('p','none',tr(emptyKey)));return}
  for(const item of list){
    const row=mk('div','item');
    const on=document.createElement('input');on.type='checkbox';on.checked=item.on!==false;on.setAttribute('aria-label',tr('item.on'));
    on.onchange=()=>{item.on=on.checked;row.classList.toggle('off',!on.checked);host.save()};
    row.classList.toggle('off',item.on===false);
    const txt=document.createElement('input');txt.type='text';txt.className='txt';txt.value=item.text;txt.dir='auto';txt.maxLength=600;
    txt.setAttribute('aria-label',item.kind==='style'?tr('item.style'):item.text);
    txt.onchange=()=>{
      const v=txt.value.trim();
      if(!v)list.splice(list.indexOf(item),1);else item.text=v;
      host.save();paintMemory();
    };
    const del=iconButton(X,tr('item.remove'),'del');
    del.onclick=()=>{list.splice(list.indexOf(item),1);host.save();paintMemory()};
    row.append(on);
    if(item.kind==='style')row.append(mk('span','tag',tr('item.style')));
    row.append(txt,del);box.append(row);
  }
}
function paintMemory(){
  if(!$('rules'))return;
  paintList($('rules'),state.rules,'rules.empty');
  paintList($('mems'),state.memory,'memory.empty');
}
function addFrom(input,list,extra){
  const item=addItem(list,input.value,extra);
  input.value='';
  if(item){host.save();paintMemory()}
}
let learning=false;
async function learn(){
  const info=$('learnInfo');
  if(learning)return;
  if(!state.model){info.textContent=tr('learn.nomodel');return}
  const samples=sampleNotes(state.notes);
  if(!samples.length){info.textContent=tr('learn.none');return}
  learning=true;$('learn').disabled=true;info.textContent=tr('learn.busy');
  let out='';
  try{
    const req=styleRequest(samples),s=stream(req.system,req.turns,t=>{out+=t});
    await s.done;await tick(60);
    out=out.trim().slice(0,600);
    if(!out)throw Error(tr('ai.noModels'));
    const old=state.memory.find(x=>x.kind==='style');
    if(old){old.text=out;old.on=true}else state.memory.unshift({id:Math.random().toString(36).slice(2,9),text:out,on:true,kind:'style'});
    host.save();paintMemory();info.textContent=tr('learn.done');
  }catch(e){info.textContent=String(e.message||e)}
  finally{learning=false;$('learn').disabled=false}
}
function relocalize(){
  if(!host)return;
  paintHead();paintCtx();paintSend();renderThread();paintSettings();paintMemory();
  const g=$('aibtn');if(g){g.title=tr('act.menu');g.setAttribute('aria-label',tr('act.menu'))}
}
function noteChanged(){
  sel='';closeCard();
  if(!host)return;
  lastError=null;renderThread();paintCtx();
}
function init(h){
  host=h;state=h.state();invoke=h.invoke;
  state.rules??=[];state.memory??=[];
  if(state.system&&state.system.trim()){addItem(state.rules,state.system);}
  delete state.system;
  paintHead();paintCtx();paintSend();renderThread();paintSettings();paintMemory();loadKeys();
  // panel
  $('ctxseg').onclick=e=>{const b=e.target.closest('button');if(!b)return;ctxMode=b.dataset.ctx;paintCtx();$('question').focus()};
  $('ask').onclick=()=>{if(busy)busy.stop();else{const q=$('question');const t=q.value;q.value='';grow();send(t)}};
  $('question').oninput=grow;
  $('question').onkeydown=e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('ask').click()}
    else if(e.key==='Escape'&&busy)busy.stop();
  };
  $('newchat').onclick=newChat;
  $('modelBtn').onclick=e=>{e.stopPropagation();$('modelpop').classList.contains('open')?closePops():openModels()};
  $('mq').oninput=paintModels;
  $('mq').onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing){e.preventDefault();const first=$('mlist').querySelector('button');if(first)first.click()}
    else if(e.key==='Escape'){e.stopPropagation();closePops();$('modelBtn').focus()}
    else if(e.key==='ArrowDown'){e.preventDefault();$('mlist').querySelector('button')?.focus()}
  };
  $('mlist').onkeydown=e=>{
    const items=[...$('mlist').querySelectorAll('button')],at=items.indexOf(document.activeElement);
    if(e.key==='ArrowDown'&&at<items.length-1){e.preventDefault();items[at+1].focus()}
    else if(e.key==='ArrowUp'){e.preventDefault();(at>0?items[at-1]:$('mq')).focus()}
    else if(e.key==='Escape'){e.stopPropagation();closePops();$('modelBtn').focus()}
  };
  $('mmanage').onclick=()=>{closePops();host.settings()};
  document.addEventListener('selectionchange',()=>{
    const t=document.activeElement;
    if(t?.localName==='textarea'&&t.closest('article')){
      const now=t.selectionStart!==t.selectionEnd?t.value.slice(t.selectionStart,t.selectionEnd):'';
      if(now!==sel){sel=now;paintCtx()}
    }
  });
  // settings
  $('key').onchange=saveKey;
  $('eye').onclick=()=>{$('key').type=$('key').type==='password'?'text':'password'};
  $('keyclear').onclick=async()=>{try{await invoke('key_clear',{service:state.service});keys[state.service]=false;paintSettings()}catch(e){$('info').textContent=String(e)}};
  $('base').onchange=()=>{state.base=$('base').value.trim();host.save();paintSettings();if(ready())fetchModels()};
  $('modelPick').onchange=()=>{state.model=$('modelPick').value.trim();host.save();paintHead();paintSettings()};
  $('fetch').onclick=fetchModels;
  $('getkey').onclick=()=>{
    if(window.yadDroid)return window.yadDroid.openKeys(state.service);
    invoke('key_page',{service:state.service}).catch(e=>{$('info').textContent=String(e)})
  };
  for(const [input,btn,list,extra] of [['ruleNew','ruleAdd',()=>state.rules,{}],['memNew','memAdd',()=>state.memory,{kind:'fact'}]]){
    $(btn).onclick=()=>addFrom($(input),list(),extra);
    $(input).onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();addFrom($(input),list(),extra)}};
  }
  $('learn').onclick=learn;
  // selection button and shortcut
  const bar=$('selection-tools');
  if(bar){
    const b=iconButton(ICON.sparkle,tr('act.menu'),'ai',tr('ai.btn'));b.id='aibtn';
    b.setAttribute('aria-haspopup','menu');
    b.onclick=e=>{e.stopPropagation();openActions(b,false)};
    bar.append(b);
  }
  document.addEventListener('keydown',e=>{
    if((e.ctrlKey||e.metaKey)&&e.shiftKey&&!e.altKey&&e.code==='KeyA'&&!e.isComposing){
      const b=$('aibtn');if(!window.maksSelection?.context())return;
      e.preventDefault();openActions(b.offsetParent?b:$('selection-tools'),true);
    }
  },true);
  document.addEventListener('scroll',schedulePlace,true);
  window.addEventListener('resize',schedulePlace);
}
// Adds punctuation to dictated text. The caller checks that no word changed.
async function punctuate(text){
  const req=editRequest('Add punctuation to this dictated text. Do not add, remove, replace or reorder any word.',text,host.state());
  let out='';
  const s=stream(req.system,req.turns,t=>{out+=t});
  await s.done;await tick(60);
  return out.trim();
}
root.yadAI={...api,quick,punctuate,init,relocalize,noteChanged,paintSettings,send,loadKeys,busy:()=>!!busy};
})(typeof window!=='undefined'?window:globalThis);
