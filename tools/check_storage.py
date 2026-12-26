"""Exercise offline save/recovery flows with mobile input and shared storage."""
import os
from pathlib import Path
import sys

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
PLUS = '.sliders [data-tick="1"]'
DONE = '.editPane [data-action=done]'
WORK = '.workStage canvas[data-loaded]'
TRIALS = "JSON.parse(sessionStorage.getItem(storeKey+'.seedTrials')||'[]')"


def tap(page, selector):
    page.locator(selector).first.tap()


def ready(page, who='F143', full=False):
    target = '.zoom-edit ' if full else ''
    page.wait_for_selector(target+f'#editor[data-ready="{who}"]')


def reload(page, who='F143'):
    page.reload(wait_until='domcontentloaded')
    ready(page, who, True)


def resume_first(page):
    for button in ('#editShrink', '.editPane .back', '#calmHead .calmGrid',
                   '#hub [data-hub-tab=mine]', '#hub [data-go=works]',
                   '#collection [data-item="0"]'):
        tap(page, button)
    page.wait_for_selector(WORK)
    tap(page, '[data-action=resumeWork]')
    ready(page)
    assert page.evaluate('seedEdit')


def quota(page, key):
    page.evaluate("""name=>{
      const original=Storage.prototype.setItem;
      Storage.prototype.setItem=function(k,v){
        if(this===localStorage&&k===name)throw new DOMException('test','QuotaExceededError');
        return original.call(this,k,v);
      };
      window.retryWrite=()=>{Storage.prototype.setItem=original};
    }""", page.evaluate(key))


def test_album(page):
    tap(page, PLUS)
    tap(page, '#editShrink')
    tap(page, DONE)
    page.wait_for_selector(WORK)
    first = page.evaluate('readAlbum()')
    assert len(first) == 1 and first[0]['p'] == {'width': 1}, first
    reload(page)
    tap(page, PLUS)
    tap(page, PLUS)
    tap(page, '#editFineToggle')
    tap(page, '[data-zoom-group="2"]')
    tap(page, PLUS)
    newer = page.evaluate('readState().edits.F143')
    assert newer['width'] == 3 and len(newer) == 2, newer
    resume_first(page)
    assert page.evaluate('draft') == first[0]['p']
    tap(page, '#editExpand')
    tap(page, '#editTools')
    tap(page, '#zoomSave')
    page.wait_for_selector(WORK)
    assert page.evaluate('readAlbum()') == first
    reload(page)
    assert page.evaluate('draft') == newer

    # Fail a write once, reload the trial, then retry without refreshing.
    resume_first(page)
    tap(page, PLUS)
    quota(page, "dataPrefix+'album'")
    tap(page, DONE)
    assert page.evaluate("currentView==='edit' && canSave && editProtection.pending()")
    assert page.evaluate('works') == first == page.evaluate('readAlbum()')
    assert page.evaluate(TRIALS)[0]['p'] == {'width': 2}
    reload(page)
    assert page.evaluate('draft') == newer
    resume_first(page)
    assert page.evaluate('draft.width===2 && editStack.length===1')
    tap(page, '#revert')
    assert not page.evaluate(TRIALS)
    tap(page, '#redo')
    tap(page, '#editExpand')
    quota(page, "dataPrefix+'album'")
    for attempt in range(2):
        if not page.locator('#zoomChange').is_visible():
            tap(page, '#editTools')
        tap(page, '#zoomChange')
        tap(page, '[data-trial=save]')
        if attempt == 0:
            assert page.evaluate("currentView==='edit' && canSave && editProtection.pending()")
            assert page.evaluate('works') == first
            page.evaluate('retryWrite()')
    page.wait_for_selector('#search')
    assert page.evaluate('readAlbum().map(w=>w.p)') == [{'width': 2}, {'width': 1}]
    assert page.evaluate('readState().edits.F143') == newer
    assert not page.evaluate(TRIALS)


def test_switch(page):
    page.locator('#search').fill('M44')
    page.wait_for_selector('#grid canvas[data-loaded="M44"]')
    tap(page, '#grid [data-view="M44"]')
    ready(page, 'M44', True)
    tap(page, PLUS)
    reload(page, 'M44')
    assert page.evaluate("group==='F' && draft.width===1")
    quota(page, 'storeKey')
    tap(page, PLUS)
    assert page.evaluate("draft.width===2 && readState().edits.M44.width===1")
    reload(page, 'M44')
    assert page.evaluate("draft.width===2 && readState().edits.M44.width===2")


def test_challenges(page, url):
    peer = page.context.new_page()
    peer.goto(url, wait_until='domcontentloaded')
    ready(peer, 'M44', True)
    # The first tab's failed write should recover a different field, but
    # must not undo a later change to the same slider in another tab.
    quota(page, 'storeKey')
    tap(page, PLUS)
    tap(page, '#editFineToggle')
    tap(page, '[data-zoom-group="2"]')
    tap(page, PLUS)
    retry = page.evaluate('draft')
    assert retry['width'] == 3 and len(retry) == 2
    tap(peer, '.sliders [data-tick="-1"]')
    page.wait_for_function('draftBase.width===1')
    reload(page, 'M44')
    assert page.evaluate('draft') == {**retry, 'width': 1}
    assert page.evaluate('draft') == page.evaluate('readState().edits.M44')

    for kind, start in [('copy', {'width': 9}), ('spot', {})]:
        page.evaluate("""async ([kind,start])=>{
          const round=await makeRound(kind,faces.M44,null,()=>true);
          round.edit(kind==='spot'?undefined:start);
        }""", [kind, start])
        ready(page, 'M44')
        assert page.evaluate('seedEdit && draft') == start
        tap(page, PLUS)
        trial = page.evaluate('draft')
        tap(peer, PLUS)
        free = peer.evaluate('draft')
        page.wait_for_function('p=>saved.M44.width===p.width', arg=free)
        assert page.evaluate('draft') == trial
        tap(page, DONE)
        page.wait_for_selector(WORK)
        assert page.evaluate('readState().edits.M44') == free
        assert page.evaluate('readAlbum()[0].p') == trial
        assert page.locator('[data-go=continueGame]').is_visible()
        assert not page.evaluate(TRIALS)
    peer.close()


def test_pending_drag_and_switch(page, url):
    # If storage recovers while a second drag is still live, pagehide
    # must only retry the last adjustment that was actually committed.
    page.evaluate('()=>{localStorage.clear();sessionStorage.clear()}')
    reload(page)
    tap(page, PLUS)
    quota(page, 'storeKey')
    tap(page, PLUS)
    box = page.locator('.sliders input').first.bounding_box()
    cdp = page.context.new_cdp_session(page)
    for event, dx in [('touchStart', 0), ('touchMove', 30)]:
        point = dict(x=box['x']+box['width']/2+dx, y=box['y']+box['height']/2, id=1)
        cdp.send('Input.dispatchTouchEvent', dict(type=event, touchPoints=[point]))
    page.wait_for_function('draft.width>2')
    page.evaluate('retryWrite()')
    reload(page)
    cdp.send('Input.dispatchTouchEvent', dict(type='touchCancel', touchPoints=[]))
    assert page.evaluate('draft.width===2 && readState().edits.F143.width===2')

    def switch(who):
        tap(page, '#editTools')
        tap(page, '#zoomChange')
        page.locator('#search').fill(who)
        page.wait_for_selector(f'#grid canvas[data-loaded="{who}"]')
        tap(page, f'#grid [data-view="{who}"]')
        ready(page, who, True)

    # A failed filter write used to turn off all saving until reload.
    peer = page.context.new_page()
    peer.goto(url, wait_until='domcontentloaded')
    ready(peer, full=True)
    quota(page, 'storeKey')
    tap(page, '#editFineToggle')
    tap(page, '[data-zoom-group="2"]')
    tap(page, PLUS)
    trial = page.evaluate('draft')
    assert len(trial) == 2
    switch('M44')
    page.evaluate('retryWrite()')
    tap(page, PLUS)
    assert page.evaluate('canSave && readState().edits.M44.width===1')
    tap(peer, PLUS)
    switch('F143')
    assert page.evaluate('draft') == {**trial, 'width': 3}
    assert page.evaluate('readState().edits.F143') == page.evaluate('draft')
    peer.close()


def test_import_failure(page):
    snapshot = '()=>[saved,works,readState(),readAlbum()]'
    before = page.evaluate(snapshot)
    merge = """()=>mergeBackup({版本:'正脸挺好的 · V3.27',
        作品:[{id:'F10',when:15,p:{width:2}}],
        选择和试捏记录:[{编号:'F10',参数:{width:7}}]})"""
    for key in ['storeKey', "dataPrefix+'album'"]:
        quota(page, key)
        page.evaluate(merge)
        assert '重试' in page.locator('#notice').text_content()
        assert page.evaluate(snapshot) == before
        page.evaluate('retryWrite()')
    page.evaluate(merge)
    assert page.evaluate('readState().edits.F10.width===7 && readAlbum()[0].id==="F10"')


def test_legacy(page):
    page.evaluate("""()=>{
      localStorage.clear();sessionStorage.clear();
      localStorage.setItem('zl.studio.v37.faces', JSON.stringify({
        edits:{F70:{width:7}}, liked:['M44'],filter:'F'
      }));
      localStorage.setItem('zl.studio.37.recent.F',JSON.stringify('F70'));
      localStorage.setItem('zl.studio.37.album',JSON.stringify([{id:'F70',when:5,p:{width:4}}]));
    }""")
    reload(page, 'F70')
    assert page.evaluate("draft.width===7 && liked('M44') && works[0].p.width===4")
    tap(page, PLUS)
    tap(page, '#editShrink')
    tap(page, DONE)
    page.wait_for_selector(WORK)
    assert page.evaluate('readAlbum().map(w=>w.p.width)') == [8, 4]
    assert page.evaluate("JSON.parse(localStorage.getItem('zl.studio.v37.faces')).edits.F70.width") == 7


if __name__ == '__main__':
    target = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT / 'dist'
    url = (next(target.glob('*.html')) if target.is_dir() else target).as_uri()+'?edit=full'
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=os.getenv('BROWSER_CHANNEL'),
                                     args=['--enable-unsafe-swiftshader'])
        context = browser.new_context(viewport={'width': 390, 'height': 844}, offline=True,
                                      has_touch=True, is_mobile=True, reduced_motion='reduce')
        errors = []
        context.on('page', lambda p: p.on('pageerror', lambda e: errors.append(str(e))))
        main = context.new_page()
        main.goto(url, wait_until='domcontentloaded')
        ready(main, full=True)
        test_album(main)
        test_switch(main)
        test_challenges(main, url)
        test_pending_drag_and_switch(main, url)
        test_import_failure(main)
        test_legacy(main)
        assert not errors, errors
        print('PASS duplicate, quota + retry, trial recovery, switch, cross-tab challenges and legacy saves')
        browser.close()
