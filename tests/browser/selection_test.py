from pathlib import Path
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
    b=pw.chromium.launch(channel='msedge')
    p=b.new_page(viewport={'width':1190,'height':790})
    p.set_default_timeout(4000)
    p.add_init_script("""window.__TAURI__={core:{invoke:async(name,x)=>{
    if(name==='restore')return [0,sessionStorage.getItem('notes')||'null'];
    if(window.failSave)throw Error('disk error');
    sessionStorage.setItem('notes',x.body);return x.rev+1}},window:{getCurrentWindow:()=>({onCloseRequested:async()=>{}})}}""")
    p.goto((Path(__file__).parents[2]/'ui/index.html').resolve().as_uri())
    t=p.locator('#a textarea')
    t.fill('این یک یادداشت فارسی برای انتخاب با ماوس است\nمتن سطر دوم برای آزمایش')
    p.wait_for_timeout(320)
    assert not p.locator('#status').is_visible()
    rect=t.bounding_box()
    x=rect['x']+rect['width']-3
    y=rect['y']+27
    def drag(a,b):
        p.mouse.move(*a)
        p.mouse.down()
        p.mouse.move(*b,steps=24)
        p.mouse.up()
        p.wait_for_timeout(210)
        v=t.evaluate("t=>t.value.slice(t.selectionStart,t.selectionEnd)")
        assert len(v)>2
        return v
    a=drag((x,y),(x-150,y))
    p.mouse.click(x,y)
    assert drag((x-150,y),(x,y))==a
    p.mouse.click(x,y)
    assert '\n' in drag((x,y),(x-140,y+55))
    p.click('#align')
    assert t.evaluate("t=>getComputedStyle(t).textAlign==='center' && t.selectionStart!==t.selectionEnd")
    p.reload()
    assert t.evaluate("t=>getComputedStyle(t).textAlign==='center'")
    p.click('#new')
    assert t.evaluate("t=>getComputedStyle(t).textAlign!=='center'")
    p.evaluate("window.failSave=true")
    t.fill('test')
    p.wait_for_selector('#status')
    p.evaluate("window.failSave=false")
    p.click('#status')
    p.wait_for_selector('#status',state='hidden')
    print('PASS mouse selection, centering and storage errors')
    b.close()
