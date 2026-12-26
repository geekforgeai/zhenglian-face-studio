let panelIndex=0, frame=0, origin='', draft={}, editStack=[], redoStack=[], gesture, pin, seedEdit=false, sliderStart=null;
const lastEdited={};
function recentFace(k){
  if(k===undefined){
    // The fullscreen shortcut reopens this tab's person even after a search
    // across groups. A fresh tab can use the last editor on this device.
    let id;
    try{id=sessionStorage.getItem(dataPrefix+'recent.editor')}catch{}
    if(!Object.hasOwn(faces,id))id=readValue('recent.editor',null);
    return typeof id==='string'&&Object.hasOwn(faces,id)?faces[id]:null;
  }
  if(k!=='F'&&k!=='M')return null;
  const id=lastEdited[k]??readValue('recent.'+k,null);
  if(typeof id==='string'&&id[0]===k&&Object.hasOwn(faces,id))return faces[id];
  // Earlier versions timestamped works, but not each person's draft.
  const work=works.find(w=>w.id[0]===k&&hasEdit(faces[w.id]));
  if(work)return faces[work.id];
  return records.find(f=>f.id[0]===k&&hasEdit(f))||null;
}
function rememberFace(f){
  const k=f.id[0];
  lastEdited[k]=f.id;
  // These are navigation hints. Running out of room for a hint should
  // neither disable real saves nor invalidate the draft just committed.
  const key=dataPrefix+'recent.editor';
  try{if(sessionStorage.getItem(key)!==f.id)sessionStorage.setItem(key,f.id)}catch{}
  if(!canSave)return;
  try{
    const value=JSON.stringify(f.id);
    for(const name of [key,dataPrefix+'recent.'+k]){
      if(localStorage.getItem(name)!==value)localStorage.setItem(name,value);
    }
  }catch{}
}
function drawPortrait(c,renderer,side,params){
  const ctx=c.getContext('2d');
  if(!ctx||ctx.isContextLost?.()||!renderer.draw(ctx,{x:0,y:0,w:c.width,h:c.height},side,params))
    throw Error('人像绘制失败');
}
const idleViews=new WeakSet();
function prepareEditorView(face){
  if(idleViews.has(face)||document.hidden)return;
  idleViews.add(face);
  let ready=0;
  // A busy page may never get a long idle deadline. Keep progressing in
  // short slices, including on browsers without requestIdleCallback.
  const queue=()=>window.requestIdleCallback?requestIdleCallback(run,{timeout:32}):setTimeout(run,0);
  function nextBatch(){
    // One row batch per low priority task. On a busy phone, waiting for
    // a second idle period between every batch can cost several seconds.
    if(window.scheduler?.postTask)window.scheduler.postTask(run,{priority:'background'});
    else setTimeout(run,0);
  }
  function run(deadline){
    if(face!==model||currentView!=='edit'||document.hidden){
      idleViews.delete(face);
      return;
    }
    if(gesture||comparing||sliderTouch||editZoom?.busy||frame){requestAnimationFrame(queue);return}
    // Split the expensive rest mesh into short batches. The synchronous
    // path can claim the partial mesh if a gesture arrives between batches.
    try{
      const budget=deadline&&!deadline.didTimeout?Math.min(6,deadline.timeRemaining()):4;
      // Angle-specific edits (a part, side volume) can leave the other
      // photo neutral. Warm the visible view first, then its counterpart.
      const side=(ready&(1<<Number(overlaySide)))?!overlaySide:overlaySide;
      if(budget>=1&&face.warm(side,budget))ready|=1<<Number(side);
      if(ready!==3)nextBatch();
    }catch{} // The normal draw path handles renderer fallback and retry.
  }
  requestAnimationFrame(queue);
}
function draw(){
  if(model&&currentView==='edit'){
    const c=$('#editor');
    try{
      drawPortrait(c,model,overlaySide,comparing?{}:draft);
      c.dataset.ready=active.id;
      if(!comparing)prepareEditorView(model);
    }catch{editorFailure()}
  }
}
function editorFailure(){
  finishSlider(true);
  editZoom?.exit();
  model=gesture=sliderStart=null;comparing=false;
  $('#sculptGuide').hidden=$('#sculptPoint').hidden=true;
  $('.editPane').classList.remove('dragging');
  delete $('#editor').dataset.ready;
  $('.hold').classList.remove('on');
  $('.editbody').hidden=true;
  $('.editPane .turn').disabled=true;
  $('#retryEdit p').textContent='人像未能显示，调整仍保留在这里。';
  $('#retryEdit button').hidden=false;
  $('#retryEdit').hidden=false;
  editStatus();
}
function schedule(){
  if(!frame)frame=requestAnimationFrame(()=>{frame=0;draw()});
}
function setPanelList(open){
  const nav=$('.editPane .panelNav'),toggle=nav.querySelector('.panelToggle');
  nav.classList.toggle('expanded',open);
  toggle.setAttribute('aria-expanded',String(open));
  toggle.textContent=open?'收起':'全部';
  const strip=nav.querySelector('.panels'),selected=strip.querySelector('.active');
  strip.style.removeProperty('max-height');
  if(open){
    strip.scrollLeft=0;
    // The grid floats over the photo so neither the sliders nor Save move.
    // In short landscape windows, bring its top back inside the scroll area.
    const menu=strip.getBoundingClientRect(),pane=nav.closest('.editPane');
    const safeBottom=parseFloat(getComputedStyle(pane).paddingBottom);
    if(menu.top>nav.getBoundingClientRect().top){
      strip.style.maxHeight=Math.max(44,innerHeight-safeBottom-menu.top)+'px';
    }else if(menu.top<6)layer.scrollTop+=menu.top-6;
  }
  strip.scrollTop=0;
  if(!open){
    // Align to a whole button, even on screens showing an even number of groups.
    const slots=Number(getComputedStyle(nav).getPropertyValue('--columns'));
    const index=Array.from(strip.children).indexOf(selected);
    const first=strip.children[Math.max(0,index-Math.floor(slots/2))];
    strip.scrollLeft=first.offsetLeft-strip.firstElementChild.offsetLeft;
  }
}
window.addEventListener('resize',()=>{
  if(editZoom?.active)return;
  if(currentView==='edit'&&layer.querySelector('.panelNav .active'))setPanelList(false);
});
layer.addEventListener('pointerdown',e=>{
  const menu=layer.querySelector('.panelNav.expanded');
  if(menu&&!menu.contains(e.target))setPanelList(false);
});
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||!layer.querySelector('.panelNav.expanded'))return;
  e.stopPropagation();
  setPanelList(false);
  $('.panelToggle').focus({preventScroll:true});
},true);
function panelTitle(title){
  return title==='头发'?'发型':title==='发际'?'发际线':title;
}
function visibleFrom(key,side){
  // A tied ponytail has no visible ends on the front even though hair
  // length is shared between views for most other cuts.
  return wantsSide(key)?side:sharedKeys.includes(key)||!side;
}
// Safari can leave a portrait window only 500 CSS pixels high after
// toolbars and insets. Reserve vertical swipes for scrolling only when
// the page can actually scroll, regardless of device model or zoom.
function observeEditorOverflow(pane){
  if(!window.ResizeObserver)return;
  let lastInsets;
  const observer=new ResizeObserver(()=>{
    if(!pane.isConnected||pane.classList.contains('zoom-edit')){lastInsets=null;return}
    const style=getComputedStyle(pane);
    const insets=[style.paddingTop,style.paddingRight,style.paddingBottom,style.paddingLeft].join();
    if(lastInsets&&insets!==lastInsets)pauseSculpting();
    lastInsets=insets;
    const usable=layer.clientHeight-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom);
    // Base this decision on the viewport, not content height. Compact
    // mode itself changes the height and must not trigger an oscillation.
    pane.classList.toggle('compact-edit',usable<550&&
      (layer.clientWidth<460||layer.clientWidth<=layer.clientHeight));
    pane.classList.toggle('scroll-edit',layer.scrollHeight>layer.clientHeight+1);
  });
  observer.observe(pane);
  observer.observe(pane.querySelector('.editbody'));
  observer.observe(layer);
  return observer;
}
function ordinaryPanel(){
  // Each side shows only controls that can move features on that view.
  const visible=columns.map((g,i)=>({...g,i,params:g.params.filter(([key])=>
    visibleFrom(key,overlaySide))})).filter(g=>g.params.length);
  // Keep the original panel IDs when promoting the two hair groups.
  const quick=[overlaySide?'侧脸':'轮廓','头发','发际'];
  const groups=quick.map(title=>visible.find(g=>g.title===title)).filter(Boolean)
    .concat(visible.filter(g=>!quick.includes(g.title)));
  const fallback=groups[0];
  if(pin&&pin.side===overlaySide)groups.splice(quick.length,0,{i:-1,title:pin.label,params:pin.keys.map(k=>[k,keyNames[k]])});
  const group=groups.find(g=>g.i===panelIndex)||fallback;panelIndex=group.i;
  const strip=$('.editPane .panels'),focused=strip.contains(document.activeElement);
  $('.panelCaption').textContent=(overlaySide?'侧脸':'正脸')+' · '+groups.length+' 组';
  strip.innerHTML=groups.map(g=>{
    const title=panelTitle(g.title);
    return '<button class="'+(group===g?'active':'')+'" data-panel="'+g.i+'" aria-pressed="'+(group===g)+'">'+
      (g.i===-1?'<span>定点 · </span>':'')+title+'</button>';
  }).join('');
  setPanelList(false);
  if(focused)strip.querySelector('.active').focus({preventScroll:true});
  return group;
}
function sliderPanels(){
  // In fullscreen each complete group stays mounted across automatic turns.
  // A direct hit has its own temporary controls, outside the 20 groups.
  let group;
  if(editZoom?.active){
    if(panelIndex===-1&&pin?.side===overlaySide)
      group={title:pin.label,params:pin.keys.map(k=>[k,keyNames[k]])};
    else{
      if(!columns[panelIndex])panelIndex=overlaySide?5:0;
      group=columns[panelIndex];
    }
  }else group=ordinaryPanel();
  $('.sliders').innerHTML=group.params.map(([k,t])=>{
    const value=draft[k]||0,available=allowedHair(k),disabled=available?'':' disabled';
    const tick=(d,mark)=>'<button'+disabled+' data-tick="'+d+'" aria-label="'+t+(d>0?'加':'减')+'一格">'+mark+'</button>';
    return '<div class="fineRow"'+(available?'':' data-unavailable')+'><span>'+t+'</span>'+tick(-1,'−')+
      '<input type="range"'+disabled+' min="-100" max="100" aria-label="'+t+'" data-param="'+k+'" value="'+value+'">'+
      '<output role="button" '+(available?'tabindex="0"':'aria-disabled="true"')+' aria-label="'+t+'单项归零">'+value+'</output>'+tick(1,'+')+'</div>';
  }).join('');
  $('.sliders').querySelectorAll('input').forEach(paintEditRange);
  editZoom?.updateSelection(group.title);
  editStatus();
}

const keyNames=Object.fromEntries(columns.flatMap(g=>g.params));
function editStatus(){
  const count=Object.keys(draft).length;
  $('#reset').disabled=!model||!count;
  $('.editPane [data-action=done]').disabled=!model||!count;
  for(const b of layer.querySelectorAll('#zoomSave,#zoomReset'))b.disabled=!model||!count;
  $('#revert').disabled=!model||!editStack.length;
  $('#redo').disabled=!model||!redoStack.length;
  $('#editNote').textContent=!model?'正在读取人像…':seedEdit?'另存作品，保留原试捏':
    panelIndex===-1?'轻点其他部位切换':
    !count?'轻点选部位，拖动捏脸':'已调整 '+count+' 项';
}
// A saved work or a copy challenge deliberately opens as a separate trial.
// An ordinary editor follows the shared draft, even if a tab wakes up late.
let draftBase={},peerPending=false;
function acceptPeerEdit(params,writing=false){
  if(!active||currentView!=='edit'||seedEdit)return;
  if(!writing&&(gesture||sliderStart||sliderTouch)){peerPending=true;return}
  peerPending=false;
  const remote=params||{},next={...remote};
  let changed=false;
  for(const k of validKeys){
    if(remote[k]!==draftBase[k])changed=true;
    // Retrying a failed write is not a fresh move. A newer peer edit wins
    // on that field, while the other local adjustments can still be retried.
    if(editProtection.failedDraft&&remote[k]!==draftBase[k]&&draft[k]===editProtection.failedDraft[k])continue;
    if(dirty&&draft[k]!==draftBase[k]){
      if(draft[k])next[k]=draft[k];else delete next[k];
    }
  }
  if(!changed)return;
  draftBase={...remote};draft=next;saved[active.id]={...next};
  // Undo snapshots predate the peer edit. Keep at most the active local move.
  editStack=dirty?[{...remote}]:[];
  redoStack=[];
  sliderPanels();schedule();note('已同步另一页的试捏');
}
function checkPeerDraft(){
  if(!seedEdit&&active&&canSave)try{acceptPeerEdit(readState().edits[active.id],true)}catch{warnSave()}
}
function edit(seed,full=false){
  origin=currentView;currentView='edit';model=null;comparing=false;
  panelIndex=overlaySide?5:0;gesture=pin=null;editStack=[];redoStack=[];sliderStart=null;
  const stamp=++pending,f=active;dirty=false;enter();
  seedEdit=!!seed;draft=editProtection.begin(f.id,safeParams(seed||saved[f.id]));
  draftBase={...draft};peerPending=false;
  const retry=!seedEdit&&editProtection.retryDraft(f.id);
  if(retry){
    draftBase=retry.base;draft=retry.p;saved[f.id]={...draft};
    if(retry.changed){
      editStack.push({...draftBase});dirty=true;
      note('已恢复暂存试捏，可撤销');
    }
  }
  layer.innerHTML='<div class="pane editPane">'+head('自由捏脸')+
  '<div class="editbody"><div class="imagebox"><canvas width="624" height="624" id="editor" aria-label="'+f.name+'，可拖动五官"></canvas>'+
  '<button id="switchPerson" aria-label="更换人物，当前'+f.name+'">'+f.name+icon('arrow')+'</button>'+
  '<button class="hold" aria-label="按住查看原脸">按住对比</button>'+
  '<div id="sculptPoint" hidden></div><div id="sculptGuide" hidden><b></b><span></span><span></span></div></div>'+
  '<div class="editor"><h2>'+f.name+'<i class="number">'+f.id+'</i></h2>'+
  '<div class="panelNav"><span class="panelCaption"></span><div class="panels" id="editPanels" role="group" aria-label="捏脸部位"></div>'+
  '<button class="panelToggle" type="button" aria-controls="editPanels" aria-expanded="false">全部</button></div>'+
  '<div class="sliders" role="group"></div><p class="subtext" id="editNote"></p>'+
  '<div class="actions"><button id="revert" aria-label="撤销上次调整">'+icon('undo')+'</button>'+
  '<button id="redo" aria-label="重做上次调整">'+icon('undo')+'</button>'+
  '<button class="secondary" id="reset" data-action="reset">归零</button>'+fav(f)+action('done','保存作品','primary')+'</div></div></div>'+
  '<div class="blank" id="retryEdit" hidden><p>人像未能显示，调整仍保留在这里。</p><button class="primary">重试</button></div></div>';
  $('.editPane .back').setAttribute('aria-label','返回');
  sliderPanels();updateStars();
  $('.panelToggle').onclick=e=>{
    const open=e.currentTarget.getAttribute('aria-expanded')!=='true';
    setPanelList(open);
    if(open&&e.detail===0)$('.panels .active').focus();
  };
  let attempt=0;
  async function loadEditor(){
    const id=++attempt,live=()=>stamp===pending&&id===attempt;
    const retry=$('#retryEdit'),message=retry.querySelector('p'),again=retry.querySelector('button');
    retry.hidden=again.hidden=true;
    $('.editbody').hidden=false;
    $('.editbody').inert=true;
    $('.editPane .turn').disabled=true;
    const show=setTimeout(()=>{
      if(!live())return;
      $('.editbody').hidden=true;
      message.textContent='正在加载人像…';
      retry.hidden=false;
    },500);
    const offer=setTimeout(()=>{
      if(!live())return;
      message.textContent='加载较慢，可继续等待或重试';
      again.hidden=false;
    },5000);
    try{
      const img=await load(f.sheet,live);
      if(!live()||!img)return;
      retry.hidden=true;
      $('.editbody').hidden=false;
      editZoom.ready(img);
      model=CastingRenderer.open(img,f.id[0]==='F',f.row,true,f);draw();
      if(!model)return;
      $('.editbody').inert=false;
      $('.editPane .turn').disabled=false;
      editStatus();
      if(!seedEdit){if(dirty)persist();rememberFace(f)}
      if(full){full=false;editZoom.enter()}
    }catch{if(live())editorFailure()}
    finally{clearTimeout(show);clearTimeout(offer)}
  }
  $('#retryEdit button').onclick=()=>{cancelSheet(f.sheet);cache.delete(f.sheet);loadEditor()};
  const canvas=$('#editor');
  editZoom=mountEditZoom(canvas,f,release);
  loadEditor();
  $('#revert').onclick=()=>stepHistory(editStack,redoStack);
  $('#redo').onclick=()=>stepHistory(redoStack,editStack);
  $('#switchPerson').onclick=switchEditorPerson;
  // A braid may reach either lower corner. Keep the full-screen tools
  // unchanged, and free up both tips in the ordinary editor too.
  const picture=$('.editPane .imagebox');
  for(const sign of [-1,1]){
    if(CastingRenderer.frontLockHit(f,sign*160,350))
      picture.classList.add(sign<0?'left-plait':'right-plait');
  }
  mountFineSteps($('.sliders'));
  const hold=$('.hold');
  function release(){if(comparing){comparing=false;hold.classList.remove('on');draw()}}
  hold.onpointerdown=e=>{if(!e.isPrimary||gesture||e.button!==0)return;hold.setPointerCapture(e.pointerId);comparing=true;hold.classList.add('on');draw()};
  hold.onpointerup=hold.onpointercancel=hold.onlostpointercapture=release;
  hold.oncontextmenu=e=>e.preventDefault();
  hold.onkeydown=e=>{if(!gesture&&(e.code==='Space'||e.code==='Enter')){comparing=true;draw()}};
  hold.onkeyup=hold.onblur=release;
}

function switchEditorPerson(){
  if(comparing||sliderTouch||gesture||editZoom?.busy)return;
  const gender=active.id[0],full=editZoom?.active;
  const choose=()=>goGallery(gender,true,full);
  if(!editProtection.guard(choose,choose))choose();
}
function remember(before){
  redoStack.length=0;
  editStack.push({...before});if(editStack.length>40)editStack.shift();
}
function stepHistory(from,to){
  if(!from.length||!model||comparing||gesture||sliderStart||sliderTouch||editZoom?.busy)return;
  to.push({...draft});
  draft=from.pop();
  commitDraft();
  // History changes values only. Keep the focused range mounted so the next
  // arrow key or shortcut still edits the same parameter.
  for(const el of layer.querySelectorAll('.sliders [data-param]')){
    el.value=draft[el.dataset.param]||0;
    delete el.nextElementSibling.dataset.armed;
    paintEditRange(el);
  }
  editStatus();editZoom?.settle();schedule();
}
document.addEventListener('keydown',e=>{
  if(currentView!=='edit'||!(e.ctrlKey||e.metaKey)||e.altKey||e.isComposing||e.defaultPrevented||
     document.querySelector('dialog[open]')||e.target.isContentEditable||
     e.target.closest?.('textarea,select,input:not([type=range])'))return;
  const key=e.key.toLowerCase();
  if(key!=='z'&&key!=='y')return;
  e.preventDefault();
  if(key==='y'||e.shiftKey)stepHistory(redoStack,editStack);
  else stepHistory(editStack,redoStack);
});
function commitDraft(){
  sliderStart=null;
  if(seedEdit){editProtection.track();return}
  saved[active.id]={...draft};dirty=true;
  if(persist())rememberFace(active);
}
function setTick(id,n){
  const value=Math.round(Math.max(-100,Math.min(100,n)));
  if(value)draft[id]=value;else delete draft[id];
}
function paintEditRange(input){
  const pct=(input.valueAsNumber+100)/2;
  input.style.setProperty('--copy-lower',Math.min(pct,50)+'%');
  input.style.setProperty('--copy-upper',Math.max(pct,50)+'%');
  input.nextElementSibling.textContent=input.value;
}
// Native touch ranges can withhold the first 15px of travel and jump by
// dozens of ticks on short tracks. Only touch drags use the relative path.
// Keep the real range, its accessible value, keyboard and mouse behaviour.
function touchRangeStart(t,e){
  const r=t.input.getBoundingClientRect(),thumb=editZoom?.active?19:24;
  const width=Math.max(1,r.width-thumb),left=r.left+thumb/2;
  const prev=t.input.valueAsNumber,center=left+width*(prev+100)/200;
  // A 44px pick-up zone protects the knob. Even outside it, every drag
  // starts at the existing value. Only a released stationary tap can jump.
  const onTrack=Math.abs(e.clientY-r.top-r.height/2)<=10&&
    e.clientX>=left-4&&e.clientX<=left+width+4;
  const delta=e.clientX-center;
  const weight=Math.min(1,Math.max(0,(Math.abs(delta)-22)/Math.min(28,Math.max(16,width*.16))));
  const tap=onTrack&&weight?prev+Math.round(delta*200/width*weight*weight*(3-2*weight)):null;
  t.drag={x:e.clientX,y:e.clientY,base:prev,width,tap,time:e.timeStamp,axis:null,
    scroll:editZoom?.active?null:layer.scrollTop};
  e.preventDefault();
  t.input.setPointerCapture(t.id);
}
function touchRangeMove(t,e){
  const {x,base,width}=t.drag;
  // Displacement from the original contact keeps direction changes and the
  // return to zero exact, regardless of how the device batches move events.
  // 2px of jitter, then 2px per tick. Blend into ordinary track travel
  // for larger movements, keeping endpoints reachable even on narrow phones.
  const dx=e.clientX-x,dy=e.clientY-t.drag.y,d=Math.abs(dx),fine=Math.max(0,d-2)*.5;
  // Once movement is reported this is a relative gesture, including the
  // first two dead-zone pixels. Releasing in that zone must never jump.
  if(e.type==='pointermove'||d>=1||Math.abs(dy)>=1||
      e.timeStamp-t.drag.time>280)t.drag.tap=null;
  // Decide once using the initial intent. Do not turn a scroll into a
  // parameter change, or lose a horizontal drag that later wanders off-axis.
  if(!t.drag.axis){
    if(Math.abs(dy)>=4&&Math.abs(dy)>d*1.15)t.drag.axis='y';
    else if(d>=3&&d>=Math.abs(dy))t.drag.axis='x';
    else if(t.drag.tap===null)return;
  }
  if(t.drag.axis==='y'){
    if(t.drag.scroll!==null)layer.scrollTop=t.drag.scroll-dy;
    return;
  }
  // Match micro- and medium-length drags across screens. A short track
  // only accelerates over the final approach to its physical end stop.
  const f=Math.min(1,Math.max(0,(d-14)/52));
  const normal=fine+(d*200/Math.max(132,width)-fine)*f*f*(3-2*f);
  // Bound the steepest part of short rails to 3.5 ticks per CSS pixel.
  // On the shortest rails the thumb can keep travelling beyond the rail.
  const end=Math.max(56,width/2+14);
  const travel=width>=132?normal:Math.max(normal,Math.min(d*200/width,100+(d-end)*3.5));
  const next=e.type==='pointerup'&&t.drag.tap!==null?t.drag.tap:base+Math.sign(dx)*Math.round(travel);
  const value=Math.max(-100,Math.min(100,next));
  if(value===(draft[t.key]||0))return;
  t.input.value=value;
  changeParam({target:t.input,contact:t});
}
// A range drag is one provisional edit. Native change is absent when the
// thumb returns to its original value, and after many system interruptions.
let sliderTouch=null,fineContact=null,cancelledRange=null;
function mountFineSteps(sliders){
  // A held +/- is one provisional stroke, with the same cancellation,
  // history and save rules as a continuous range drag.
  let armed=null,timer=0,pointerStep=null;
  function disarm(){
    if(armed)delete armed.dataset.armed;
    clearTimeout(timer);armed=null;
  }
  function setValue(input,value){
    if(input.disabled||input.valueAsNumber===value||Math.abs(value)>100)return;
    input.value=value;changeParam({target:input});
    if(!sliderTouch)commitDraft();
  }
  function blocked(){return !model||gesture||comparing||sliderTouch||editZoom?.busy}
  // Block the native range's delayed second interpretation of a touch.
  // Mouse and assistive technology still use the normal input/change path.
  sliders.addEventListener('touchstart',e=>{
    if(e.cancelable&&e.target.matches('input[data-param]'))e.preventDefault();
  },{passive:false});
  sliders.addEventListener('lostpointercapture',e=>{
    if(sliderTouch?.id===e.pointerId)finishSlider(true);
  });
  sliders.addEventListener('pointerdown',e=>{
    if(fineContact?.pointerId===e.pointerId)fineContact.disarm=disarm;
    if(e.target!==armed)disarm();
    const step=e.target.closest('[data-tick]');
    if(!step||step.disabled||blocked()||e.button!==0||!e.isPrimary)return;
    pointerStep=step;
    const input=step.parentElement.querySelector('input');
    const press=sliderTouch={id:e.pointerId,input,key:input.dataset.param,
      before:{...draft},camera:editZoom?.snapshot(),x:e.clientX,y:e.clientY,
      once:()=>setValue(input,input.valueAsNumber+Number(step.dataset.tick))};
    step.setPointerCapture(e.pointerId);
    editZoom?.prepareParam(press.key);
    function repeat(){
      if(sliderTouch!==press)return;
      press.once();press.repeating=true;
      press.repeat=setTimeout(repeat,85);
    }
    press.repeat=setTimeout(repeat,390);
  });
  sliders.addEventListener('pointermove',e=>{
    const t=sliderTouch;
    if(t?.once&&t.id===e.pointerId&&Math.hypot(e.clientX-t.x,e.clientY-t.y)>24)finishSlider(true);
  });
  sliders.oncontextmenu=e=>e.preventDefault();
  sliders.onclick=e=>{
    if(blocked()||e.target.closest('[data-unavailable]'))return;
    const step=e.target.closest('[data-tick]'),out=e.target.closest('output');
    if(step){
      if(e.detail&&pointerStep===step){pointerStep=null;return}
      const input=step.parentElement.querySelector('input');
      setValue(input,input.valueAsNumber+Number(step.dataset.tick));
    }else if(out&&out.textContent!=='0'){
      const input=out.previousElementSibling;
      if(armed===out&&out.hasAttribute('data-armed')){disarm();setValue(input,0);return}
      disarm();armed=out;out.dataset.armed='';timer=setTimeout(disarm,2300);
    }
  };
  sliders.onkeydown=e=>{
    if(cancelledRange?.input===e.target)cancelledRange=null;
    if(e.target.matches('output')&&['Enter',' '].includes(e.key)){
      e.preventDefault();if(!e.repeat)e.target.click();
    }
  };
}
function finishSlider(cancel=false){
  const t=sliderTouch;
  if(!t)return;
  sliderTouch=null;
  clearTimeout(t.repeat);
  if(cancel){
    // A native range can keep sending input after blur or orientation
    // change. Reject its trailing events until this finger lifts.
    if(!t.once)cancelledRange={id:t.id,input:t.input};
    draft=t.before;
    t.input.value=draft[t.key]||0;
    paintEditRange(t.input);editZoom?.restoreFrame(t.camera);schedule();
  }else if(draft[t.key]!==t.before[t.key]){
    remember(t.before);commitDraft();
    editZoom?.settle?.();
  }
  editStatus();
  if(peerPending&&!seedEdit)checkPeerDraft();
}
layer.addEventListener('pointerdown',e=>{
  if(currentView!=='edit')return;
  if(e.isPrimary){cancelledRange=null;interruptedTouch=false}
  if(e.pointerType==='touch'&&!e.isPrimary&&!editZoom?.active){
    // The ordinary editor has no camera. Cancel the *whole* stroke on
    // a second contact, even if it landed on Save, a range or the header.
    pauseSculpting();
    interruptedTouch=true;
    e.preventDefault();e.stopImmediatePropagation();return;
  }
  // A pinch can start on any control, including a label, a held +/- or
  // a range that has already turned the portrait. Rewind before anchoring
  // the new camera so neither a provisional value nor its angle survives.
  if(e.pointerType==='touch'&&editZoom?.active){
    if(e.isPrimary){
      fineContact=e.target.closest('.sliders,#editFineMove,#editSwapEye,.head button,.zoomGroups,.zoomDock')?
        {pointerId:e.pointerId,clientX:e.clientX,clientY:e.clientY,owner:editZoom}:null;
    }else if(fineContact?.owner===editZoom){
      const first=fineContact;
      fineContact=null;
      first.disarm?.();
      finishSlider(true);
      editZoom.takeover(first,e);
      e.preventDefault();e.stopImmediatePropagation();return;
    }else if(editZoom.busy&&!e.target.closest('#editor,.imagebox')){
      // A pinch may start on the face and end over a transparent control.
      // Send this contact to the existing canvas gesture before a +/- fires.
      editZoom.join(e);
      e.preventDefault();e.stopImmediatePropagation();return;
    }
  }
  const input=e.target.closest('input[data-param]');
  if(sliderTouch||input&&(input.disabled||gesture||comparing||editZoom?.busy||!e.isPrimary)){
    e.preventDefault();e.stopImmediatePropagation();return;
  }
  if(!input||e.button!==0||!model)return;
  sliderTouch={id:e.pointerId,input,key:input.dataset.param,before:{...draft},camera:editZoom?.snapshot()};
  editZoom?.prepareParam(sliderTouch.key);
  if(e.pointerType==='touch')touchRangeStart(sliderTouch,e);
},true);
window.addEventListener('pointermove',e=>{
  if(sliderTouch?.drag&&sliderTouch.id===e.pointerId)touchRangeMove(sliderTouch,e);
  if(fineContact?.pointerId!==e.pointerId)return;
  fineContact.clientX=e.clientX;fineContact.clientY=e.clientY;
},true);
function endRangePointer(e){
  if(fineContact?.pointerId===e.pointerId)fineContact=null;
  const t=sliderTouch;
  if(t?.id===e.pointerId){
    if(t.drag&&e.type==='pointerup')touchRangeMove(t,e);
    if(t.once&&!t.repeating&&e.type==='pointerup')t.once();
    finishSlider(e.type==='pointercancel'||t.drag?.axis==='y');
  }
}
window.addEventListener('pointerup',endRangePointer,true);
window.addEventListener('pointercancel',endRangePointer,true);
// A second touch must not remove a range while its first contact is down.
let interruptedTouch=false;
layer.addEventListener('click',e=>{
  if((interruptedTouch&&e.detail&&currentView==='edit')||sliderTouch&&e.target!==sliderTouch.input){
    e.preventDefault();e.stopImmediatePropagation();
  }
},true);
function changeParam(e){
  const el=e.target,id=el.dataset.param;if(!id||!active||!model||currentView!=='edit')return;
  if(cancelledRange?.input===el||sliderTouch?.drag&&e.contact!==sliderTouch||
      el.disabled||!allowedHair(id)||gesture||comparing||
      editZoom?.busy||sliderTouch&&sliderTouch.input!==el){
    el.value=draft[id]||0;paintEditRange(el);return;
  }
  if(!sliderTouch)editZoom?.prepareParam(id);
  if(!sliderTouch&&sliderStart!==id){remember(draft);sliderStart=id}
  setTick(id,el.valueAsNumber);
  if(!sliderTouch&&!seedEdit){saved[active.id]={...draft};dirty=true}
  paintEditRange(el);editStatus();schedule();
}
layer.addEventListener('change',e=>{
  if(!sliderTouch&&e.target.dataset.param===sliderStart)commitDraft();
});
function resetAll(){
  if(!model||!Object.keys(draft).length)return;
  remember(draft);draft={};commitDraft();sliderPanels();schedule();
}
function saveEdit(finishing,afterSave){
  pauseSculpting();
  if(!finishing&&editProtection.guard(()=>saveEdit(false)))return;
  checkPeerDraft();
  const f=active, source=origin;
  let item;
  if(finishing){
    if(!model)return;
    if(!Object.keys(draft).length)return note('喜欢原脸可以点收藏');
    item=storeWork(f,draft);
    if(!item)return;
    // Saving a snapshot (including an existing duplicate) never replaces
    // the free editor's draft or its recently used person.
    editProtection.clear();
    if(afterSave){afterSave();note('作品已保存');return}
  }
  editZoom?.dispose();editZoom=null;
  if(!seedEdit&&dirty)persist();
  pending++;model=null;comparing=false;
  previewEdit=hasEdit(f);
  if(finishing){
    if(source!=='work'){
      const oldSide=overlaySide;
      viewBack=source==='portrait'?()=>{overlaySide=oldSide;openFace(f)}:source==='final'?showMatch:null;
    }
    viewWork(item);note('作品已保存');
  }else if(source==='final')showMatch();
  else if(source==='portrait')openFace(f);
  else if(source==='work')viewWork(workShown);
  else close();
}
// u/v come from the rendered mesh. Both views use the same units as the
// sculpting engine, with the pupil line at y=0 and the chin near y=270.
// Each target maps horizontal/vertical travel to named, reversible sliders.
function sculptTarget({x,y,pupil,nose,mouth},side){
  if(side){
    if(x< -42||y>334)return null;
    if(CastingRenderer.hairHit(active,x,y,true))return ['侧发',null,'hairLength',1,1,'hairBack'];
    if(y< -175)return ['发顶','hairBack','hairTop',-1,-1,'hairLine'];
    if(x>276){
      if(x<426&&y> -46&&y<130)return ['耳朵','ear',null,-1,1];
      return ['后发','hairBack',y< -70?'hairTop':'hairLength',-1,y< -70?-1:1,'hairLine'];
    }
    if(y< -75){
      if(x>158)return ['发际','hairBack','hairLine',-1,-1,'hairTop'];
      return ['额头','foreDepth','forehead',1,-1,'hairLine'];
    }
    if(y< -22&&x<153)return ['眉骨','ridge','browY',1,-1,'orbital'];
    if(y<27&&x>=66&&x<153)return ['眼窝','orbital','eyeY',-1,-1,'browY'];
    if(x<65&&y<69)return ['鼻梁','bridge','noseY',1,1,'axis'];
    if(x<68&&y<130)return ['鼻尖','tip','noseY',1,1,'up'];
    if(x<78&&y<157)return ['鼻基底','base','philtrum',1,1,'up'];
    if(x<122&&y>=157&&y<220)return ['嘴唇','pout','lipY',1,-1,'smile'];
    if(y>=220&&x<158)return ['下巴','chinZ','chinY',1,1,'lowerJaw'];
    if(y>=170)return ['下颌','lowerJaw','angle',1,1,'chinZ'];
    if(y<0)return ['发际','foreDepth','hairLine',1,-1,'forehead'];
    if(y<112)return ['颧骨','cheekZ','cheekY',1,-1,'apple'];
    return ['面颊','hollow','apple',1,-1,'cheekZ'];
  }
  const s=x<0?-1:1,dist=Math.abs(x);
  // The last few links of a braid can sit inside the neck guard.
  if(CastingRenderer.frontLockHit(active,x,y))return ['侧发',null,'hairLength',s,1,'hairVolume'];
  if(y>330&&dist<160)return null;
  // The moving edge of a blunt fringe sits below the generic crown band.
  // A vertical pull here should lengthen the bangs, not the forehead.
  if(CastingRenderer.hairHit(active,x,y,false))
    return ['发际',null,'hairLine',1,-1,'hairTop'];
  if(y< -155)return ['发顶','hairPart','hairTop',1,-1,'hairLine'];
  if(dist>248||(dist>176&&y>140))return ['侧发','hairVolume','hairLength',s,1,'hairTop'];
  if(dist>197&&y> -29&&y<125)return ['耳朵','ear',null,s,1];
  if(y< -75&&dist<134)return ['额头','temple','forehead',s,-1,'hairLine'];
  if(y< -75||(dist>pupil+65&&y<12))return ['太阳穴','temple','forehead',s,-1,'width'];
  if(y< -23)return ['眉形','browW','browY',s,-1,'arc'];
  if(y<39&&dist>pupil*.32)return ['眼睛','eyeW','eyeY',s,-1,'eyeH'];
  if(dist>144&&y<136)return ['轮廓','width','length',s,1,'cheek'];
  if(dist>80&&y<mouth-25){
    if(y>119)return ['面颊','hollow','apple',s,-1,'cheek'];
    return ['颧骨','cheek','cheekY',s,-1,'apple'];
  }
  if(y<(nose+mouth)/2&&dist<83){
    if(y<nose-46)return ['山根','root','noseY',s,1,'noseW'];
    if(dist>26)return ['鼻翼','noseW','up',s,-1,'ball'];
    return ['鼻尖','noseX','noseY',1,1,'ball'];
  }
  if((y<235&&dist>88)||dist>113)return ['下颌','jaw','angle',s,1,'chinW'];
  if(y<mouth+39){
    return dist>34?['嘴角','lipW','smile',s,-1,'lipY']:['嘴唇','lipX','lipY',1,-1,'lipW'];
  }
  return ['下巴','chinX','chinY',1,1,'chinW'];
}
function paintGuide(){
  const g=gesture,guide=$('#sculptGuide');
  for(const [i,key] of [g.xKey,g.yKey].entries()){
    const target=guide.children[i+1];
    target.hidden=!key;
    if(!key)continue;
    const value=draft[key]||0;
    target.textContent=(i?'↕ ':'↔ ')+keyNames[key]+' '+(value>0?'+':'')+value;
  }
}
const strokeGain={
  noseX:2.14,lipX:2.06,chinX:1.83,eyeW:1.86,eyeH:1.7,root:1.68,browW:1.72,
  noseW:1.56,temple:1.68,hollow:1.57,chinW:1.58,lipW:1.56,eyeY:1.54,
  chinY:1.38,angle:1.45,ear:1.74,hairLength:1.64,hairTop:1.43,hairPart:1.21,
  tip:1.26,chinZ:1.24,pout:1.23,noseY:1.32,forehead:1.25
};
function grab(e){
  if(!model||gesture||!e.isPrimary||e.button!==0||comparing)return;
  const canvas=e.currentTarget,r=canvas.getBoundingClientRect();
  const u=(e.clientX-r.left)/r.width,v=(e.clientY-r.top)/r.height;
  const hit=model.pick(u,v,overlaySide),move=sculptTarget(hit,overlaySide);
  if(!move||editZoom?.background(hit,move[0],r.width))return;
  const [label,horizontal,vertical,mx,my,extra]=move;
  const editable=k=>k&&allowedHair(k)&&visibleFrom(k,overlaySide);
  const xKey=editable(horizontal)?horizontal:null;
  const yKey=editable(vertical)?vertical:null;
  if(!xKey&&!yKey)return;
  gesture={id:e.pointerId,x:e.clientX,y:e.clientY,threshold:e.pointerType==='touch'?7:3,
    scale:Math.min(1.3,Math.pow(550/r.width,.85)),label,xKey,yKey,mx,my,old:{...draft},
    previousPin:pin,previousPanel:panelIndex};
  canvas.setPointerCapture(e.pointerId);
  pin={label,side:overlaySide,keys:[xKey,yKey,extra].filter(editable)};
  panelIndex=-1;sliderPanels();
  const point=$('#sculptPoint'),guide=$('#sculptGuide');
  const viewport=canvas.parentElement.getBoundingClientRect();
  point.style.left=(e.clientX-viewport.left)+'px';point.style.top=(e.clientY-viewport.top)+'px';
  guide.firstChild.textContent=label;
  guide.classList.toggle('below',e.clientY-viewport.top<viewport.height*.30);
  paintGuide();point.hidden=guide.hidden=false;
  $('.editPane').classList.add('dragging');
}
function pull(e){
  const g=gesture;if(g?.id!==e.pointerId)return;
  const dx=g.xKey?e.clientX-g.x:0,dy=g.yKey?e.clientY-g.y:0;
  if(!g.moved){
    if(Math.hypot(dx,dy)<g.threshold)return;
    g.moved=true;
  }
  // Ignore a little off-axis finger jitter and ease into diagonal edits.
  const travel=(n,other,key)=>{
    const a=Math.abs(n),b=Math.abs(other);
    const mix=b?Math.min(1,Math.max(0,(a/b-.21)/.31)):1;
    const moved=Math.max(0,a-g.threshold+1);
    const gain=strokeGain[key]||1.43;
    return Math.sign(n)*moved*g.scale*mix*gain*(.53+.47*Math.min(1,moved/24));
  };
  if(g.xKey)setTick(g.xKey,(g.old[g.xKey]||0)+travel(dx,dy,g.xKey)*g.mx);
  if(g.yKey)setTick(g.yKey,(g.old[g.yKey]||0)+travel(dy,dx,g.yKey)*g.my);
  for(const i of layer.querySelectorAll('[data-param]')){
    i.value=draft[i.dataset.param]||0;paintEditRange(i);
  }
  paintGuide();schedule();
}
function finishDrag(e){
  if(!gesture||e&&e.pointerId!==gesture.id)return;
  if(e?.type==='pointerup')pull(e);
  const {old,xKey,yKey,moved,previousPin,previousPanel}=gesture;
  gesture=null;
  if(e?.type==='pointercancel'||e?.type==='lostpointercapture'){
    draft=old;pin=previousPin;panelIndex=previousPanel;
    sliderPanels();schedule();
  }else if(moved&&(draft[xKey]!==old[xKey]||draft[yKey]!==old[yKey])){
    remember(old);commitDraft();
  }
  if(peerPending)checkPeerDraft();
  $('#sculptGuide').hidden=$('#sculptPoint').hidden=true;
  $('.editPane').classList.remove('dragging');editStatus();
}
function pauseSculpting(){
  if(currentView!=='edit')return;
  if(gesture||sliderTouch||fineContact||editZoom?.busy||comparing)interruptedTouch=true;
  fineContact?.disarm?.();
  fineContact=null;
  finishSlider(true);
  editZoom?.stop();
}
window.addEventListener('resize',()=>{
  if(currentView==='edit'&&!editZoom?.active)pauseSculpting();
});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)pauseSculpting();
  else if(currentView==='edit'&&model)prepareEditorView(model);
});
window.addEventListener('pagehide',()=>{
  // A quota failure can leave the last committed draft dirty. Roll back
  // any new in-flight drag before retrying it or tracking a separate trial.
  pauseSculpting();
  if(dirty)persist();
});
window.addEventListener('blur',pauseSculpting);
