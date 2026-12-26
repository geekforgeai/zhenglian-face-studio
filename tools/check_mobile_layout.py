"""Check menu target ownership and the photo download action on small viewports."""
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


def main():
    dist = Path(__file__).resolve().parents[1] / "dist"
    url = next(dist.glob("*.html")).as_uri()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=os.getenv("BROWSER_CHANNEL"),
                                    args=["--enable-unsafe-swiftshader"])
        errors = []
        for test in (check_menu, check_export):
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
    print("PASS: 8 viewports, menu icon and label targets, blind, daily and photo export")


if __name__ == "__main__":
    main()
