"""Pinching across the editor controls must never save an accidental edit."""
from pathlib import Path
import os

from playwright.sync_api import sync_playwright


root = Path(__file__).resolve().parents[1]
url = next((root / 'dist').glob('*.html')).as_uri() + '?edit=full'


def send(event, *points):
    cdp.send('Input.dispatchTouchEvent', dict(
        type='touch' + event,
        touchPoints=[dict(id=i + 1, x=x, y=y) for i, (x, y) in enumerate(points)]))
    page.wait_for_timeout(55)


def center(selector):
    r = page.locator(selector).first.bounding_box()
    return (r['x'] + r['width'] / 2, r['y'] + r['height'] / 2)


def tap(selector):
    page.locator(selector).first.tap()
    page.wait_for_timeout(85)


def state():
    return page.evaluate("""()=>({
      draft, editStack, panelIndex, pin, overlaySide, saved:saved[active.id],
      stored:readState().edits[active.id],
      values:[...document.querySelectorAll('.sliders input')].map(i=>
        [i.dataset.param,i.value,i.nextElementSibling.textContent]),
      busy:!!(gesture||sliderStart||sliderTouch||editZoom.busy)
    })""")


def pinch(selector, *, hold=False, move=False, turn=False, handle=False):
    before = state()
    stage = page.locator('#editor')
    width = stage.bounding_box()['width']
    x, y = center(selector)
    send('Start', (x, y))
    if move:
        x += 34
        send('Move', (x, y))
    if handle:
        y += -85 if y > 422 else 85
        send('Move', (x, y))
        assert page.locator('#editFineMove[data-moved]').count() == 1
    if hold:
        page.wait_for_timeout(645)
    if move or hold:
        assert state()['draft'] != before['draft'], (selector, state())
    if turn:
        assert page.evaluate('overlaySide') != before['overlaySide']
    # Place the second contact on the opposite half of the picture.
    above = y > 422
    finger = (165, 280 if above else 550)
    send('Start', (x, y), finger)
    assert page.evaluate('editZoom.busy && !sliderTouch'), (selector, state())
    assert state()['draft'] == before['draft'], (selector, state())
    assert page.evaluate('overlaySide') == before['overlaySide']
    # Zoom inward when the camera is already near its maximum scale.
    dy = (-115 if above else 115) * (-1 if width > 1300 else 1)
    send('Move', (x, y), (finger[0], finger[1] + dy))
    send('End')
    page.wait_for_timeout(145)
    assert state() == before, (selector, before, state())
    assert abs(stage.bounding_box()['width'] - width) > 20, selector
    assert page.locator('.sliders [data-armed]').count() == 0
    assert page.locator('#editFineMove[data-moved]').count() == 0
    assert page.locator('.zoom-edit').is_visible()
    assert not page.locator('.zoomGroups').is_visible()
    tap('#editTools')
    tap('[data-zoom-part=face]')


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel=os.getenv('BROWSER_CHANNEL'), headless=True, args=['--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport=dict(width=390, height=844),
                            is_mobile=True, has_touch=True, offline=url.startswith('file:'))
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    cdp = page.context.new_cdp_session(page)
    page.goto(url, wait_until='domcontentloaded')
    assert not errors, errors
    page.wait_for_selector('.zoom-edit #editor[data-ready]')
    page.wait_for_timeout(220)
    row = '.sliders .fineRow:has([data-param=width]) '
    before = state()
    x, y = center(row + 'input')
    send('Start', (x, y))
    send('Move', (x + 35, y))
    assert state()['draft'] != before['draft']
    page.evaluate("window.dispatchEvent(new Event('blur'))")
    send('Move', (x + 49, y))
    send('End')
    assert state() == before, state()
    pinch(row + 'input', move=True)
    pinch(row + '[data-tick="1"]', hold=True)
    pinch(row + '[data-tick="-1"]')
    pinch(row + 'span')
    pinch('#editFineToggle')
    pinch('#editFineMove')
    pinch('#editFineMove', handle=True)
    tap('#editFineToggle')
    pinch('[data-zoom-group="3"]')
    tap('#editTools')
    pinch('#editPan')
    tap(row + '[data-tick="1"]')
    assert state()['draft'] == {'width': 1}
    tap(row + 'output')
    assert page.locator('.sliders [data-armed]').count() == 1
    pinch(row + 'output')
    pinch(row + 'input', move=True)
    tap('#editFineToggle')
    tap('[data-zoom-group="4"]')
    pinch('.sliders [data-param=pout]', move=True, turn=True)
    # Starting on the face must also restore a previous temporary pin,
    # not only a regular group, when the other finger hits a slider.
    page.touchscreen.tap(195, 517)
    page.wait_for_timeout(160)
    previous = state()
    assert previous['panelIndex'] == -1 and previous['pin']
    point = page.evaluate("""()=>{
      const c=document.querySelector('#editor'),r=c.getBoundingClientRect();
      for(let y=192;y<630;y+=20)for(let x=75;x<305;x+=20){
        if(document.elementFromPoint(x,y)!==c)continue;
        const hit=model.pick((x-r.x)/r.width,(y-r.y)/r.height,overlaySide);
        const name=sculptTarget(hit,overlaySide)?.[0];
        if(name&&name!==pin.label&&!editZoom.background(hit,name,r.width))return [x,y];
      }
    }""")
    assert point
    x, y = point
    send('Start', (x, y))
    send('Move', (x + 32, y + 23))
    assert state()['draft'] != previous['draft']
    slider = center('.sliders input')
    send('Start', (x + 32, y + 23), slider)
    send('Move', (x + 47, y + 17), slider)
    send('End')
    assert state() == previous, (state(), previous)
    tap('#editTools')
    tap('[data-zoom-part=face]')
    before = state()
    for end in ('cancel', 'blur', 'resize'):
        send('Start', (195, 517))
        send('Move', (228, 517))
        assert page.evaluate('gesture?.moved && panelIndex===-1')
        if end == 'blur':
            page.evaluate("window.dispatchEvent(new Event('blur'))")
        elif end == 'resize':
            page.set_viewport_size(dict(width=844, height=390))
            page.wait_for_timeout(225)
        send('Cancel' if end == 'cancel' else 'End')
        assert state() == before, (end, before, state())
    assert not errors, errors
    print('PASS control-first pinch, native range, repeat, labels, armed reset, angle, cancel, blur and rotation')
    browser.close()
