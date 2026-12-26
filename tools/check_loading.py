"""Exercise the Pages build against local responses and deterministic network faults."""
import argparse
import json
import os
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
BASE = "https://example.test/zhenglian-face-studio/"


def check(page, web):
    errors, requested, held = [], [], []
    hold = ""
    model = "landmarks-v17.js"

    def serve(route):
        request = route.request
        if request.method != "GET" or not request.url.startswith(BASE):
            errors.append((request.method, request.url[:90]))
            return route.abort()
        path = urlsplit(request.url[len(BASE):]).path or "index.html"
        requested.append(path)
        if hold and path.startswith(hold) and "?retry=" not in request.url:
            held.append(route)
            return
        route.fulfill(path=web / path)

    def release():
        while held:
            held.pop().abort()

    def pending(count):
        # DOM state may precede delivery of network events to Python.
        for _ in range(150):
            if len(held) >= count:
                break
            page.wait_for_timeout(20)
        assert len(held) == count, requested

    page.route("**/*", serve)
    page.on("pageerror", lambda e: errors.append(str(e)[:200]))
    page.set_default_timeout(20000)
    edit = BASE + "?edit=full"
    page.goto(edit, wait_until="domcontentloaded")
    page.wait_for_selector('.zoom-edit #editor[data-ready="F143"]')
    assert page.evaluate("rivals") == json.loads(
        (ROOT / "source/matchups.json").read_text(encoding="utf-8-sig"))
    assert page.evaluate("!homeGames.size && records.length===308")
    first = page.evaluate("'cards/picture-'+faces.F143.sheet+'.webp'")
    assert requested == ["index.html", first], requested

    # Leave two thumbnails pending indefinitely. Neither the search nor
    # opening the selected person should wait for either response.
    page.locator("#editTools").tap()
    hold = "cards/"
    page.locator("#zoomChange").tap()
    page.wait_for_function("activeLoads===2")
    pending(2)
    hold = ""
    page.locator("#search").fill("F70")
    page.locator('[data-view="F70"]').tap()
    page.wait_for_selector('.zoom-edit #editor[data-ready="F70"]')
    assert page.evaluate("!homeGames.size && activeLoads===0 && waitingSheets.size===0")
    release()
    assert page.evaluate("!document.querySelector('#retryEdit:not([hidden])')")
    print("PASS: one initial portrait, intact opponents, stalled thumbnails skipped")

    # Returning players must see only their recent portrait. Leave that
    # request pending while retrying and reject the stale response last.
    hold = "cards/"
    requested.clear()
    page.reload(wait_until="domcontentloaded")
    page.wait_for_selector("#retryEdit button")
    sheet = page.evaluate("'cards/picture-'+faces.F70.sheet+'.webp'")
    assert requested == ["index.html", sheet], requested
    # A coalesced consumer (for instance, a background puzzle) should
    # receive the successful response, too, even though we retry mid-flight.
    page.evaluate("()=>{window.shared=load(faces.F70.sheet).then(img=>!!img)}")
    hold = ""
    page.locator("#retryEdit button").tap()
    page.wait_for_selector('.zoom-edit #editor[data-ready="F70"]')
    assert page.evaluate("window.shared")
    release()
    page.locator("#editShrink").tap()
    page.locator(".editPane .back").tap()
    page.wait_for_selector("#homeSpot [data-spot-state=play]")
    assert page.evaluate("homeGames.size===1")
    print("PASS: recent portrait, slow connection retry and deferred home puzzle")

    page.locator(".calmGrid").tap()
    page.locator("[data-hub-tab=make]").tap()
    page.locator("#myPick").tap()
    assert model not in requested
    hold = model
    page.locator("#mySample").tap()
    page.wait_for_selector("#modelProgress")
    pending(1)
    assert page.locator("#modelProgress").evaluate("e=>e.value") == 0
    assert requested.count(model) == 1
    release()
    page.wait_for_selector("#myRetry")
    assert page.locator("#myRetry").inner_text() == "重试定位"
    hold = ""
    page.locator("#myRetry").tap()
    page.wait_for_selector("#mySmart:enabled")
    assert page.locator("#modelProgress").evaluate("e=>e.value===100 && e.hidden")
    assert page.locator("#myCalib").inner_text() == "已自动定位五官"
    assert requested.count(model) == 2
    assert not errors, errors
    print("PASS: on-demand download, progress and retry on the same photo without uploading")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("web", type=Path, nargs="?", default=ROOT / "dist/web")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=os.getenv("BROWSER_CHANNEL"),
                                     args=["--enable-unsafe-swiftshader"])
        try:
            check(browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True,
                                   has_touch=True, reduced_motion="reduce"), args.web)
        finally:
            browser.close()
