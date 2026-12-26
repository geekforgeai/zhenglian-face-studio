"""Offline checks for photo voting, daily retry disclosure and backup merges."""
import os
from pathlib import Path

from playwright.sync_api import sync_playwright


URL = next((Path(__file__).resolve().parents[1] / 'dist').glob('*.html')).as_uri()
ROUND = '.md-dialog .spot-game'
READ = "readValue('mystery.day.v1',null)"


def test_daily(page):
    # Fix the schedule so the one remaining repair uses the same portrait.
    page.clock.set_fixed_time('2026-12-26T12:00:00Z')
    page.goto(URL, wait_until='domcontentloaded')
    page.wait_for_selector('#homeSpot [data-spot-state=play]')
    page.evaluate("""()=> {
      const day='2026-12-26', progress={mask:7,misses:0,help:false,guess:null};
      writeValue('mystery.day.v1',{day,index:0,attempt:1,progress,
        results:[{score:0,won:false,correct:null}]});
      MysteryDay.open();
    }""")
    page.wait_for_selector(ROUND+'[data-spot-state=play]')
    # Find the strongest remaining image difference without accessing hit maps.
    x, y = page.evaluate("""() => {
      const [a,b]=document.querySelectorAll('.md-dialog canvas[data-spot]');
      const r=a.getBoundingClientRect(), w=a.width, h=a.height;
      const pixels=c=>c.getContext('2d').getImageData(0,0,w,h).data;
      const A=pixels(a), B=pixels(b);
      let best=0,xy;
      for(let y=0;y<h-12;y+=4) for(let x=0;x<w-12;x+=4){
        let sum=0;
        for(let j=0;j<12;j+=2) for(let i=0;i<12;i+=2){
          const k=4*((y+j)*w+x+i)+1;
          sum+=Math.abs(A[k]-B[k]);
        }
        if(sum>best){best=sum;xy=[r.left+(x+6)*r.width/w,r.top+(y+6)*r.height/h]}
      }
      return xy;
    }""")
    page.touchscreen.tap(x, y)
    page.wait_for_selector(ROUND+'[data-spot-state=result]')
    board = page.locator(ROUND)
    assert '本次练习' in board.locator('.spot-title').inner_text()
    assert board.locator('.spot-title em').inner_text() == '100'
    assert '今日计分 0 分' in board.locator('.spot-hint').inner_text()
    assert not board.locator('.md-rule').is_visible()
    assert page.evaluate(READ)['results'][0]['score'] == 0
    board.locator('[data-spot=next]').tap()
    for choice in ['A', 'B', 'skip']:
        page.wait_for_selector(ROUND+'[data-reversal=choose]')
        if choice == 'skip':
            board.locator('[data-guess=skip]').tap()
        else:
            pane = board.locator('.spot-frame[data-label^="'+choice+'"]')
            box = pane.bounding_box()
            x, y = box['x']+box['width']/2, box['y']+box['height']/2
            page.touchscreen.tap(x, y)
            page.touchscreen.tap(x, y)
            assert pane.get_attribute('data-rv-choice') == choice
        saved = page.evaluate(READ)
        assert saved['progress'] == dict(mask=0, misses=0, guess=choice, help=False), saved
        # Undo the fixture between scenarios, not through the game's live UI.
        if choice != 'skip':
            saved['progress']['guess'] = None
            page.evaluate("s=>writeValue('mystery.day.v1',s)", saved)
            page.goto(URL+'?spot=daily&trial='+choice, wait_until='domcontentloaded')


def test_merge(page):
    page.goto(URL, wait_until='domcontentloaded')
    page.wait_for_selector('#homeSpot [data-spot-state=play]')
    page.evaluate("""()=>{
      const base={id:'F143',when:100,p:{width:1}};
      window.fixture={版本:'正脸挺好的 · V3.24',作品:[base,base],
        选择和试捏记录:[{编号:'F143',收藏:true,参数:base.p}]};
      mergeBackup(fixture);
    }""")
    note = page.locator('#notice')
    assert '新增 1 件作品' in note.text_content()
    page.evaluate("""()=>{
      writeValue('spot.best.1',65);
      mergeBackup(JSON.parse(backupJSON(works)));
    }""")
    assert note.text_content() == '已是最新', note.text_content()
    page.evaluate("""()=>{
      fixture.选择和试捏记录[0].参数={width:19};
      fixture.作品.push({id:'F143',when:200,p:{width:13}});
      mergeBackup(fixture);
    }""")
    assert '新增 1 件作品' in note.text_content() and '保留 1 份' in note.text_content()
    assert page.evaluate('readAlbum().length===2 && readState().edits.F143.width===1')


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=os.getenv('BROWSER_CHANNEL'),
                                     args=['--enable-unsafe-swiftshader'])
        page = browser.new_page(viewport={'width': 390, 'height': 844}, timezone_id='UTC',
                                offline=True, is_mobile=True, has_touch=True, reduced_motion='reduce')
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        test_daily(page)
        test_merge(page)
        assert not errors, errors
        print('PASS photo A/B and skip, double tap, daily retry and backup deduplication')
        browser.close()
