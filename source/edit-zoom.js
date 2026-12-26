// Camera controls only change the visible rectangle of the original square.
// Mesh picking, edits, comparisons and saves all use the same #editor canvas.
function mountEditZoom(canvas,face,releaseComparison){
  const pane=canvas.closest('.editPane'),box=canvas.parentElement;
  const header=pane.querySelector('.head'),heading=header.querySelector('b');
  const hold=box.querySelector('.hold'),undo=pane.querySelector('#revert');
  const actions=undo.parentElement,sliders=pane.querySelector('.sliders');
  sliders.id='sculptSliders';
  const glyph=d=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+d+'"/></svg>';
  const expand=glyph('M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5');
  const shrink=glyph('M5 9l7 7 7-7');
  // Navigation and ranges share the editor's catalogue. Only camera targets
  // and the nearest group for a freehand selection are specific to this view.
  const focusByGroup={
    轮廓:'face',骨相:'face',眼睛:'eyes',鼻子:'nose',嘴唇:'lips',侧脸:'profile',
    额头:'forehead',颧骨:'cheeks',下颌:'jaw',眼眶:'eyes',面颊:'cheeks',眼型:'eyes',
    眉形:'brows',眉尾:'brows',鼻型:'nose',唇形:'lips',唇峰:'lips',下巴:'chin',
    头发:'hair',发际:'hairline'
  };
  const nearestGroup={
    发顶:'头发',侧发:'头发',后发:'头发',耳朵:'下巴',太阳穴:'额头',眉骨:'眼眶',
    眼窝:'眼眶',山根:'鼻型',鼻翼:'鼻子',鼻梁:'侧脸',鼻尖:'鼻型',鼻基底:'面颊',嘴角:'嘴唇'
  };
  const groupButtons=kind=>columns.map(({title},i)=>
    '<button type="button" data-zoom-'+kind+'="'+i+'">'+panelTitle(title)+'</button>').join('');
  box.insertAdjacentHTML('beforeend','<button type="button" id="editExpand" aria-label="全屏捏脸">'+expand+'全屏</button>');
  header.insertAdjacentHTML('afterbegin','<button type="button" id="editShrink" aria-label="收起全屏" hidden>'+shrink+'收起</button>');
  const fine=document.createElement('button');
  fine.id='editFineToggle';fine.type='button';fine.hidden=true;
  fine.setAttribute('aria-controls','sculptGroups');
  fine.innerHTML='<span></span><small hidden>定点</small>'+glyph('M6 9l6 6 6-6');
  const hide=document.createElement('button');
  hide.id='editFineHide';hide.type='button';hide.hidden=true;
  hide.setAttribute('aria-controls',sliders.id);
  hide.innerHTML=icon('sliders');
  heading.after(fine,hide);
  const more=document.createElement('button');
  more.id='editTools';more.type='button';more.hidden=true;
  more.setAttribute('aria-label','更多捏脸工具');
  more.setAttribute('aria-controls','sculptTools');
  more.setAttribute('aria-expanded','false');
  more.innerHTML=glyph('M5 12h.01M12 12h.01M19 12h.01');
  header.append(more);
  // Only visible behind the photograph when zooming out to see its edges.
  const backdrop=document.createElement('canvas');
  backdrop.width=backdrop.height=64;
  backdrop.className='zoomBackdrop';backdrop.hidden=true;
  backdrop.setAttribute('aria-hidden','true');
  box.prepend(backdrop);
  const grid=document.createElement('div');
  grid.id='sculptGroups';grid.className='zoomGroups';grid.hidden=true;
  grid.setAttribute('role','group');grid.setAttribute('aria-label','全部捏脸部位');
  grid.innerHTML=groupButtons('group');
  const dock=document.createElement('div');
  dock.className='zoomDock';dock.hidden=true;dock.id='sculptTools';
  dock.innerHTML='<div class="zoomParts" role="group" aria-label="滑动切换部位">'+
    '<button type="button" data-zoom-part="face" aria-label="恢复全脸取景">全脸</button>'+
    '<div class="zoomStrip">'+groupButtons('tab')+'</div></div><div class="zoomTools">'+
    '<button type="button" id="editPan" aria-label="单指移动画面" title="移动画面" aria-pressed="false">'+
      glyph('M12 3v18M3 12h18M9 6l3-3 3 3m0 12-3 3-3-3M6 9l-3 3 3 3m12 0 3-3-3-3')+'</button>'+
    '<div class="zoomStep"><button type="button" id="editZoomOut" aria-label="缩小">−</button>'+
    '<output aria-label="缩放倍率"></output><button type="button" id="editZoomIn" aria-label="放大">+</button></div></div>'+
    '<div class="zoomActions"><button id="zoomChange">换人</button>'+
    '<button id="zoomReset">归零</button><button id="zoomSave" disabled>'+
    (seedEdit?'另存作品':'保存作品')+'</button></div><p class="zoomHelp" role="status"></p>';
  pane.append(grid,dock);
  const find=s=>pane.querySelector(s);
  const open=find('#editExpand'),close=find('#editShrink'),pan=find('#editPan');
  const tools=find('.zoomTools'),out=find('#editZoomOut'),plus=find('#editZoomIn');
  const label=dock.querySelector('output'),help=find('.zoomHelp');
  const strip=dock.querySelector('.zoomStrip');
  const choices=pane.querySelectorAll('[data-zoom-tab],[data-zoom-group]');
  const pointers=new Map(),limit=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  let full=false,moving=false,tracking=false,start=null;
  let width=0,height=0,fit=0,size=0,x=0,y=0,part='face',tileWidth=0;
  let scroll=0,observer,manualScale=0,photo;
  const outlines=[];
  function background({u,v,x:depth,y:level},name,edgeSize){
    // Leave clear studio background available for panning, even when the
    // geometric pick grid calls a far corner "hair".
    if(!photo||(!overlaySide&&(!/发|耳朵|太阳穴|轮廓|额头|下颌/.test(name)||
      Math.abs(depth)<132&&level> -230&&level<215)))return false;
    const i=Number(overlaySide);
    const [top,bottom]=face.row;
    const edge=outlines[i]??=portraitInterior(photo,i*tileWidth,top,tileWidth,bottom-top);
    if(edge(u*102,v*112))return false;
    if(overlaySide){
      const tx=(face.row[7]-2)/(tileWidth-4),ty=(face.row[8]-2)/(bottom-top-4);
      if(Math.hypot(u-tx,v-ty)*edgeSize<12)return false;
      // Bright skin can blend into the studio backdrop. Preserve the
      // calibrated inner profile, especially the tip and bridge of the nose.
      const front=19-32*Math.exp(-(((level-100)/44)**2));
      if(level>=-80&&level<300&&depth>=front&&depth<260)return false;
      if(edge((u-9/edgeSize)*102,v*112))return false;
    }
    return true;
  }
  const maxZoom=4;
  let selected='face',index=0;
  function centerOption(){
    if(dock.hidden)return;
    const b=strip.children[index];
    if(b)strip.scrollLeft=b.offsetLeft+(b.offsetWidth-strip.clientWidth)/2;
  }
  function menu(show,all=false){
    const toolsOpen=show&&!all,gridOpen=show&&all;
    more.setAttribute('aria-expanded',String(toolsOpen));
    fine.setAttribute('aria-expanded',String(gridOpen));
    dock.hidden=!toolsOpen;grid.hidden=!gridOpen;
    pane.classList.toggle('tools-open',toolsOpen);
    pane.classList.toggle('groups-open',gridOpen);
    centerOption();
  }
  strip.addEventListener('wheel',e=>{
    if(e.ctrlKey||e.metaKey||Math.abs(e.deltaX)>=Math.abs(e.deltaY))return;
    e.preventDefault();strip.scrollLeft+=e.deltaY;
  },{passive:false});
  more.onclick=()=>{
    if(!pointers.size&&!comparing&&!sliderTouch)menu(dock.hidden);
  };
  const layout=mountFineLayout(pane,sliders,
    ()=>!!(pointers.size||comparing||sliderTouch||gesture),()=>{
      placeControls();
      if(part)frame(part,true);
    });
  function placeControls(){
    // The stage itself never moves. Keep the controls on the opposite
    // edge from a tapped feature, including when the photo is panned.
    const low=['lips','chin','jaw'].includes(selected);
    const hit=gesture&&panelIndex===-1?gesture:null;
    let top=hit&&height?hit.y>height*(low ? .38 : .62):low;
    // On short phones a resting chin can coincide with the first range.
    // Move controls into forehead space without changing the camera scale.
    if(!hit&&part==='face'&&height>=width&&size&&!sliders.hidden){
      const [a,b,,eyes,,,lips,,tip]=face.row;
      const chin=overlaySide?tip+.89*(lips-eyes):lips+.49*(lips-eyes);
      pane.classList.remove('fine-top');
      top=sliders.offsetHeight>0&&y+size*(chin-2)/(b-a-4)>sliders.offsetTop-12;
    }
    pane.classList.toggle('fine-top',top);
    pane.classList.toggle('fine-left',hit&&width?hit.x>width*.54:overlaySide);
    layout.place();
  }
  function markViews(){
    for(const input of sliders.querySelectorAll('input')){
      const label=input.closest('.fineRow').querySelector('span');
      const key=input.dataset.param;
      if(input.disabled){delete label.dataset.angle;continue}
      // Small hint on an off-angle control. Switching views must never
      // replace or reposition the native range during a touch.
      if(visibleFrom(key,overlaySide))delete label.dataset.angle;
      else label.dataset.angle=overlaySide?'正脸':'侧脸';
    }
  }
  function updateSelection(name){
    const rules=CastingRenderer.hairRules(face);
    for(const input of sliders.querySelectorAll('input[data-param^=hair]')){
      const k=input.dataset.param,row=input.closest('.fineRow'),lab=row.querySelector('span');
      if(rules[k]){
        row.dataset.reason=rules[k];row.title=rules[k];
        input.setAttribute('aria-label',lab.textContent+'，'+rules[k]);
      }else if(k==='hairLine'&&rules.hairPart==='齐刘海无分缝'){
        lab.textContent='刘海边缘';input.setAttribute('aria-label',lab.textContent);
      }
    }
    if(!full)return;
    const groupName=nearestGroup[name]||name;
    index=panelIndex>=0?panelIndex:columns.findIndex(g=>g.title===groupName);
    selected=focusByGroup[groupName]||'face';
    const title=panelTitle(name);
    fine.querySelector('span').textContent=title;
    fine.querySelector('small').hidden=panelIndex!==-1;
    fine.setAttribute('aria-label',title+(panelIndex===-1?'定点':'')+'，选择全部部位');
    sliders.setAttribute('aria-label',title+'微调');
    for(const t of choices)t.setAttribute('aria-pressed',
      String(Number(t.dataset.zoomTab??t.dataset.zoomGroup)===panelIndex));
    markViews();placeControls();
  }
  function showSliders(visible){
    sliders.hidden=!visible;
    hide.setAttribute('aria-expanded',String(visible));
    hide.setAttribute('aria-label',visible?'隐藏微调滑块':'显示微调滑块');
    pane.classList.toggle('fine-open',visible);
    placeControls();
  }
  fine.onclick=e=>{
    if(pointers.size||comparing||sliderTouch)return;
    menu(grid.hidden,true);
    if(!grid.hidden&&e.detail===0)grid.children[index]?.focus({preventScroll:true});
  };
  hide.onclick=()=>{
    if(pointers.size||comparing||sliderTouch)return;
    menu(false);showSliders(sliders.hidden);
  };
  function selectGroup(i,overview=false){
    if(pointers.size||comparing||sliderTouch)return;
    menu(false);mode(false);
    const keys=columns[i].params.map(([k])=>k).filter(allowedHair);
    // Mixed groups retain the current angle until a specific slider needs
    // the other view. Single-angle groups take the user there immediately.
    const exclusive=keys.filter(k=>wantsSide(k)||!sharedKeys.includes(k));
    if(!overview&&exclusive.length&&exclusive.every(k=>!visibleFrom(k,overlaySide))&&
       (exclusive.length>=2||keys.length===exclusive.length)){
      showSide(!overlaySide);schedule();
    }
    pin=null;panelIndex=i;
    if(overview)manualScale=0;
    sliderPanels();showSliders(true);
    frame(overview?'face':selected);
  }
  function prepareParam(key){
    if(!full||panelIndex<0)return;
    const turn=!visibleFrom(key,overlaySide);
    if(turn){showSide(!overlaySide);markViews();schedule()}
    // Ears and hair ends lie outside a tight crop of the chin or crown.
    const aim={ear:'ear',hairLength:'ends',hairVolume:'temples',
      hairBack:'back',hairPart:'roots',hairTop:'hair',temple:'temple',
      chinZ:'chin',chinY:'chin',chinW:'chin',jaw:'jaw',angle:'jaw',
      lowerJaw:'jaw',base:'nose',root:'bridge',bridge:'bridge',tip:'nose',pout:'lips',
      eyeY:'eyes',ridge:'brows',axis:'profile',mid:'nose'}[key]||selected;
    if(turn||part!==aim||layout.manual)frame(aim,true,!turn&&(part===null||part==='face'||part===selected||layout.manual));
  }

  function mode(on){
    moving=on;
    pan.setAttribute('aria-pressed',String(on));
    pane.classList.toggle('zoom-move',on);
    help.textContent=on?'拖动画面 · 再点移动键继续捏脸':'拖动横条移面板 · 轻点横条复位';
  }
  function render(left,top,edge){
    size=limit(edge,fit,fit*maxZoom);
    const bound=(v,n)=>size<=n?(n-size)/2:limit(v,n-size,0);
    // Permit lateral travel in landscape even when the square fills the
    // screen exactly. The same blurred underlay covers exposed edges.
    const bleed=width>height?Math.min(width*.32,size*.53):0;
    x=bleed?limit(left,Math.min(0,width-size)-bleed,Math.max(0,width-size)+bleed):bound(left,width);
    y=bound(top,height);
    const margins=x>.1||y>.1||x+size<width-.1||y+size<height-.1;
    if(margins&&backdrop.hidden)backdrop.getContext('2d').drawImage(canvas,0,0,64,64);
    backdrop.hidden=!margins;
    const edgeFade=x>.1?(x+size<width-.1?'both':'left'):(x+size<width-.1?'right':'');
    if((canvas.dataset.fade||'')!==edgeFade)canvas.dataset.fade=edgeFade;
    const ratio=size/fit;
    canvas.style.transform='translate3d('+x+'px,'+y+'px,0) scale('+ratio+')';
    label.textContent=String(+ratio.toFixed(1))+'×';
    out.disabled=ratio<=1.001;plus.disabled=ratio>=maxZoom-.001;

  }
  function frame(k,stable=false,keepVisible=false){
    // Use measured tile-local landmarks, including the renderer's 2px crop.
    const [top,bottom,cx,eyes,half,nose,lips,tx,ty]=face.row;
    const u=lips-eyes,w=tileWidth-4,h=bottom-top-4;
    const [lockX,lockY,bothEnds]=CastingRenderer.hairFocus(face,overlaySide);
    const ends=[(overlaySide?tx:cx)+lockX*u,(overlaySide?ty:eyes)+lockY*u];
    const points=overlaySide?{
      face:[tx-1.12*u,ty-.08*u],eyes:[tx-.53*u,ty-.59*u,3.15],
      nose:[tx-.19*u,ty-.16*u,2.85],lips:[tx-.22*u,ty+.44*u,2.65],
      chin:[tx-.34*u,ty+.89*u,3.45],profile:[tx-.41*u,ty+.08*u,4.3],
      brows:[tx-.6*u,ty-.8*u,3.35],cheeks:[tx-1.01*u,ty+.04*u,4.1],
      forehead:[tx-.52*u,ty-1.16*u,4.2],jaw:[tx-.91*u,ty+.68*u,4.1],
      hair:[tx-1.59*u,ty-1.39*u],hairline:[tx-1.0*u,ty-1.36*u,4.2],
      ear:[tx-1.97*u,ty-.1*u,4],ends,back:[tx-2.89*u,ty-.78*u],
      temple:[tx-1.04*u,ty-.83*u],temples:[tx-1.72*u,ty-1.05*u],
      roots:[tx-1.13*u,ty-1.5*u],bridge:[tx-.24*u,ty-.45*u,3.2]
    }:{
      face:[cx,eyes+.24*u],eyes:[cx,eyes-.10*u,3.9],
      nose:[cx,nose-.12*u,2.55],lips:[cx,lips,2.95],chin:[cx,lips+.49*u,3.65],
      profile:[cx,nose,4.3],brows:[cx,eyes-.31*u,4.1],
      cheeks:[cx+.45*u,eyes+.35*u,4.3],forehead:[cx,eyes-.72*u,4.35],
      jaw:[cx+.45*u,lips+.16*u,4.3],hair:[cx,eyes-1.18*u],
      hairline:[cx,eyes-1.04*u,4.45],ear:[cx+1.24*u,eyes+.26*u,4.2],
      ends,back:[cx,eyes-u],
      temple:[cx+.87*u,eyes-.40*u],temples:[cx+1.24*u,eyes-.61*u],
      roots:[cx,eyes-1.18*u],bridge:[cx,eyes+.15*u,3.15]
    };
    const hit=typeof k==='object';
    const [px,py,span]=hit?[k.u*w+2,k.v*h+2,points[selected][2]||4.2]:points[k];
    if(keepVisible){
      // Manual panning may have put the next control's target offscreen.
      // Keep an intentional crop (including the left ear) when it still fits.
      const inView=px=>{
        const sx=x+(px-2)*size/w,sy=y+(py-2)*size/h;
        return sx>=24&&sx<=width-24&&sy>=70&&sy<=height-24&&!layout.covered(sx,sy,35);
      };
      const paired=!overlaySide&&(k==='ends'?bothEnds:['ear','temple','temples','cheeks','jaw'].includes(k));
      if(inView(px)||paired&&inView(2*cx-px))return;
    }
    part=k;
    const fill=Math.max(width,height);
    let edge=span?limit(fit*w/(span*half),Math.max(fill*1.12,fit*2.05),fit*maxZoom):fill;
    let centerY=(py-2)/h;
    if(k==='face'&&width>height){
      const eyeY=(overlaySide?ty-.55*u:eyes)-2;
      const chinY=points.chin[1]-2;
      // Prefer edge-to-edge. On extra wide displays use the blurred
      // continuation rather than cropping out the eyes or chin.
      edge=Math.min(fill,.84*height*h/(chinY-eyeY));
      centerY=(eyeY+chinY)/(2*h)-.054*height/edge;
    }
    let centerX=(px-2)/w;
    // The tip of a profile can otherwise fall beyond the right screen edge.
    if(overlaySide&&k==='face')centerX=Math.max(centerX,(tx-2)/w-.33*width/edge);
    if(hit)edge=Math.max(edge,k.zoom*fit);
    edge=Math.max(edge,manualScale*fit);
    if(stable)edge=Math.max(edge,size);
    if(!stable)placeControls();
    let aimX=width/2,aimY=height/2;
    const b=layout.bounds;
    if(b&&width>height){
      const left=b.l>width-b.r;
      const free=left?b.l:width-b.r;
      if(free>=width*.29){
        // Leave enough clear space for the eye and lip hit targets too.
        const inset=Math.min(width*.25,Math.max(58,free*.48));
        aimX=left?b.l-inset:b.r+inset;
        if(overlaySide&&k==='face')aimX=Math.min(aimX,width-32-edge*((tx-2)/w-centerX));
      }else aimY=b.t>height-b.b?b.t/2:(height+b.b)/2;
    }else if(b&&layout.manual&&layout.covered(aimX,aimY,56)){
      aimY=b.t>height-b.b?(b.t+b.top)/2:(height+b.b)/2;
    }
    render(aimX-edge*centerX,aimY-edge*centerY,edge);
    // Re-test the *actual* point after clamping the image to the viewport.
    // A fringe or a chin is rarely at the requested screen centre.
    if(!stable){
      placeControls();
      layout.avoid(x+size*(px-2)/w,y+size*(py-2)/h);
    }
    centerOption();
  }
  function stop(){
    layout.cancel();finishSlider(true);
    releaseComparison();
    if(gesture)finishDrag({type:'pointercancel',pointerId:gesture.id});
    const ids=[...pointers.keys()];
    pointers.clear();tracking=false;start=null;pane.classList.remove('canvas-touch');
    for(const id of ids)if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
  }
  function measure(){
    if(!full||!pane.isConnected)return;
    const r=box.getBoundingClientRect();
    if(!r.width||!r.height||width===r.width&&height===r.height)return;
    stop();
    const cx=(width/2-x)/size,cy=(height/2-y)/size,zoom=size/fit;
    width=r.width;height=r.height;fit=Math.min(width,height);
    canvas.style.width=canvas.style.height=fit+'px';
    placeControls();
    if(part)frame(part);
    else render(width/2-cx*fit*zoom,height/2-cy*fit*zoom,fit*zoom);
  }
  function toggle(on,focus=true){
    if(on===full||on&&(!model||gesture||comparing))return;
    stop();full=on;menu(false);
    if(on){
      scroll=layer.scrollTop;
      setPanelList(false);
      mode(false);part='face';manualScale=0;
      tools.prepend(undo);tools.append(hold);
      dock.before(sliders);showSliders(true);
      sliderPanels();
    }else{
      observer?.disconnect();backdrop.hidden=true;layout.clear();
      mode(false);
      actions.prepend(undo);box.append(hold);
      sliders.hidden=false;sliders.removeAttribute('aria-label');
      find('#editNote').before(sliders);pane.classList.remove('fine-open');
      canvas.style.transform=canvas.style.width=canvas.style.height='';
      width=height=0;
    }
    pane.classList.toggle('zoom-edit',on);
    header.querySelector('.back').hidden=on;
    heading.hidden=on;fine.hidden=hide.hidden=!on;
    open.hidden=on;more.hidden=close.hidden=!on;
    if(on){
      layer.scrollTop=0;measure();
      if(window.ResizeObserver){
        observer??=new ResizeObserver(measure);observer.observe(box);
      }
    }else{
      sliderPanels();layer.scrollTop=scroll;
    }
    if(focus)(on?close:open).focus({preventScroll:true});
  }
  open.onclick=()=>toggle(true);
  close.onclick=()=>toggle(false);
  pan.onclick=()=>{if(!pointers.size&&!comparing)mode(!moving)};
  find('#zoomSave').onclick=()=>{if(!pointers.size&&!comparing&&!sliderTouch)saveEdit(true)};
  find('#zoomChange').onclick=switchEditorPerson;
  find('#zoomReset').onclick=()=>{
    if(!pointers.size&&!comparing&&!sliderTouch){resetAll();menu(false)}
  };
  for(const t of choices)t.onclick=()=>selectGroup(Number(t.dataset.zoomTab??t.dataset.zoomGroup));
  find('[data-zoom-part="face"]').onclick=()=>selectGroup(overlaySide?5:0,true);
  sliders.addEventListener('pointerdown',()=>{if(full)menu(false)});
  function zoom(ratio,ax=width/2,ay=height/2){
    if(!full||pointers.size||comparing)return;
    const edge=limit(ratio*size,fit,fit*maxZoom);
    part=null;manualScale=edge/fit;
    render(ax-(ax-x)*edge/size,ay-(ay-y)*edge/size,edge);
  }
  out.onclick=()=>zoom(1/1.25);
  plus.onclick=()=>zoom(1.25);
  canvas.addEventListener('wheel',e=>{
    if(!full||e.ctrlKey||e.metaKey)return;
    e.preventDefault();
    const r=box.getBoundingClientRect();
    zoom(Math.exp(-limit(e.deltaY,-120,120)*.002),e.clientX-r.left,e.clientY-r.top);
  },{passive:false});

  // One finger edits. A second finger rolls back the provisional stroke,
  // then owns both contacts until the last finger lifts.
  const coords=e=>({x:e.clientX,y:e.clientY});
  function pair(){
    const [a,b=a]=pointers.values(),r=box.getBoundingClientRect();
    return {x:(a.x+b.x)/2-r.left,y:(a.y+b.y)/2-r.top,
      distance:Math.max(10,Math.hypot(a.x-b.x,a.y-b.y))};
  }
  function anchor(){
    const p=pair();
    start={size,dist:p.distance,u:(p.x-x)/size,v:(p.y-y)/size};
  }
  // Include the margins when the user zooms out to see the whole square.
  box.onpointerdown=e=>{
    if(full&&e.target===box)begin(e,true);
  };
  canvas.onpointerdown=e=>full?begin(e,false):grab(e);
  function begin(e,margin){
    if(e.button!==0||comparing||sliderStart||sliderTouch||!model)return;
    if(!grid.hidden){menu(false);return}
    menu(false);pointers.set(e.pointerId,coords(e));pane.classList.add('canvas-touch');
    canvas.setPointerCapture(e.pointerId);
    if(!margin&&!tracking&&pointers.size===1&&!moving&&!e.shiftKey){
      grab(e);
      if(gesture)return;
    }
    if(gesture){
      finishDrag({type:'pointercancel',pointerId:gesture.id});
    }
    tracking=true;anchor();
  }
  canvas.onpointermove=e=>{
    if(!full)return pull(e);
    if(!pointers.has(e.pointerId))return;
    pointers.set(e.pointerId,coords(e));
    if(!tracking)return pull(e);
    const p=pair(),edge=limit(start.size*p.distance/start.dist,fit,fit*maxZoom);
    part=null;manualScale=edge/fit;
    render(p.x-start.u*edge,p.y-start.v*edge,edge);
  };
  canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=e=>{
    if(!full)return finishDrag(e);
    if(!pointers.delete(e.pointerId))return;
    if(!tracking){
      // Only a clean tap reframes. Never move the mesh under a finger,
      // during a pinch, after a cancelled contact or after a sculpt stroke.
      const tap=gesture&&!gesture.moved&&e.type==='pointerup'&&
        Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)<gesture.threshold;
      finishDrag(e);
      if(tap){
        const r=canvas.getBoundingClientRect();
        showSliders(true);
        frame({u:(e.clientX-r.left)/r.width,v:(e.clientY-r.top)/r.height,zoom:size/fit});
      }
    }
    if(!pointers.size){tracking=false;start=null;pane.classList.remove('canvas-touch')}
    else if(tracking)anchor();
  };
  canvas.oncontextmenu=e=>e.preventDefault();
  return {
    ready(img){photo=img;tileWidth=img.naturalWidth>>1},
    background,
    takeover(a,b){
      if(!full||comparing||pointers.size)return false;
      layout.cancel();menu(false);tracking=true;
      pane.classList.add('canvas-touch');
      for(const e of [a,b]){
        pointers.set(e.pointerId,coords(e));
        canvas.setPointerCapture(e.pointerId);
      }
      anchor();return true;
    },
    snapshot(){return full?{x,y,size,part,side:overlaySide}:null},
    restoreFrame(prev){
      if(!full||!prev)return;
      part=prev.part;
      if(overlaySide!==prev.side){showSide(prev.side);markViews()}
      render(prev.x,prev.y,prev.size);
    },
    get active(){return full},
    get busy(){return pointers.size>0||layout.busy},
    resize:measure,
    updateSelection,
    prepareParam,
    dismiss(){
      if(grid.hidden)return false;
      menu(false);fine.focus({preventScroll:true});return true;
    },
    stop,
    side(){
      if(!full)return;
      stop();menu(false);mode(false);
      const overview=part==='face';
      if(panelIndex===-1)panelIndex=index>=0?index:0;
      const opposite=overlaySide?{2:9,11:9,13:9,14:5,17:8}:{5:3,9:2};
      panelIndex=opposite[panelIndex]??panelIndex;
      if(overview&&(panelIndex===0||panelIndex===5))panelIndex=overlaySide?5:0;
      pin=null;sliderPanels();
      frame(overview?'face':selected);
    },
    enter(){toggle(true,false)},
    exit(){toggle(false)},
    dispose(){stop();observer?.disconnect()}
  };
}
let editZoom=null;
window.addEventListener('resize',()=>editZoom?.resize());
