"""Check real hair eligibility at both the range and direct-sculpt entry points."""
from pathlib import Path
import os

from playwright.sync_api import sync_playwright


root = Path(__file__).resolve().parents[1]
url = next((root / 'dist').glob('*.html')).as_uri() + '?edit=full'


def send(event, *points):
    cdp.send('Input.dispatchTouchEvent', dict(
        type='touch' + event,
        touchPoints=[dict(id=i + 1, x=x, y=y) for i, (x, y) in enumerate(points)]))
    page.wait_for_timeout(60)


def tap(selector):
    page.locator(selector).first.tap()
    page.wait_for_timeout(90)


def open_face(face):
    page.evaluate("""id=>{
      close();active=faces[id];overlaySide=false;edit(null,true)
    }""", face)
    page.wait_for_selector(f'.zoom-edit #editor[data-ready="{face}"]')
    page.wait_for_timeout(200)


def group(index, disabled):
    tap('#editFineToggle')
    tap(f'[data-zoom-group="{index}"]')
    assert page.locator('.sliders .fineRow').count() == 3
    blocked = page.locator('.fineRow[data-unavailable]')
    keys = blocked.locator('input:disabled').evaluate_all('a=>a.map(i=>i.dataset.param)')
    assert set(keys) == set(disabled), (index, keys, disabled)
    assert blocked.locator('button:disabled').count() == 2 * len(keys)
    assert blocked.locator('output[aria-disabled=true]:not([tabindex])').count() == len(keys)
    for key in keys:
        # A disabled row should consume the tap without selecting the face.
        rect = page.locator(f'.fineRow:has([data-param="{key}"])').bounding_box()
        page.touchscreen.tap(rect['x'] + rect['width']/2, rect['y'] + rect['height']/2)
        assert page.evaluate('panelIndex') == index
        # A synthetic input must not bypass the same guard as the controls.
        value = page.locator(f'[data-param="{key}"]').evaluate("""el=>{
          el.value=82;el.dispatchEvent(new Event('input',{bubbles:true}));return el.value
        }""")
        assert value == '0', (key, value)
    assert page.evaluate('!Object.keys(draft).length&&!editStack.length')


def crown():
    # Choose a visible, non-background pixel on the current front or side
    # mesh, rather than assuming every portrait has the same framing.
    point = page.evaluate("""()=>{
      const c=document.querySelector('#editor'),r=c.getBoundingClientRect();
      for(let y=64;y<innerHeight-20;y+=10)for(let x=35;x<innerWidth-35;x+=10){
        if(document.elementFromPoint(x,y)!==c)continue;
        const hit=model.pick((x-r.x)/r.width,(y-r.y)/r.height,overlaySide);
        const move=sculptTarget(hit,overlaySide);
        if(!move||editZoom.background(hit,move[0],r.width))continue;
        if(move[0]==='发顶'||overlaySide&&move[1]==='hairBack')return [x,y];
      }
    }""")
    assert point, page.evaluate('[active.id,overlaySide,panelIndex]')
    return point


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel=os.getenv('BROWSER_CHANNEL'), headless=True, args=['--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport=dict(width=390, height=844), is_mobile=True,
                            has_touch=True, offline=url.startswith('file:'))
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    cdp = page.context.new_cdp_session(page)
    page.goto(url, wait_until='domcontentloaded')
    assert not errors, errors
    page.wait_for_selector('.zoom-edit #editor[data-ready]')
    open_face('M40')
    for side in (False, True):
        if side:
            tap('.zoom-edit .turn')
        group(19, ['hairPart', 'hairLine', 'hairBack'])
        group(18, ['hairLength', 'hairVolume', 'hairTop'])
        assert page.evaluate('overlaySide') == side
        x, y = crown()
        send('Start', (x, y))
        send('Move', (x + 30, y - 30))
        send('End')
        assert page.evaluate('!Object.keys(draft).length&&!editStack.length&&panelIndex===18')
    open_face('F39')
    group(19, ['hairPart'])
    group(18, ['hairLength'])
    x, y = crown()
    send('Start', (x, y))
    send('Move', (x + 35, y - 35))
    assert page.evaluate("draft.hairTop>0&&!draft.hairPart&&!pin.keys.includes('hairPart')")
    send('Cancel')
    assert page.evaluate('panelIndex===18&&!pin&&!Object.keys(draft).length')
    open_face('F10')
    group(18, [])
    assert not page.evaluate('overlaySide')
    r = page.locator('.sliders [data-param=hairLength]').bounding_box()
    send('Start', (r['x'] + r['width'] / 2, r['y'] + r['height'] / 2))
    assert page.evaluate('overlaySide')
    send('Cancel')
    assert page.evaluate('!overlaySide&&!Object.keys(draft).length&&!editStack.length')
    tap('.fineRow:has([data-param=hairLength]) [data-tick="1"]')
    assert page.evaluate('overlaySide&&draft.hairLength===1&&editStack.length===1')
    tap('.fineRow:has([data-param=hairLength]) [data-tick="-1"]')
    assert page.evaluate('!draft.hairLength')
    # The grip must avoid the actual landmark after clamping the image.
    for person in ('F143', 'F37'):
        open_face(person)
        group(2, [])
        grip = page.locator('#editFineMove')
        rect = grip.bounding_box()
        point = (rect['x'] + rect['width']/2, rect['y'] + rect['height']/2)
        before = page.locator('#editor').bounding_box()
        send('Start', point)
        send('Move', (195, 34))
        send('End')
        assert grip.bounding_box()['y'] < 90
        assert page.locator('#editor').bounding_box() == before
        for index in (18, 19):
            group(index, ['hairPart'] if person == 'F37' and index == 19 else [])
            assert page.evaluate("""async index=>{
              const [top,b,cx,eyes,,,lip]=active.row;
              const w=(await load(active.sheet)).naturalWidth/2;
              const c=document.querySelector('#editor'),r=c.getBoundingClientRect();
              const sy=eyes-(lip-eyes)*(index===18?1.18:1.04);
              const x=r.x+r.width*(cx-2)/(w-4), y=r.y+r.height*(sy-2)/(b-top-4);
              return c===document.elementFromPoint(x,y);
            }""", index), (person,index)
        grip.tap()
        assert page.locator('#editFineMove[data-moved]').count()==0
    # At 4x a generic shoulder crop misses both a left plait and a fringe.
    # Verify that actual changed pixels, not only the slider, are in frame.
    for person in ('F143','F19','F42','F136','F37','F10'):
        open_face(person)
        group(18, [])
        tap('#editTools')
        page.evaluate("""()=>{
          for(let i=0;i<6;i++)document.querySelector('#editZoomIn').click();
        }""")
        tap('#editTools')
        visible=page.evaluate("""()=>{
          editZoom.prepareParam('hairLength');
          const r=document.querySelector('#editor').getBoundingClientRect();
          const c=document.createElement('canvas');c.width=c.height=312;
          const ctx=c.getContext('2d',{willReadFrequently:true});
          const pixels=n=>{
            drawPortrait(c,model,overlaySide,{hairLength:n});
            return ctx.getImageData(0,0,312,312).data;
          };
          const a=pixels(-65),b=pixels(65);
          let changed=0;
          for(let y=0;y<312;y++)for(let x=0;x<312;x++){
            const sx=r.left+(x+.5)*r.width/312,sy=r.top+(y+.5)*r.height/312;
            if(sx<0||sx>=innerWidth||sy<0||sy>=innerHeight)continue;
            const j=4*(y*312+x);
            if(Math.abs(a[j]-b[j])+Math.abs(a[j+1]-b[j+1])+Math.abs(a[j+2]-b[j+2])>20)changed++;
          }
          return changed;
        }""")
        assert visible>60, (person,visible)
    assert not errors, errors
    print('PASS unavailable hair rows, crown drag, restricted axes and side-only ponytail')
    browser.close()
