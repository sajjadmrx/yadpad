// Run in an isolated Linux CI worker, never against the user's database.
const {Builder,By,Key,until}=require('selenium-webdriver');
const {spawn}=require('node:child_process');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict');
const sleep=n=>new Promise(ok=>setTimeout(ok,n));
const bin=path.resolve('src-tauri/target/release/yad');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'yad-e2e-'));
const db=path.join(tmp,'app.maks.notes','maks.sqlite3');
async function main(){
 assert.equal(process.platform,'linux');
 assert.equal(process.env.CI,'true');
 fs.accessSync(bin,fs.constants.X_OK);
 const server=spawn('tauri-driver',[],{stdio:'inherit',env:{...process.env,XDG_DATA_HOME:tmp,XDG_CONFIG_HOME:tmp,WEBKIT_DISABLE_DMABUF_RENDERER:'1'}});
 let driver;
 try{
 await sleep(1500);assert.equal(server.exitCode,null);
 const launch=async()=>{
 driver=await new Builder().usingServer('http://127.0.0.1:4444/').withCapabilities({browserName:'wry','tauri:options':{application:bin}}).build();
 await driver.wait(until.elementLocated(By.css('#a textarea')),20000);
 assert.ok(fs.existsSync(db),'isolated SQLite not found');
 };
 const get=s=>driver.findElement(By.css(s));
 // The buttons hide while someone types and come back after a pause, so a click waits for them.
 const click=async s=>{
  await driver.wait(()=>driver.executeScript("return !document.body.classList.contains('quiet')"),5000);
  await driver.wait(()=>get(s).click().then(()=>true,e=>{if(/NotInteractable|Intercepted/.test(e.name))return false;throw e}),5000,'cannot click '+s)
 };
 const saved=async()=>driver.executeAsyncScript("const cb=arguments[0];q.drain().then(()=>cb(true),()=>cb(false))").then(ok=>assert.ok(ok));
 await launch();
 await get('#a textarea').sendKeys('سلام Rust');
 await click('#new');
 await get('#a textarea').sendKeys('Second');
 await click('#mainmenu');await click('#split');
 await driver.wait(until.elementLocated(By.css('#b textarea')),5000);
 assert.equal(await get('#b textarea').getAttribute('value'),'سلام Rust');
 await saved();
 await driver.executeScript(`const t=document.querySelector('#b textarea');t.focus();
 t.value+='!';t.dispatchEvent(new Event('input',{bubbles:true}));
 setTimeout(()=>window.__TAURI__.window.getCurrentWindow().close(),50)`);
 await driver.wait(async()=>{try{return (await driver.getAllWindowHandles()).length===0}catch{return true}},15000);
 await driver.quit().catch(()=>{});driver=null;
 await sleep(1000);
 const {DatabaseSync}=require("node:sqlite");
 const reader=new DatabaseSync(db,{readOnly:true});
 const snapshot=JSON.parse(reader.prepare('SELECT body FROM workspace WHERE id=1').get().body);
 reader.close();
 assert.equal(snapshot.notes.first.blocks[0],'سلام Rust!');
 await launch();
 assert.equal(await get('#a textarea').getAttribute('value'),'Second');
 assert.equal(await get('#b textarea').getAttribute('value'),'سلام Rust!');
 await click('#chat');await driver.wait(until.elementIsVisible(await get('#question')),5000);
 await click('#hide');await click('#mainmenu');await click('#settings');
 await click('[data-page=intelligence]');
 await get('#modelPick').sendKeys('test-local',Key.TAB);
 assert.equal(await driver.executeScript('return state.model'),'test-local');
 console.log('Desktop restart, split, Persian input and offline model controls passed')
 }finally{if(driver)await driver.quit().catch(()=>{});server.kill()}
}
main().catch(e=>{console.error(e);process.exitCode=1})

