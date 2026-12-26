"""Check the photographed fringe, layered tips and their neighbouring skin."""
import argparse
import os
from pathlib import Path

from playwright.sync_api import sync_playwright


# Independent landmarks measured on 390px neutral front tiles.
TIPS = {"F33": 124, "F37": 101, "F120": 148, "F135": 118,
        "F139": 131, "M33": 134, "M137": 162}
WISPS = {
    "F04": [(216, 127), (187, 128)], "F47": [(236, 135), (154, 132)],
    "F45": [(170, 113)], "F52": [(163, 111)], "F104": [(237, 100)],
    "F110": [(193, 118), (235, 104)], "F131": [(188, 126)],
    "F142": [(211, 140), (194, 139), (231, 143)],
    "M06": [(188, 126), (199, 104), (258, 104)],
    "M54": [(225, 112)], "M154": [(245, 82), (232, 122), (222, 139)],
    "M15": [(172, 121)], "M23": [(168, 89), (179, 119)],
    "M27": [(207, 111)], "M39": [(223, 91)], "M43": [(150, 113)],
    "M51": [(189, 104)], "M63": [(203, 101)], "M102": [(236, 79)],
    "M112": [(217, 117)], "M134": [(205, 125)], "M140": [(231, 127)],
    "M149": [(214, 111)], "M153": [(168, 92), (203, 123)],
}
PAIRED_TIPS = {
    "F31": [(107, 302), (302, 302)], "F34": [(115, 302), (287, 302)],
    "F126": [(111, 298), (279, 298)], "F04": [(119, 302), (292, 302)],
    "F95": [(90, 314), (292, 308)],
}
LOW_CURLS = {k: WISPS[k] for k in ("F04", "F47", "M15", "M23", "M43", "M153")}
PIXELS = r"""async rows=>{
  const results=[];
  for (const [id,edge] of Object.entries(rows)){
    const face=faces[id],img=await load(face.sheet), R=CastingRenderer;
    const m=R.open(img,id.startsWith('F'),face.row,true,face);
    const c=document.createElement('canvas');c.width=c.height=390;
    const ctx=c.getContext('2d',{willReadFrequently:true});
    function draw(key,n,side=false) {
      drawPortrait(c,m,side,{[key]:n});
      return ctx.getImageData(0,0,390,390).data;
    }
    function count(a,b,x0,y0,x1,y1) {
      let changed=0;
      for(let i=y0;i<y1;i++)for(let j=x0;j<x1;j++){
        const l=4*(i*390+j);
        if(Math.abs(a[l]-b[l])+Math.abs(a[l+1]-b[l+1])+Math.abs(a[l+2]-b[l+2])>=36)changed++;
      }
      return changed;
    }
    const [start,end,cx,eyes,half]=face.row;
    const x=t=>Math.round((t-2)*390/((img.naturalWidth>>1)-4));
    const y=Math.round((eyes-2)*390/(end-start-4));
    if(Array.isArray(edge)){
      for(const [key,points] of edge){
        const a=draw(key,-90),b=draw(key,90);
        for(const [px,py] of points){
          // Include the bottom rim of a blunt cut even when the finger
          // starts just above it on a uniform, nearly black strand.
          const delta=count(a,b,px-23,py-38,px+23,py+(key==='hairLength'?35:12));
          results.push([id,key+'@'+px,delta,count(a,b,x(cx)-62,y-8,x(cx)+62,335)]);
        }
      }
      continue;
    }
    if(id==='F147'){
      const a=draw('hairLength',-90),b=draw('hairLength',90);
      results.push([id,'plait',count(a,b,270,295,325,362),count(a,b,0,0,266,390)]);
      continue;
    }
    if(id==='M154'){
      const a=draw('hairLine',-90),b=draw('hairLine',90);
      results.push([id,'curl',count(a,b,226,64,260,111),count(a,b,0,123,390,390)]);
      continue;
    }
    for(const key of ['hairLine',...(id==='M33'||id==='M137'||id==='F33'?['hairLength']:[])]){
      const a=draw(key,-100),b=draw(key,100);
      const countTips=count(a,b,x(cx)-29,edge-8,x(cx)+29,edge+8);
      const pupils=[-1,1].map(k=>count(a,b,x(cx+k*half)-11,y-6,x(cx+k*half)+11,y+6));
      results.push([id,key,countTips,...pupils]);
    }
    if(id==='F139'){
      const a=draw('hairLength',-100,true),b=draw('hairLength',100,true);
      results.push([id,'cheekLock',count(a,b,153,250,233,281),count(a,b,116,167,146,218),
         count(a,b,243,135,309,224),count(a,b,264,235,318,287),count(a,b,133,315,190,363)]);
    }
    if(id==='F142'){
      // Hair length now follows the short side locks, independently of the
      // fringe. The eye, cheek, ear and jaw must stay put.
      const a=draw('hairLength',-70),b=draw('hairLength',70);
      results.push([id,'left',count(a,b,101,269,137,306),count(a,b,145,90,264,313)]);
      results.push([id,'right',count(a,b,292,269,321,306),count(a,b,306,172,334,224)]);
    }
    if(id==='F37'){
      const left=draw('hairLength',-100),right=draw('hairLength',100);
      results.push([id,'underEar',count(left,right,80,224,117,275)+count(left,right,276,224,316,275),
        count(left,right,120,145,274,315),count(left,right,68,149,114,210)]);
      // Measure the rear and under-ear edge separately. A length change at
      // the back alone used to rotate the lower edge around the earlobe.
      const a=draw('hairLength',-70,true),b=draw('hairLength',70,true);
      const rear=count(a,b,66,253,95,280),tip=count(a,b,118,253,147,280);
      results.push([id,'bobRear',rear,count(a,b,133,142,176,222),count(a,b,173,234,210,270)]);
      results.push([id,'bobTip',tip,count(a,b,123,304,172,337)]);
    }
  }
  return results;
}"""


def check_touches(page):
    cdp = page.context.new_cdp_session(page)

    def touch(kind, x, y):
        points = [] if kind == "Cancel" else [dict(id=1, x=x, y=y)]
        cdp.send("Input.dispatchTouchEvent", dict(type="touch" + kind, touchPoints=points))
        page.wait_for_timeout(42)

    def stroke(x, y, param):
        touch("Start", x, y)
        touch("Move", x, y + 27)
        state = page.evaluate("draft")
        assert list(state) == [param] and abs(state[param]) > 5, (person, x, y, param, state)
        touch("Cancel", x, y)
        assert page.evaluate("!Object.keys(draft).length && !editStack.length")

    for person in [*TIPS, *WISPS]:
        page.evaluate("""id=>{close();active=faces[id];overlaySide=false;edit(null,true)}""", person)
        page.wait_for_selector(f'.zoom-edit #editor[data-ready="{person}"]')
        # Test the portrait itself, independently of the panel layout.
        if page.locator("#sculptSliders").is_visible():
            page.locator("#editFineHide").tap()
        page.wait_for_timeout(90)
        box = page.locator("#editor").bounding_box()
        if person in ("F120", "F139"):
            # These are the six originally reported screen positions.
            for x in ([99, 175, 251] if person == "F120" else [106, 182, 258]):
                stroke(x, 304 if person == "F120" else 276, "hairLine")
        points = WISPS[person] if person in WISPS else [(.51 * 390, TIPS[person] - 3)]
        for px, py in points:
            x = box["x"] + box["width"] * px / 390
            y = box["y"] + box["height"] * py / 390
            stroke(x, y, "hairLine")
        # Outer brow and eye picks must remain available beside the fringe.
        labels = page.evaluate("""async()=>{
          const [a,b,c,e,d]=active.row, w=(await load(active.sheet)).naturalWidth>>1;
          const pick=(dx,dy)=>sculptTarget(model.pick((c+dx-2)/(w-4),(e+dy-2)/(b-a-4),false),false)[0];
          return [pick(d*1.2,-d*.58),pick(-d,0)];
        }""")
        assert labels == ["眉形", "眼睛"], (person, labels)

    for person, side, points in [
        ("F139", True, [(211, 257)]),
        ("F37", False, [(106, 245), (96, 250), (291, 243)]),
        ("F37", True, [(137, 259), (75, 258)]),
        ("F147", False, [(278, 310), (295, 366)]),
        ("F19", False, [(98, 320), (93, 366)]),
        *((id_, False, pts) for id_, pts in PAIRED_TIPS.items()),
        ("F34", False, [(115, 370), (292, 370)]),  # Both ends inside the lower neck guard.
        ("F142", False, [(114, 290), (298, 285), (307, 281)]),
        ("M51", True, [(96, 303)]),
        ("F70", True, [(123, 340)]),
    ]:
        page.evaluate("""([id,side])=>{close();active=faces[id];overlaySide=side;edit(null,true)}""",
                      [person, side])
        page.wait_for_selector(f'.zoom-edit #editor[data-ready="{person}"]')
        page.evaluate("()=>{for(let n=0;n<8;n++)document.querySelector('#editZoomOut').click()}")
        if page.locator("#sculptSliders").is_visible():
            page.locator("#editFineHide").tap()
        page.wait_for_timeout(90)
        box = page.locator("#editor").bounding_box()
        for px, py in points:
            stroke(box["x"] + box["width"] * px / 390,
                   box["y"] + box["height"] * py / 390, "hairLength")
        if person == "F34":
            page.locator("#editShrink").tap()
            box = page.locator("#editor").bounding_box()
            for px in (115, 292):
                stroke(box["x"] + box["width"] * px / 390,
                       box["y"] + box["height"] * 370 / 390, "hairLength")


def main():
    root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("html", nargs="?", type=Path, default=None)
    args = parser.parse_args()
    html = args.html or root / "dist" / "正脸挺好的-V3.28-智能精塑版.html"
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=os.getenv("BROWSER_CHANNEL"),
                                     args=["--enable-unsafe-swiftshader"])
        page = browser.new_page(viewport={"width": 390, "height": 844},
                                is_mobile=True, has_touch=True, offline=True)
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.goto(html.resolve().as_uri() + "?edit=full", wait_until="domcontentloaded")
        page.wait_for_selector(".zoom-edit #editor[data-ready]")
        check_touches(page)
        landmarks = {**TIPS, "F142": 140, "F110": 118, "M154": 82, "F147": 310}
        for key, locations in [("hairLine", LOW_CURLS), ("hairLength", PAIRED_TIPS)]:
            for person, points in locations.items():
                landmarks.setdefault(person, []).append((key, points))
        for person, key, changed, *protected in page.evaluate(PIXELS, landmarks):
            assert changed > (900 if key == "cheekLock" else 120), (person, key, changed)
            assert not any(protected), (person, key, protected)
        assert not errors, errors[:3]
        browser.close()
    print(f"PASS: {len(TIPS)+len(WISPS)} fringes, original drag points, protected eyes and skin, under-ear tips and plaits")


if __name__ == "__main__":
    main()
