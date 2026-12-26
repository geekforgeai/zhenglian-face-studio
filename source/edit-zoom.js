// Camera controls only change the visible rectangle of the original square.
// Mesh picking, edits, comparisons and saves all use the same #editor canvas.
function mountEditZoom(canvas,face,releaseComparison){
  const pane=canvas.closest('.editPane'),box=canvas.parentElement;
  const overflowWatch=observeEditorOverflow(pane);
  const header=pane.querySelector('.head'),heading=header.querySelector('b');
  const hold=box.querySelector('.hold'),undo=pane.querySelector('#revert'),redo=pane.querySelector('#redo');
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
  // The safe area can update a frame after an orientation change, even
  // when the full-bleed photo rectangle has stopped resizing.
  const safeFrame=document.createElement('div');
  safeFrame.className='zoomInsets';
  box.append(safeFrame);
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
  let scroll=0,observer,manualScale=0,photo,insets='';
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
    // The pale tips on these cuts blend into the studio backdrop. Defer
    // only to the calibrated lock areas, preserving pan in empty space.
    if(name==='侧发'&&(overlaySide
      ?face.id==='F37'&&CastingRenderer.hairHit(face,depth,level,true)
      :(face.id==='F142'||face.id==='F37')&&CastingRenderer.frontLockHit(face,depth,level)))return false;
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
  const [lockX,lockY,pairedLocks]=CastingRenderer.hairFocus(face,false);
  const cheekLength=CastingRenderer.frontLockHit(face,lockX*184,lockY*184);
  let selected='face',index=0;
  function centerOption(){
    if(dock.hidden)return;
    const b=strip.children[index];
    if(b)strip.scrollLeft=b.offsetLeft+(b.offsetWidth-strip.clientWidth)/2;
  }
  function placeDock(){
    if(dock.hidden)return;
    // Use the *settled* slider position, including a manually parked panel.
    // A narrow tools drawer stacks the zoom controls instead of covering −.
    const b=layout.bounds;
    if(!b||sliders.hidden){
      dock.style.removeProperty('--dockRoom');
      pane.classList.remove('dock-right','dock-bottom','dock-alone');
      return;
    }
    const landscape=width>height;
    const before=landscape?b.l-b.left:b.t-header.offsetHeight;
    const after=landscape?width-b.r-b.right:b.maxY-b.t;
    const room=Math.floor(Math.max(before,after))-6;
    const alone=room<(landscape?174:dock.offsetHeight);
    pane.classList.toggle('dock-right',landscape&&before<after);
    pane.classList.toggle('dock-bottom',!landscape&&before<after);
    pane.classList.toggle('dock-alone',alone);
    if(landscape&&!alone)dock.style.setProperty('--dockRoom',room+'px');
    else dock.style.removeProperty('--dockRoom');
  }
  function menu(show,all=false){
    const toolsOpen=show&&!all,gridOpen=show&&all;
    more.setAttribute('aria-expanded',String(toolsOpen));
    fine.setAttribute('aria-expanded',String(gridOpen));
    dock.hidden=!toolsOpen;grid.hidden=!gridOpen;
    pane.classList.toggle('tools-open',toolsOpen);
    pane.classList.toggle('groups-open',gridOpen);
    placeDock();centerOption();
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
      settle();
    },settle);
  const swap=layout.swap;
  // Eye directions are screen-relative, independent of the model's own
  // left and right. Editing continues to use the existing paired channels.
  let eye=-1,focus='face',oneEye=false,motionSize=0,portraitInset=0;
  const eyeRegion=k=>!overlaySide&&(k==='eyes'||k==='brows');
  function setEyeMode(on){
    oneEye=on;
    swap.hidden=!on;
    if(!on)return;
    swap.textContent=eye<0?'看右眼 →':'← 看左眼';
    swap.setAttribute('aria-label',eye<0?'取景移到画面右眼':'取景移到画面左眼');
  }
  swap.onclick=()=>{
    if(!full||!oneEye||gesture||sliderTouch||comparing||pointers.size||layout.busy)return;
    eye*=-1;
    frame(selected,true);settle();
  };
  // Reserve the edge and the lock just above it. A long fringe can sit
  // almost on the eyebrows, so use each cut's measured depth.
  function fringeStart(eyes,lips){
    const edge=CastingRenderer.fringeFocus(face);
    return eyes+Math.min(edge,Math.max(-.68,edge-.25))*(lips-eyes);
  }
  function placeControls(){
    // The stage itself never moves. Keep the controls on the opposite
    // edge from a tapped feature, including when the photo is panned.
    const low=['lips','chin','jaw'].includes(selected);
    const hit=gesture&&panelIndex===-1?gesture:null;
    sliders.toggleAttribute('data-cheek-locks',part==='face'&&!overlaySide&&cheekLength);
    let top=hit&&height?hit.y>height*(low ? .38 : .62):low;
    let sideGrip=false;
    if(!hit&&part==='face'&&height>width&&!overlaySide){
      const [a,b,,eyes,,,lips]=face.row;
      const fringe=CastingRenderer.isFringe(face),row=fringe?36:38;
      const highest=fringe?fringeStart(eyes,lips):eyes-.31*(lips-eyes);
      const unit=height/(b-a-4),chin=lips+.49*(lips-eyes);
      const room=(highest-2)*unit-header.offsetHeight-(fringe?8:18);
      // Recover the strip above the first range on compact displays.
      // Never compress the three tracks to make room for the handle.
      sideGrip=room+height-(chin-2)*unit-16 < 3*row+34;
      sliders.style.setProperty('--overviewRow',Math.max(row,Math.floor((room-(sideGrip?2:34))/3))+'px');
    }else sliders.style.removeProperty('--overviewRow');
    sliders.toggleAttribute('data-side-grip',sideGrip);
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
    sliders.toggleAttribute('data-eye-target',eyeRegion(selected));
    const title=panelTitle(name);
    fine.querySelector('span').textContent=title;
    fine.querySelector('small').hidden=panelIndex!==-1;
    fine.setAttribute('aria-label',title+(panelIndex===-1?'定点':'')+'，选择全部部位');
    sliders.setAttribute('aria-label',title+'微调');
    for(const t of choices)t.setAttribute('aria-pressed',
      String(Number(t.dataset.zoomTab??t.dataset.zoomGroup)===panelIndex));
    markViews();placeControls();settle();
  }
  function showSliders(visible){
    sliders.hidden=!visible;
    hide.setAttribute('aria-expanded',String(visible));
    hide.setAttribute('aria-label',visible?'隐藏微调滑块':'显示微调滑块');
    pane.classList.toggle('fine-open',visible);
    placeControls();settle();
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
    if(!full||panelIndex<0&&!eyeRegion(selected))return;
    const turn=!visibleFrom(key,overlaySide);
    if(turn){showSide(!overlaySide);markViews();schedule()}
    // Ears and hair ends lie outside a tight crop of the chin or crown.
    const aim={ear:'ear',hairLength:'ends',hairVolume:'temples',
      hairBack:'back',hairPart:'roots',hairTop:'hair',temple:'temple',
      chinZ:'chin',chinY:'chin',chinW:'chin',jaw:'jaw',angle:'jaw',
      lowerJaw:'jaw',base:'nose',root:'bridge',bridge:'bridge',tip:'nose',pout:'lips',
      eyeY:'eyes',ridge:'brows',axis:'profile',mid:'nose'}[key]||selected;
    if(turn||part!==aim||layout.manual||eyeRegion(aim)){
      frame(aim,true,!turn&&(part===null||part==='face'||part===selected||layout.manual));
    }
  }

  function mode(on){
    moving=on;
    pan.setAttribute('aria-pressed',String(on));
    pane.classList.toggle('zoom-move',on);
    help.textContent=on?'拖动画面 · 再点移动键继续捏脸':'拖动白条移面板 · 轻点白条复位';
  }
  function render(left,top,edge){
    size=limit(edge,fit,fit*maxZoom);
    const bound=(v,n)=>size<=n?(n-size)/2:limit(v,n-size,0);
    // Permit lateral travel in landscape even when the square fills the
    // screen exactly. The same blurred underlay covers exposed edges.
    const bleed=width>height?Math.min(width*.32,size*.53):0;
    x=bleed?limit(left,Math.min(0,width-size)-bleed,Math.max(0,width-size)+bleed):bound(left,width);
    y=portraitInset&&size>=height?limit(top,height-size,portraitInset):bound(top,height);
    canvas.toggleAttribute('data-soft-top',y>.1&&size>=height);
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
  function landmarks(){
    // Use measured tile-local landmarks, including the renderer's 2px crop.
    const [top,bottom,cx,eyes,half,nose,lips,tx,ty]=face.row;
    const u=lips-eyes,w=tileWidth-4,h=bottom-top-4;
    const [lockX,lockY,bothEnds]=CastingRenderer.hairFocus(face,overlaySide);
    const ends=[(overlaySide?tx:cx)+lockX*u,(overlaySide?ty:eyes)+lockY*u];
    const [rx,ry]=CastingRenderer.hairRootFocus(face);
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
      hairline:[cx,eyes+CastingRenderer.fringeFocus(face)*u,4.45],ear:[cx+1.24*u,eyes+.26*u,4.2],
      ends,back:[cx,eyes-u],
      temple:[cx+.87*u,eyes-.40*u],temples:[cx+1.24*u,eyes-.61*u],
      roots:[cx+rx*u,eyes+ry*u],bridge:[cx,eyes+.15*u,3.15]
    };
    return {cx,eyes,half,lips,tx,ty,u,w,h,points,bothEnds};
  }
  // Compute screen coordinates only after the photo has been clamped.
  // Keep both the feature and its neighbouring touch targets reachable
  // after undo, rotation, slider restore, or a manual pan.
  function settle(){
    if(!full||!width||!size||!tileWidth||layout.busy||
       comparing||sliderTouch||gesture||pointers.size)return;
    const {cx,eyes,lips,half,w,h,points,u}=landmarks();
    const targets=[];
    function protect([a,b],pad=19,weight=1){
      const sx=x+(a-2)*size/w,sy=y+(b-2)*size/h;
      if(sx>=0&&sx<=width&&sy>=0&&sy<=height)targets.push([sx,sy,pad,weight]);
    }
    // Changing slider groups does not change the gesture map. Keep every
    // visible landmark open for the next drag, not just the selected one.
    // The touch centre has much greater priority than extra finger room.
    function reserve(point,pad=13){
      protect(point,4,128);
      protect(point,pad,4);
    }
    for(const name of ['chin','lips','nose'])reserve(points[name]);
    if(overlaySide){
      for(const name of ['brows','eyes'])reserve(points[name]);
    }else{
      reserve([cx,face.row[5]]);
      for(const sign of [-1,1]){
        reserve([cx+sign*half,points.brows[1]]);
        reserve([cx+sign*half,eyes]);
      }
      if(CastingRenderer.isFringe(face)){
        reserve(points.hairline,10);
        const edge=fringeStart(eyes,lips);
        for(const sign of [-1,1])protect([cx+sign*.52*u,edge],9,12);
      }
    }
    if(cheekLength&&!overlaySide){
      const [a,b]=points.ends;
      reserve([a,b]);
      if(pairedLocks)reserve([2*cx-a,b]);
    }
    if(typeof focus==='object')protect([focus.u*w+2,focus.v*h+2],30,32);
    const k=typeof focus==='string'?focus:selected;
    if(k==='face'){
      // A control can be visually clear of the face while its invisible
      // touch rectangle still edits the chin when the player taps a brow.
      if(!overlaySide&&CastingRenderer.isFringe(face)){
        // Even when there is no room for the full margin, keep the tip
        // itself exposed after the user releases a manually moved panel.
        protect(points.hairline,3,8);
        protect(points.hairline,18);
        protect([cx,fringeStart(eyes,lips)],6);
      }
    }else if(k==='hair'||k==='hairline'||k==='roots'){
      protect(points[k],5,512);
      protect(points[k],23,24);
      protect(points.hairline,18);protect(points.hair,14);
      // Leave the beginning of the stroke open as well as its tip on
      // cuts where the fringe drops all the way to the eyebrows.
      if(!overlaySide)protect([cx,eyes-1.04*u],9,128);
    }else if(!eyeRegion(k)){
      protect(points[k],5,512);
      protect(points[k],26,24);
    }
    if(eyeRegion(k)||k==='face'&&!overlaySide){
      const line=k==='brows'?points.brows[1]:eyes;
      // Match the camera's safety margin when parking a panel over a
      // magnified eye. The first fine step must not reframe the picture.
      const pad=layout.manual&&oneEye?56:height<=340?16:18;
      for(const sign of [-1,1]){
        if(k==='face')protect([cx+sign*half,points.brows[1]],16,32);
        // When a pan exposes both eyes, give the selected pupil priority
        // while keeping the other eye available wherever space permits.
        const activeEye=!oneEye||eye===sign;
        if(activeEye&&k!=='face')for(const f of [.55,1,1.48])
          protect([cx+sign*f*half,line],4,512);
        for(const f of [.56,1,1.52])protect([cx+sign*f*half,line],
          activeEye?pad:12,activeEye?(f===1?16:4):1);
      }
    }
    layout.avoid(targets);
    placeDock();
  }
  function frame(k,stable=false,keepVisible=false,keepScale=false){
    const {cx,eyes,half,tx,ty,u,w,h,points,bothEnds}=landmarks();
    const hit=typeof k==='object';
    const aim=hit?selected:k;
    const [px,py,span]=hit?[k.u*w+2,k.v*h+2,points[selected][2]||4.2]:points[k];
    focus=k;
    if(hit&&eyeRegion(aim))eye=px<cx?-1:1;
    if(!eyeRegion(aim))setEyeMode(false);
    if(eyeRegion(aim))keepVisible=false;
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
      const browY=(!overlaySide&&CastingRenderer.isFringe(face)
        ?Math.min(points.brows[1],points.hairline[1]):points.brows[1])-2;
      const chinY=points.chin[1]-2;
      // Cover the viewport whenever both brows and the chin fit. On
      // short landscape screens park the toolbar away from the brows.
      edge=Math.min(fill,(height-32)*h/(chinY-browY));
      centerY=(browY+chinY)/(2*h);
    }
    let centerX=(px-2)/w;
    // The tip of a profile can otherwise fall beyond the right screen edge.
    if(overlaySide&&k==='face')centerX=Math.max(centerX,(tx-2)/w-.33*width/edge);
    if(hit)edge=Math.max(edge,k.zoom*fit);
    edge=Math.max(edge,manualScale*fit);
    if(stable)edge=Math.max(edge,size);
    if(keepScale||stable&&eyeRegion(aim)&&eyeRegion(selected))edge=size;
    edge=limit(edge,fit,fit*maxZoom);
    if(!stable)placeControls();
    let aimX=width/2,aimY=height/2;
    const b=layout.bounds;
    if(eyeRegion(aim)){
      const clearWidth=width>height&&b?Math.max(b.l,width-b.r):width;
      const room=Math.max(1,clearWidth-32);
      const both=room*w/(3.02*half);
      // Normal framing keeps both eyes, including their outer corners.
      // Keep intentional magnification even when only one eye will fit.
      if(!stable&&!hit&&!manualScale&&width<=height)edge=Math.min(edge,Math.max(fill,both));
      const single=edge>both+1&&(edge/fit>=3.05||width>height||edge*2*half/w>=room);
      setEyeMode(single);
      if(single){
        centerX=(cx-2+eye*half*1.035)/w;
        centerY=((aim==='brows'?points.brows[1]:eyes)-2)/h;
      }
    }
    if(b&&width>height){
      const left=b.l>width-b.r;
      const free=left?b.l:width-b.r;
      if(free>=width*.29){
        // Leave enough clear space for the eye and lip hit targets too.
        const inset=Math.min(width*.25,Math.max(58,free*.48));
        aimX=left?b.l-inset:b.r+inset;
        if(cheekLength&&pairedLocks&&k==='face'&&!overlaySide&&left&&!layout.manual){
          // At the narrowest widths, retain a touchable part of the
          // near-side lock while keeping the far eye out of the panel.
          const lockWidth=(points.ends[0]-cx)*edge/w;
          aimX=Math.max(aimX,Math.min(lockWidth*.86+6,b.l-1.52*half*edge/w-4));
        }
        if(overlaySide&&k==='face')aimX=Math.min(aimX,width-32-edge*((tx-2)/w-centerX));
      }else aimY=b.t>height-b.b?b.t/2:(height+b.b)/2;
    }else if(b&&layout.manual&&layout.covered(aimX,aimY,56)){
      aimY=b.t>height-b.b?(b.t+b.top)/2:(height+b.b)/2;
    }
    portraitInset=0;
    if(k==='hair'||k==='hairline'||k==='roots'){
      // Allow the crown to sit below the actual safe-area toolbar even on
      // a closely cropped original. Preserve the selected magnification.
      const crown=(Math.min(py,points.hair[1])-2)*edge/h;
      portraitInset=Math.max(0,header.offsetHeight+22-crown);
      if(portraitInset)aimY=Math.max(aimY,portraitInset+edge*centerY);
    }
    if(k==='face'&&b&&height>width&&edge===height&&!layout.manual){
      // Short portraits sometimes leave less than a row between the eyes
      // and the tools. Move the photograph down within the neck margin
      // without changing magnification or reducing the slider hit areas.
      const browY=(points.brows[1]-2)*edge/h;
      const chinY=(points.chin[1]-2)*edge/h;
      if(chinY>b.maxY-12){
        let clearY=browY-18;
        if(!overlaySide&&CastingRenderer.isFringe(face))
          clearY=Math.min(clearY,(fringeStart(eyes,eyes+u)-2)*edge/h-8);
        const available=height-chinY;
        portraitInset=Math.max(0,Math.min(available-16,b.top+b.h-clearY));
        aimY=edge*centerY+portraitInset;
      }
    }
    render(aimX-edge*centerX,aimY-edge*centerY,edge);
    // Re-test the *actual* point after clamping the image to the viewport.
    // A fringe or a chin is rarely at the requested screen centre.
    if(!stable)placeControls();
    settle();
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
    const areas=[safeFrame.offsetLeft,safeFrame.offsetTop,
      safeFrame.offsetWidth,safeFrame.offsetHeight].join();
    if(!r.width||!r.height||width===r.width&&height===r.height&&insets===areas)return;
    insets=areas;
    stop();
    const rotate=width>0&&(width>height)!==(r.width>r.height);
    const cx=(width/2-x)/size,cy=(height/2-y)/size,zoom=size/fit;
    width=r.width;height=r.height;fit=Math.min(width,height);
    canvas.style.width=canvas.style.height=fit+'px';
    placeControls();
    if(part&&manualScale&&part!=='face'){
      size=zoom*fit;frame(part,true,false,true);
    }else if(part)frame(part);
    else{
      render(width/2-cx*fit*zoom,height/2-cy*fit*zoom,fit*zoom);
      // A manual zoom forgets the preset crop, but not the target.
      // Reproject that target into the new free area after rotation.
      if(rotate&&focus!=='face')frame(focus,true,false,true);
      else if(eyeRegion(selected))frame(selected,true);
      settle();
    }
  }
  function toggle(on,focusButton=true){
    if(on===full||on&&(!model||gesture||comparing))return;
    stop();full=on;menu(false);
    if(on){
      scroll=layer.scrollTop;
      setPanelList(false);
      mode(false);part=focus='face';manualScale=0;
      tools.prepend(undo,redo);tools.append(hold);
      dock.before(sliders);showSliders(true);
      sliderPanels();
    }else{
      observer?.disconnect();backdrop.hidden=true;layout.clear();setEyeMode(false);
      mode(false);
      actions.prepend(undo,redo);box.append(hold);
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
        observer??=new ResizeObserver(measure);observer.observe(box);observer.observe(safeFrame);
      }
    }else{
      sliderPanels();layer.scrollTop=scroll;
    }
    if(focusButton)(on?close:open).focus({preventScroll:true});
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
  function afterZoom(scaled=true){
    if(eyeRegion(selected)){
      const [,,cx,,half]=face.row;
      const mid=x+(cx-2)*size/(tileWidth-4);
      const b=layout.bounds;
      const center=scaled&&b&&width>height?(b.l>width-b.r?b.l/2:(width+b.r)/2):width/2;
      // Only replace the last explicitly selected eye if the player
      // moved substantially toward its counterpart.
      if(Math.abs(mid-center)>half*size/(tileWidth-4)*.08)eye=mid>center?-1:1;
      // Preserve a deliberate pan. Re-centring here would undo the player's
      // translation as soon as the last finger lifts.
      if(scaled&&(size/fit>=3.05||oneEye))frame(selected,true,false,true);
      else if(oneEye)setEyeMode(true);
    }
    settle();
  }
  function zoom(ratio,ax,ay){
    if(!full||pointers.size||comparing)return;
    const edge=limit(ratio*size,fit,fit*maxZoom);
    part=null;manualScale=edge/fit;
    // +/- has no finger anchor. Enlarge around the selected feature,
    // including a crown or chin far from the centre. A wheel or pinch
    // already supplies its own intended centre; preserve that gesture.
    if(ax===undefined&&focus!=='face'&&!eyeRegion(selected)){
      size=edge;frame(focus,true,false,true);return;
    }
    ax??=width/2;ay??=height/2;
    render(ax-(ax-x)*edge/size,ay-(ay-y)*edge/size,edge);
    afterZoom();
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
  // Pointer-up can reframe the portrait and uncover a button at the
  // original touch position. Do not let the browser synthesize a second
  // click there after the canvas has already handled the tap.
  box.addEventListener('touchend',e=>{
    if(full&&e.cancelable&&(e.target===canvas||e.target===box))e.preventDefault();
  },{passive:false});
  canvas.onpointerdown=e=>full?begin(e,false):grab(e);
  function begin(e,margin){
    if(pointers.has(e.pointerId)||e.button!==0||comparing||sliderStart||sliderTouch||!model)return;
    if(!grid.hidden){menu(false);return}
    if(!pointers.size)motionSize=size;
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
      const stroke=gesture&&e.type==='pointerup'?gesture:null;
      finishDrag(e);
      if(stroke){
        const r=canvas.getBoundingClientRect();
        const point={u:(stroke.x-r.left)/r.width,v:(stroke.y-r.top)/r.height,zoom:size/fit};
        if(tap){
          showSliders(true);frame(point);
        }else{
          // A stroke can change the selected group without moving the
          // camera. Forget the old target only after a committed contact.
          focus=point;part=null;manualScale=size/fit;
          if(eyeRegion(selected))eye=point.u*(tileWidth-4)+2<face.row[2]?-1:1;
          setEyeMode(eyeRegion(selected)&&size/fit>=3.05);
        }
      }
    }
    if(!pointers.size){
      const pinched=tracking&&part===null;
      tracking=false;start=null;pane.classList.remove('canvas-touch');
      if(pinched)afterZoom(Math.abs(size-motionSize)>Math.max(3,motionSize*.025));
      else settle();
    }
    else if(tracking)anchor();
  };
  canvas.oncontextmenu=e=>e.preventDefault();
  return {
    ready(img){photo=img;tileWidth=img.naturalWidth>>1},
    background,
    join(e){if(full&&pointers.size)begin(e,true)},
    takeover(a,b){
      if(!full||comparing||pointers.size)return false;
      layout.cancel();menu(false);tracking=true;motionSize=size;
      pane.classList.add('canvas-touch');
      for(const e of [a,b]){
        pointers.set(e.pointerId,coords(e));
        canvas.setPointerCapture(e.pointerId);
      }
      anchor();return true;
    },
    snapshot(){return full?{x,y,size,part,focus,eye,oneEye,portraitInset,side:overlaySide}:null},
    restoreFrame(prev){
      if(!full||!prev)return;
      part=prev.part;eye=prev.eye;focus=prev.focus;portraitInset=prev.portraitInset;setEyeMode(prev.oneEye);
      if(overlaySide!==prev.side){showSide(prev.side);markViews()}
      render(prev.x,prev.y,prev.size);
      settle();
    },
    get active(){return full},
    get busy(){return pointers.size>0||layout.busy},
    resize:measure,
    updateSelection,
    prepareParam,
    settle,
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
    dispose(){stop();observer?.disconnect();overflowWatch?.disconnect()}
  };
}
let editZoom=null;
window.addEventListener('resize',()=>editZoom?.resize());
