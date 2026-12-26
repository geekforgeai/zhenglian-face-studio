"""Package only the V3.26 game, keeping its optional model off the critical path."""
from pathlib import Path
import argparse
import re,base64
root=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--input',type=Path,default=root/'dist'/'正脸挺好的-V3.26-极致手感版.html')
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
(site/'landmarks-v17.js').write_text(vendor,encoding='utf8')
page=page.replace(code,"""
let loadFactory;
function detectorFactory(){
  if(!loadFactory)loadFactory=new Promise((resolve,reject)=>{
    const js=document.createElement('script');
    js.src='landmarks-v17.js';
    js.onload=()=>typeof js.createDetector==='function'?resolve(js.createDetector):reject(Error('model unavailable'));
    js.onerror=()=>reject(Error('failed to load'));
    document.head.append(js);
  }).catch(e=>{loadFactory=null;throw e});
  return loadFactory;
}
""")
assert page.count('detector??=offlineDetector();')==2
page=page.replace('detector??=offlineDetector();\n      faces=await',"""if(!detector){
        const factory=await detectorFactory();
        if(ticket!==loadId)return;
        detector=factory();
      }
      faces=await""").replace('detector??=offlineDetector();',"""if(!detector){
          const factory=await detectorFactory();
          if(!alive())return;
          detector=factory();
        }""")
assert 'offlineDetector' not in page
page=page.replace('首次使用需要加载本地模型','首次使用需下载定位模型，照片留在本机').replace('可手动标记，或用新版浏览器打开完整离线版。','可手动标记，也可检查网络后重试。')
page=page.replace('<head>','<head><meta name="robots" content="noindex,nofollow,noarchive"><meta name="referrer" content="no-referrer">',1)
(site/'robots.txt').write_text('User-agent: *\nDisallow: /\n',encoding='utf8')
(site/'index.html').write_text(page,encoding='utf8')
print('Entry',len(page.encode('utf8')),'bytes,',n,'photos,',len(vendor),'model bytes')
assert len(list(images.glob('*.webp')))==289 and len(page)<1200000
