function spotFormatSwitch(paired){
  const icon='<svg viewBox="0 0 24 24" aria-hidden="true">'+(paired?
    '<rect x="4" y="3" width="16" height="18" rx="3"/>':
    '<rect x="1.5" y="4" width="9" height="16" rx="2"/><rect x="13.5" y="4" width="9" height="16" rx="2"/>')+'</svg>';
  return homeBtn('swapSpot',icon+(paired?'单图找茬':'双图找茬'),'spot-mode-switch');
}

// Keep coordinates relative to each full canvas, even when its sides are
// cropped. Both planes have the same transform, so landmarks stay aligned.
function mountPair(frame,canvas,options,listen,changed){
  const box=document.createElement('div');
  box.className='spot-twin';
  frame.before(box);
  const reference=document.createElement('canvas');
  reference.width=canvas.width;reference.height=canvas.height;
  reference.dataset.spot='reference';
  reference.setAttribute('aria-label','原图，轻点两图不同的位置');
  const left=document.createElement('div');
  left.className='spot-frame spot-reference';
  const planes=[reference,canvas].map((image,i)=>{
    const pane=i?frame:left, plane=document.createElement('div');
    pane.dataset.label=i?'对照':'原图';
    plane.className='spot-plane';
    plane.append(image);pane.prepend(plane);box.append(pane);
    return plane;
  });
  const zoom=document.createElement('button');
  zoom.type='button';zoom.className='spot-zoom';zoom.dataset.spot='zoom';
  options.prepend(zoom);
  const magnify='<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6M7 10h6';
  let scale=1,x=0,y=0,crop=.55,drag=null,ignore=false;
  function position(){
    const limitX=(scale-crop)/2,limitY=(scale-1)/2;
    x=Math.max(-limitX,Math.min(limitX,x));y=Math.max(-limitY,Math.min(limitY,y));
    for(const p of planes)p.style.transform='translate('+x*100+'%,'+y*100+'%) scale('+scale+')';
  }
  function resize(next){
    scale=next;drag=null;x=y=0;ignore=false;
    zoom.innerHTML=magnify+(scale===1?'M10 7v6':'')+'"/></svg>'+(scale===1?'放大对照':'恢复全图');
    zoom.setAttribute('aria-pressed',String(scale>1));
    box.classList.toggle('magnified',scale>1);position();
  }
  listen(zoom,'click',()=>{resize(scale===1?1.9:1);changed()});
  for(const target of [canvas,reference]){
    listen(target,'pointerdown',e=>{
      if(!e.isPrimary||e.button!==0)return;
      ignore=false;
      if(scale===1)return;
      drag={pointer:e.pointerId,left:e.clientX,top:e.clientY,x,y,size:target.getBoundingClientRect().width/scale};
      try{target.setPointerCapture(e.pointerId)}catch{}
    });
    listen(target,'pointermove',e=>{
      if(!drag||e.pointerId!==drag.pointer)return;
      const dx=e.clientX-drag.left,dy=e.clientY-drag.top;
      if(!ignore&&Math.hypot(dx,dy)<4)return;
      ignore=true;
      x=drag.x+dx/drag.size;y=drag.y+dy/drag.size;position();
    });
    for(const event of ['pointerup','pointercancel','lostpointercapture'])listen(target,event,e=>{
      if(drag?.pointer===e.pointerId)drag=null;
    });
  }
  return {
    reference,planes,zoomed:()=>scale>1,suppressTap:()=>ignore,
    prepare(source,spots){
      reference.getContext('2d').putImageData(source,0,0);
      const half=source.width/2;
      crop=Math.min(1,Math.max(.55,...spots.map(p=>(Math.abs(p.hitX-half)+44)/half)));
      box.style.setProperty('--crop',crop);
      this.reset();
    },
    reset(){
      resize(1);
      box.querySelectorAll('.spot-pulse').forEach(el=>el.remove());
    }
  };
}
