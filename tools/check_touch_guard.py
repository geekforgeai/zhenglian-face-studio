"""Real touch interruptions must leave the last committed draft intact."""
import os
from pathlib import Path

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
URL = next((ROOT / 'dist').glob('*.html')).as_uri() + '?edit=full'
TRACK = '.sliders input[data-param=width]'
PLUS = '.sliders [data-tick="1"]'


def check(page):
    cdp = page.context.new_cdp_session(page)

    def touch(kind, *points):
        cdp.send('Input.dispatchTouchEvent', {
            'type': 'touch' + kind,
            'touchPoints': [dict(id=k+1, x=x, y=y) for k, (x, y) in enumerate(points)]
        })
        page.wait_for_timeout(25)

    def center(selector):
        r = page.locator(selector).first.bounding_box()
        return r['x']+r['width']/2, r['y']+r['height']/2

    def resize(w, h, sides=0, top=0, bottom=0):
        page.set_viewport_size(dict(width=w, height=h))
        cdp.send('Emulation.setSafeAreaInsetsOverride', {'insets': {
            'left': sides, 'right': sides, 'top': top, 'bottom': bottom}})
        page.wait_for_timeout(120)

    def state():
        return page.evaluate("""()=>[active.id,draft,editStack,redoStack,overlaySide,
          saved[active.id],readState().edits[active.id],!!(gesture||sliderTouch||comparing||editZoom.busy)]""")

    def ordinary():
        page.wait_for_selector('.zoom-edit #editor[data-ready]')
        page.locator('#editShrink').tap()
        page.wait_for_timeout(160)

    page.goto(URL, wait_until='domcontentloaded')
    ordinary()
    page.locator(PLUS).first.tap()
    page.locator(PLUS).first.tap()
    page.locator('#revert').tap()
    before = state()
    assert before[1] == before[6] == {'width': 1} and before[3] == [{'width': 2}], before

    def vertical_swipe(dx=12, dy=-96):
        x, y = center(TRACK)
        touch('Start', (x,y))
        for step in range(1,9):
            touch('Move', (x+dx*step/8, y+dy*step/8))
        touch('End')
        assert state() == before, state()

    for selector in ['#editor', TRACK, PLUS]:
        for interrupt in ('second', 'rotate', 'insets', 'blur'):
            resize(390, 844, 0, 47, 34)
            x, y = center(selector)
            touch('Start', (x, y))
            if selector == PLUS:
                page.wait_for_timeout(590)
            else:
                x += 26
                touch('Move', (x, y))
            assert state()[1] != before[1] and state()[6] == before[6], (selector, interrupt, state())
            if interrupt == 'second':
                touch('Start', (x, y), (75, 192))
                touch('Move', (x+24, y), (45, 238))
            elif interrupt == 'rotate':
                resize(844, 390, 47, 0, 21)
            elif interrupt == 'insets':
                resize(390, 844)
            else:
                page.evaluate("dispatchEvent(new Event('blur'))")
            touch('End')
            assert state() == before, (selector, interrupt, state())

    for dims in ((390,844,0,47,34), (393,750,0,59,34), (390,664,0,47,34),
                 (393,603,0,59,34), (390,590,0,47,34), (320,534), (393,594,0,59,34),
                 (430,932,0,59,34), (320,568), (375,667), (480,320), (568,320),
                 (667,375), (844,390,47,0,21), (852,321,59,0,21), (932,430,59,0,21)):
        resize(*dims)
        side, top, bottom = dims[2:] or (0,0,0)
        # Playwright taps can silently scroll, so test actual visible centers.
        assert page.evaluate("""([side,top,bottom])=>{
          const pane=document.querySelector('.editPane');
          const controls=pane.querySelectorAll('#editor,.editor button,.sliders input');
          return layer.scrollHeight<=innerHeight+1 && [...controls].every(el=>{
            const r=el.getBoundingClientRect();
            if(!r.width||el.closest('.panels'))return true;
            return r.top>=top && r.bottom<=innerHeight-bottom+.5 && r.left>=side &&
              r.right<=innerWidth-side+.5 && el.contains(document.elementFromPoint(
                r.x+r.width/2,r.y+r.height/2));
          });
        }""", [side, top, bottom]), dims
        page.locator('.panelToggle').tap()
        menu = page.locator('.editPane .panelNav .panels').bounding_box()
        assert menu['y']+menu['height'] <= dims[1]-bottom+1, (dims, menu)
        page.locator('.panelToggle').tap()

    for w, h in ((390,844), (480,320), (568,320), (320,568)):
        resize(w,h)
        vertical_swipe()
        vertical_swipe(-12)
        x, y = center(TRACK)
        touch('Start', (x,y))
        # A short rail used to accelerate by 19 ticks in the last 2px.
        curve=[]
        for d in (8,36,38,40,42,44,46,48,50,52,54,56,58):
            touch('Move', (x+d,y))
            curve.append(state()[1].get('width',0)-1)
        assert curve[0]==3 and all(0<=b-a<=7 for a,b in zip(curve[1:],curve[2:])), (w, curve)
        touch('Move', (x+8,y-68))
        assert state()[1]['width']==4, state()
        touch('Cancel')
        assert state()==before
    resize(320, 400)
    vertical_swipe(25,-100)
    page.wait_for_function('layer.scrollTop>10')
    page.evaluate('layer.scrollTop=0')
    x,y=center('#editor')
    touch('Start', (x,y))
    for dy in range(20, 101, 20):
        touch('Move', (x,y-dy))
    touch('End')
    page.wait_for_function("layer.scrollTop>10")
    assert state() == before, state()
    resize(390, 844)
    assert page.evaluate("getComputedStyle(document.querySelector('#editor')).touchAction==='none'")
    page.locator('#editExpand').tap()
    page.wait_for_selector('.zoom-edit')
    vertical_swipe()
    vertical_swipe(-25, -100)
    # Start on the face and then touch a slider. This is the reverse order
    # of the control-first pinch tests in check_gestures.
    second = center(TRACK)
    touch('Start', (160,380))
    touch('Move', (190,380))
    touch('Start', (190,380), second)
    touch('Move', (145,362), (second[0]+20,second[1]+32))
    touch('End')
    assert state() == before, state()
    page.reload(wait_until='domcontentloaded')
    page.wait_for_selector('.zoom-edit #editor[data-ready]')
    assert state()[1] == state()[6] == before[1], state()
    # The old press-and-drift case jumped 71 ticks on a 568x320 screen.
    travel = []
    for w,h in [(568,320),(390,844)]:
        resize(w,h)
        x,y = center(TRACK)
        for delay, dx in ((40, 1), (40, 2), (430, 2), (430, 0)):
            touch('Start', (x+30,y))
            page.wait_for_timeout(delay)
            if dx:
                touch('Move', (x+30+dx,y))
            touch('End')
            assert state()[1] == before[1] and not state()[2], state()
        touch('Start', (x,y))
        touch('Move', (x+40,y))
        travel.append(state()[1]['width']-1)
        touch('Cancel')
        assert state()[1] == before[1], state()
    assert max(travel)-min(travel)<=8 and min(travel)>25, travel


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=os.getenv('BROWSER_CHANNEL'), args=['--enable-unsafe-swiftshader'])
        try:
            page = browser.new_page(viewport=dict(width=390,height=844), has_touch=True,
                                    offline=True, is_mobile=True, reduced_motion='reduce')
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            check(page)
            assert not errors, errors
            print('PASS ordinary interruptions, history, safe areas, reverse pinch, reload and short tracks')
        finally:
            browser.close()
