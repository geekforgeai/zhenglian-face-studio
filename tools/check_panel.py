"""Test touch access under the default overlay and after parking it over an eye."""
from pathlib import Path
import os

from playwright.sync_api import sync_playwright


def check(page):
    session = page.context.new_cdp_session(page)

    def touch(event, *points):
        session.send("Input.dispatchTouchEvent", {
            "type": "touch" + event,
            "touchPoints": [dict(id=i+1, x=x, y=y) for i, (x, y) in enumerate(points)],
        })
        page.wait_for_timeout(50)

    def open_face(person):
        page.evaluate("""id=>{
          close();active=faces[id];overlaySide=false;edit(null,true);
        }""", person)
        page.wait_for_selector(f'.zoom-edit #editor[data-ready="{person}"]')
        page.wait_for_timeout(110)

    # Moving diagonally on the hair used to adjust chin length when controls
    # were visible. Use the exact display coordinates of both reproductions.
    for person, x, y in (("F37", 193, 213), ("M33", 195, 223)):
        open_face(person)
        before = page.locator("#editor").bounding_box()
        assert abs(before["width"] - 844) < 1
        for visible in (True, False):
            if not visible:
                page.locator("#editFineHide").tap()
            assert page.evaluate("([x,y])=>document.elementFromPoint(x,y).id==='editor'", [x,y]), person
            touch("Start", (x,y))
            touch("Move", (x+4,y+11))
            touch("Move", (x+11,y+28))
            values = page.evaluate("draft")
            assert list(values) == ["hairLine"] and values["hairLine"] < 0, (person, values)
            touch("Cancel")
            assert page.evaluate("!Object.keys(draft).length && !editStack.length")
            assert page.locator("#editor").bounding_box() == before

    page.set_viewport_size({"width": 393, "height": 852})
    session.send("Emulation.setSafeAreaInsetsOverride",
                 {"insets": {"top": 59, "bottom": 34, "left": 0, "right": 0}})
    open_face("F143")
    page.locator("#editFineToggle").tap()
    page.locator('[data-zoom-group="2"]').tap()
    page.evaluate("()=>{for(let i=0;i<6;i++)document.querySelector('#editZoomIn').click()}")
    assert page.locator("#editSwapEye").is_visible()
    grip = page.locator("#editFineMove")
    canvas = page.locator("#editor")
    before = canvas.bounding_box()
    assert abs(before["width"] - 393*4) < 1

    def park(y):
        g = grip.bounding_box()
        touch("Start", (g["x"] + g["width"]/2, g["y"] + g["height"]/2))
        touch("Move", (190, y))
        assert abs(grip.bounding_box()["y"] + 17 - y) < 2
        touch("End")
        page.wait_for_timeout(225)
        assert grip.get_attribute("data-moved") is not None
        assert canvas.bounding_box() == before
        assert page.evaluate("!Object.keys(draft).length && !editStack.length")
        return grip.bounding_box()["y"] + 17

    assert abs(park(572)-572) < 2  # a clear location must stay put
    assert abs(park(375)-375) > 40
    assert page.evaluate("""async()=>{
      const [top,bottom,cx,eyes,half]=active.row;
      const w=(await load(active.sheet)).naturalWidth/2-4,h=bottom-top-4;
      const c=document.querySelector('#editor'),r=c.getBoundingClientRect();
      return [.55,1,1.48].every(k=>document.elementFromPoint(
        r.x+(cx-k*half-2)*r.width/w,r.y+(eyes-2)*r.height/h)===c);
    }""")
    page.locator('.sliders [data-tick="1"]').first.tap()
    assert page.evaluate("draft.eyeH===1")
    assert canvas.bounding_box() == before
    grip.tap()
    assert grip.get_attribute("data-moved") is None

    session.send("Emulation.setSafeAreaInsetsOverride",
                 {"insets": {"top": 0, "bottom": 0, "left": 0, "right": 0}})
    page.set_viewport_size({"width": 480, "height": 320})
    open_face("F96")
    page.locator("#editTools").tap()
    assert page.evaluate("""()=>{
      const dock=document.querySelector('.zoomDock');
      const controls=document.querySelectorAll(
        '.zoomTools button,.zoomActions button,.sliders [data-tick]');
      return controls.length===15 && dock.scrollWidth<=dock.clientWidth &&
        Array.from(controls).every(b=>{
          const r=b.getBoundingClientRect();
          return r.width>=36&&r.height>=38&&b.contains(document.elementFromPoint(
            r.x+r.width/2,r.y+r.height/2));
        });
    }"""), "compact toolbar must leave both +/- buttons accessible"
    page.locator('.sliders [data-tick="-1"]').first.tap()
    assert page.evaluate('draft.width===-1')
    page.locator('#editTools').tap()
    page.locator('#revert').tap()
    assert page.evaluate('!draft.width')
    page.locator('#redo').tap()
    assert page.evaluate('draft.width===-1')
    page.locator('#revert').tap()

    # Pan a magnified eye behind the original slider location. Releasing
    # must move the overlay, not snap back or change the selected zoom.
    page.set_viewport_size({"width": 568, "height": 320})
    open_face("F143")
    page.locator('#editFineToggle').tap()
    page.locator('[data-zoom-group="2"]').tap()
    page.evaluate("()=>{for(let i=0;i<6;i++)document.querySelector('#editZoomIn').click()}")
    before = canvas.bounding_box()
    touch("Start", (117, 100), (173, 170))
    touch("Move", (197, 130), (253, 200))
    touch("Move", (277, 160), (333, 230))
    touch("End")
    after = canvas.bounding_box()
    assert abs(after['width'] - 1280) < 1 and abs(after['x']-before['x']-160) < 1
    assert page.evaluate("""async()=>{
      const [top,bottom,cx,eyes,half]=active.row;
      const w=(await load(active.sheet)).naturalWidth/2-4,h=bottom-top-4;
      const c=document.querySelector('#editor'),r=c.getBoundingClientRect();
      const pupils=[-1,1].map(s=>r.x+(cx+s*half-2)*r.width/w);
      const y=r.y+(eyes-2)*r.height/h;
      const center=pupils.sort((a,b)=>Math.abs(a-innerWidth/2)-Math.abs(b-innerWidth/2))[0];
      return Math.abs(center-innerWidth/2)<50 && [-35,0,35].every(dx=>
        document.elementFromPoint(center+dx,y)===c);
    }"""), "selected eye obscured after landscape pan"

    # Calibrated lock ends must be draggable even with labels displayed.
    # These test coordinates refer to the full square at 390px, not CSS.
    for width, height, inset in ((480, 270, 0), (480, 320, 0), (568, 320, 0), (844, 390, 59)):
        page.set_viewport_size({"width": width, "height": height})
        session.send("Emulation.setSafeAreaInsetsOverride", {"insets": {
            "top": 0, "bottom": 17 if inset else 0, "left": inset, "right": inset}})
        open_face("F142")
        r = canvas.bounding_box()
        for a, b in ((298, 285), (307, 281)):
            x = r["x"] + a * r["width"] / 390
            y = r["y"] + b * r["height"] / 390
            assert page.evaluate("([x,y])=>document.elementFromPoint(x,y)?.id==='editor'",
                                 [x, y]), (width, x, y)
            touch("Start", (x, y))
            touch("Move", (x, y+24))
            assert page.evaluate("draft.hairLength>0"), (width, a, page.evaluate("draft"))
            touch("Cancel")

    def size(w, h, side=0, top=0, bottom=0):
        page.set_viewport_size({"width": w, "height": h})
        session.send("Emulation.setSafeAreaInsetsOverride", {"insets": {
            "top": top, "bottom": bottom, "left": side, "right": side}})
        page.wait_for_timeout(105)

    # In the old crop these taps landed on ranges or the side-view button.
    # Check the actual touch, the angle and the durable draft, not only CSS.
    for person, viewport, x, y, label in (
        ("F143", (320, 568), 220, 221, "眉形"),
        ("F70", (480, 320), 123, 209, "嘴唇"),
        ("M39", (393, 750, 0, 59, 34), 175, 627, "嘴唇"),
        ("F17", (568, 320), 62, 42, "眉形"),
    ):
        size(*viewport)
        open_face(person)
        assert page.evaluate("([x,y])=>document.elementFromPoint(x,y).id==='editor'", [x, y]), person
        state = "[overlaySide, draft, editStack, readState().edits[active.id]]"
        before = page.evaluate(state)
        page.touchscreen.tap(x, y)
        page.wait_for_timeout(85)
        after = page.evaluate(state)
        assert after == before, (person, before, after)
        assert page.evaluate("pin?.label") == label, person

    # Changing the parameter group must leave the *next* target draggable,
    # even when its visible centre was under the grip, a tick or a range.
    for person, viewport, index, magnify, x, y, expected in (
        ("F143", (390, 844, 0, 47, 34), 17, False, 88, 219, "眉形"),
        ("F143", (390, 844, 0, 47, 34), 17, False, 302, 219, "眉形"),
        ("F143", (390, 844, 0, 47, 34), 2, False, 195, 650, "嘴唇"),
        ("F143", (844, 390, 47, 0, 21), 12, True, 562, 309, "眼睛"),
        ("F126", (568, 320), 12, True, 391, 245, "眼睛"),
        ("F143", (480, 320), 12, True, 379, 253, "眼睛"),
    ):
        size(*viewport)
        open_face(person)
        if magnify:
            page.evaluate("()=>{for(let i=0;i<6;i++)document.querySelector('#editZoomIn').click()}")
        page.locator("#editFineToggle").tap()
        page.locator(f'[data-zoom-group="{index}"]').tap()
        assert page.evaluate("([x,y])=>document.elementFromPoint(x,y).id==='editor'", [x, y]), (
            person, viewport, index)
        before = page.evaluate(state)
        page.touchscreen.tap(x, y)
        page.wait_for_timeout(80)
        assert page.evaluate(state) == before, (person, viewport, index)
        assert page.evaluate("pin?.label") == expected, (person, viewport, index)

    size(390, 844, 0, 47, 34)
    open_face("M15")
    assert page.evaluate("document.elementFromPoint(128,262).id==='editor'")
    open_face("F143")
    page.locator("#editFineToggle").tap()
    page.locator('[data-zoom-group="3"]').tap()
    assert page.evaluate("document.elementFromPoint(195,715).id==='editor'")
    before = page.evaluate(state)
    touch("Start", (195, 715))
    touch("Move", (231, 710))
    assert page.evaluate("pin?.label==='下巴' && Object.keys(draft).length>0"), page.evaluate("draft")
    touch("Cancel")
    assert page.evaluate(state) == before

    # Landscape in-app browsers can leave little room above the home bar.
    # Save must be visible without scrolling, including with larger text.
    for viewport in ((844, 255, 47, 0, 21), (568, 235), (320, 568), (390, 844, 0, 47, 34)):
        size(*viewport)
        open_face("F143")
        page.evaluate("document.body.style.webkitTextSizeAdjust='150%'")
        assert page.evaluate("""()=>[...document.querySelectorAll('.fineRow span')].every(label=>{
          const text=document.createRange();
          text.selectNodeContents(label);
          const minus=label.nextElementSibling.getBoundingClientRect();
          return text.getBoundingClientRect().right<=minus.left+minus.width/2-12;
        })"""), viewport
        page.evaluate("document.body.style.webkitTextSizeAdjust='130%'")
        page.locator("#editTools").tap()
        assert page.evaluate("""()=>{
          const dock=document.querySelector('.zoomDock'),box=dock.getBoundingClientRect();
          return [...dock.querySelectorAll('.zoomActions button,.zoomTools button')].every(el=>{
            const r=el.getBoundingClientRect();
            return r.top>=box.top && r.bottom<=box.bottom && el.scrollWidth<=el.clientWidth+1 &&
              el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
          });
        }"""), viewport
        page.evaluate("document.body.style.webkitTextSizeAdjust=''")

    # When the space above the eyebrows is tight, keep the grip beside
    # the tracks. Dropping it on the face must not cover the fringe.
    size(320, 568)
    open_face("M154")
    g = grip.bounding_box()
    assert g["height"] > g["width"] >= 34
    x = g["x"] + g["width"] / 2
    touch("Start", (x, g["y"] + g["height"] / 2))
    touch("Move", (x, 320))
    touch("End")
    page.wait_for_timeout(220)
    assert page.evaluate("""async()=>{
      const c=document.querySelector('#editor'),r=c.getBoundingClientRect();
      const [a,b,cx,e,,,l]=active.row,w=(await load(active.sheet)).naturalWidth/2;
      const y=e+CastingRenderer.fringeFocus(active)*(l-e);
      return document.elementFromPoint(r.x+(cx-2)*r.width/(w-4),r.y+(y-2)*r.height/(b-a-4))===c;
    }""")
    grip.tap()
    assert grip.get_attribute("data-moved") is None

    # Keep the chosen detail at 4x, including when the safe area changes
    # separately from the window and the controls change sides.
    for group in (17, 18, 19):
        size(390, 844, 0, 47, 34)
        open_face("M38")
        page.locator("#editFineToggle").tap()
        page.locator(f'[data-zoom-group="{group}"]').tap()
        page.evaluate("()=>{for(let i=0;i<6;i++)document.querySelector('#editZoomIn').click()}")
        for viewport in ((390, 844, 0, 47, 34), (844, 390), (844, 390, 47, 0, 21)):
            size(*viewport)
            assert page.evaluate("""async group=>{
              const [t,b,cx,y,,,lip]=active.row,w=(await load(active.sheet)).naturalWidth/2;
              const c=document.querySelector('#editor'),r=c.getBoundingClientRect();
              const level=group===17?lip+.49*(lip-y):group===18?y-1.18*(lip-y):
                y+CastingRenderer.fringeFocus(active)*(lip-y);
              return Math.abs(r.width-4*Math.min(innerWidth,innerHeight))<1 &&
                document.elementFromPoint(r.x+(cx-2)*r.width/(w-4),
                  r.y+(level-2)*r.height/(b-t-4))===c && !Object.keys(draft).length;
            }""", group), (group, viewport)


if __name__ == "__main__":
    url = next((Path(__file__).resolve().parents[1] / "dist").glob("*.html")).as_uri()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=os.getenv("BROWSER_CHANNEL"),
                                     args=["--enable-unsafe-swiftshader"])
        page = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True,
                                has_touch=True, offline=True)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(url + "?edit=full", wait_until="domcontentloaded")
        page.wait_for_selector(".zoom-edit #editor[data-ready]")
        check(page)
        assert not errors, errors
        browser.close()
        print("PASS: fringe, panel parking, 4x pan and rotation, compact tools and safe touches")
