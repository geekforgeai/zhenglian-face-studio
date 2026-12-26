"""Audit all 308 cut profiles and visible hair movement on a built, offline page."""
import argparse
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "source"))
import engine

APIS = r"""return {draw,pick,warm,metrics(side){
  const i=+side,mesh=surfaceFor(i),tile=tiles[i];
  const mask=side?null:rootMask(p,tile,split,height,103,113);
  const raw=side?null:portraitInterior(tile,0,0,split,height);
  const ctx=side?p.profile:p.front,[left,start]=p.frames[i];
  const project=ticks=>mesh.project(editingPose({cheekZ:0,...ticks},true)).slice();
  const base=project({});
  // Measured in the source mesh, independent of the runtime hair masks.
  // These four sets of bangs cross the old rectangular forehead guard.
  // Keep every iris, the visible brows at the sides and all other controls
  // inside the original guard. check_fringe also verifies rendered pupils.
  const tips={F120:[83,-30],F139:[78,-23],M33:[109,-50],M137:[63,-26]}[face.id];
  const stats={travel:{},ear:0,neck:0,contour:0,eye:0,vertical:0,shoulder:0,similarity:0,bend:0};
  const mixed={};
  function compare(a,b,key){
    let max=0;
    for(let j=0;j<a.length;j+=6){
      const x=(base[j]*split+left-ctx[0])/ctx[2], y=(base[j+1]*height+start-ctx[1])/ctx[2];
      const dx=(a[j]-b[j])*390,dy=(a[j+1]-b[j+1])*390,d=Math.hypot(dx,dy);
      max=Math.max(max,d);
      if(!Number.isFinite(d))throw Error('invalid displacement');
      if(Math.abs(y-49)<52&&Math.abs(side?x-p.earZ:Math.abs(x)-p.earX)<34)
        stats.ear=Math.max(stats.ear,d);
      const cheekLock=side&&face.id==='F139'&&x>56&&x<228&&y<252&&(!key||key==='hairLength');
      // F37's platinum bob crosses z=0 just beneath the earlobe. Only the
      // height of that layer (including edge interpolation) can vary.
      const lowBob=side&&face.id==='F37'&&x<67&&y<255&&(!key||key==='hairLength');
      if(!cheekLock&&!lowBob&&y>162&&(side?x>0:Math.abs(x)<147))stats.neck=Math.max(stats.neck,d);
      const bang=!side&&tips&&Math.abs(x)<tips[0]&&y<tips[1]&&
        (!key||key==='hairLine'||key==='hairLength'&&face.id.startsWith('M'));
      if(!bang&&y>=-67&&y<=95&&(side?x>163:Math.abs(x)<147))stats.eye=Math.max(stats.eye,d);
      if(!side&&key==='hairLength'&&p.cut.plait&&x*p.cut.plait<0)
        stats.shoulder=Math.max(stats.shoulder,d);
      if(key==='hairPart'&&!side){
        const col=j/6%103,row=Math.floor(j/618);
        // At maximum sweep, compare consecutive tangents along a hair
        // part. Normalize by the row spacing to cover every tile size.
        if(a===base&&row>0&&row<112){
          const bend=112*Math.abs((b[j+618]-a[j+618])+(b[j-618]-a[j-618])-2*(b[j]-a[j]));
          stats.bend=Math.max(stats.bend,bend);
        }
        // Only the four manually verified interior scalp patches may
        // correct the flood fill. Check the original guard everywhere else.
        const patch=['F98','F101','M16','M149'].includes(face.id)&&col>=35&&col<=69&&row>=3&&row<28;
        if(mask(col,row)<=2||(!patch&&raw(col,row)<=2)||Math.abs(x)>180||y>=-95)
          stats.contour=Math.max(stats.contour,d);
        stats.vertical=Math.max(stats.vertical,Math.abs(dy));
      }
    }
    return max;
  }
  for(const key of hairKeys){
    if(p.cut.disabled[key]||(!side&&hairSide(face,key))||
       (side&&['hairPart','hairVolume'].includes(key)))continue;
    const neg=project({[key]:-1}),pos=project({[key]:1});
    const d=Math.min(compare(base,neg,key),compare(base,pos,key));
    if(hairSide(face,key)===side)stats.travel[key]=d;
    if(key!=='hairPart')mixed[key]=1;
  }
  // If a lengthening and a raised hairline are the same displacement
  // with opposite signs, one slider can completely cancel the other.
  if(!side&&stats.travel.hairLength&&stats.travel.hairLine){
    const L=project({hairLength:.7}),H=project({hairLine:.7});
    let ll=0,hh=0,lh=0;
    for(let j=0;j<base.length;j+=6){
      for(let i=j;i<j+2;i++){
        const l=L[i]-base[i],h=H[i]-base[i];
        ll+=l*l;hh+=h*h;lh+=l*h;
      }
    }
    stats.similarity=Math.abs(lh)/Math.sqrt(ll*hh);
    if(!(stats.similarity<.9))throw Error('overlapping hair controls '+face.id+' '+stats.similarity);
  }
  for(const sign of [-1,1]){
    const input=Object.fromEntries(Object.keys(mixed).map(k=>[k,sign]));
    const result=project(input);
    compare(base,result);
    if(!side&&!p.cut.disabled.hairPart)compare(result,project({...input,hairPart:-sign}),'hairPart');
  }
  return stats;
}};"""
CHECK = r"""async all=>{
  const keys=['hairTop','hairPart','hairLength','hairLine','hairVolume','hairBack'];
  const out={cuts:{},min:{},ear:0,neck:0,contour:0,vertical:0,eye:0,shoulder:0,tested:0,
             pairs:0,similarity:0,bend:0};
  if(records.length!==308||new Set(records.map(f=>f.id)).size!==308)throw Error('roster');
  const R=window.HairQA;
  const noPart=['F37','M40','M05','F39','M35'];
  for(const f of records){
    const id=f.id,kind=R.hairKind(f),rules=R.hairRules(f);
    if(noPart.includes(id)&&!rules.hairPart)throw Error('missing hair lock '+id);
    if(id==='M40'&&Object.keys(rules).length!==6)throw Error('bald');
    if(['F143','M132'].includes(id)&&Object.keys(rules).length)throw Error('full set '+id);
    // Check every front hot zone, including faces outside the fast mesh
    // sample. A visible lock must have a live control on the same angle.
    let fringe=false;
    for(let x=-240;x<=240;x+=10){
      for(let y=-160;y<=0;y+=10){
        if(!R.hairHit(f,x,y,false))continue;
        fringe=true;
        if(y>=-20||rules.hairLine)throw Error('eye or inactive fringe '+id);
      }
      for(let y=110;y<=390;y+=10){
        if(!R.frontLockHit(f,x,y))continue;
        if(Math.abs(x)<=120||rules.hairLength||R.hairSide(f,'hairLength'))
          throw Error('neck or inactive lock '+id);
      }
    }
    if(fringe!==R.isFringe(f))throw Error('unreachable fringe '+id);
    out.cuts[kind]=(out.cuts[kind]||0)+1;
    const sample=['F01','F19','F21','F37','F39','F42','F56','F136','F143','F154','M01','M05',
                  'M14','M35','M40','M50','M121','M132','M154'].includes(id);
    if(!all&&!sample)continue;
    const img=await load(f.sheet),args=[img,id.startsWith('F'),f.row],model=R.open(...args,true,f);
    for(const side of [false,true]){
      const stat=model.metrics(side);
      if(!side&&stat.travel.hairLength&&stat.travel.hairLine){
        out.pairs++;
        out.similarity=Math.max(out.similarity,stat.similarity);
      }
      for(const k of ['ear','neck','eye','contour','vertical','shoulder','bend'])out[k]=Math.max(out[k],stat[k]);
      for(const [key,d] of Object.entries(stat.travel)){
        if(!out.min[key]||out.min[key].d>d)out.min[key]={id,d};
        if(!(d>1))throw Error('inert '+id+' '+key+' '+d);
      }
      if(!sample)continue;
      function pixels(m,ticks){
        const c=document.createElement('canvas');c.width=c.height=298;
        drawPortrait(c,m,side,ticks);
        return c.getContext('2d').getImageData(0,0,298,298).data;
      }
      const old=CastingRenderer.open(...args,false),newer=R.open(...args,false,f);
      for(const sign of [-1,1]){
        const ticks=Object.fromEntries(keys.map(k=>[k,sign*100]));
        ticks.cheekY=40;ticks.jaw=-25;
        const a=pixels(old,ticks),b=pixels(newer,ticks);
        if(a.some((v,j)=>v!==b[j]))throw Error('challenge mismatch '+id);
        const neutral=pixels(model,{}),inactive=keys.filter(k=>rules[k]||(!side&&R.hairSide(f,k))||
          (side&&['hairPart','hairVolume'].includes(k)));
        const ignored=pixels(model,Object.fromEntries(inactive.map(k=>[k,sign*100])));
        if(neutral.some((v,j)=>v!==ignored[j]))throw Error('inactive '+id);
      }
    }
    out.tested++;
  }
  return out;
}"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("html", nargs="?", type=Path,
                        default=ROOT / "dist" / "正脸挺好的-V3.28-智能精塑版.html")
    parser.add_argument("--all", action="store_true", help="Sample the mesh of every portrait.")
    args = parser.parse_args()
    source = engine.make(ROOT / "vendor" / "renderer")
    marker = "return {draw,pick,warm};"
    assert source.count(marker) == 1
    probe = source.replace("window.CastingRenderer =", "window.HairQA =").replace(
        marker, APIS)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel=os.getenv("BROWSER_CHANNEL"), args=["--enable-unsafe-swiftshader"])
        page = browser.new_page(offline=True)
        page.goto(args.html.resolve().as_uri() + "?edit=full", wait_until="domcontentloaded")
        page.wait_for_selector(".zoom-edit #editor[data-ready]")
        page.evaluate("()=>{" + probe + "}")
        result = page.evaluate(CHECK, args.all)
        print(result, flush=True)
        assert result["tested"] == (308 if args.all else 19)
        if args.all:
            assert result["pairs"] == 178
        assert max(result[k] for k in ("neck", "ear", "eye")) < .3
        assert max(result[k] for k in ("contour", "vertical")) < .1
        assert result["bend"] < .7
        assert result["shoulder"] < .01
        browser.close()


if __name__ == "__main__":
    main()
