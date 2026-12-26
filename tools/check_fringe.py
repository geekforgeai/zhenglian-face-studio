"""Check the photographed fringe edge and F139's shorter profile layer."""
import argparse
import os
from pathlib import Path

from playwright.sync_api import sync_playwright


# Independent landmarks measured on 390px neutral front tiles.
TIPS = {"F33": 124, "F37": 101, "F120": 148, "F135": 118,
        "F139": 131, "M33": 134, "M137": 162}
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

    for person, edge in TIPS.items():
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
        x = box["x"] + box["width"] * .51
        y = box["y"] + box["height"] * (edge - 3) / 390
        stroke(x, y, "hairLine")
        # Outer brow and eye picks must remain available beside the fringe.
        labels = page.evaluate("""async()=>{
          const [a,b,c,e,d]=active.row, w=(await load(active.sheet)).naturalWidth>>1;
          const pick=(dx,dy)=>sculptTarget(model.pick((c+dx-2)/(w-4),(e+dy-2)/(b-a-4),false),false)[0];
          return [pick(d*1.2,-d*.58),pick(-d,0)];
        }""")
        assert labels == ["眉形", "眼睛"], (person, labels)

    person = "F139"
    page.evaluate("()=>{close();active=faces.F139;overlaySide=true;edit(null,true)}")
    page.wait_for_selector('.zoom-edit #editor[data-ready="F139"]')
    if page.locator("#sculptSliders").is_visible():
        page.locator("#editFineHide").tap()
    page.wait_for_timeout(90)
    box = page.locator("#editor").bounding_box()
    stroke(box["x"] + .54 * box["width"], box["y"] + .66 * box["height"], "hairLength")


def main():
    root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("html", nargs="?", type=Path, default=None)
    args = parser.parse_args()
    html = args.html or next((root / "dist").glob("*.html"))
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
        for person, key, changed, *protected in page.evaluate(PIXELS, TIPS):
            assert changed > (900 if key == "cheekLock" else 120), (person, key, changed)
            assert not any(protected), (person, key, protected)
        assert not errors, errors[:3]
        browser.close()
    print("PASS: 7 fringes, original drag points, brow and pupil guards, short cheek lock")


if __name__ == "__main__":
    main()
