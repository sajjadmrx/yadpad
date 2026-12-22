"""Exercise actual browser layout and input with a disposable storage bridge."""
from pathlib import Path
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
    b=pw.chromium.launch(channel='msedge')
    p=b.new_page(viewport={'width':1190,'height':790})
    p.add_init_script("""window.__TAURI__={core:{invoke:async(name,x)=>name==='restore'?[0,'null']:x.rev+1},window:{getCurrentWindow:()=>({onCloseRequested:async()=>{}})}}""")
    p.on('pageerror',lambda e:print(ascii(str(e))))
    p.goto((Path(__file__).parents[2]/'ui/index.html').resolve().as_uri())
    t=p.locator('#a textarea')
    t.fill(('یک خط کوتاه از متن\n'*48)+'سلام')
    p.wait_for_timeout(750)
    p.evaluate("""window.samples=[];window.sampleScroll=()=>samples.push(document.querySelector('#a').scrollTop);
    document.querySelector('#a').addEventListener('scroll',sampleScroll);sampleScroll()""")
    def read():
        p.wait_for_timeout(550)
        return p.evaluate('()=>{sampleScroll();const s=samples;window.samples=[s.at(-1)];return s}')
    p.keyboard.type(' 123456789',delay=55)
    p.keyboard.insert_text(' ادامه')
    p.keyboard.press('Backspace')
    same=read()
    print('same line:',min(same),max(same),len(same))
    p.keyboard.press('Enter')
    p.keyboard.insert_text('بعدی')
    step=read()
    print(t.evaluate('(t)=>[measure(t,t.value),t.offsetHeight,t.getBoundingClientRect().top,t.closest("section").scrollHeight]'))

    print('newline:',step[:12],step[-1])
    p.keyboard.press('Control+Home')
    read()
    p.keyboard.press('Control+End')
    read()
    p.locator('#focus').click()
    read()
    p.keyboard.type('abc',delay=65)
    normal=read()
    print('normal:',min(normal),max(normal))
    assert max(same)-min(same)<=1
    assert 53<=step[-1]-step[0]<=58 and all(a<=c for a,c in zip(step,step[1:]))
    assert max(normal)-min(normal)<=1
    b.close()



