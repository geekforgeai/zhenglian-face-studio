"""Check menu targets, photo download, saved work controls and face selection."""
import base64
import os
from pathlib import Path

from playwright.sync_api import sync_playwright


SIZES = ((320, 568), (375, 667), (390, 844), (430, 932),
         (568, 320), (667, 375), (844, 390), (932, 430))

# A label can be visible outside its own button if flex has squeezed the row.
# Clicking a locator directly would hide that defect by targeting the button.
HIT_TEST = """() => {
  const list = document.querySelector('#hub .hub-list');
  const visible = list.getBoundingClientRect();
  const buttons = [...list.querySelectorAll('button.hub-line')].filter(b => b.offsetHeight);
  for (const button of buttons) {
    button.scrollIntoView({block:'center', behavior:'instant'});
    const row = button.getBoundingClientRect();
    if (row.height < 46 || row.top < visible.top-1 || row.bottom > visible.bottom+1)
      throw Error('clipped menu row: '+button.ariaLabel+' '+row.height);
    for (const selector of ['.hub-content b', '.hub-content svg']) {
      const r = button.querySelector(selector).getBoundingClientRect();
      const hit = document.elementFromPoint(r.x+r.width/2, r.y+r.height/2);
      if (!r.width || hit?.closest('button') !== button)
        throw Error('misdirected hit: '+button.ariaLabel+' '+selector);
    }
  }
  return buttons.length;
}"""

EXPORT_CHECK = """() => {
  const dialog = document.querySelector('#myExport');
  const frame = dialog.getBoundingClientRect();
  const button = document.querySelector('#myDownload');
  const rect = button.getBoundingClientRect();
  const preview = document.querySelector('#myPreview').getBoundingClientRect();
  return dialog.open && dialog.scrollHeight <= dialog.clientHeight + 1 &&
    rect.height >= 44 && rect.top >= Math.max(0, frame.top) &&
    rect.bottom <= Math.min(innerHeight, frame.bottom) &&
    rect.left >= frame.left && rect.right <= frame.right &&
    preview.width > 0 && preview.height > 0 &&
    document.elementFromPoint(rect.x+rect.width/2, rect.y+rect.height/2) === button;
}"""


def resize(page, width, height):
    page.set_viewport_size({"width": width, "height": height})
    page.wait_for_function("([w,h]) => innerWidth === w && innerHeight === h",
                           arg=[width, height])


def check_menu(page):
    page.locator("#calmHead .calmGrid").tap()
    for width, height in SIZES:
        resize(page, width, height)
        for tab, count in (("games", 8), ("make", 4), ("mine", 5)):
            page.locator(f"#hub [data-hub-tab={tab}]").tap()
            assert page.evaluate(HIT_TEST) == count, (width, height, tab)

    resize(page, 568, 320)
    page.locator("#hub [data-hub-tab=games]").tap()
    for key, after in (("blind", "#studio[data-mode=blind]"),
                       ("mysteryDay", ".md-dialog[open]")):
        label = page.locator(f"#hub [data-go={key}] .hub-content b")
        label.scroll_into_view_if_needed()
        r = label.bounding_box()
        page.touchscreen.tap(r["x"] + r["width"]/2, r["y"] + r["height"]/2)
        page.wait_for_selector(after)
        if key == "blind":
            page.locator("#calmHead .calmGrid").tap()


def check_export(page):
    # The built-in portrait keeps this a full import/export flow, offline.
    encoded = page.evaluate("""async () => {
      const f = faces.F147, img = await load(f.sheet), c = document.createElement('canvas');
      c.width = c.height = 624;
      CastingRenderer.open(img,true,f.row).draw(c.getContext('2d'),
        {x:0,y:0,w:624,h:624},false,{});
      return c.toDataURL('image/jpeg',.97).split(',')[1];
    }""")
    page.locator("#calmHead .calmGrid").tap()
    page.locator("#hub [data-hub-tab=make]").tap()
    page.locator("#myPick").tap()
    with page.expect_file_chooser() as chooser:
        page.locator("#mySelect").tap()
    chooser.value.set_files({"name": "builtin.jpg", "mimeType": "image/jpeg",
                             "buffer": base64.b64decode(encoded)})
    page.locator("#myFree").tap()
    resize(page, 568, 320)
    page.locator("#myFinish").tap()
    page.wait_for_selector("#myExport[open]")
    page.wait_for_function("document.querySelector('#myPreview').naturalWidth > 0")
    for width, height in SIZES:
        resize(page, width, height)
        assert page.evaluate(EXPORT_CHECK), (width, height)
    resize(page, 568, 320)
    with page.expect_download() as export:
        page.locator("#myDownload").tap()
    assert export.value.path().read_bytes().startswith(b"\x89PNG\r\n\x1a\n")


def check_saved_work(page):
    resize(page, 568, 320)
    page.locator("#calmHead .calmGrid").tap()
    page.locator("#hub [data-hub-tab=make]").tap()
    page.locator("#hub [data-go=free]").tap()
    page.wait_for_selector("#editor[data-ready]")
    page.locator('.sliders [data-tick="1"]:visible').first.tap()
    page.locator(".editPane [data-action=done]").tap()
    page.wait_for_selector(".workStage canvas[data-loaded]")
    cdp = page.context.new_cdp_session(page)
    sizes = SIZES + ((480, 320),)

    def device(width, height):
        resize(page, width, height)
        notch = width >= 844
        cdp.send("Emulation.setSafeAreaInsetsOverride", {"insets": {
            "left": 47 if notch else 0, "right": 47 if notch else 0,
            "bottom": 21 if notch else 0,
        }})

    # Locator.tap() can silently scroll an offscreen button into view. Test
    # hit ownership before using it, both here and in the picker below.
    for w, h in sizes:
        device(w, h)
        assert page.evaluate("""() => {
            const pane = document.querySelector('.workDetail');
            const pic = pane.querySelector('.workCompare').getBoundingClientRect();
            const tools = pane.querySelector('.workTools').getBoundingClientRect();
            if (innerWidth > innerHeight && (tools.left < pic.right || pic.height < 180)) return false;
            return [...pane.querySelectorAll('button')].every(b => {
                const r=b.getBoundingClientRect();
                return r.top>=0 && r.bottom<=innerHeight && r.height>=38 &&
                    b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
            });
        }"""), (w, h, "work controls")

    def swipe(dx, dy):
        rect = page.locator(".workCompare").bounding_box()
        for i in range(6):
            point = {"x": rect["x"] + rect["width"] * .78 + dx*i/5,
                     "y": rect["y"] + rect["height"] * .74 + dy*i/5, "id": 1}
            cdp.send("Input.dispatchTouchEvent", {
                "type": "touchMove" if i else "touchStart", "touchPoints": [point],
            })
            page.wait_for_timeout(30)
        cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})

    # Simulate a short portrait window with room to scroll. A vertical swipe
    # must leave the wipe at the original position, even if it began far away.
    device(320, 400)
    slider = page.locator("[data-work-split]")
    swipe(-3, -110)
    page.wait_for_function("document.querySelector('#overlay').scrollTop > 20")
    assert slider.input_value() == "50"
    device(568, 320)
    swipe(-140, 2)
    assert 20 <= int(slider.input_value()) <= 30
    page.locator(".workDetail .turn").tap()
    page.wait_for_selector(".workStage canvas[data-loaded]")
    assert 20 <= int(slider.input_value()) <= 30
    page.locator(".workModes [data-mode=pair]").tap()
    assert slider.is_hidden()
    page.locator("[data-action=resumeWork]").tap()
    page.wait_for_selector("#editor[data-ready]")
    page.locator("#switchPerson").tap()
    page.wait_for_selector("#grid canvas[data-loaded]")
    for w, h in sizes:
        device(w, h)
        assert page.evaluate("""() => {
            const photo = document.querySelector('#grid [data-view]');
            const r = photo.getBoundingClientRect();
            const row = [...document.querySelectorAll('#grid [data-view]')].filter(
                b => b.getBoundingClientRect().top === r.top);
            return (innerWidth <= innerHeight || row.length>=3) && r.bottom<=innerHeight &&
                row.every(b => {
                    const a=b.getBoundingClientRect();
                    return b.contains(document.elementFromPoint(a.x+a.width/2, a.y+a.height/2));
                });
        }"""), (w, h, "first portrait row")
    device(568, 320)
    page.locator("#bar [data-filter=F]").tap()
    page.locator("#search").fill("F139")
    page.wait_for_selector('#grid canvas[data-loaded=F139]')
    page.locator("#grid [data-view=F139]").tap()
    page.wait_for_selector("#editor[data-ready]")
    assert page.evaluate("active.id") == "F139"


def main():
    dist = Path(__file__).resolve().parents[1] / "dist"
    url = next(dist.glob("*.html")).as_uri()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=os.getenv("BROWSER_CHANNEL"),
                                    args=["--enable-unsafe-swiftshader"])
        errors = []
        for test in (check_menu, check_export, check_saved_work):
            page = browser.new_page(viewport={"width": 390, "height": 844},
                                    has_touch=True, is_mobile=True, offline=True,
                                    reduced_motion="reduce")
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(url, wait_until="domcontentloaded")
            page.wait_for_selector('#homeSpot .spot-game[data-spot-state="play"]')
            test(page)
            page.close()
        assert not errors, errors[:3]
        browser.close()
    print("PASS: menu targets, blind, daily, photo export, saved work gestures and face selection")


if __name__ == "__main__":
    main()
