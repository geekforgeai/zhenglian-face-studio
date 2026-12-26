"""Check real DOM hit targets after framing, reflow, hide/restore and undo."""
from pathlib import Path
import os

from playwright.sync_api import sync_playwright


# Read the tile landmarks from the game and project them independently of
# the camera. Count an occlusion even if the actual control is transparent.
BATCH = """async ids => {
  const failures=[];
  for(const id of ids) {
    const f=faces[id], img=await load(f.sheet);
    close();active=f;overlaySide=false;edit(null,true);
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const c=document.querySelector('#editor');
    if(c?.dataset.ready!==id)throw new Error('not ready '+id);
    const [top,bottom,cx,y,half,nose,lips]=f.row;
    const w=(img.naturalWidth>>1)-4,h=bottom-top-4;
    function clear(a,b){
      const r=c.getBoundingClientRect();
      const x0=r.x+(a-2)*r.width/w,y0=r.y+(b-2)*r.height/h;
      return document.elementFromPoint(x0,y0)===c;
    }
    function choose(index){
      document.querySelector('#editFineToggle').click();
      document.querySelector('[data-zoom-group="'+index+'"]').click();
    }
    const check=(ok,name)=>{if(!ok)failures.push([id,name,innerWidth,innerHeight])};
    check(clear(cx,lips+.49*(lips-y)),'chin');
    check(clear(cx,lips),'lips');
    check(clear(cx,nose),'nose');
    check([-1,1].every(s=>clear(cx+s*half,y-.31*(lips-y))),'both brows');
    if(CastingRenderer.isFringe(f))
      check(clear(cx,y+CastingRenderer.fringeFocus(f)*(lips-y)),'fringe');
    // A transparent header still captures a touch even when its glyph is
    // well above the pupil. Check the default crop, before picking a group.
    const pupils=()=>[-1,1].every(s=>clear(cx+s*half,y));
    check(pupils(),'overview eyes');
    document.querySelector('#editFineHide').click();
    check(pupils(),'overview eyes without sliders');
    document.querySelector('#editFineHide').click();
    choose(18);
    check(clear(cx,y-1.18*(lips-y)),'crown');
    choose(2);
    if(innerHeight>innerWidth)check([-1,1].every(s=>clear(cx+s*half,y)),'normal eyes');
    const btn=document.querySelector('#editSwapEye');
    for(let i=0;i<7;i++)document.querySelector('#editZoomIn').click();
    choose(2);
    editZoom.prepareParam('tilt');
    const checkEye=s=>[.55,1,1.48].every(f=>clear(cx+s*f*half,y));
    const first=checkEye(-1)?-1:1;
    check(checkEye(first),'first eye and outer corner');
    check(!btn.hidden,'swap available');
    if(!btn.hidden){
      const b=btn.getBoundingClientRect();
      check(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)===btn,'swap hit');
      btn.click();
      check(checkEye(-first),'other eye and outer corner');
    }
    const size=()=>c.getBoundingClientRect().width/Math.min(innerWidth,innerHeight);
    check(Math.abs(size()-4)<.001,'kept 4x');
    for(let i=0;i<9;i++)document.querySelector('#editZoomOut').click();
    check(Math.abs(size()-1)<.001,'can zoom back out');
    check(!Object.keys(draft).length&&!editStack.length,'no edits');
  }
  return failures;
}"""


def test_restore(page):
    page.evaluate("()=>{close();active=faces.F37;overlaySide=false;edit(null,true)}")
    page.wait_for_selector('#editor[data-ready="F37"]')

    def tap(selector):
        page.locator(selector).tap()

    def select(group):
        tap('#editFineToggle')
        tap(f'[data-zoom-group="{group}"]')

    def check():
        # The fringe and crown must stay accessible after each state transition.
        assert page.evaluate("""async()=>{
          const [t,b,cx,y,,,lip]=active.row,w=(await load(active.sheet)).naturalWidth/2;
          const c=document.querySelector('#editor'),r=c.getBoundingClientRect();
          return [1.18,.68].every(f=>document.elementFromPoint(
            r.x+r.width*(cx-2)/(w-4),r.y+r.height*(y-f*(lip-y)-2)/(b-t-4))===c);
        }""")

    select(2)
    rect = page.locator('#editFineMove').bounding_box()
    page.mouse.move(rect['x'] + rect['width']/2, rect['y'] + rect['height']/2)
    page.mouse.down()
    page.mouse.move(180, 42, steps=5)
    page.mouse.up()
    assert page.locator('#editFineMove').bounding_box()['y'] <= 60
    select(18)
    check()
    tap('#editFineHide')
    tap('#editFineHide')
    check()
    tap('.fineRow:has([data-param=hairTop]) [data-tick="1"]')
    tap('#editTools')
    tap('#revert')
    tap('#editTools')
    check()
    assert page.evaluate("Object.keys(draft).length===0 && editStack.length===0")


def test_pan_and_stroke(page):
    """A real pinch pan should not snap back or leave a stale eye switch."""
    cdp = page.context.new_cdp_session(page)

    def touch(kind, *points):
        cdp.send('Input.dispatchTouchEvent', dict(
            type='touch' + kind,
            touchPoints=[dict(id=i + 1, x=x, y=y) for i, (x, y) in enumerate(points)]))
        page.wait_for_timeout(45)

    def reset():
        page.evaluate("""()=>{ close();active=faces.F143;overlaySide=false;edit(null,true) }""")
        page.wait_for_selector('#editor[data-ready="F143"]')
        page.locator('#editFineToggle').tap()
        page.locator('[data-zoom-group="2"]').tap()
        page.evaluate("""()=>{for(let i=0;i<6;i++)document.getElementById('editZoomIn').click()}""")
        assert page.locator('#editSwapEye').is_visible()

    reset()
    stage = page.locator('#editor')
    btn = page.locator('#editSwapEye')
    btn.tap()
    old = stage.bounding_box()['x']
    touch('Start', (95, 345), (134, 525))
    touch('Move', (210, 345), (249, 525))
    touch('Move', (305, 345), (344, 525))
    before = stage.bounding_box()['x']
    touch('End')
    assert before - old > 160
    assert abs(before - stage.bounding_box()['x']) < 1
    assert '看右眼' in btn.inner_text()
    assert page.evaluate('!editStack.length && !Object.keys(draft).length')
    reset()
    touch('Start', (180, 255))
    touch('Move', (208, 268))
    touch('End')
    assert page.evaluate('panelIndex===-1 && !!draft.temple')
    assert not btn.is_visible()


def main():
    dist = Path(__file__).resolve().parents[1] / 'dist'
    url = next(dist.glob('*.html')).as_uri() + '?edit=full'
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=os.getenv('BROWSER_CHANNEL'),
                                    args=['--enable-unsafe-swiftshader'])
        page = browser.new_page(viewport={'width': 390, 'height': 844},
                                is_mobile=True, has_touch=True, offline=True)
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(url, wait_until='domcontentloaded')
        page.wait_for_selector('.zoom-edit #editor[data-ready]')
        ids = page.evaluate("records.map(f=>f.id)")
        assert len(set(ids)) == 308
        test_restore(page)
        test_pan_and_stroke(page)
        # The last drag is an intentional edit. Test a clean editor below.
        page.evaluate("()=>{resetAll();close()}")
        failures = []
        cdp = page.context.new_cdp_session(page)
        for w, h, inset, top, bottom in [
                (390, 844, 0, 0, 0), (320, 568, 0, 0, 0), (568, 320, 0, 0, 0),
                (480, 320, 0, 0, 0), (667, 375, 0, 0, 0), (852, 393, 59, 0, 21),
                (390, 844, 0, 47, 34), (393, 750, 0, 59, 34)]:
            page.set_viewport_size({'width': w, 'height': h})
            cdp.send('Emulation.setSafeAreaInsetsOverride', {'insets': {
                'left': inset, 'right': inset, 'top': top, 'bottom': bottom}})
            page.wait_for_timeout(120)
            sample = ids if w in (390, 568) and not top else [
                'F143', 'F154', 'F37', 'F19', 'F96', 'F139', 'M38', 'M154', 'M01', 'M40',
                'F17', 'M39', 'F70', 'F142']
            for i in range(0, len(sample), 16):
                failures += page.evaluate(BATCH, sample[i:i+16])
        assert not errors, errors[:3]
        assert not failures, (len(failures), failures[:14])
        print('PASS: 308 portrait and landscape faces, brows, lips, fringe, crown, 4x eye switching and panel restore')
        browser.close()


if __name__ == '__main__':
    main()
