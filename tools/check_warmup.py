"""An idle mesh must yield to first touch and never affect the visible portrait."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
URL = next((ROOT / "dist").glob("*.html")).as_uri() + "?edit=full"


def check(page):
    # Hold the idle queue so a slow or busy CI runner exercises the same race.
    page.add_init_script("""window.jobs=[];
        window.requestIdleCallback=callback=>window.jobs.push(callback);
        window.scheduler.postTask=(callback,options)=>{
          if (options.priority!=='background') throw Error('Unexpected task priority');
          window.jobs.push(()=>callback());
        }""")
    page.goto(URL, wait_until="domcontentloaded")
    page.wait_for_selector(".zoom-edit #editor[data-ready]")
    page.wait_for_function("jobs.length>0")
    result = page.evaluate("""async()=>{
      const original=document.querySelector('#editor').toDataURL();
      const pick=()=>JSON.stringify(model.pick(.44,.52,overlaySide));
      const before=pick();
      const idle=()=>jobs.shift()({timeRemaining:()=>2});
      let n=0;
      while(jobs.length && ++n<90)idle();
      const ready=model.warm(false,0);
      const neutral=original===document.querySelector('#editor').toDataURL() &&
        before===pick() && !editStack.length && !redoStack.length && !Object.keys(draft).length;
      const img=await load(active.sheet);
      const open=()=>CastingRenderer.open(img,active.id[0]==='F',active.row,true,active);
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=320;
      function drawOnce(instance,side) {
        drawPortrait(canvas,instance,side,{width:45,lipY:-30,hairTop:14});
        return canvas.toDataURL();
      }
      const trials=[];
      for(const side of [false,true]){
        const cold=drawOnce(open(),side),partial=open(),full=open();
        const paused=!partial.warm(side,0);
        const equal=drawOnce(partial,side)===cold;
        let slices=0;
        while(!full.warm(side,0) && ++slices<90){}
        trials.push(paused && equal && slices>1 && slices<90 && drawOnce(full,side)===cold);
      }
      return {n,ready,neutral,trials};
    }""")
    assert result["neutral"] and result["ready"] and 0 < result["n"] < 90, result
    assert all(result["trials"]), result
    # A queued callback from a closed portrait should do no work.
    page.evaluate("side()")
    page.wait_for_function("jobs.length>0")
    assert page.evaluate("""()=>{
      const old=model;
      let touched=false;
      old.warm=()=>{touched=true;return true};
      saveEdit(false);
      jobs.shift()({timeRemaining:()=>5});
      return !touched;
    }""")


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=os.getenv("BROWSER_CHANNEL"), headless=True,
                                     args=["--enable-unsafe-swiftshader"])
        try:
            page = browser.new_page(offline=True, viewport={"width": 390, "height": 844})
            check(page)
            print("PASS idle mesh, first-touch takeover, both angle renders and exit cancellation")
        finally:
            browser.close()
