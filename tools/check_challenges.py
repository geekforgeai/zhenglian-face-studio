"""V3.27 first launch, multi-tab blind run, move budgets and spot tiers in offline Chrome."""
from playwright.sync_api import sync_playwright
import os, time, sys
from pathlib import Path
root=Path(__file__).resolve().parent.parent
src=root/'source'
qa=root/'dist'/'test-results';qa.mkdir(exist_ok=True)
html=root/'dist'/'正脸挺好的-V3.27-无感精塑版.html'
pw=sync_playwright().start()
browser=pw.chromium.launch(channel=os.getenv('BROWSER_CHANNEL'),headless=True,args=['--disable-background-networking','--enable-unsafe-swiftshader'])
ctx=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=2,offline=True,accept_downloads=True)
pg=ctx.new_page()
pg.set_default_timeout(7400)
errors=[];outgoing=[]
def err(s):
    errors.append(str(s));print('ERROR',s,flush=True)
pg.on('pageerror',err)
pg.on('console',lambda msg:err(msg.text) if msg.type=='error' else None)
pg.on('request',lambda req:outgoing.append(req.url[:120]) if not req.url.startswith(('file:','data:','blob:')) else None)
def shot(name):
    pg.wait_for_timeout(200)
    pg.screenshot(path=qa/(name+'.png'),scale='css')
def click(q):
    pg.locator(q).first.click()
def wait(q):
    pg.locator(q).first.wait_for(state='visible')
ev=pg.evaluate
def resize(w,h):pg.set_viewport_size({'width':w,'height':h})
def go(k,page=pg):
    if k in ('F','M'):
        page.locator('#calmAction[data-kind=group]').tap()
        page.locator('.calm-sheet[open] .calm-options button').nth(int(k=='M')).tap()
        assert page.evaluate('group')==k
        return
    if not page.locator('#hub').is_visible():
        page.locator('.calmGrid').tap()
    tab='make' if k=='copy' else 'games'
    page.locator('[data-hub-tab='+tab+']').tap()
    page.locator('#hub [data-go='+k+']').tap()
def visit():
    pg.goto(html.as_uri()+'?spot=single')
    wait('#homeSpot [data-spot=photo]')
    go('blind')
    wait('[data-blind=pick0]:enabled')
visit()

def bl(k):click('[data-blind='+k+']:enabled')
def state():return ev("JSON.parse(localStorage.getItem(dataPrefix+'blind.'+group))")
def taskbar(name):
    pg.wait_for_timeout(450)
    for w,h in [(320,568),(390,844),(430,932),(1440,900)]:
        pg.set_viewport_size({'width':w,'height':h})
        pg.wait_for_timeout(60)
        assert ev("""document.documentElement.scrollWidth<=innerWidth&&
             [...document.querySelectorAll('.gameBody,#runway,#homeSpot')].every(el=>el.scrollWidth<=el.clientWidth+1)"""),(name,w)
        if w==390 or name=='Opening':shot(name+str(w))
    pg.set_viewport_size({'width':390,'height':844})
def mask():
    wait('[data-blind=pick0]:enabled')
    assert ev("""runway.dataset.phase==='mask' && !runway.querySelector('[data-face],[data-like],[data-blind=angle],.overlayInfo')&&
      !JSON.parse(localStorage.getItem(dataPrefix+'blind.'+group)).pair.some(id=>runway.querySelector('.mysteries').innerText.includes(faces[id].name))""")
    s=state()
    assert all(not ev('id=>runway.innerText.includes(faces[id].name)',faces_id) for faces_id in s['pair'])
def ready():wait('.openCards .ballot canvas[data-loaded]');wait('.confirmChoices button:enabled')
def freeze(n):pg.wait_for_timeout(n)
def trial(i,flip=False,keep=True):
    mask()
    s=state()
    assert len(s['history'])==i and len(set(s['clues']))==4 and len(set(s['pair']))==2
    if s['champ']:
        assert s['champ'] in s['pair']
        side=s['pair'].index(s['champ'])
    else:side=0
    if not keep:side=1-side
    bl('pick'+str(side))
    ready()
    if i==1 and flip:
        taskbar('Reveal')
        go('M');mask();go('F')
        pg.reload();go('blind');ready()
        assert state()['pick']==s['pair'][side]
        bl('angle');ready();assert ev("runway.querySelector('.turn').innerText.includes('正脸')")
    if i>=2 and any(h['first']!=h['win'] for h in s['history']):
        assert ev("runway.querySelectorAll('.confirmChoices button:enabled').length===1")
    if flip:side=1-side
    bl('keep'+str(side))
    assert state()['champ']==s['pair'][side]
    assert len(state()['history'])==i+1
mask();taskbar('Opening')
first=state()
assert first['clues'][0]=='eyes'
# The order, opponent and feature must survive refresh, group switching and classic.
go('classic');wait('[data-ballot]:enabled');click('[data-ballot]:enabled')
go('blind');mask()
pg.reload();go('blind');mask()
assert state()==first and ev('draws.F.picks.length===1')
tab=ctx.new_page()
tab.goto(html.as_uri()+'?spot=single');go('blind',tab);tab.wait_for_selector('[data-blind=pick0]:enabled')
trial(0)
tab.wait_for_function("JSON.parse(localStorage.getItem(dataPrefix+'blind.F')).history.length===1 && runway.dataset.phase==='mask' && !runway.innerText.includes(faces[JSON.parse(localStorage.getItem(dataPrefix+'blind.F')).champ].name)")
tab.close()
trial(1,True,False)
assert state()['reads']==0 and state()['streak']==2
pg.reload();go('blind');mask()
taskbar('CloseMatch')
trial(2);trial(3)
wait('[data-blind=next]:enabled');taskbar('Podium')
s=state()
assert s['sets']==1 and s['streak']==4 and s['reads']==2 and s['tests']==3
assert len(set(s['seen']))==5
assert ev("new Set(Array.from(runway.querySelectorAll('.recents canvas'),c=>c.dataset.face)).size") ==4
pg.reload();go('blind');wait('[data-blind=next]:enabled')
assert s==state()
bl('visit0');wait('#portrait[data-loaded]');click('[data-action=back]')
bl('next');mask()
assert len(state()['history'])==0 and state()['champ']==s['champ']
assert state()['clues'][0]!=s['clues'][-1]
trial(0,False,False)
assert state()['streak']==1 and state()['best']==4
go('classic');assert ev("draws.F.picks.length===1")
go('blind');mask();go('M');mask();assert len(state()['history'])==0
go('F');mask()
assert ev("""cast.every(f=>Object.values(rivals[f.id]).length===5&&Object.values(rivals[f.id]).every(a=>a.length===20&&a.every(id=>id!==f.id&&validPerson(id,f.id[0]))))""")
print('Blind pairs and positions, 1 change per set, actual hit tally, classic, 2 tabs, 280 x 5 rival lists OK',flush=True)
# Retain old unlocks while keeping V3.2 records outside the new score table.
ev("""()=>{
 localStorage.setItem('zl.studio.32.copy31',JSON.stringify({best:[95,91,100],tier:2}));
 localStorage.setItem('zl.studio.32.best.copy','100');
 localStorage.setItem('zl.studio.32.best.spot','88');
 localStorage.setItem('zl.studio.v32.faces',JSON.stringify({liked:['M121'],edits:{F130:{jaw:33}}}));
}""")
pg.reload();go('blind');mask()
assert ev("bests.copy===0&&liked('M121')&&saved.F130.jaw===33")
go('copy');wait('[data-copy-level="大师"]')
def moves():return int(pg.locator('.copy-shell').get_attribute('data-copy-moves'))
def cd(k):click('[data-copy='+k+']')
def tier(which,relax=False):
    cd('tier');click('[data-copy-'+('relax' if relax else 'tier')+'="'+str(which)+'"]')
def private():
    assert ev("""!document.querySelector('.copy-meter,[data-copy-score],[data-copy-part],[data-mark=star],.copy-aligned,[aria-valuetext*=已对准]')""")
assert moves()==0
private();taskbar('Master')
# A long pointer drag counts as just one correction.
c=pg.locator('input[data-copy-key]').first.bounding_box()
x,y=c['x']+c['width']/2,c['y']+c['height']/2
pg.mouse.move(x,y);pg.mouse.down();pg.mouse.move(x+c['width']*.3,y,steps=15);pg.mouse.up()
assert moves()==1
cd('undo');assert moves()==1
cd('hint');click('[data-copy-clue]');private()
tier(1)
assert moves()==0
click('[data-copy-step="1"]');private();assert moves()==1
taskbar('Pro')
tier(2,True)
assert ev("document.querySelector('.copy-shell').dataset.copyMode==='relax'")
wait('.copy-meter');taskbar('Relax')
tier(2)
assert moves()==1 and pg.locator('[data-copy=hint]').is_disabled()
for i in range(19):click('[data-copy-step="1"]')
assert moves()==20 and pg.locator('input[data-copy-key]:enabled').count()==0
cd('undo')
assert moves()==20 and pg.locator('input[data-copy-key]:enabled').count()==0
private();cd('finish');wait('[data-copy-score]')
official=ev("readValue('copy33',{}).best")
assert official[2]<90 and official[0]==official[1]==0
cd('retry');wait('[data-copy-mode=practice]')
click('[data-copy-step="1"]')
click('[data-copy-group="3"]');cd('finish')
assert ev("readValue('copy33',{}).best")==official
cd('back')
print('Legacy unlocks, hidden feedback, drag count, undo, mode toggles, move cap and practice scores OK',flush=True)
go('single');wait('#homeSpot [data-spot-level=经典]')
assert pg.locator('#homeSpot [data-spot-level]').get_attribute('data-spot-best')=='88'
def st(i):
    pg.locator('#calmTitle:enabled').tap()
    pg.locator('.calm-sheet[open] .calm-options button').nth(i).tap()
    pg.locator('#homeSpot [data-spot-tier="'+str(i)+'"][aria-pressed=true]').wait_for(state='attached')
    assert ['简单','经典','困难','极限'][i] in pg.locator('#calmTitle').inner_text()
def miss():pg.locator('#homeSpot [data-spot=photo]').click(position={'x':20,'y':14})
for i,(n,chances) in enumerate([(8,5),(10,4),(14,3),(18,3)]):
    st(i)
    target=pg.locator('#homeSpot [data-spot-level]')
    actual=int(target.get_attribute('data-spot-count'))
    assert 5<=actual<=n and int(target.get_attribute('data-spot-chances'))==chances
    assert not pg.locator('#homeSpot [data-spot=compare]').is_visible()
    assert int(pg.locator('#homeSpot [data-spot=total]').inner_text())==actual
    miss();assert target.get_attribute('data-spot-misses')=='1'
    ident=target.get_attribute('data-spot-face')
    st((i+1)%4)
    assert target.get_attribute('data-spot-face')!=ident
    st(i)
    assert target.get_attribute('data-spot-face')==ident and target.get_attribute('data-spot-misses')=='1'
    if n==18:taskbar("Extreme")
    for _ in range(chances-1):
        freeze(300);miss()
    wait('#homeSpot [data-spot-state=result]');click('#homeSpot [data-spot=review]');wait('#homeSpot [data-spot-view=review]')
    pts=ev("Array.from(document.querySelectorAll('#homeSpot .spot-ring'),r=>[parseFloat(r.style.left)/100,parseFloat(r.style.top)/100])")
    assert len(pts)==actual
    assert not any(x in pg.locator('#homeSpot .spot-rings').get_attribute('aria-label') for x in ['发丝','发缘','发梢','发际','发顶','鬓角','颈','肩'])
    pg.locator('#calmAction[data-kind=tools]').tap()
    pg.locator('.calm-sheet[open] .calm-options button').filter(has_text='同题练习').tap()
    wait('#homeSpot [data-spot-attempt=practice]')
    box=pg.locator('#homeSpot [data-spot=photo]').bounding_box()
    for u,v in pts:
        pg.mouse.click(box['x']+u*box['width'],box['y']+v*box['height'])
    wait('#homeSpot [data-spot-state=result]')
    assert target.get_attribute('data-spot-score')=='100'
    assert target.get_attribute('data-spot-best')==('88' if i==1 else '0')
print('Spot: up to 8, 10, 14, 18 marks, 5/4/3/3 chances, switching, replay and no score inflation OK')
assert not errors and not outgoing,(errors,outgoing)
browser.close();pw.stop()
print('PASS: V3.27 offline challenges')
