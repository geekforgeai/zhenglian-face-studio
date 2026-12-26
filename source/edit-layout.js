// The same availability rule applies to the catalogue, freehand pins and
// native ranges. A ponytail can have visible ends only in the side photo.
function allowedHair(key){
  return !active || !key.startsWith('hair') || !CastingRenderer.hairRules(active)[key];
}
function wantsSide(key,face=active){
  return profileKeys.includes(key) ||
    !!(face && key==='hairLength' && CastingRenderer.hairSide(face,key));
}

// Position an independent transparent overlay. Store its coordinates as
// fractions of available travel, so rotation or a shorter pin panel cannot
// strand the grip outside a safe area. A tap restores automatic placement.
function mountFineLayout(pane,sliders,blocked,reset,settle){
  const header=pane.querySelector('.head');
  const controls=['#editShrink','.turn','#editFineToggle','#editFineHide','#editTools']
    .map(selector=>header.querySelector(selector));
  const grip=document.createElement('button');
  grip.type='button';grip.id='editFineMove';
  grip.title='拖动滑块面板，轻点恢复自动避让';
  grip.setAttribute('aria-label',grip.title);
  grip.setAttribute('aria-controls',sliders.id);
  const swap=document.createElement('button');
  swap.id='editSwapEye';swap.type='button';swap.hidden=true;
  swap.setAttribute('aria-controls','editor');
  pane.append(grip,swap);
  let manual=null,drag=null,box=null,landing=[];
  // Evaluate the full 44px touch rectangles, not just the visible glyphs.
  // Keep the familiar layout if clear. Only pack buttons along an edge
  // when it exposes more of the photographed feature, without zooming out.
  function avoidHeader(targets){
    const bottom=header.offsetHeight-4;
    const near=targets.filter(([,y,pad])=>y<bottom+pad&&y>bottom-44-pad);
    if(!near.length){header.removeAttribute('data-park');return}
    const style=getComputedStyle(header);
    const start=parseFloat(style.paddingLeft),end=header.clientWidth-parseFloat(style.paddingRight);
    const widths=controls.map(el=>el.offsetWidth);
    const total=widths.reduce((sum,w)=>sum+w,0)+12;
    const normal=[start,start+widths[0],(header.clientWidth-widths[2])/2,
      end-widths[4]-widths[3],end-widths[4]];
    const cost=positions=>near.reduce((sum,[x,,pad,weight])=>sum+
      (positions.some((l,i)=>x>l-pad&&x<l+widths[i]+pad)?weight:0),0);
    let best=cost(normal),edge='';
    if(best&&total<=end-start){
      for(const side of ['right','left']){
        let left=side==='right'?end-total:start;
        const hits=cost(widths.map((w,i)=>{if(i===2)left+=12;left+=w;return left-w}));
        if(hits<best){edge=side;best=hits}
      }
    }
    if(edge)header.dataset.park=edge;
    else header.removeAttribute('data-park');
  }
  const clamp=n=>Math.max(0,Math.min(1,n));
  function stopLanding(){
    for(const animation of landing)animation.cancel();
    landing=[];
  }
  function place(){
    stopLanding();
    if(sliders.hidden || !pane.classList.contains('zoom-edit')){box=null;return}
    // Resolve actual layout coordinates once here. The transform never
    // participates in layout, so pointermove only writes a pair of styles.
    const s=getComputedStyle(header);
    const left=parseFloat(s.paddingLeft)||0,right=parseFloat(s.paddingRight)||0;
    const side=sliders.hasAttribute('data-side-grip');
    const top=header.offsetHeight+(side?2:34);
    const bottom=parseFloat(getComputedStyle(grip).scrollMarginBottom)||12;
    const w=sliders.offsetWidth,h=sliders.offsetHeight;
    const x=sliders.offsetLeft,y=sliders.offsetTop;
    const maxX=Math.max(left,pane.clientWidth-right-w-(side?34:0));
    const maxY=Math.max(top,pane.clientHeight-bottom-h);
    box={x,y,w,h,left,right,top,maxX,maxY,dx:maxX-left,dy:maxY-top,side};
    grip.toggleAttribute('data-side',side);
    move(manual);
  }
  function overlaps(l,t,offset,[x,y,pad=20]){
    if(box.side)return y>t-pad&&y<t+box.h+pad&&x>l-pad&&x<l+box.w+34+pad;
    if(y>=t+box.h+pad||y<=t-34-pad||x<=l-pad||x>=l+box.w+pad)return false;
    // The handle occupies only a small part of the row above the panel.
    return y>t-pad||Math.abs(x-l-box.w/2-offset)<38+pad||
      (!swap.hidden&&x<l+78+pad);
  }
  function move(pos,offset=0){
    if(!box)return;
    const b=box;
    b.l=pos?Math.round(b.left+b.dx*pos.x):b.x;
    b.t=pos?Math.round(b.top+b.dy*pos.y):b.y;
    b.r=b.l+b.w;b.b=b.t+b.h;
    b.pos=pos;b.offset=offset;
    sliders.style.transform=pos?'translate3d('+(b.l-b.x)+'px,'+(b.t-b.y)+'px,0)':'';
    swap.style.transform='translate3d('+b.l+'px,'+(b.t-34)+'px,0)';
    const gx=b.side?b.r:b.l+b.w/2-38+offset,gy=b.side?b.t+b.h/2-38:b.t-34;
    grip.style.transform='translate3d('+gx+'px,'+gy+'px,0)';
    grip.toggleAttribute('data-moved',!!manual);
  }
  function cancel(){
    if(!drag)return;
    const {id,prev,pos,offset}=drag;
    drag=null;manual=prev;move(pos,offset);
    if(grip.hasPointerCapture(id))grip.releasePointerCapture(id);
  }
  function auto(){
    manual=null;place();reset();
  }
  grip.onpointerdown=e=>{
    if(blocked()||!box||!e.isPrimary||e.button!==0)return;
    stopLanding();
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,prev:manual,pos:box.pos,offset:box.offset,x:e.clientX,y:e.clientY,l:box.l,t:box.t};
  };
  grip.onpointermove=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!drag.moved && Math.hypot(dx,dy)<4)return;
    drag.moved=true;
    const b=box;
    manual={x:b.dx?clamp((drag.l+dx-b.left)/b.dx):.5,
      y:b.dy?clamp((drag.t+dy-b.top)/b.dy):1};
    move(manual,drag.offset);
  };
  grip.onpointerup=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const tap=!drag.moved;drag=null;
    if(tap){auto();return}
    // Keep the release position as a preference, but move only as far
    // as necessary to uncover the feature. Never fight an active drag.
    const elements=[sliders,grip,swap],before=elements.map(el=>el.style.transform);
    settle();
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
      elements.forEach((el,i)=>{
        if(el.animate&&before[i]!==el.style.transform)
          landing.push(el.animate([{transform:before[i]},{transform:el.style.transform}],
            {duration:150,easing:'ease-out'}));
      });
    }
  };
  grip.onlostpointercapture=grip.onpointercancel=e=>{if(e.pointerId===drag?.id)cancel()};
  grip.onclick=e=>{if(!e.detail&&!blocked())auto()};
  grip.onkeydown=e=>{
    if(!box||blocked()||!e.key.startsWith('Arrow'))return;
    e.preventDefault();
    const b=box,dx=(e.key==='ArrowRight')-(e.key==='ArrowLeft'),
      dy=(e.key==='ArrowDown')-(e.key==='ArrowUp');
    manual={x:b.dx?clamp((b.l-b.left+dx*24)/b.dx):.5,y:b.dy?clamp((b.t-b.top+dy*24)/b.dy):1};
    move(manual);
    settle();
  };
  return {place,cancel,swap,
    clear(){stopLanding();cancel();box=manual=null;sliders.style.transform='';header.removeAttribute('data-park')},
    get busy(){return !!drag},
    get manual(){return !!manual},
    get bounds(){return box},
    avoid(targets){
      avoidHeader(targets);
      // Test the actual projected hit zones. Moving the grip alone is
      // preferable to relocating all three tracks. Never overwrite manual.
      const b=box;
      if(!b||drag||!targets.length)return;
      const cost=(l,t,d)=>targets.reduce((n,p)=>n+(overlaps(l,t,d,p)?p[3]:0),0);
      let best=cost(b.l,b.t,b.offset),choice=null;
      if(!best)return;
      const x0=b.dx?(b.l-b.left)/b.dx:.5,y0=b.dy?(b.t-b.top)/b.dy:1;
      const shift=Math.min(116,Math.floor(b.w/2)-43);
      const candidates=[[x0,y0],[x0,1],[x0,0],[1,1],[0,1],[1,0],[0,0]];
      if(manual){
        // Test the boundaries of the protected area, including the grip
        // above the tracks. Prefer the shortest clear translation.
        for(const [x,y,pad=20] of targets){
          if(b.dy)for(const t of [y-pad-b.h-1,y+pad+1,y+pad+35])
            candidates.push([x0,clamp((t-b.top)/b.dy)]);
          if(b.dx)for(const l of [x-pad-b.w-1,x+pad+1])
            candidates.push([clamp((l-b.left)/b.dx),y0]);
        }
        const distance=([x,y])=>Math.hypot((x-x0)*b.dx,(y-y0)*b.dy);
        candidates.sort((a,b)=>distance(a)-distance(b));
      }
      for(const [x,y] of candidates){
        const l=Math.round(b.left+x*b.dx),t=Math.round(b.top+y*b.dy);
        for(const offset of b.side?[0]:swap.hidden?[0,shift,-shift]:[0,shift]){
          const hits=cost(l,t,offset);
          if(hits>=best)continue;
          best=hits;
          choice=[x===x0&&y===y0?b.pos:{x,y},offset];
          if(!best)return move(...choice);
        }
      }
      if(choice)move(...choice);
    },
    covered(x,y,pad=25){
      return !!box&&overlaps(box.l,box.t,box.offset,[x,y,pad]);
    }
  };
}
