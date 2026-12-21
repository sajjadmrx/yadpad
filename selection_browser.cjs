const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.connectOverCDP('http://127.0.0.1:'+process.env.PORT,{timeout:6000});
 try {
 const ctx=b.contexts()[0];const p=ctx.pages()[0]||await ctx.newPage();await p.setViewportSize({width:1190,height:790});
 p.setDefaultTimeout(4000);
 p.on('pageerror',e=>console.error(e.message));
 const boot=async()=>{await p.evaluate(()=>{window.__TAURI__={core:{invoke:async(name,x)=>{
 if(name==='restore')return [0,window.notes||'null'];
 if(window.failSave)throw Error('disk error');
 window.notes=x.body;return x.rev+1}},window:{getCurrentWindow:()=>({onCloseRequested:async()=>{}})}}});
 const read=f=>require('node:fs').readFileSync('ui/'+f,'utf8');
 const html=read('index.html').replace(/<link [^>]+>/g,'').replace(/<script .*$/gm,'');
 await p.setContent(html);
 for(const name of ['style.css','chrome.css','selection.css'])await p.addStyleTag({content:read(name)});
 for(const name of ['queue.js','chrome.js','selection.js','app.js'])await p.addScriptTag({content:read(name)});
 };
 await boot();
 const t=p.locator('#a textarea');
 await t.fill('\u0627\u06cc\u0646 \u06cc\u06a9 \u06cc\u0627\u062f\u062f\u0627\u0634\u062a \u0641\u0627\u0631\u0633\u06cc \u0628\u0631\u0627\u06cc \u0627\u0646\u062a\u062e\u0627\u0628 \u0628\u0627 \u0645\u0627\u0648\u0633 \u0627\u0633\u062a\n\u0645\u062a\u0646 \u0633\u0637\u0631 \u062f\u0648\u0645 \u0628\u0631\u0627\u06cc \u0622\u0632\u0645\u0627\u06cc\u0634');
 await p.waitForTimeout(400);
 assert.ok(!(await p.isVisible('#status')));
 const r=await t.boundingBox(),x=r.x+r.width-4,y=r.y+27;
 async function drag(a,b,c,d){
 await p.mouse.move(a,b);await p.mouse.down();await p.mouse.move(c,d,{steps:20});await p.mouse.up();
 const text=await t.evaluate(el=>el.value.slice(el.selectionStart,el.selectionEnd));
 assert.ok(text.length>2);return text
 }
 const s=await drag(x,y,x-150,y);await p.mouse.click(x,y);
 assert.equal(await drag(x-150,y,x,y),s);await p.mouse.click(x,y);
 assert.ok((await drag(x,y,x-140,y+55)).includes('\n'));
 console.log('PASS RTL, reverse and multiline mouse drag');
 await p.click('#selection-tools [data-bit="8"]');
 const chosen=await t.evaluate(el=>el.value.slice(el.selectionStart,el.selectionEnd));
 assert.ok(chosen.length);
 assert.equal(await p.locator('#a .ink-highlight').textContent(),chosen);
 await p.click('#selection-tools [data-bit="0"]');
 assert.equal(await p.locator('#a .ink-highlight').count(),0);
 await p.click('#align');
 assert.ok(await t.evaluate(t=>getComputedStyle(t).textAlign==='center'&&t.selectionStart!==t.selectionEnd));
 await p.evaluate(()=>{document.body.inert=true;start()});await p.waitForFunction(()=>!document.body.inert);
 assert.equal(await t.evaluate(t=>getComputedStyle(t).textAlign),'center');
 await p.click('#new');assert.notEqual(await t.evaluate(t=>getComputedStyle(t).textAlign),'center');
 console.log('PASS centered alignment, persistence and isolation');
 await p.evaluate(()=>window.failSave=true);await t.fill('test');await p.waitForSelector('#status');
 await p.evaluate(()=>window.failSave=false);await p.click('#status');await p.waitForSelector('#status',{state:'hidden'});
 console.log('PASS silent save, error and retry')
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
