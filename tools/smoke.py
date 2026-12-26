"""Run mobile, offline regressions on the packaged game with a fresh browser profile."""
import argparse
import base64
from pathlib import Path

from playwright.sync_api import sync_playwright


def check(ok, message):
    if not ok:
        raise AssertionError(message)


def check_game_and_photo(page, url):
    page.goto(url + "?spot=single", wait_until="domcontentloaded")
    board = page.locator("#homeSpot .spot-game")
    page.wait_for_selector("#homeSpot .spot-game[data-spot-state=play]")
    check(board.get_attribute("data-spot-misses") == "0", "New game already has misses")
    page.locator("#homeSpot [data-spot=photo]").tap(position={"x": 15, "y": 15})
    page.wait_for_selector("#homeSpot [data-spot-misses='1']")

    # Render a known character to exercise the real file input without reading
    # any player photo. A successful detection requires the offline WASM/model.
    encoded = page.evaluate("""async () => {
        const f=faces.F147, img=await load(f.sheet), c=document.createElement('canvas');
        c.width=c.height=624;
        CastingRenderer.open(img,true,f.row).draw(c.getContext('2d'),
          {x:0,y:0,w:624,h:624},false,{});
        return c.toDataURL('image/jpeg',.97).split(',')[1];
    }""")
    page.locator(".calmGrid").tap()
    page.locator("[data-hub-tab=make]").tap()
    page.locator("#myPick").tap()
    with page.expect_file_chooser() as chooser:
        page.locator("#mySelect").tap()
    chooser.value.set_files({"name": "builtin.jpg", "mimeType": "image/jpeg",
                             "buffer": base64.b64decode(encoded)})
    page.wait_for_selector("#myFree:enabled")
    check(page.locator("#myCalib").inner_text() == "已自动定位五官" and
          page.locator("[data-pin]").count() == 9, "Offline landmark detection failed")
    page.locator("#myFree").tap()
    check(page.locator("#myGroups button").count() == 20, "Missing photo controls")
    page.locator("#myHome").tap()
    page.locator("#myYes").tap()
    page.wait_for_function("!myFile.value && myPhoto.width===1 && !myPreview.getAttribute('src')")
    print("PASS: missed tap, built-in photo, offline detection and photo cleanup", flush=True)


def check_editor(page, url):
    page.goto(url + "?edit=full", wait_until="domcontentloaded")
    page.wait_for_selector(".zoom-edit #editor[data-ready]")
    groups = page.evaluate("columns.map(g=>g.params.map(([k])=>k))")
    keys = {k for group in groups for k in group}
    check(len(groups) == 20 and all(len(g) == 3 for g in groups) and len(keys) == 60,
          "Expected 20 groups and 60 distinct controls")
    person = page.evaluate("active.id")
    width = page.locator("#editor").bounding_box()["width"]
    for i, group in enumerate(groups):
        page.locator("#editFineToggle").tap()
        page.locator(f'[data-zoom-group="{i}"]').tap()
        sliders = page.locator(".zoom-edit .sliders input:visible")
        check(sliders.evaluate_all("es=>es.map(e=>e.dataset.param)") == group,
              f"Missing controls in group {i}")
        for j, key in enumerate(group):
            slider = page.locator(f'.sliders input[data-param="{key}"]')
            rect = slider.bounding_box()
            sign = 1 if (i + j) % 2 == 0 else -1
            slider.tap(position={"x": rect["width"] * (.5 + sign * .19), "y": rect["height"] / 2})
            value = int(slider.input_value())
            check(sign * value > 10, f"Touch on {key} did not adjust the slider")
            page.wait_for_function("""([k,v]) => draft[k]===v &&
                readState().edits[active.id]?.[k]===v && visibleFrom(k,overlaySide)""", arg=[key, value])
        check(page.locator("#editor").bounding_box()["width"] >= width - 1,
              f"Fullscreen canvas shrank on group {i}")
    saved = page.evaluate("draft")
    check(set(saved) >= keys, "Not all edited parameters survived group changes")
    page.locator("#editShrink").tap()
    page.locator(".editPane [data-action=done]").tap()
    page.wait_for_function("currentView==='work'")
    check(page.evaluate("workShown.p") == saved, "Saved work differs from the draft")
    page.reload(wait_until="domcontentloaded")
    page.wait_for_selector(".zoom-edit #editor[data-ready]")
    work = page.evaluate("readAlbum()[0]")
    check(work["id"] == person and work["p"] == saved, "Work did not survive a reload")
    print("PASS: 20 groups, 60 touch controls, automatic camera, saved work and reload", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dist", type=Path, nargs="?", default=Path("dist"))
    parser.add_argument("--channel", help="Use an installed browser, e.g. chrome")
    args = parser.parse_args()
    files = list(args.dist.glob("*.html"))
    check(len(files) == 1, f"Expected one offline HTML file in {args.dist}")
    url = files[0].resolve().as_uri()
    errors, external = [], []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=args.channel, headless=True,
                                     args=["--enable-unsafe-swiftshader"])
        try:
            for test in (check_game_and_photo, check_editor):
                page = browser.new_page(viewport={"width": 390, "height": 844}, offline=True,
                                        is_mobile=True, has_touch=True, reduced_motion="reduce")
                page.set_default_timeout(30000)
                page.on("pageerror", lambda e: errors.append(str(e)[:300]))
                page.on("request", lambda r: external.append(r.resource_type)
                        if not r.url.startswith(("file:", "blob:", "data:")) else None)
                try:
                    test(page, url)
                finally:
                    page.close()
                    check(not external, f"Offline game attempted external requests: {external}")
                    check(not errors, f"Page errors: {errors}")
        finally:
            browser.close()


if __name__ == "__main__":
    main()
