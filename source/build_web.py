"""Prepare a GitHub Pages build with lazy portraits and on-demand landmarks."""
from pathlib import Path
import argparse
import re,base64,json
import build
root=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--input',type=Path,default=root/'dist'/(build.TITLE+'.html'))
parser.add_argument('--out',type=Path,default=root/'dist'/'web')
args=parser.parse_args()
site=args.out
site.mkdir(parents=True,exist_ok=True)
images=site/'cards'
images.mkdir(exist_ok=True)
page=args.input.read_text(encoding='utf8')
def image(m):
    name=m[2]+'.webp'
    raw=base64.b64decode(m[3],validate=True)
    assert raw[:4]==b'RIFF' and raw[8:12]==b'WEBP'
    (images/name).write_bytes(raw)
    return m[1]+'cards/'+name+'</script>'
page,n=re.subn(r'(<script type="application/octet-stream" id="((?:picture|studio-source)-[0-9-]+)">)data:image/webp;base64,([^<]+)</script>',image,page)
assert n==289,n
vendor=(root/'vendor/mediapipe/face-model.js').read_text('utf8')
code='const offlineDetector='+vendor.split('=',1)[1]
assert page.count(code)==1
model_bytes=(site/'landmarks-v17.js').write_bytes(vendor.encode('utf8'))
loader=build.inject(build.get('web-model.js'),'/*MODEL_BYTES*/0',str(model_bytes))
page=build.inject(page,code,loader)
page=page.replace('首次使用需要加载本地模型','首次使用需下载定位模型，照片留在本机').replace('可手动标记，或用新版浏览器打开完整离线版。','可手动标记，也可检查网络后重试。')

# The 28,000 opponent IDs have a shared prefix within each matchup. Store
# each suffix in one byte, retaining order and historical gaps in numbering.
cast=build.data('roster.json')
matchups=build.data('matchups.json')
clues=list(next(iter(matchups.values())))
packed=bytearray()
for face in cast:
    key=face['id']
    assert list(matchups[key])==clues
    for choices in matchups[key].values():
        assert len(choices)==20 and all(v==f"{key[0]}{int(v[1:]):02d}" for v in choices)
        packed.extend(int(v[1:]) for v in choices)
compact="""const rivals=(()=>{
  const ids=atob('"""+base64.b64encode(packed).decode('ascii')+"""');
  const clues="""+json.dumps(clues)+""";
  let offset=0;
  return Object.fromEntries(cast.map(({id})=>[id,Object.fromEntries(clues.map(k=>[k,
    Array.from({length:20},()=>id[0]+String(ids.charCodeAt(offset++)).padStart(2,'0'))
  ]))]));
})();"""
page=build.inject(page,'const rivals='+build.get('matchups.json')+';',compact)

# Start the only visible request during HTML transfer on a fresh QR entry.
# For returning players the editor resolves their saved character first.
first=next(f['sheet'] for f in cast if f['id']=='F143')
preload="""<script>
try{
  const q=new URLSearchParams(location.search);
  if(!location.hash&&!q.get('spot')&&q.get('edit')==='full'&&!localStorage.length){
    const hero=document.createElement('link');
    hero.rel='preload';hero.as='image';hero.fetchPriority='high';
    hero.href='cards/picture-"""+str(first)+""".webp';
    document.head.append(hero);
  }
}catch{}
</script>"""
page=page.replace('<style>',preload+'<style>',1)
page=page.replace('<head>','<head><meta name="robots" content="noindex,nofollow,noarchive"><meta name="referrer" content="no-referrer">',1)
(site/'robots.txt').write_text('User-agent: *\nDisallow: /\n',encoding='utf8')
(site/'index.html').write_text(page,encoding='utf8',newline='\n')
print('Entry',len(page.encode('utf8')),'bytes,',n,'photos,',model_bytes,'model bytes')
assert len(list(images.glob('*.webp')))==289 and len(page)<1200000
