// Loaded only by the web distribution. Read decoded bytes rather than
// Content-Length, which is the much smaller compressed length on Pages.
let detectorFactory,reloadDetector=false;
async function webDetector(progress,controller=new AbortController()){
  if(detectorFactory)return detectorFactory();
  const total=/*MODEL_BYTES*/0;
  let timeout,last=-1;
  function advance(bytes){
    clearTimeout(timeout);
    // No total time limit. Slow connections may keep making progress.
    timeout=setTimeout(()=>controller.abort(),20000);
    const n=Math.min(100,Math.floor(100*bytes/total));
    if(n!==last)progress(last=n);
  }
  const js=document.createElement('script');
  const {signal}=controller;
  try{
    advance(0);
    const res=await fetch('landmarks-v17.js',{
      signal,mode:'same-origin',cache:reloadDetector?'reload':'default'
    });
    if(!res.ok)throw Error('model download failed');
    const chunks=[];
    if(res.body?.getReader){
      const reader=res.body.getReader();
      let received=0;
      while(true){
        const {done,value}=await reader.read();
        if(done)break;
        chunks.push(value);advance(received+=value.byteLength);
      }
    }else chunks.push(await res.arrayBuffer());
    const asset=new Blob(chunks,{type:'text/javascript'});
    if(asset.size!==total||signal.aborted)throw Error('incomplete model');
    advance(total);
    js.src=URL.createObjectURL(asset);
    await new Promise((resolve,reject)=>{
      js.onload=resolve;js.onerror=reject;
      signal.addEventListener('abort',reject,{once:true});
      document.head.append(js);
    });
    if(signal.aborted||typeof js.createDetector!=='function')throw Error('model unavailable');
    detectorFactory=js.createDetector;
    return detectorFactory();
  }catch(err){
    reloadDetector=true;
    throw err;
  }finally{
    clearTimeout(timeout);
    js.remove();
    if(js.src)URL.revokeObjectURL(js.src);
  }
}
