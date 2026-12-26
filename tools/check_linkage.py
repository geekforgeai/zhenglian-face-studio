"""Check both directions, neighbouring controls and mesh safety offline."""
import argparse
import os
from pathlib import Path
from statistics import median
import sys

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'source'))
import engine


# Expose the projected mesh on a test-only copy of the shipped renderer.
# Copy the coordinates immediately as the production mesh reuses its buffer.
PROBE = """return {draw,pick,measure(side,edits,checkArea=false) {
  const i=+side;
  const surface=surfaces[i]??=buildSurface(p,side,tiles[i]??=isolate(i));
  const vertices=surface.project(editingPose({cheekZ:0,...edits},precise));
  if(checkArea){
    const idx=surface.indices;
    for(let j=0;j<idx.length;j+=3){
      const a=6*idx[j],b=6*idx[j+1],c=6*idx[j+2];
      const area=(vertices[b]-vertices[a])*(vertices[c+1]-vertices[a+1])-
        (vertices[c]-vertices[a])*(vertices[b+1]-vertices[a+1]);
      if(!(area>0))throw Error('degenerate or folded triangle: '+j/3);
    }
  }
  const xy=new Float32Array(vertices.length/3);
  for(let j=0,k=0;j<vertices.length;j+=6){
    xy[k++]=vertices[j];
    xy[k++]=vertices[j+1];
  }
  return xy;
}};"""


CHECK = r"""async ids=>{
  const result={checked:0,pairs:[],apple:[],brows:[],profileApple:[],eye:[]};
  const keys=columns.flatMap(g=>g.params.map(([key])=>key)).filter(k=>!k.startsWith('hair'));
  if(new Set(keys).size!==54)throw Error('expected 54 facial controls');
  const delta=(a,b)=>a.map((x,i)=>x-b[i]);
  function peak(v){
    let max=0;
    for(let i=0;i<v.length;i+=2)max=Math.max(max,v[i]**2+v[i+1]**2);
    return 390*Math.sqrt(max);
  }
  function similarity(a,b){
    let aa=0,bb=0,ab=0;
    for(let i=0;i<a.length;i++){aa+=a[i]*a[i];bb+=b[i]*b[i];ab+=a[i]*b[i]}
    return Math.abs(ab/Math.sqrt(aa*bb));
  }
  for(const id of ids){
    const f=faces[id], image=await load(f.sheet);
    const model=LinkProbe.open(image,id.startsWith('F'),f.row,true,f);
    for(const side of [false,true]){
      const read=(edits,guard)=>model.measure(side,edits,guard);
      const neutral=read({},true), directions={};
      for(const key of keys.filter(k=>sharedKeys.includes(k)||profileKeys.includes(k)===side)){
        const pos=directions[key]=delta(read({[key]:.65}),neutral);
        const neg=delta(read({[key]:-.65}),neutral);
        if(!(peak(pos)>.45 && Math.abs(peak(pos)-peak(neg))<.12))
          throw Error(id+' '+side+' '+key+' asymmetric or weak: '+peak(pos)+' '+peak(neg));
        result.checked++;
      }
      const correlation=side?similarity(directions.chinZ,directions.lowerJaw):
        similarity(directions.noseY,directions.up);
      result.pairs.push([id,side,correlation]);
      function balanced(key,other){
        const origin=read(other);
        return [.8,-.8].map(sign=>peak(delta(read({...other,[key]:sign},true),origin)));
      }
      const apple=balanced('apple',{cheekZ:.8,hollow:.8,smile:.8});
      (side?result.profileApple:result.apple).push(apple);
      if(!side){
        result.brows.push(balanced('browGap',{width:.8,gap:.8}));
        const alone=peak(delta(read({eyeW:.8}),neutral));
        const together=balanced('eyeW',{eyeH:.8,tilt:.8,gap:.8,inner:.8});
        result.eye.push(Math.min(...together)/alone);
      }
      for(const pattern of [()=>1,()=>-1,(_,i)=>i%2?1:-1,(_,i)=>i%2?-1:1]){
        read(Object.fromEntries(keys.map((k,i)=>[k,pattern(k,i)])),true);
      }
    }
  }
  return result;
}"""


def run(dist):
    html, = dist.glob('*.html')
    renderer = engine.make(ROOT / 'vendor' / 'renderer')
    assert renderer in html.read_text('utf-8'), 'Rebuild the game first'
    assert renderer.count('return {draw,pick};') == 1
    probe = renderer.replace('window.CastingRenderer =', 'window.LinkProbe =').replace(
        'return {draw,pick};', PROBE)
    ids = ['F143', 'M132', 'F37', 'F01', 'M154', 'M01', 'M40', 'F136', 'F05', 'M08']
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=os.getenv('BROWSER_CHANNEL'),
                                     args=['--enable-unsafe-swiftshader'])
        page = browser.new_page(offline=True)
        page.goto(html.resolve().as_uri() + '?edit=full')
        page.wait_for_selector('.zoom-edit #editor[data-ready]')
        page.evaluate('()=>{' + probe + '}')
        result = page.evaluate(CHECK, ids)
        browser.close()
    return result


def verify(result):
    print('Symmetric single-slider cases:', result['checked'])
    assert result['checked'] == 720
    for key in ('apple', 'profileApple', 'brows'):
        pairs = result[key]
        ratio = min(min(a, b) / max(a, b) for a, b in pairs)
        print(key, 'median peaks (px):', [round(median(col), 2) for col in zip(*pairs)],
              'minimum balance:', round(ratio, 3))
        assert ratio > .78, (key, pairs)
    for side, description in [(False, 'nose height vs tip tilt'), (True, 'chin vs jaw')]:
        values = [score for _, profile, score in result['pairs'] if profile == side]
        print(description, 'median cosine:', round(median(values), 3))
        assert median(values) < .8, values
    print('Minimum eye-width retention:', round(min(result['eye']), 3))
    assert min(result['eye']) > .77, result['eye']


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('dist', type=Path, nargs='?', default=ROOT / 'dist')
    verify(run(parser.parse_args().dist))
