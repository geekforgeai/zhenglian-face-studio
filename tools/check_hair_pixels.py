"""Check visible hair edits in the shipping renderer, independently of mesh travel."""
import argparse
import os
from pathlib import Path

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
SAMPLE = (
    "F01 F19 F29 F37 F71 F97 F98 F101 F119 F120 F136 F139 F143 F149 F153 "
    "M16 M25 M35 M38 M40 M96 M109 M125 M142 M149"
).split()

MEASURE = """async ids=>{
  const S=312,c=document.createElement('canvas'), R=window.CastingRenderer;
  c.width=c.height=S;
  const ctx=c.getContext('2d',{willReadFrequently:true});
  const measurements=[];
  for (const id of ids) {
    const f=faces[id],image=await load(f.sheet);
    const model=R.open(image,id.startsWith('F'),f.row,true,f);
    const rules=R.hairRules(f),original=[];
    function render(side,ticks) {
      drawPortrait(c,model,side,ticks);
      return ctx.getImageData(0,0,S,S).data;
    }
    function changes(a,b,guard=false) {
      const [top,bottom,cx,eyes,,,lips]=f.row;
      const w=(image.naturalWidth>>1)-4,h=bottom-top-4;
      let count=0;
      for(let j=0;j<a.length;j+=4){
        if(Math.abs(a[j]-b[j])+Math.abs(a[j+1]-b[j+1])+Math.abs(a[j+2]-b[j+2])<36)continue;
        if(guard){
          const x=2+(j/4%S+.5)*w/S,y=2+(Math.floor(j/(4*S))+.5)*h/S;
          // Away from the part, the two signs must agree even when the
          // crown and hairline are already under a separate adjustment.
          if (Math.abs(x-cx)<.95*(lips-eyes) && y<eyes-.45*(lips-eyes))continue;
        }
        count++;
      }
      return count;
    }
    for(const key of ['hairLength','hairPart','hairVolume','hairLine','hairTop','hairBack']){
      if(rules[key])continue;
      const side=R.hairSide(f,key);
      const neutral=original[+side]??=render(side,{});
      const neg=changes(neutral,render(side,{[key]:-50}));
      const pos=changes(neutral,render(side,{[key]:50}));
      if(key==='hairPart'){
        const mix={hairLine:65,hairTop:-45,hairVolume:50};
        const outside=changes(render(false,{...mix,hairPart:-100}),
                              render(false,{...mix,hairPart:100}),true);
        if(outside>0)throw Error('Part moved protected pixels: '+id+' '+outside);
      }
      measurements.push([id,key,side,neg,pos]);
    }
  }
  return measurements;
}"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("html", nargs="?", type=Path,
                        default=ROOT / "dist" / "正脸挺好的-V3.27-无感精塑版.html")
    parser.add_argument("--all", action="store_true", help="Check every enabled hair slider.")
    parser.add_argument("--software-canvas", action="store_true",
                        help="Force the CPU rasterizer for the 2D scalp mask.")
    args = parser.parse_args()
    flags = ["--enable-unsafe-swiftshader"]
    if args.software_canvas:
        flags.append("--disable-accelerated-2d-canvas")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=os.getenv("BROWSER_CHANNEL"), args=flags)
        page = browser.new_page(offline=True)
        page.goto(args.html.resolve().as_uri() + "?edit=full", wait_until="domcontentloaded")
        page.wait_for_selector(".zoom-edit #editor[data-ready]")
        ids = page.evaluate("records.map(f=>f.id)") if args.all else SAMPLE
        rows = []
        for start in range(0, len(ids), 20):
            rows.extend(page.evaluate(MEASURE, ids[start:start + 20]))
        browser.close()
    if args.all:
        assert len(ids) == 308 and len(rows) == 1683
    # Allow for browser / graphics driver differences near the color cutoff.
    # Formerly unresponsive controls have a stronger, targeted lower bound.
    assert len(rows) > 100
    for person, key, side, neg, pos in rows:
        floor = 55
        if key == "hairLength" and person in {"M25", "M38", "M109", "M142"}:
            assert side, person
            floor = 400
        if key == "hairPart" and person in {"F98", "F101", "M16", "M149"}:
            floor = 200
        assert min(neg, pos) >= floor, (person, key, side, neg, pos)
    print(f"PASS: {len(ids)} faces, {len(rows)} hair controls in both directions, part protection")


if __name__ == "__main__":
    main()
