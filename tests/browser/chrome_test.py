from pathlib import Path
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
    b=pw.chromium.launch(channel='msedge')
    p=b.new_page(viewport={'width':1190,'height':790})
    p.set_default_timeout(3000)
    p.add_init_script("""window.__TAURI__={core:{invoke:async(name,x)=>name==='restore'?[0,'null']:x.rev+1},window:{getCurrentWindow:()=>({onCloseRequested:async()=>{}})}}""")
    p.goto((Path(__file__).parents[2]/'ui/index.html').resolve().as_uri())
    t=p.locator('#a textarea')
    for s in ['برنامه هفته','ایده‌های محصول','یادداشت شبانه']:
        t.fill(s)
        if s!='یادداشت شبانه':p.click('#new')
    t.fill('یادداشت شبانه\n\nشب از نیمه گذشته بود.\nصدای شهر از پشت پنجره می‌آمد.\n\nگاهی فقط باید شروع کرد.\nحتی اگر هنوز ندانی قرار است\nجمله‌ی بعدی را چطور بنویسی.\n\nچند کلمه روی صفحه نشست.\nبعد، بی‌آنکه متوجه شوم،\nصفحه آرام‌آرام پر شد.')
    t.evaluate("t=>{const k=t.value.indexOf('قرار است');t.setSelectionRange(k,k);t.onclick()}")
    p.mouse.move(50,120)
    p.wait_for_timeout(450)
    p.screenshot(path=str(Path(__file__).with_name('editor.png')))
    p.click('#settings')
    p.screenshot(path=str(Path(__file__).with_name('writing.png')))
    p.click('[data-page=intelligence]')
    p.screenshot(path=str(Path(__file__).with_name('models.png')))
    p.click('#providers button:nth-child(2)')
    p.fill('#manual','claude-test')
    p.click('#plus')
    assert p.input_value('#model')=='claude-test'
    p.click('[data-page=writing]')
    p.locator('#leading').press('ArrowRight')
    p.click('#apply')
    assert t.evaluate('e=>getComputedStyle(e).lineHeight')=='57px'
    print('PASS chrome')
    b.close()
