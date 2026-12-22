import subprocess,os,time,tempfile,pathlib,socket,sqlite3,json
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[2]
profile=pathlib.Path(tempfile.mkdtemp(prefix="yad-smoke-"))
print("Profile",profile,flush=True)
proc=None
def launch(p):
    global proc
    with socket.socket() as s:
        s.bind(("127.0.0.1",0))
        port=s.getsockname()[1]
    env=dict(os.environ,MAKS_TEST_PROFILE=str(profile),WEBVIEW2_USER_DATA_FOLDER=str(profile/"wv"),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port="+str(port))
 proc=subprocess.Popen([str(root/"src-tauri/target/debug/yad.exe")],env=env)
    for i in range(60):
        if proc.poll() is not None: raise RuntimeError(('startup',proc.returncode))
        try:
            with socket.create_connection(("127.0.0.1",port),timeout=.3):break
        except OSError:time.sleep(.25)
    import urllib.request
    time.sleep(2)
    print(urllib.request.urlopen('http://127.0.0.1:'+str(port)+'/json/list',timeout=6).read()[:500],flush=True)
    browser=p.chromium.connect_over_cdp("http://127.0.0.1:"+str(port),timeout=25000)
    ctx=browser.contexts[0]
    page=ctx.pages[0] if ctx.pages else ctx.wait_for_event('page',timeout=5000)
    page.set_default_timeout(7500)
    page.on('pageerror',lambda e: print('JS ERROR',ascii(str(e)),flush=True))
    try: page.wait_for_selector('#a textarea')
    except Exception:
        print(ascii(page.locator('body').inner_text())[:500]);raise
    return page
def quit_app(page):
    page.evaluate("()=>{setTimeout(()=>window.__TAURI__.window.getCurrentWindow().close(),20)}")
    assert proc.wait(timeout=10)==0
def run(p):
    pg=launch(p)
    first='\u0633\u0644\u0627\u0645 Rust 123'
    pg.fill('#a textarea',first)
    pg.click('#new')
    pg.fill('#a textarea','Second')
    pg.click('#split')
    assert pg.input_value('#b textarea')==first
    pg.fill('#b textarea',first+'!')
    quit_app(pg)
    with sqlite3.connect(profile/'maks.sqlite3') as db:
        saved=json.loads(db.execute("SELECT body FROM workspace").fetchone()[0])
        assert saved['notes']['first']['blocks'][0]==first+'!'
    print('PASS immediate close and SQLite',flush=True)
    pg=launch(p)
    assert pg.input_value('#a textarea')=='Second'
    assert pg.input_value('#b textarea')==first+'!'
    print('PASS split restore',flush=True)
    pg.click('#chat')
    pg.wait_for_selector('#question')
    pg.click('#settings')
    pg.set_input_files('#json',{'name':'models.json','mimeType':'application/json','buffer':b'["test-local"]'})
    pg.wait_for_selector('#models button')
    assert pg.input_value('#model')=='test-local'
    pg.keyboard.press('Escape')
    pg.click('#hide')
    pg.set_input_files('#upload',str(root/'src-tauri/icons/128x128.png'))
    pg.wait_for_function("()=>document.querySelector('figure img')?.naturalWidth>0")
    pg.evaluate("()=>q.drain()")
    print('PASS model import and image',flush=True)
    proc.kill();proc.wait(10)
    time.sleep(.7)
    pg=launch(p)
    pg.wait_for_function("()=>document.querySelector('figure img')?.naturalWidth>0")
    assert pg.input_value('#model')=='test-local'
    quit_app(pg)
    print('PASS hard stop and recovery',flush=True)
with sync_playwright() as p:
    try:run(p)
    finally:
        if proc and proc.poll() is None:proc.terminate()



