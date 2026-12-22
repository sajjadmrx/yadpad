const test=require('node:test'),assert=require('node:assert/strict'),writer=require('../ui/queue');
test("coalesce without reversing revisions",async()=>{
 let writes=[],release;
 const q=writer(0,async(r,s)=>{writes.push([r,s]);if(!r)await new Promise(done=>release=done);return r+1},()=>{});
 q.push('الف');await Promise.resolve();q.push('ب');q.push('پ');release();await q.drain();
 assert.deepEqual(writes,[[0,'الف'],[1,'پ']])
});
test("retry failed commit",async()=>{
 let fail=true,done;
 const q=writer(2,async(r,s)=>{if(fail)throw Error('disk');done=s;return r+1},()=>{});
 q.push('متن');await assert.rejects(q.drain());fail=false;await q.drain();assert.equal(done,'متن')
})
test("new input on completion starts its own commit",async()=>{
 const writes=[];
 const q=writer(0,async(r,s)=>{writes.push(s);return r+1},s=>{
 if(s===null&&writes.length===1)Promise.resolve().then(()=>q.push('second'))
 });
 q.push('first');for(let i=0;i<15;i++)await Promise.resolve();
 assert.deepEqual(writes,['first','second'])
});
test('rapid edits keep latest mixed RTL text',async()=>{
 let last,rev=10;
 const q=writer(rev,async(r,s)=>{assert.equal(r,rev);await Promise.resolve();last=s;return ++rev},()=>{});
 for(let i=0;i<1000;i++){q.push('سطر test '+i);if(i%7===0)await Promise.resolve()}
 await q.drain();assert.equal(last,'سطر test 999')
});
test('close waits for last write',async()=>{
 let unlock,closed=false;
 const q=writer(0,()=>new Promise(ok=>unlock=ok),()=>{});
 q.push('x');const done=q.drain().then(()=>closed=true);await Promise.resolve();
 assert.equal(closed,false);unlock(1);await done;assert.equal(closed,true)
});
const read=p=>require('node:fs').readFileSync(p,'utf8');
const source={'ui/i18n.js':read('ui/i18n.js'),'ui/lang/en.js':read('ui/lang/en.js'),'ui/queue.js':require('node:fs').readFileSync('ui/queue.js','utf8'),'ui/app.js':require('node:fs').readFileSync('ui/app.js','utf8')};
async function session(f,store){
let getComputedStyle=()=>({lineHeight:24}),id=store.rev,all={},close,closed=false,fail=false;
class E{
 constructor(){this.style={setProperty(){}};this.classList={toggle(){},remove(){},add(){},contains:()=>false};this.value='';this.selectionEnd=0;this.isConnected=true;this.children=[]}
 append(x){x.parentNode=this;this.children.push(x)}replaceChildren(){this.children=[]}focus(){this.onfocus?.()}setSelectionRange(a,b){this.selectionEnd=b}closest(){return this}getBoundingClientRect(){return {top:0}}remove(){}add(){}showModal(){}
}
let el=k=>all[k]??=new E(),doc={getElementById:el,createElement:()=>new E(),body:new E(),querySelector:k=>k==="dialog[open]"?null:el,addEventListener(){},querySelectorAll:()=>[]};
el('grip').parentNode=new E();
let win={__TAURI__:{core:{invoke:async(name,args)=>{if(name==='restore')return[store.rev,store.body];if(name==='save'){if(fail)throw Error('disk');if(args.rev!==store.rev)throw Error('bad rev');store.body=args.body;return ++store.rev}}},window:{getCurrentWindow:()=>({onCloseRequested:async cb=>close=cb,destroy(){closed=true}})}}};
let api=new Function('document','window','crypto','setTimeout','clearTimeout','alert','getComputedStyle',f['ui/i18n.js']+'\n'+f['ui/lang/en.js']+'\n'+f['ui/queue.js']+'\n'+f['ui/app.js']+'\nreturn ()=>({state,q,active})')(doc,win,{randomUUID:()=>String(++id)},()=>{},()=>{},()=>{},getComputedStyle);
for(let i=0;i<10;i++)await Promise.resolve();
return {el,api,close:()=>close({preventDefault(){}}),closed:()=>closed,fail:b=>fail=b,write(s){const t=api().active;t.value=s;t.selectionEnd=s.length;t.oninput()}}
}
test('save failure blocks exit, retry restores panes and caret',async()=>{
 const db={body:'null',rev:0};
 const u=await session(source,db);
 u.write('سلام first');u.el('new').onclick();u.write('second');u.el('split').onclick();
 u.el('b').children[0].children[0].focus();u.write('سلام first!');
 u.fail(true);await u.close();assert.equal(u.closed(),false);
 u.fail(false);await u.close();assert.equal(u.closed(),true);
 const v=await session(source,db);
 assert.equal(v.el('a').children[0].children[0].value,'second');
 assert.equal(v.el('b').children[0].children[0].value,'سلام first!');
 assert.equal(v.api().active.selectionEnd,'سلام first!'.length);
 await v.close()
});
test('focus mode is off for new notes until the setting turns it on',async()=>{
 const old={notes:{a:{id:'a',blocks:['written'],focus:true,cursor:[0,0]},b:{id:'b',blocks:[''],focus:true,cursor:[0,0]}},tabs:['a','b'],current:0,other:null,ratio:50,size:30,cdn:''};
 const db={body:JSON.stringify(old),rev:0},u=await session(source,db),notes=()=>u.api().state.notes;
 const opened=x=>{const s=x.api().state;return s.notes[s.tabs[s.current]]};
 assert.equal(notes().a.focus,true);assert.equal(notes().b.focus,false);
 u.el('new').onclick();assert.equal(opened(u).focus,false);
 u.api().state.focusNew=true;
 u.el('new').onclick();assert.equal(opened(u).focus,true);
 await u.close();
 const v=await session(source,db);assert.equal(v.api().state.focusNew,true);
 assert.equal(opened(v).focus,true);await v.close();
 const w=await session(source,{body:'null',rev:0});
 assert.equal(w.api().state.notes.first.focus,false);await w.close()
});
test('closing a tab preserves its note',async()=>{
 const db={body:'null',rev:0},u=await session(source,db);
 u.write('unfiled');u.el('tabs').children[0].children[1].onclick();
 await u.close();const s=JSON.parse(db.body);
 assert.equal(s.notes.first.blocks[0],'unfiled');assert.equal(s.tabs.includes('first'),false)
});
test('format overlapping selections, clear a subrange, rebase after typing and media',()=>{
 const {toggle,replace,split}=require('../ui/selection.js');
 const runs=toggle(toggle([],1,7,1),3,5,8);
 assert.deepEqual(runs,[[1,3,1],[3,5,9],[5,7,1]]);
 assert.deepEqual(toggle(runs,3,5,8),[[1,7,1]]);
 assert.deepEqual(toggle(runs,2,6,0),[[1,2,1],[6,7,1]]);
 assert.deepEqual(replace(runs,0,0,2),[[3,5,1],[5,7,9],[7,9,1]]);
 assert.deepEqual(replace(runs,2,6,0),[[1,3,1]]);
 const note={marks:[runs]};
 split(note,0,4);
 assert.deepEqual(note.marks,[[[1,3,1],[3,4,9]],null,[[0,1,9],[1,3,1]]]);
});
test('sound cues track note edits without playing paste, undo or composition',()=>{
 const {tapKind}=require('../ui/sounds.js');
 for(const [inputType,data,expected] of [
 ['insertText','ی','type'],['insertText',' ','space'],['insertLineBreak',null,'enter'],
 ['deleteContentBackward',null,'erase'],['deleteContentForward',null,'erase'],
 ['insertFromPaste','سلام',undefined],['historyUndo',null,undefined],['deleteByCut',null,undefined]
 ])assert.equal(tapKind({inputType,data}),expected);
 assert.equal(tapKind({inputType:'insertText',isComposing:true}),undefined);
});
test('all typing samples have finite levels and fade at both ends',()=>{
 const {renderTap}=require('../ui/sounds.js');
 const variants=new Set();
 for(const kind of ['type','space','enter','erase'])for(let i=0;i<7;i++){
   const data=renderTap(kind,1729+i*7919);
   const peak=Math.max(...data.map(Math.abs));
   assert.ok(peak>.3 && peak<.6);
   assert.ok(data[0]===0 && data.at(-1)===0);
   variants.add(data[110]);
 }
 assert.equal(variants.size,28);
});
test('joining text blocks keeps formatting on both sides',()=>{
 const {merge}=require('../ui/selection.js');
 const note={blocks:['ab','cd','x'],marks:[[[0,2,16]],[[0,2,1]],null]};
 assert.equal(merge(note,0),2);
 assert.deepEqual(note.blocks,['abcd','x']);
 assert.deepEqual(note.marks,[[[0,2,16],[2,4,1]],null]);
 const plain={blocks:['one',''],marks:null};
 assert.equal(merge(plain,0),3);
 assert.deepEqual(plain.blocks,['one']);
});
test('custom emoji helpers name, suggest and flatten to text',()=>{
 const E=require('../ui/emoji.js');
 assert.equal(E.slug('Party Parrot.GIF'),'party_parrot');
 assert.equal(E.slug('!!!.png'),'emoji');
 const list=[{id:1,name:'smile',cp:0xE100},{id:2,name:'smirk',cp:0xE101},{id:3,name:'big_smile',cp:0xE102}];
 assert.equal(E.unique(list,'smile'),'smile_2');
 assert.equal(E.nextCode(list),0xE103);
 assert.equal(E.nextCode([]),0xE100);
 assert.equal(new Set(E.BUILTIN.map(e=>e.cp)).size,E.BUILTIN.length);
 assert.ok(E.BUILTIN.every(e=>e.cp>=0xE000&&e.cp<0xE100&&/^emoji\/\w+\.svg$/.test(e.src)));
 assert.deepEqual(E.query('سلام :sm',8),{start:5,name:'sm'});
 assert.equal(E.query('10:30',5),null);
 assert.equal(E.query('a :',3),null);
 assert.deepEqual(E.find(list,'sm').map(e=>e.name),['smile','smirk','big_smile']);
 assert.equal(E.plain('hi \uE100 and \uE109',list),'hi :smile: and ');
});
test('library search folds Persian letters, orders pinned first, and keeps deleted notes out',()=>{
 const L=require('../ui/library.js');
 const mk=(id,text,x={})=>({id,blocks:[text],updated:1,...x});
 const notes=[mk('a','فهرست خرید\nشیر و نان',{updated:5}),mk('b','سفر شمال\nچای كنار جاده',{updated:9}),mk('c','نامه\nخرید كتاب',{updated:7,pinned:true}),mk('d','خرید قدیمی',{deletedAt:1})];
 assert.deepEqual(L.search(notes,'').map(n=>n.id),['c','b','a']);
 assert.deepEqual(L.search(notes,'کتاب').map(n=>n.id),['c']);
 assert.deepEqual(L.search(notes,'خرید').map(n=>n.id),['c','a']);
 assert.deepEqual(L.search(notes,'چای کنار').map(n=>n.id),['b']);
 assert.deepEqual(L.search(notes,'۱'),[]);
 assert.equal(L.heading({blocks:['\n\n  سلام  \nدنیا']}),'سلام');
 assert.equal(L.heading({blocks:['']}),'Untitled');
 assert.deepEqual(L.pieces('چای كنار جاده','کنار'),[['چای ',false],['كنار',true],[' جاده',false]]);
 assert.ok(L.excerpt({blocks:['عنوان\n'+'الف '.repeat(60)+'کلمه‌ی پیدا']},'پیدا').includes('پیدا'));
 assert.deepEqual(L.deleted(notes).map(n=>n.id),['d']);
 const day=864e5,now=new Date(2026,11,21,15).getTime();
 assert.deepEqual(L.expired([{id:'x',deletedAt:now-31*day},{id:'y',deletedAt:now-day},{id:'z'}],now),['x']);
 assert.deepEqual([0,1,3,14,70,800].map(d=>L.rel(now-d*day,now,'fa')),['امروز','دیروز','۳ روز پیش','۲ هفته پیش','۲ ماه پیش','۲ سال پیش']);
 assert.equal(L.rel(undefined,now),'');
 assert.deepEqual([0,1,3,14].map(d=>L.rel(now-d*day,now,'en')),['today','yesterday','3 days ago','2 weeks ago']);
 assert.equal(L.rel(now-day,now,'es'),'ayer');
});
test('idle pane allows native mouse selection and wheel scrolling',async()=>{
 const u=await session(source,{body:'null',rev:0});
 const pane=u.el('a'),event={button:0};
 assert.notEqual(u.api().active.onpointerdown(event),false);
 assert.notEqual(pane.onpointerdown(event),false);
 assert.notEqual(pane.onwheel({deltaY:120}),false);
});
test('alignment is per-note, survives reopen, and preserves range',async()=>{
 const db={body:'null',rev:0},u=await session(source,db);
 u.write('سلام تست');const t=u.api().active;t.selectionStart=1;t.selectionEnd=4;
 t.onpointerdown({button:0});t.onclick();u.el('align').onclick();
 assert.equal(t.selectionStart,1);assert.equal(t.selectionEnd,4);
 u.el('new').onclick();assert.equal(u.el('align').ariaPressed,'false');
 await u.close();const v=await session(source,db);v.el('tabs').children[0].children[0].onclick();
 assert.equal(v.el('align').ariaPressed,'true')
});
test('only unsuccessful saves show the warning',async()=>{
 const db={body:'null',rev:0},u=await session(source,db);
 assert.equal(u.el('status').hidden,true);
 u.fail(true);u.write('text');await assert.rejects(u.api().q.drain());
 assert.equal(u.el('status').hidden,false);
 u.fail(false);await u.api().q.drain();assert.equal(u.el('status').hidden,true)
});

test('every language has exactly the English keys and the same placeholders',()=>{
 const fs=require('node:fs'),vm=require('node:vm');
 const ctx={module:undefined};vm.createContext(ctx);
 vm.runInContext(fs.readFileSync('ui/i18n.js','utf8')+';this.yadLocales=yadLocales;this.yadResolve=yadResolve',ctx);
 for(const f of fs.readdirSync('ui/lang'))vm.runInContext(fs.readFileSync('ui/lang/'+f,'utf8'),ctx);
 const {yadLocales,yadResolve}=ctx,en=yadLocales.en.strings,holes=s=>(s.match(/\{\w+\}/g)||[]).sort().join();
 assert.deepEqual(Object.keys(yadLocales).sort(),['ar','en','es','fa','tr']);
 for(const [code,l] of Object.entries(yadLocales)){
  assert.deepEqual(Object.keys(l.strings).sort(),Object.keys(en).sort(),code);
  assert.ok(['ltr','rtl'].includes(l.dir),code);
  for(const k of Object.keys(en))assert.equal(holes(l.strings[k]),holes(en[k]),code+' '+k);
 }
 assert.equal(yadLocales.fa.dir,'rtl');assert.equal(yadLocales.ar.dir,'rtl');assert.equal(yadLocales.en.dir,'ltr');
 assert.equal(yadResolve('auto',['de-DE','fa-IR','en']),'fa');
 assert.equal(yadResolve('auto',['ar-EG']),'ar');
 assert.equal(yadResolve('auto',['ja']),'en');
 assert.equal(yadResolve('tr',['fa']),'tr');
 assert.equal(yadResolve('xx',['es-MX']),'es');
});

test('typing shortcuts turn a line into a heading, list item or checklist item, splitting the block around it',()=>{
 const B=require('../ui/blocks.js');
 assert.deepEqual(B.shortcut('# ',2),{kind:'h1',start:0,length:2});
 assert.equal(B.shortcut('a\n## ',5).kind,'h2');
 assert.equal(B.shortcut('12. ',4).kind,'number');
 assert.equal(B.shortcut('[] ',3).kind,'todo');
 assert.equal(B.shortcut('[x] ',4).kind,'todo-done');
 assert.equal(B.shortcut('> ',2).kind,'quote');
 assert.equal(B.shortcut('word - ',7),null);
 assert.equal(B.shortcut('#x ',3),null);
 const n={blocks:['one\n- two\nthree'],marks:[[[0,3,1],[10,15,2]]]};
 const r=B.convertLine(n,0,6,2,'bullet');
 assert.deepEqual(n.blocks,['one','two','three']);
 assert.deepEqual(n.kinds,[null,'bullet',null]);
 assert.deepEqual(n.marks,[[[0,3,1]],null,[[0,5,2]]]);
 assert.deepEqual(r,{index:1,offset:0});
 const one={blocks:['- item']};
 assert.deepEqual(B.convertLine(one,0,2,2,'todo'),{index:0,offset:0});
 assert.deepEqual(one.blocks,['item']);assert.deepEqual(one.kinds,['todo']);
});
test('Enter continues a list, ends it on an empty item, and headings fall back to text',()=>{
 const B=require('../ui/blocks.js');
 const n={blocks:['milk','eggs'],kinds:['todo-done','h1']};
 assert.deepEqual(B.enter(n,0,2),{index:1,offset:0});
 assert.deepEqual(n.blocks,['mi','lk','eggs']);assert.deepEqual(n.kinds,['todo-done','todo','h1']);
 assert.deepEqual(B.enter(n,2,4),{index:3,offset:0});
 assert.deepEqual(n.kinds,['todo-done','todo','h1',null]);
 const e={blocks:['a',''],kinds:['bullet','bullet']};
 B.enter(e,1,0);assert.deepEqual(e.kinds,['bullet',null]);assert.deepEqual(e.blocks,['a','']);
 assert.equal(B.enter({blocks:['x']},0,1),null);
 assert.equal(B.numberFor({blocks:['a','b','c','d'],kinds:['number','number',null,'number']},1),2);
 assert.equal(B.numberFor({blocks:['a','b','c','d'],kinds:['number','number',null,'number']},3),1);
});
test('joining text blocks keeps the first block kind, tables sit between text, and table edits keep a valid grid',()=>{
 const S=require('../ui/selection.js'),B=require('../ui/blocks.js');
 const j={blocks:['ab','cd'],kinds:['quote',null],marks:[[[0,2,1]],[[0,1,2]]]};
 assert.equal(S.merge(j,0),2);
 assert.deepEqual(j.blocks,['abcd']);assert.deepEqual(j.kinds,['quote']);assert.deepEqual(j.marks,[[[0,2,1],[2,3,2]]]);
 const n={blocks:['before after'],kinds:['bullet']};
 assert.equal(B.insertTable(n,0,6),1);
 assert.equal(n.blocks.length,3);assert.equal(n.blocks[0],'before');assert.equal(n.blocks[2],' after');
 assert.deepEqual(n.blocks[1].table,[['','',''],['','',''],['','','']]);
 assert.deepEqual(n.kinds,['bullet',null,null]);
 const g=[['a','b'],['c','d']];
 assert.deepEqual(B.tableOp(g,'row',0,1),{r:1,c:1});assert.equal(g.length,3);assert.deepEqual(g[1],['','']);
 assert.deepEqual(B.tableOp(g,'col',1,0),{r:1,c:1});assert.deepEqual(g[0],['a','','b']);
 B.tableOp(g,'delcol',0,0);B.tableOp(g,'delrow',2,0);
 assert.deepEqual(g,[['','b'],['','']]);
 const one=[['x']];
 B.tableOp(one,'delrow',0,0);B.tableOp(one,'delcol',0,0);assert.deepEqual(one,[['x']]);
 assert.equal(B.tableText([['a','b'],['c','d']]),'a b\nc d');
});
test('block direction follows the note setting, then the first strong letter, then the app',()=>{
 const B=require('../ui/blocks.js');
 assert.equal(B.dirOf('auto','سلام world','ltr'),'rtl');
 assert.equal(B.dirOf('auto','12 - hello سلام','rtl'),'ltr');
 assert.equal(B.dirOf('auto','123 ...','rtl'),'rtl');
 assert.equal(B.dirOf('auto','','ltr'),'ltr');
 assert.equal(B.dirOf('rtl','hello','ltr'),'rtl');
 assert.equal(B.dirOf('ltr','سلام','rtl'),'ltr');
});
test('library preview: a short first line is the title, lists keep their marks, and a search skips to its hit',()=>{
 const L=require('../ui/library.js');
 const list={blocks:['Shopping','bread','milk'],kinds:['h1','todo-done','todo']};
 assert.deepEqual(L.preview(list),{title:'Shopping',lead:0,items:[{kind:'todo-done',text:'bread',count:0},{kind:'todo',text:'milk',count:0}]});
 // A note that starts with a list has no title, and nothing of a long first line is lost.
 assert.equal(L.preview({blocks:['bread'],kinds:['todo']}).title,'');
 const long='word '.repeat(40).trim();
 assert.deepEqual(L.preview({blocks:[long]}),{title:'',lead:0,items:[{kind:'',text:long,count:0}]});
 // A picture above the title stays above it.
 const pic=L.preview({blocks:['',{id:7},'Cover']});
 assert.deepEqual(pic,{title:'Cover',lead:1,items:[{media:7}]});
 assert.deepEqual(L.preview({blocks:['',{json:'{}'},{table:[['a']]}]}).items,[{json:'{}'},{table:[['a']]}]);
 const far={blocks:['Title\n'+Array.from({length:30},(_,i)=>'line '+i).join('\n')+'\nneedle']};
 assert.ok(L.preview(far,'needle').items.some(x=>x.text==='needle'));
 assert.ok(L.preview({blocks:['Title\n'+'x '.repeat(400)+'needle']},'needle').items[0].text.includes('needle'));
});
test('library search finds text inside tables',()=>{
 const L=require('../ui/library.js');
 const n={id:'t',updated:1,blocks:['Budget',{table:[['rent','800'],['tea','12']]}]};
 assert.deepEqual(L.search([n],'rent').map(x=>x.id),['t']);
});

test('ai: replies become note blocks with bold marks and list kinds',()=>{
 const A=require('../ui/ai.js');
 const r=A.toBlocks('# Plan\nGo **early** today\n- tea\n- road\n1. wake up\n2. leave\n> note');
 assert.deepEqual(r.blocks,['Plan','Go early today','tea','road','wake up','leave','note']);
 assert.deepEqual(r.kinds,['h1',null,'bullet','bullet','number','number','quote']);
 assert.deepEqual(r.marks[1],[[3,8,1]]);
 assert.equal(r.marks[0],null);
 assert.equal(A.plain('Hi **there**\n- a\n- b\n1. x\n2. y'),'Hi there\n- a\n- b\n1. x\n2. y');
 assert.deepEqual(A.parse('```\nlet a=1\n```').map(b=>b.type),['code']);
});
test('ai: inserting a reply keeps blocks, kinds and marks in step',()=>{
 const A=require('../ui/ai.js');
 const n={blocks:['one','','two'],cursor:[1,0]};
 assert.equal(A.insertAfter(n,1,'- a\n- b'),1,'an empty paragraph is replaced');
 assert.deepEqual(n.blocks,['one','a','b','two']);
 assert.deepEqual(n.kinds,[null,'bullet','bullet',null]);
 assert.equal(n.marks.length,4);
 assert.deepEqual(n.cursor,[2,1]);
 const m={blocks:['x'],cursor:[0,1]};
 assert.equal(A.insertAfter(m,0,'y'),1);
 assert.deepEqual(m.blocks,['x','y']);
 assert.equal(A.insertAfter(m,0,'   '),-1);
});
test('ai: system prompt carries only the chosen context',()=>{
 const A=require('../ui/ai.js');
 assert.ok(A.systemFor({rules:[{text:'Be brief',on:true}],mode:'selection',selection:'abc'}).includes('<selection>\nabc'));
 assert.ok(!A.systemFor({mode:'none',selection:'abc',note:'whole'}).includes('abc'));
 assert.ok(A.systemFor({mode:'note',note:'whole'}).includes('<note>\nwhole'));
 assert.ok(A.systemFor({rules:[{text:'Be brief'},{text:'Off one',on:false}],memory:[{text:'Writes casual Persian'}],mode:'none'}).includes('- Be brief'));
 const e=A.editRequest('Shorten','text here',{rules:[{text:'casual'}]});
 assert.ok(e.system.includes('casual')&&e.turns[0].content.includes('<text>\ntext here'));
 assert.equal(A.noteText({blocks:['a',{id:3},{table:[['x','y']]},'b']}),'a\n\nx | y\nb'.replace('a\n\n','a\n\n'));
 assert.equal(A.words('  one two\nthree '),3);
});

test('ai: rules and memory reach the prompt only when switched on',()=>{
 const A=require('../ui/ai.js');
 const p=A.systemFor({rules:[{text:'No emoji'},{text:'Hidden',on:false}],memory:[{text:'Writes casual Persian',on:true},{text:'  '}],mode:'none'});
 assert.ok(p.includes('- No emoji')&&p.includes('- Writes casual Persian'));
 assert.ok(!p.includes('Hidden'));
 assert.ok(p.includes('[[remember:'));
 assert.ok(!A.editRequest('x','y',{}).system.includes('Rules from'));
});
test('ai: remember lines are taken out of replies, even half-streamed ones',()=>{
 const A=require('../ui/ai.js');
 const r=A.takeRemember('Done.\n[[remember: Prefers short answers]]');
 assert.equal(r.text,'Done.');assert.deepEqual(r.items,['Prefers short answers']);
 assert.equal(A.takeRemember('Done.\n[[remember: Prefers sh').text,'Done.');
 assert.equal(A.takeRemember('A [[link]] b').text,'A [[link]] b');
});
test('ai: memory items are deduplicated and samples skip deleted or tiny notes',()=>{
 const A=require('../ui/ai.js');
 const list=[];
 assert.ok(A.addItem(list,' Likes tea ',{kind:'fact'}));
 assert.equal(A.addItem(list,'likes TEA'),null);
 assert.equal(A.addItem(list,'   '),null);
 assert.equal(list[0].text,'Likes tea');
 const long='x'.repeat(100);
 const s=A.sampleNotes({a:{blocks:[long],updated:2},b:{blocks:['short'],updated:3},c:{blocks:[long],updated:4,deletedAt:1}});
 assert.equal(s.length,1);
 assert.ok(A.styleRequest(s).turns[0].content.includes('<sample 1>'));
});

test('ai: only text the model marks with insert tags can go into the note',()=>{
 const A=require('../ui/ai.js');
 const r=A.takeInsert('Here you go:\n<insert>Shorter text</insert>\nWant it shorter?');
 assert.deepEqual(r.parts,['Shorter text']);
 assert.equal(r.text,'Here you go:\nShorter text\nWant it shorter?');
 assert.deepEqual(A.takeInsert('Please send the text first').parts,[]);
 assert.equal(A.shown('Hi <insert>abc</insert>\n[[remember: x]]'),'Hi abc');
 assert.equal(A.shown('Hi <ins'),'Hi');
 assert.equal(A.shown('Hi <insert>ab'),'Hi ab');
});
