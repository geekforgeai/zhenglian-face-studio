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
function mountFineLayout(pane,sliders,blocked,reset){
  const grip=document.createElement('button');
  grip.type='button';grip.id='editFineMove';
  grip.title='拖动滑块面板，轻点恢复自动避让';
  grip.setAttribute('aria-label',grip.title);
  grip.setAttribute('aria-controls',sliders.id);
  pane.append(grip);
  let manual=null,drag=null,box=null;
  const clamp=n=>Math.max(0,Math.min(1,n));
  function place(){
    if(sliders.hidden || !pane.classList.contains('zoom-edit')){box=null;return}
    // Resolve actual layout coordinates once here. The transform never
    // participates in layout, so pointermove only writes a pair of styles.
    const s=getComputedStyle(pane.querySelector('.head'));
    const left=parseFloat(s.paddingLeft)||0,right=parseFloat(s.paddingRight)||0;
    const top=pane.querySelector('.head').offsetHeight+34;
    const bottom=parseFloat(getComputedStyle(grip).scrollMarginBottom)||12;
    const w=sliders.offsetWidth,h=sliders.offsetHeight;
    const x=sliders.offsetLeft,y=sliders.offsetTop;
    const maxX=Math.max(left,pane.clientWidth-right-w);
    const maxY=Math.max(top,pane.clientHeight-bottom-h);
    box={x,y,w,h,left,top,maxX,maxY,dx:maxX-left,dy:maxY-top};
    move(manual);
  }
  function move(pos){
    if(!box)return;
    const b=box;
    b.l=pos?Math.round(b.left+b.dx*pos.x):b.x;
    b.t=pos?Math.round(b.top+b.dy*pos.y):b.y;
    b.r=b.l+b.w;b.b=b.t+b.h;
    sliders.style.transform=pos?'translate3d('+(b.l-b.x)+'px,'+(b.t-b.y)+'px,0)':'';
    grip.style.transform='translate3d('+(b.l+b.w/2-38)+'px,'+(b.t-34)+'px,0)';
    grip.toggleAttribute('data-moved',!!pos);
  }
  function cancel(){
    if(!drag)return;
    const {id,prev}=drag;
    drag=null;manual=prev;move(manual);
    if(grip.hasPointerCapture(id))grip.releasePointerCapture(id);
  }
  function auto(){
    manual=null;place();reset();
  }
  grip.onpointerdown=e=>{
    if(blocked()||!box||!e.isPrimary||e.button!==0)return;
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,prev:manual,x:e.clientX,y:e.clientY,l:box.l,t:box.t};
  };
  grip.onpointermove=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!drag.moved && Math.hypot(dx,dy)<4)return;
    drag.moved=true;
    const b=box;
    manual={x:b.dx?clamp((drag.l+dx-b.left)/b.dx):.5,
      y:b.dy?clamp((drag.t+dy-b.top)/b.dy):1};
    move(manual);
  };
  grip.onpointerup=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const tap=!drag.moved;drag=null;
    if(tap)auto();else move(manual);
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
  };
  return {place,cancel,
    clear(){cancel();box=manual=null;sliders.style.transform=''},
    get busy(){return !!drag},
    get manual(){return !!manual},
    get bounds(){return box},
    avoid(x,y){
      // A manual preference survives temporary avoidance. Only a fresh
      // selection can relocate it, never move the range under a finger.
      const b=box;
      if(!b||drag||!this.covered(x,y,38))return;
      const opposite=y>(b.top+b.maxY+b.h-34)/2?0:1;
      const lateral=x>(b.left+b.maxX+b.w)/2?0:1;
      const pos={x:manual?.x??(b.dx?(b.l-b.left)/b.dx:.5),y:opposite};
      if(b.dx>b.w*.5)pos.x=lateral;
      move(pos);
    },
    covered(x,y,pad=25){
      const b=box;
      return !!(b && x>b.l-pad && x<b.r+pad && y<b.b+pad &&
        y>b.t-pad-(Math.abs(x-(b.l+b.r)/2)<38+pad?34:0));
    }
  };
}
