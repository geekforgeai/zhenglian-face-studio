"""Measure actual touch travel, end stops, cancellation and fringe picking."""
import os
from pathlib import Path

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
URL = next((ROOT / "dist").glob("*.html")).as_uri() + "?edit=full"
WIDTH = '.sliders input[data-param="width"]'


def check(page):
    session = page.context.new_cdp_session(page)

    def touch(event, *points):
        session.send("Input.dispatchTouchEvent", {
            "type": "touch" + event,
            "touchPoints": [dict(id=i+1, x=x, y=y) for i, (x, y) in enumerate(points)],
        })
        page.wait_for_timeout(30)

    def open_face(person):
        page.evaluate("""id=>{
          close();active=faces[id];overlaySide=false;edit(null,true);
        }""", person)
        page.wait_for_selector(f'.zoom-edit #editor[data-ready="{person}"]')
        page.wait_for_timeout(120)

    def sample():
        return page.evaluate("""()=>{
          const input=document.querySelector('.sliders input[data-param="width"]');
          return [draft.width||0, input.valueAsNumber, Number(input.nextElementSibling.textContent)];
        }""")

    slider = page.locator(WIDTH)
    page.goto(URL, wait_until="domcontentloaded")
    page.wait_for_selector(".zoom-edit #editor[data-ready]")
    for w, h in ((390, 844), (320, 568), (430, 932), (844, 390), (568, 320)):
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_timeout(140)
        open_face("F143")
        r = slider.bounding_box()
        x, y = r["x"] + r["width"]/2, r["y"] + r["height"]/2
        for sign in (1, -1):
            # Straddling the old 12.5px threshold must not change the result.
            # A long drag that comes back to the initial point is not a tap.
            for offset in (12, 13, 22, 26):
                start = x + sign*offset
                touch("Start", (start, y))
                assert sample() == [0]*3, (w, offset, sample())
                touch("Move", (start + sign*4, y))
                assert sample() == [sign]*3, (w, offset, sample())
                touch("Move", (start, y))
                touch("End")
                assert sample() == [0]*3 and page.evaluate("!editStack.length")
            touch("Start", (x, y))
            for distance, expected in ((1, 0), (2, 0), (4, 1), (8, 3), (12, 5)):
                touch("Move", (x + sign*distance, y))
                assert sample() == [sign*expected]*3, (w, distance, sample())
            touch("Move", (x + sign*(r["width"]/2+6), y))
            assert sample() == [100*sign]*3, (w, sample())
            touch("Move", (x, y))
            assert sample() == [0]*3
            touch("Cancel")
            assert page.evaluate("!sliderTouch && !editStack.length && !draft.width")
        # Moving outside the thumb's original bounds must remain one edit.
        touch("Start", (x, y))
        for d in (5, 11, 30, 12):
            touch("Move", (x+d, y))
        touch("End")
        page.wait_for_timeout(80)
        assert sample() == [5]*3, (w, sample())
        assert page.evaluate("editStack.length===1 && readState().edits[active.id].width===5")
        page.locator("#editTools").tap()
        page.locator("#revert").tap()
        assert sample() == [0]*3
        assert page.evaluate("!editStack.length && !readState().edits[active.id]?.width")
        page.locator("#redo").tap()
        assert sample() == [5]*3
        assert page.evaluate("!redoStack.length && readState().edits[active.id].width===5")
        page.locator("#revert").tap()
    # Track taps are provisional until release. Cancellation preserves redo.
    page.set_viewport_size({"width": 390, "height": 844})
    open_face("F143")
    r = slider.bounding_box()
    xt, yt = r["x"] + r["width"]*.8, r["y"] + r["height"]/2
    touch("Start", (xt, yt))
    assert sample() == [0]*3
    touch("Cancel")
    assert sample() == [0]*3
    slider.press("ArrowRight")
    assert sample() == [1]*3
    slider.press("ArrowLeft")
    assert sample() == [0]*3
    r = slider.bounding_box()
    touch("Start", (xt, yt))
    assert sample() == [0]*3
    touch("End")
    assert sample()[0] > 50
    jumped = sample()
    page.locator("#editShrink").tap()
    page.locator("#revert").tap()
    assert sample() == [0]*3
    page.locator("#redo").tap()
    assert sample() == jumped
    page.locator("#reset").tap()
    assert sample() == [0]*3
    page.locator("#revert").tap()
    assert sample() == jumped
    page.locator("#revert").tap()
    assert sample() == [0]*3
    slider.press("ArrowRight")
    assert sample() == [1]*3 and page.locator("#redo").is_disabled()
    for key, expected in (("ArrowRight", 2), ("Control+z", 1), ("Control+z", 0),
                          ("Control+Shift+z", 1), ("Control+y", 2), ("ArrowLeft", 1)):
        page.keyboard.press(key)
        assert sample() == [expected]*3, (key, sample())
        assert slider.evaluate("input=>document.activeElement===input")
    # A pull on the lower edge of a fringe must not reshape the forehead.
    open_face("F120")
    page.locator("#editFineHide").tap()
    x, y = page.evaluate("""async()=>{
      const r=document.querySelector('#editor').getBoundingClientRect();
      const [a,b,c,e,,,l]=active.row, w=(await load(active.sheet)).naturalWidth/2;
      const scale=Math.min(w/512*1.05,Math.max(w/512*.46,(l-e)/184));
      return [r.x+r.width*(c-2)/(w-4),r.y+r.height*(e-125*scale-2)/(b-a-4)];
    }""")
    touch("Start", (x, y))
    touch("Move", (x, y+30))
    assert page.evaluate("pin.label==='发际' && draft.hairLine<0 && !draft.forehead")
    touch("Cancel")
    assert page.evaluate("!Object.keys(draft).length && !editStack.length")


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            channel=os.getenv("BROWSER_CHANNEL"), headless=True, args=["--enable-unsafe-swiftshader"])
        errors = []
        try:
            page = browser.new_page(
                viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, offline=True)
            page.on("pageerror", lambda e: errors.append(str(e)))
            check(page)
            assert not errors, errors
            print("PASS relative drag, travel, undo/redo, keyboard, released track taps and fringe drag")
        finally:
            browser.close()
