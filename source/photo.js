// The photo session is deliberately separate from the built-in catalog and records.
(()=>{
  const {W,H,anchors,labels,frame,makeRound,pose,grade,invalid}=PhotoModel;
  const app=$('selfie'),photo=$('myPhoto'),pins=$('myPins'),lens=$('myLens'),file=$('myFile');
  const button=(text,action)=>{const b=document.createElement('button');b.textContent=text;b.onclick=action;return b;};
  const paper=(w=W,h=H)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
  const shown=(id,visible)=>$(id).hidden=!visible;
  const put=(id,message)=>$(id).textContent=message;
  const flat=new Float32Array([0,0,0,0,0,1,1,0,0,1,0,1,0,1,0,0,1,1,1,1,0,1,1,1]);
  const square=new Uint16Array([0,1,2,2,1,3]);
  let renderer,detector,loadId=0,source,raw,points,original,mesh;
  // The offline file embeds the detector. The web build supplies a loader
  // that receives a progress callback and cancellation only, never a photo.
  const createDetector=typeof offlineDetector==='function'?offlineDetector:webDetector;
  let modelDownload=null;
  let mode='',challenge=null,panels,group=0,values={},before=[],after=[],sliding=null,drag=null;
  let raf=0,showing=false,peeks=0,timer,feedbackTimer,flashTimer,countdown,attempt=0,selected=1,firstScore=null;
  const lookKey=PhotoBeauty.key;
  let finishLayer=null,recipes=null;
  let zoomed=false;
  function focusDetail(){
    put('myZoom',zoomed?'全图':'放大');
    $('myZoom').setAttribute('aria-pressed',String(zoomed));
    if(!zoomed){
      photo.style.transform=photo.style.transformOrigin='';
      return;
    }
    const {leftEye:l,rightEye:r,nose:n,mouth:m,chin:c}=points;
    const eyes={x:(l.x+r.x)/2,y:(l.y+r.y)/2-(r.x-l.x)*.08};
    const focus={eyeW:eyes,tilt:eyes,brow:eyes,eyeY:eyes,eyeSizeL:l,eyeSizeR:r,
      chin:c,lipW:m,upperLip:m,smileL:m,bridgeW:{x:n.x,y:(n.y+eyes.y)/2}};
    const center=focus[panels[group]?.[1]]||n;
    const scale=1.85;
    const origin=ratio=>Math.max(0,Math.min(100,100*(scale*ratio-.5)/(scale-1)))+'%';
    photo.style.transformOrigin=origin(center.x/W)+' '+origin(center.y/H);
    photo.style.transform='scale('+scale+')';
  }
  $('myZoom').onclick=()=>{
    if(drag||showing||challenge||mode!=='edit')return;
    zoomed=!zoomed;focusDetail();
  };
  // Composite frames are immutable and shared with undo. Keep recent frames
  // only. A session may browse 180 different photographic bases.
  const faceKey=Symbol('reference'),portraits=new Map();
  const casting=$('myCasting'),remake=$('myRemakeEdit');
  let calibrated=null,portrait=null,portraitMeter=null,castingJob=null;
  let castPage=0;
  function syncPortrait(){
    const next=values[faceKey]||null;
    if(portrait===next)return;
    portraitMeter?.dispose();portraitMeter=null;
    finishLayer?.dispose();finishLayer=recipes=null;
    portrait=next;points=portrait?.points||calibrated;
    if(portrait)portraitMeter=PhotoRating.create(points,portrait.source);
    mesh=PhotoWarp.build(W,H,points);
    if(zoomed)focusDetail();
    put('myHeading',portrait?portrait.name:'真人精修');
    if(portrait){
      remake.dataset.name=portrait.name;remake.dataset.state='done';
      if(portrait.studio)remake.dataset.base=portrait.slot;
      else delete remake.dataset.base;
    }else{
      delete remake.dataset.name;delete remake.dataset.state;delete remake.dataset.base;
    }
    remake.textContent=portrait?'手动换款':'神颜重塑';
    active(remake,!!portrait);
  }
  function sameFace(prev,next){
    if(prev[faceKey])next[faceKey]=prev[faceKey];
    return next;
  }
  function cancelCasting(){
    if(castingJob){
      const job=castingJob;castingJob=null;
      job.download?.abort();
      clearTimeout(job.timer);job.iterator?.return();detector?.dispose();
    }
    if(casting.open)casting.close();
    casting.classList.remove('matching','busy');
    shown('castAutoProgress',false);put('castPhase','');
    put('castingStatus','');
  }
  function clearCasting(){
    cancelCasting();
    portraitMeter?.dispose();portraitMeter=null;
    portraits.clear();castPage=0;put('castFirst','');
    $('castingLooks').replaceChildren();delete $('castingLooks').dataset.stage;delete $('castingLooks').dataset.version;
    PhotoPortrait.release();
    if(calibrated)points=calibrated;
    calibrated=portrait=null;
    delete remake.dataset.state;delete remake.dataset.name;delete remake.dataset.base;remake.textContent='神颜重塑';active(remake,false);
  }
  function castingBusy(busy,index){
    casting.classList.toggle('busy',busy);
    $('castingStudio').disabled=$('castingOriginal').disabled=busy;
    $('castPrev').disabled=$('castNext').disabled=busy;
    $('castFirst').disabled=busy||castPage===0;
    for(const b of $('castingLooks').children){
      b.disabled=busy;
      active(b,Number(b.dataset.look)===index&&
        (busy||!portrait?.studio||Number(b.dataset.slot)===portrait.slot));
    }
    put('castingBack',busy?'取消重塑':'返回');
  }
  function setStage(studio){
    if(castingJob)return;
    active($('castingStudio'),studio);
    active($('castingOriginal'),!studio);
    shown('castPager',studio);
    put('castingDescription',studio?'每款 30 张，按五官匹配':'保留发型与背景，融合五官和轮廓');
    const looks=studio?PhotoPortrait.names:PhotoRemake.looks.map(row=>row[1]);
    const tray=$('castingLooks');
    const selected=studio?looks.map((_,i)=>PortraitCast.rank(i+6,calibrated||original)[castPage]):[];
    put('castFirst',castPage===0?'首选  1 / 30':(castPage+1)+' / 30 · 回首选');
    const version=studio?selected.join('-'):'classic';
    if(tray.dataset.version!==version||!tray.childElementCount||tray.querySelector('canvas[hidden]')){
      tray.dataset.version=version;
      tray.dataset.stage=String(studio);tray.replaceChildren();
      looks.forEach((title,i)=>{
        const index=i+(studio?6:0);
        const b=button('',()=>recast(index,selected[i])),preview=paper(270,studio?294:270);
        b.dataset.look=index;b.append(preview,element('span',title));
        if(studio){
          b.dataset.slot=selected[i];
          const tag=element('small',String(selected[i]+1).padStart(2,'0'));
          tag.className='baseId';b.append(tag);
          b.setAttribute('aria-label',title+' '+tag.textContent+' 号底片');
        }
        tray.append(b);
        const draw=studio?PhotoPortrait.draw:PhotoRemake.drawReference;
        draw(index,preview,selected[i]).catch(()=>preview.hidden=true);
      });
    }
    castingBusy(false,portrait?.index);
    put('castingStatus',mode==='edit'?'从原照生成，可撤销':
      studio?'预览为虚构底片，成片可精调':'眼镜或刘海遮挡可能影响效果');
  }
  function browseCast(page){
    if(castingJob||!casting.open||$('castPager').hidden)return;
    castPage=(page+30)%30;setStage(true);
  }
  $('castPrev').onclick=()=>browseCast(castPage-1);
  $('castNext').onclick=()=>browseCast(castPage+1);
  $('castFirst').onclick=()=>browseCast(0);
  $('castingStudio').onclick=()=>setStage(true);
  $('castingOriginal').onclick=()=>setStage(false);
  function canCast(){
    return meter&&!challenge&&!invalid(points)&&!drag&&!showing&&!pending&&!castingJob&&!casting.open;
  }
  function autoCast(){
    if(!canCast())return;
    finishSlide();
    const choices=PortraitCast.shortlist(source,original);
    casting.classList.add('matching');
    shown('castAutoProgress',true);
    casting.showModal();casting.scrollTop=0;
    recast(choices[0].index,choices[0].slot,choices.slice(1,3));
  }
  function showCasting(){
    if(!canCast())return;
    finishSlide();
    castPage=portrait?.studio?Math.max(0,PortraitCast.rank(portrait.index,calibrated||original).indexOf(portrait.slot)):0;
    setStage(!portrait||!!portrait.studio);
    casting.showModal();casting.scrollTop=0;
  }
  async function recast(index,slot,alternates=null){
    if(castingJob||!casting.open)return;
    // Re-selecting an untouched result is a no-op, including redo history.
    if(portrait?.index===index&&portrait.slot===slot){
      const {values:plan}=portrait.plan,style=values[lookKey];
      if(plan?style?.plan===plan&&style.level===100&&!Object.keys(style.fixed).length:
        !style&&!adjusted()){
        cancelCasting();return;
      }
    }
    const job=castingJob={timer:0,iterator:null},alive=()=>castingJob===job;
    const progress=message=>{if(alive())put('castingStatus',message);};
    if(alternates)put('castPhase','正在生成「'+PhotoPortrait.names[index-6]+'」');
    castingBusy(true,index);progress('正在对齐人像');
    const fail=()=>{
      if(!alive())return;
      job.iterator?.return();detector?.dispose();castingJob=null;
      if(alternates?.length){
        const [next,...rest]=alternates;
        return recast(next.index,next.slot,rest);
      }
      if(alternates){
        casting.classList.remove('matching');
        shown('castAutoProgress',false);put('castPhase','');
        castPage=0;setStage(true);
      }
      castingBusy(false,portrait?.index);
      put('castingStatus',alternates?'自动重塑未完成。请检查网络或手动选一款。':'未能对齐这张脸，请换一款或使用清晰的单人正脸照。');
    };
    try{
      const key=index+':'+(slot??'original');
      let face=portraits.get(key);
      if(!face){
        if(!detector){
          if(typeof webDetector==='function')job.download=new AbortController();
          const ready=await createDetector(n=>progress('下载定位模型 · '+n+'%'),job.download);
          if(!alive())return;
          job.download=null;
          detector=ready;
        }
        face=await PhotoRemake.make(index,source,calibrated||original,detector,alive,progress,slot);
        if(!alive())return;
        detector.dispose();
        const probe=PhotoRating.create(face.points,face.source);
        if(!probe)return fail();
        const score=probe.original.score;
        probe.dispose();
        // Score the actual re-detected face. Do not transfer a reference's
        // rating or grant a bonus simply for entering the casting mode.
        job.iterator=PhotoSearch.search({source:face.source,points:face.points,original:face.points,
          mesh:PhotoWarp.build(W,H,face.points),start:{},score,remake:true});
      }
      function tick(){
        if(!alive())return;
        try{
          if(job.iterator){
            const end=performance.now()+12;
            let trial;
            do{trial=job.iterator.next();}while(!trial.done&&performance.now()<end);
            if(!trial.done){
              progress('精修比例与光影 · 已评估 '+trial.value.tried+' 次');
              job.timer=setTimeout(tick,0);return;
            }
            face.plan=trial.value;
            portraits.set(key,face);
            if(portraits.size>8)portraits.delete(portraits.keys().next().value);
          }
          const {values:plan,tried}=face.plan;
          if(mode==='check')begin(false);
          const prev=values;
          values=plan?PhotoBeauty.tuned({},plan,100,tried):{};
          values[faceKey]=face;
          commit(prev);changeGroup(0);paint();
          cancelCasting();
          tip('',0);
        }catch{fail();}
      }
      job.timer=setTimeout(tick,5);
    }catch{fail();}
  }
  $('myRemake').onclick=autoCast;
  $('myPickLook').onclick=showCasting;
  remake.onclick=()=>portrait?showCasting():autoCast();
  $('castingBack').onclick=$('castingClose').onclick=cancelCasting;
  casting.oncancel=event=>{event.preventDefault();cancelCasting();};
  const rating=$('myRating'),report=$('myReport');
  const decimal=n=>n.toFixed(1);
  const delta=(now,start)=>{
    const n=Math.round((now-start)*10)/10;
    return (n>0?'+':'')+decimal(n);
  };
  let meter=null,reading=null,best=null;
  function forgetRating(){
    if(report.open)report.close();
    meter?.dispose();meter=reading=best=null;
    rating.hidden=true;
    for(const key of ['before','current','ready','direction'])delete rating.dataset[key];
    for(const id of ['ratingValue','ratingChange','ratingReason','ratingBest','ratingRows','ratingHeadline'])put(id,'');
    rating.removeAttribute('aria-label');
  }
  function updateRating(pixels,geometry){
    if(!meter||challenge||(mode!=='edit'&&mode!=='check'))return;
    const plain=mode==='check'||showing;
    reading=plain||(!geometry&&pixels===source)?meter.original:(portraitMeter||meter).measure(pixels,geometry);
    if(!reading){rating.hidden=true;return;}
    const now=reading.score,start=meter.original.score;
    if(!plain&&(adjusted()||portrait)&&(!best||now>best.score)){
      best={score:now,values:{...values}};
    }
    const shift=delta(now,start);
    rating.dataset.before=decimal(start);
    rating.dataset.current=decimal(now);
    rating.dataset.direction=now>start?'up':now<start?'down':'same';
    put('ratingLabel',plain?'原图上镜分':'上镜分');
    put('ratingValue',decimal(now));
    put('ratingChange',plain||now===start?'':shift);
    rating.setAttribute('aria-label','上镜分 '+decimal(now)+'，原图 '+decimal(start)+'，查看分项');
    rating.hidden=false;rating.dataset.ready='1';
  }
  function element(tag,title){
    const node=document.createElement(tag);node.textContent=title;return node;
  }
  rating.onclick=()=>{
    if(drag||showing||!meter||challenge)return;
    finishSlide();if(raf){cancelAnimationFrame(raf);raf=0;paint();}
    if(!reading)return;
    const base=meter.original,check=mode==='check';
    const headline=$('ratingHeadline');
    headline.replaceChildren(element('span','原图'),element('strong',decimal(base.score)));
    if(!check){
      headline.append(element('span','→  当前'),element('strong',decimal(reading.score)),
        element('b',delta(reading.score,base.score)));
    }else headline.append(element('span','/ 100'));
    $('ratingRows').replaceChildren(...reading.parts.map((part,i)=>{
      const row=element('div',''),old=base.parts[i].value;
      row.append(element('b',part.label),element('span',check?'':decimal(old)+' →'),
        element('strong',decimal(part.value)),element('small','/ '+part.max));
      const track=element('div',''),bar=element('i','');
      bar.style.width=(part.value*100/part.max)+'%';track.append(bar);row.append(track);return row;
    }));
    const weak=reading.parts.reduce((a,b)=>a.value/a.max<b.value/b.max?a:b);
    const diffs=reading.parts.map((p,i)=>({label:p.label,gain:p.value-base.parts[i].value}));
    const change=diffs.reduce((a,b)=>Math.abs(a.gain)>=Math.abs(b.gain)?a:b);
    const summary=check?'':Math.abs(change.gain)<.05?'分项与原图相同。':
      change.label+(change.gain>0?'提升 ':'下降 ')+decimal(Math.abs(change.gain))+' 分。';
    put('ratingReason',summary+'建议微调「'+weak.hint+'」。');
    const better=best&&best.score>reading.score;
    if(!check&&!better)put('ratingReason',$('ratingReason').textContent+' 当前为本次最高分。');
    shown('ratingBest',!check&&!!better);
    put('ratingBest',better?((best.values[faceKey]||Object.keys(best.values).length)?'恢复本次最高分 · ':'恢复最高分原图 · ')+decimal(best.score):'');
    report.showModal();report.scrollTop=0;
  };
  $('ratingClose').onclick=()=>report.close();
  $('ratingBest').onclick=()=>{
    if(!best||challenge||mode!=='edit')return;
    report.close();
    const prev=values;values={...best.values};
    commit(prev);changeGroup(values[lookKey]?-1:Math.max(0,group));request();
  };
  const optimizer=$('myOptimize'),searchDialog=$('mySearch');
  let pending=null;
  function finishSearch(){
    if(pending){
      clearTimeout(pending.timer);
      pending.iterator.return();
      pending=null;
    }
    if(searchDialog.open)searchDialog.close();
    for(const id of ['smartStart','smartBest','smartCount','smartPhase','smartExplain'])put(id,'');
    $('smartProgress').value=0;
    delete optimizer.dataset.count;delete optimizer.dataset.state;
  }
  function cancelSearch(){
    if(!pending)return;
    const atStart=pending.atStart;
    finishSearch();
    if(atStart)showCheck();
    else{paint();tip('已取消，保留原来的调整');}
  }
  $('smartCancel').onclick=cancelSearch;
  searchDialog.oncancel=event=>{event.preventDefault();cancelSearch();};
  function optimize(atStart){
    if(!meter||drag||showing||challenge||pending||invalid(points))return;
    if(atStart){begin(false);changeGroup(-1);}
    finishSlide();
    if(raf){cancelAnimationFrame(raf);raf=0;paint();}
    tip('',0);
    const prev=values,startScore=reading.score;
    const iterator=PhotoSearch.search({source:portrait?.source||source,points,original:portrait?.points||original,
      mesh,start:prev,score:startScore,prior:best?.values[faceKey]===prev[faceKey]?best?.values:null});
    const job={atStart,iterator,timer:0};
    const locked=Object.keys(prev[lookKey]?.fixed??prev).length;
    pending=job;optimizer.dataset.state='running';
    put('smartStart',decimal(startScore));put('smartBest',decimal(startScore));
    put('smartPhase','读取五官比例');put('smartCount','已评估 0 次');
    put('smartExplain',locked?'已锁定 '+locked+' 项手动调整':'比较多种组合，控制五官变形幅度');
    searchDialog.showModal();
    function tick(){
      if(pending!==job)return;
      try{
        const deadline=performance.now()+12;
        let result;
        do{result=iterator.next();}while(!result.done&&performance.now()<deadline);
        const step=result.value;
        if(!result.done){
          put('smartBest',decimal(step.score));
          put('smartCount','已评估 '+step.tried+' 次');
          put('smartPhase',step.phase+(step.pass?' · 第 '+step.pass+' 轮':''));
          const isLight=step.phase.startsWith('平衡');
          $('smartProgress').value=isLight?55+step.pass*16:Math.min(51,5+step.tried/8);
          job.timer=setTimeout(tick,0);
          return;
        }
        finishSearch();
        const changed=!!step.values;
        if(changed){
          values=sameFace(prev,PhotoBeauty.tuned(prev,step.values,100,step.tried));
          commit(prev);changeGroup(-1);paint();
        }else{
          paint();
          tip(locked===60?'60 项已手调，重置后可重新搜索':'没有找到更高分，已保留原方案',2600);
        }
        optimizer.dataset.count=String(step.tried);
        optimizer.dataset.state='done';
      }catch(error){
        finishSearch();values=prev;status();paint();
        tip('未能完成精调，已保留原方案',2600);
        console.error(error);
      }
    }
    job.timer=setTimeout(tick,20);
  }
  $('mySmart').onclick=()=>optimize(true);
  optimizer.onclick=()=>optimize(false);
  function clearRetouch(){
    finishSearch();clearCasting();
    forgetRating();
    finishLayer?.dispose();finishLayer=recipes=null;
    $('myCatalogue').replaceChildren();$('myPalette').close();
    put('myLookInfo','');put('myPercent','');$('myStrength').value='65';
    shown('myLooks',false);app.removeAttribute('data-polish');
  }
  function getLayer(){
    if(!finishLayer)finishLayer=PhotoRetouch.create(portrait?.source||source,points);
    return finishLayer;
  }
  function tint(input,v,min=-100){
    const base=min===0?0:50,pct=100*(v-min)/(Number(input.max)-min);
    input.style.setProperty('--lo',Math.min(base,pct)+'%');
    input.style.setProperty('--hi',Math.max(base,pct)+'%');
  }
  function refreshBeauty(){
    const style=values[lookKey];
    active($('myAuto'),group===-1&&style?.style!==-1);
    active(optimizer,style?.style===-1);
    if(group!==-1)return;
    const intensity=style?.level??0;
    $('myStrength').value=intensity;tint($('myStrength'),intensity,0);
    put('myPercent',intensity+'%');
    $('myLooks').classList.toggle('boost',intensity>100);
    [...$('myStyles').children].forEach((btn,i)=>active(btn,i===style?.style));
    const count=Object.keys(style?.fixed||{}).length;
    if(style?.style===-1){
      put('myLookInfo',count?'精调方案 · 保留 '+count+' 项手动调整':
        intensity===100?'已评估 '+style.tried+' 次':'回到 100% 查看精调结果');
      return;
    }
    put('myLookInfo',count?'保留 '+count+' 项手动调整':style?PhotoBeauty.styles[style.style][1]:'轻点风格试用');
    if(intensity>100&&!count)put('myLookInfo',meter?'加强区 · 点上镜分看详情':'加强区 · 按住对比查看原照');
  }
  function applyLook(index,power,slidingPower=false){
    if(challenge||drag||showing||mode!=='edit'){refreshBeauty();return}
    if(!slidingPower)finishSlide();
    const prev=values;
    if(index===-1){
      const plan=prev[lookKey];
      values=PhotoBeauty.tuned(prev,plan.plan,power,plan.tried);
    }else{
      if(!recipes)recipes=PhotoBeauty.recommend(points,getLayer());
      values=PhotoBeauty.blend(values,recipes,index,power);
    }
    sameFace(prev,values);
    if(!slidingPower)commit(prev);
    status();request();
  }
  function autoLook(){
    if(showing||drag||challenge)return;
    changeGroup(-1);
    if(!values[lookKey]||values[lookKey].level===0)applyLook(values[lookKey]?.style??0,values[lookKey]?.style===-1?100:65);
  }
  function instant(i){
    if(invalid(points)||drag)return;
    begin(false);changeGroup(-1);applyLook(i,90);
  }
  $('myInstant').onclick=()=>instant(4);
  $('myStrong').onclick=()=>instant(5);
  $('myAuto').onclick=autoLook;
  $('myStyles').replaceChildren(...PhotoBeauty.styles.map(([name],i)=>{
    const btn=button(name,()=>applyLook(i,values[lookKey]?.level||65));btn.dataset.styleIndex=i;return btn;
  }));
  const power=$('myStrength');
  power.oninput=()=>{
    if(showing||drag)return refreshBeauty();
    sliding??={...values};applyLook(values[lookKey]?.style??0,+power.value,true);
  };
  power.onchange=power.onblur=power.onpointercancel=finishSlide;
  $('myAll').onclick=()=>{
    if(drag||showing||challenge)return;
    finishSlide();
    const list=$('myCatalogue');
    list.replaceChildren(...panels.map(([title,...ids],i)=>{
      const b=button(title,()=>{$('myPalette').close();changeGroup(i)});
      const detail=document.createElement('small');
      detail.textContent=ids.map(id=>labels[id]).join(' · ');b.append(detail);
      b.dataset.section=i;
      active(b,group===i);
      if(ids.some(id=>values[id]))b.classList.add('adjusted');
      return b;
    }));
    $('myPalette').showModal();$('myPalette').scrollTop=0;
  };
  $('myDismiss').onclick=()=>$('myPalette').close();
  function clearResult(){
    $('myGallery').replaceChildren();$('myReview').replaceChildren();
    for(const key of ['baseline','delta'])delete $('myEnd').dataset[key];
    for(const id of ['myScore','myRank','myFeedback','myCaption','myDragHint','myTask'])put(id,'');
  }
  function screen(name){
    if(name!=='check'){shown('mySmart',false);shown('myRemake',false);shown('photoChoices',false);}
    if(name!=='edit'){shown('myOptimize',false);shown('myRemakeEdit',false);}
    mode=app.dataset.screen=name;
    rating.hidden=true;
    if(app.hidden&&name)window.scrollTo(0,0);
    $('studio').hidden=!!name;app.hidden=!name;
    shown('myWait',name==='wait');shown('myWorkspace',name!=='wait');
    shown('myTools',name==='edit');shown('myReplace',name==='check');
    shown('myPins',name==='check');shown('myCheck',name==='check');
    shown('myEdit',name==='edit');shown('myEnd',name==='end');shown('myMemory',name==='memory');
    zoomed=false;focusDetail();shown('myZoom',name==='edit'&&!challenge);
    shown('myCompare',name==='edit');shown('myCaption',name==='end');
    shown('myDragHint',false);shown('myLens',false);
    put('myHeading',name==='end'?'复刻结果':name==='memory'?'真人复刻':name==='edit'?(challenge?'真人复刻':'真人精修'):'五官定位');
  }
  function confirmAction(title,text,ok,action,cancel='取消'){
    put('myDialogTitle',title);put('myWarning',text);put('myYes',ok);put('myNo',cancel);
    $('myNo').hidden=!cancel;
    $('myYes').onclick=()=>{$('myDialog').close();action();};
    $('myDialog').showModal();
  }
  $('myNo').onclick=()=>$('myDialog').close();
  function clearPreview(){
    $('myPreview').removeAttribute('src');$('myDownload').removeAttribute('href');
  }
  function wipe(){
    ++loadId;clearRetouch();
    modelDownload?.abort();modelDownload=null;
    cancelAnimationFrame(raf);raf=0;
    clearTimeout(timer);clearTimeout(feedbackTimer);clearTimeout(flashTimer);clearInterval(countdown);
    if(detector)detector.dispose();
    source=raw=points=original=mesh=challenge=sliding=drag=panels=null;
    before=[];after=[];values={};showing=false;attempt=peeks=0;firstScore=null;
    $('myYes').onclick=null;
    file.value='';pins.replaceChildren();$('myRanges').replaceChildren();clearResult();
    $('myGroups').replaceChildren();clearPreview();
    lens.width=lens.width;photo.width=photo.height=1;
    if(renderer)renderer.draw(paper(1,1),flat,square);
  }
  function home(){
    wipe();screen('');$('myPick').focus({preventScroll:true});
  }
  $('myHome').onclick=()=>{
    if(mode==='wait')home();
    else confirmAction('退出真人捏脸？','会清除本次照片和调整记录，已下载的作品会保留。','清除并退出',home,'留下继续');
  };
  function waitFor(title,detail,retry=false,manual=false){
    screen('wait');
    put('myWaitTitle',title);put('myWaitInfo',detail);
    shown('modelProgress',false);
    put('myRetry',retry==='detect'?'重试定位':'重新选照片');
    shown('myRetry',!!retry);shown('myManual',manual);
    shown('myReplace',retry==='detect');
    $('myWait').classList.toggle('failed',!!retry);
    $('myRetry').onclick=retry==='detect'?()=>detectPhoto(raw,++loadId):()=>file.click();
  }
  async function readImage(f){
    if(f.size>35*1024*1024)throw Error('照片超过 35 MB，请缩小后重试');
    if(!(f.type?/^image\/(jpeg|png|webp|avif|heic|heif)$/i.test(f.type):/\.(jpe?g|png|webp|avif|heic|heif)$/i.test(f.name)))
      throw Error('请选择 JPG、PNG 或 WebP 格式的单人正脸照');
    const url=URL.createObjectURL(f),img=new Image();
    let resized;
    try{
      // Ask for dimensions first. Avoid forcing a full-resolution decode into
      // the editor when the browser can deliver a smaller bitmap directly.
      img.decoding='async';
      await new Promise((resolve,reject)=>{
        img.onload=resolve;
        img.onerror=()=>reject(Error('建议换用清晰的 JPG、PNG 或 WebP 照片'));
        img.src=url;
      });
      const w=img.naturalWidth,h=img.naturalHeight;
      if(Math.min(w,h)<100)throw Error('照片太小，请换一张更清晰的正脸照');
      const s=Math.min(1,2048/Math.max(w,h));
      const c=paper(Math.max(1,Math.round(w*s)),Math.max(1,Math.round(h*s)));
      if(s<1&&typeof createImageBitmap==='function'){
        try{
          resized=await createImageBitmap(img,{imageOrientation:'from-image',
            resizeWidth:c.width,resizeHeight:c.height,resizeQuality:'high'});
        }catch{} // The existing image is also a valid source in older WebViews.
      }
      const ctx=c.getContext('2d');ctx.fillStyle='#eeeae8';ctx.fillRect(0,0,c.width,c.height);
      ctx.drawImage(resized||img,0,0,c.width,c.height);
      return c;
    }finally{
      resized?.close();img.onload=img.onerror=null;img.removeAttribute('src');URL.revokeObjectURL(url);
    }
  }
  async function sample(){
    const f=faces.F147,img=await load(f.sheet),c=paper(624,624);
    CastingRenderer.open(img,true,f.row).draw(c.getContext('2d'),{x:0,y:0,w:624,h:624},false,{});
    return c;
  }
  async function choose(f){
    wipe();
    const ticket=loadId;
    waitFor('正在读取照片','只在本机处理，退出时清除');
    let input;
    try{input=await (f?readImage(f):sample());}
    catch(e){if(loadId===ticket)waitFor('无法读取图片',e.message,true);return;}
    if(ticket!==loadId)return;
    raw=input;
    await detectPhoto(input,ticket);
  }
  async function detectPhoto(input,ticket){
    waitFor('正在定位五官','首次使用需要加载本地模型');
    await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,30)));
    if(ticket!==loadId)return;
    let faces,offerManual;
    try{
      if(!detector){
        if(typeof webDetector==='function'){
          modelDownload=new AbortController();
          offerManual=setTimeout(()=>{if(ticket===loadId)shown('myManual',true)},5000);
        }
        const ready=await createDetector(n=>{
          if(ticket!==loadId)return;
          put('myWaitTitle','下载定位模型 · '+n+'%');
          put('myWaitInfo','照片只在本机处理');
          $('modelProgress').value=n;shown('modelProgress',true);
        },modelDownload);
        if(ticket!==loadId)return;
        detector=ready;
        clearTimeout(offerManual);modelDownload=null;
        waitFor('正在定位五官','照片只在本机处理');
      }
      faces=await detector.detect(input);
    }catch{
      if(ticket===loadId){
        detector?.dispose();detector=null;
        waitFor('自动定位不可用','可手动标记，或用新版浏览器打开完整离线版。','detect',true);
      }
      return;
    }finally{
      clearTimeout(offerManual);
      if(ticket===loadId){modelDownload=null;detector?.dispose()}
    }
    if(ticket!==loadId)return;
    if(faces.length>1)return waitFor('检测到多人','请裁出一张单人正脸照，再试一次。',true);
    if(!faces.length)return waitFor('没找到清晰的正脸','请换一张明亮、无遮挡的近照，也可以手动标记。',true,true);
    const crop=frame(input,faces[0]);
    if(invalid(crop.points))return waitFor('请检查脸部位置','建议用正脸近照，请完整保留下巴和两侧脸颊。',true,true);
    prepare(crop,true);
  }
  $('myManual').onclick=()=>{
    if(!raw)return;
    ++loadId;modelDownload?.abort();modelDownload=null;
    prepare(frame(raw,null),false);
  };
  const intro=$('myIntro');
  $('myPick').onclick=()=>intro.showModal();
  $('myCancel').onclick=()=>intro.close();
  $('mySelect').onclick=()=>file.click();
  $('myReplace').onclick=()=>file.click();
  file.onchange=()=>{const f=file.files[0];if(f){intro.close();choose(f);}};
  $('mySample').onclick=()=>{intro.close();choose();};
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&mode&&!$('myDialog').open&&!$('myExport').open&&!$('myPalette').open&&!report.open&&!searchDialog.open&&!casting.open){e.preventDefault();$('myHome').click();}
  });
  function prepare(crop,auto){
    raw=null;source=crop.canvas;original=crop.points;
    points={...original};
    if(!renderer){
      renderer=createRenderer(photo);
      photo.addEventListener('webglcontextrestored',()=>{if(mode==='end')selectCard(selected);else paint();});
    }
    photo.width=W;photo.height=H;
    put('myCalib',auto?'已自动定位五官':'手动标记五官');
    showCheck();
  }
  function showCheck(){
    clearRetouch();challenge=null;mesh=null;values={};before=[];after=[];attempt=0;firstScore=null;clearResult();
    calibrated=points;meter=PhotoRating.create(original,source);
    if(meter)best={score:meter.original.score,values:{}};
    screen('check');paint();buildPins();
  }
  function locate(id){
    const node=pins.querySelector('[data-pin="'+id+'"]'),p=points[id];
    node.style.left=(100*p.x/W)+'%';node.style.top=(100*p.y/H)+'%';
  }
  function checkPins(){
    const err=invalid(points);
    shown('photoChoices',!!meter);shown('myRemake',!!meter);$('myRemake').disabled=!!err||!meter;
    shown('myPickLook',!!meter);$('myPickLook').disabled=!!err||!meter;
    shown('mySmart',!!meter);$('mySmart').disabled=!!err||!meter;
    $('myStrong').disabled=$('myInstant').disabled=$('myFree').disabled=$('myDare').disabled=!!err;
    put('myCalibInfo',err||(points.detail?'拖动圆点校准，重塑可自动选款':'拖动圆点对齐五官和轮廓，手动定位不评分'));
    $('myCalibInfo').classList.toggle('error',!!err);
  }
  function setPin(id,x,y){
    points[id]={x:Math.max(5,Math.min(W-5,x)),y:Math.max(5,Math.min(H-5,y))};
    locate(id);checkPins();
  }
  function buildPins(){
    pins.replaceChildren();
    for(const [id,name] of Object.entries(anchors)){
      const b=button('',()=>{});b.dataset.pin=id;b.title=name;b.setAttribute('aria-label',name);
      b.onkeydown=e=>{
        const offset={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
        if(!offset)return;
        e.preventDefault();const p=points[id],d=e.shiftKey?8:2;
        setPin(id,p.x+offset[0]*d,p.y+offset[1]*d);
      };
      pins.append(b);locate(id);
    }
    checkPins();
  }
  $('myRestorePins').onclick=()=>{calibrated=points={...original};buildPins();};
  function mark(e){
    const r=pins.getBoundingClientRect(),x=(e.clientX-r.left)*W/r.width,y=(e.clientY-r.top)*H/r.height;
    if(e.type==='pointerdown'){
      if(drag||e.button!==0)return;
      const dist=id=>Math.hypot(points[id].x-x,points[id].y-y);
      const id=Object.keys(anchors).sort((a,b)=>dist(a)-dist(b))[0];
      if(dist(id)>W*27/r.width)return;
      pins.setPointerCapture(e.pointerId);
      drag={pid:e.pointerId,id,dx:points[id].x-x,dy:points[id].y-y};
    }
    if(!drag||e.pointerId!==drag.pid)return;
    const {id,dx,dy}=drag;
    setPin(id,x+dx,y+dy);
    const p=points[id],ctx=lens.getContext('2d');
    lens.hidden=false;lens.style.left=p.x>W/2?'10px':'auto';lens.style.right=p.x>W/2?'auto':'10px';
    lens.style.top=p.y<H*.23?'auto':'10px';lens.style.bottom=p.y<H*.23?'10px':'auto';
    ctx.fillStyle='#eee';ctx.fillRect(0,0,196,196);
    ctx.drawImage(source,p.x-64,p.y-64,128,128,0,0,196,196);
    ctx.lineWidth=3;ctx.strokeStyle='#9c344c';ctx.beginPath();ctx.arc(98,98,9,0,Math.PI*2);ctx.stroke();
    put('myCalib',anchors[id]);
  }
  pins.onpointerdown=pins.onpointermove=mark;
  pins.onlostpointercapture=pins.onpointercancel=pins.onpointerup=e=>{
    if(!drag||e.pointerId!==drag.pid)return;
    drag=null;lens.hidden=true;put('myCalib','请确认五官位置');
  };
  function paint(form){
    if(!source)return;
    const v=form??(showing?{}:pose(challenge,values));
    const polished=!challenge&&mode==='edit'&&!showing&&form==null;
    const pixels=polished&&Object.keys(v).some(k=>v[k]&&PhotoBeauty.tonal.has(k))?getLayer().render(values):(polished&&portrait?portrait.source:source);
    const geometry=mesh&&Object.keys(v).some(k=>v[k]&&!PhotoBeauty.tonal.has(k))?mesh:null;
    if(geometry)renderer.draw(pixels,geometry.project(v),geometry.indices);
    else renderer.draw(pixels,flat,square);
    updateRating(pixels,geometry);
  }
  function request(){
    if(meter&&!challenge)rating.dataset.ready='0';
    if(!raf)raf=requestAnimationFrame(()=>{raf=0;if(mode==='edit')paint();});
  }
  function startEdit(){
    values={};before=[];after=[];sliding=null;peeks=0;
    clearResult();
    screen('edit');
    app.toggleAttribute('data-polish',!challenge);
    shown('myOptimize',!challenge&&!!meter);shown('myRemakeEdit',!challenge&&!!meter);
    shown('myAuto',!challenge);shown('myAll',!challenge);
    $('myGroups').scrollLeft=0;
    $('myGroups').replaceChildren(...panels.map(([title],i)=>button(title,()=>changeGroup(i))));
    put('myFinish',challenge?(attempt?'查看练习成绩':'揭晓复刻度'):'导出图片');
    put('myReturn','换玩法');
    changeGroup(0);paint();
  }
  function begin(recall){
    if(invalid(points)||drag)return;
    stopCompare();
    mesh=PhotoWarp.build(W,H,points);
    challenge=recall?makeRound():null;panels=challenge?.panels||PhotoModel.groups;
    attempt=0;firstScore=null;
    startEdit();
  }
  $('myFree').onclick=()=>begin(false);
  function startRecall(){
    clearInterval(countdown);
    if(mode==='memory')begin(true);
  }
  $('myDare').onclick=()=>{
    if(drag||invalid(points))return;
    screen('memory');
    let seconds=3;put('myCount',seconds);
    countdown=setInterval(()=>{
      if(document.hidden||$('myDialog').open)return;
      if(--seconds)put('myCount',seconds);else startRecall();
    },1000);
  };
  $('myReady').onclick=startRecall;
  function adjusted(){return Object.values(values).filter(Boolean).length;}
  function statusButtons(){
    syncPortrait();
    if(challenge){
      const filled=adjusted();
      put('myTask',(attempt?'练习 · ':'')+'已调 '+filled+' / 6');
      [...$('myGroups').children].forEach((b,i)=>{
        const [title,...ids]=panels[i];
        const text=title+' '+ids.filter(id=>values[id]).length+'/2';
        if(b.textContent!==text)b.textContent=text;
      });
    }else{
      put('myTask','已调 '+adjusted()+' / 60');refreshBeauty();
      [...$('myGroups').children].forEach((b,i)=>b.classList.toggle('adjusted',panels[i].slice(1).some(id=>values[id])));
    }
    $('myUndo').disabled=!before.length;
    $('myRedo').disabled=!after.length;
    $('myReset').disabled=!portrait&&!values[lookKey]&&!Object.values(values).some(Boolean);
    $('myFinish').disabled=!!challenge&&!Object.values(values).some(Boolean)||showing;
    $('myCompare').disabled=!!challenge&&(showing||peeks>=2);
    put('myCompare',challenge?(showing?'原照':peeks>=2?'已看完':'看原照 · '+(2-peeks)+' 次'):(showing?'原照':'按住对比'));
  }
  function status(){
    statusButtons();
    for(const row of $('myRanges').children){
      const v=values[row.dataset.key]||0,input=row.querySelector('input');
      input.value=v;row.lastChild.textContent=(v>0?'+':'')+v;
      tint(input,v,+input.min);
    }
  }
  function commit(prev){
    if(!prev)return;
    if(prev[faceKey]===values[faceKey]&&prev[lookKey]===values[lookKey]&&!Object.keys(labels).some(id=>(prev[id]||0)!==(values[id]||0)))return;
    before.push(prev);if(before.length>60)before.shift();
    // Bound canvas memory even if all undo steps contain distinct 900×980 photos.
    const frames=new Set();
    for(let i=before.length-1;i>=0;i--){
      if(before[i][faceKey])frames.add(before[i][faceKey]);
      if(frames.size>12){before.splice(0,i+1);break;}
    }
    after=[];statusButtons();
  }
  function finishSlide(){commit(sliding);sliding=null;}
  function set(id,n){PhotoBeauty.change(values,id,n);status();request();}
  function changeGroup(i){
    finishSlide();group=i;
    if(zoomed&&!drag)focusDetail();
    [...$('myGroups').children].forEach((b,k)=>active(b,i===k));
    shown('myLooks',i===-1);shown('myRanges',i!==-1);
    if(i===-1){$('myRanges').replaceChildren();status();return}
    const strip=$('myGroups'),current=strip.children[i];
    if(!challenge&&current){
      const x=current.offsetLeft;
      if(x<strip.scrollLeft||x+current.offsetWidth>strip.scrollLeft+strip.clientWidth)
        strip.scrollLeft=x-(strip.clientWidth-current.offsetWidth)/2;
    }
    const rows=panels[i].slice(1).map(id=>{
      const row=document.createElement('div'),name=document.createElement('label'),s=document.createElement('input');
      row.dataset.key=id;s.type='range';s.min=PhotoBeauty.positive.has(id)?0:-100;s.max=100;s.step=1;s.id='myAdjust-'+id;
      name.textContent=labels[id];name.htmlFor=s.id;
      s.oninput=()=>{if(showing||drag){status();return;}sliding??={...values};set(id,+s.value);};
      s.onchange=s.onblur=s.onpointercancel=finishSlide;
      const zero=button('0',()=>{if(drag||showing)return;finishSlide();const p={...values};set(id,0);commit(p);});
      zero.title=labels[id]+'归零';zero.setAttribute('aria-label',zero.title);
      row.append(name,s,zero);return row;
    });
    $('myRanges').replaceChildren(...rows);status();
  }
  function undo(from,to){
    if(drag||showing)return;
    finishSlide();if(!from.length)return;
    to.push(values);values=from.pop();status();request();
  }
  $('myUndo').onclick=()=>undo(before,after);$('myRedo').onclick=()=>undo(after,before);
  $('myReset').onclick=()=>{
    if(drag||showing)return;
    finishSlide();const prev=values;values={};commit(prev);status();request();
  };
  $('myReturn').onclick=()=>{
    if(drag||showing)return;
    finishSlide();
    const back=()=>{stopCompare();showCheck();};
    if(challenge||portrait||Object.values(values).some(Boolean))
      confirmAction('重新选择玩法？','保留照片和定位，清除这一局的调整。','换玩法',back);
    else back();
  };
  $('myHelp').onclick=()=>confirmAction(challenge?'真人复刻':'自由捏脸',
    (challenge?'还原 6 处变化，越接近原照得分越高。可短暂看两次原照。':'轻点五官选择部位，拖动调整。左右以画面为准。按住对比看原照，放大后仍导出全图。\n\n「神颜重塑」自动选款，可撤销或手动换款。「原场景」保留发型和背景。\n\n「智能精调」保留手调项，在本机试调。点上镜分可查看分项、恢复最高分。美化力度最高 150%。\n\n「全部」可细调 60 项。')+
    '点数字可归零，恢复该项开局值。','知道了',()=>{},'');
  function tip(text,ms=1100){
    clearTimeout(feedbackTimer);
    put('myDragHint',text);shown('myDragHint',!!text);
    if(ms)feedbackTimer=setTimeout(()=>shown('myDragHint',false),ms);
  }
  function stopCompare(){
    clearTimeout(timer);
    if(!showing)return;
    showing=false;if(mode==='edit'){paint();statusButtons();}
  }
  const compareButton=$('myCompare');
  compareButton.onclick=()=>{
    if(!challenge||drag||peeks>=2||showing)return;
    peeks++;showing=true;statusButtons();paint();timer=setTimeout(stopCompare,1700);
  };
  function hold(){
    if(challenge||drag||showing)return;
    showing=true;statusButtons();paint();
  }
  compareButton.onpointerdown=e=>{
    if(challenge||e.button!==0)return;
    compareButton.setPointerCapture(e.pointerId);hold();
  };
  compareButton.onpointerup=compareButton.onpointercancel=compareButton.onlostpointercapture=()=>{if(!challenge)stopCompare();};
  compareButton.onkeydown=e=>{if(e.key===' '||e.key==='Enter')hold();};
  compareButton.onkeyup=compareButton.onblur=()=>{if(!challenge)stopCompare();};
  compareButton.oncontextmenu=e=>e.preventDefault();
  function mapping(x,y){
    const {leftEye:l,rightEye:r,mouth:m,nose:n,chin:c}=points;
    const mid=(l.x+r.x)/2,d=r.x-l.x,sign=x<mid?-1:1,eye=x<mid?l:r;
    const near=(p,w,h)=>((x-p.x)/(w*d))**2+((y-p.y)/(h*d))**2<1;
    const has=k=>!challenge||k in challenge.start;
    let horiz,vert,sx=sign,sy=1;
    if(near(eye,.44,.43)){
      const outer=(x-eye.x)*sign>d*.14;
      horiz='gap';vert=y<eye.y-d*.16?'brow':outer?'tilt':'eyeSize';sy=-1;
      if(!has(vert))vert=['eyeSize','tilt','brow'].find(has);
    }else if(near(n,.38,.34)){
      horiz='noseW';vert='noseY';sx=x<n.x?-1:1;
    }else if(near(m,.62,.30)){
      const edge=Math.abs(x-m.x)>d*.18;
      horiz='lipW';vert=edge?'smile':'lipY';sx=x<m.x?-1:1;
      if(!has(vert))vert=has('smile')?'smile':'lipY';
      sy=vert==='smile'?-1:1;
    }else if(near(c,.61,.38)){vert='chin';horiz='jaw';}
    else if(Math.abs(x-mid)<d*1.48&&Math.abs(x-mid)>d*.42&&y>eye.y-d*.5&&y<c.y){
      horiz=y>n.y?'jaw':'width';if(!has(horiz))horiz=has('width')?'width':'jaw';
    }
    if(!challenge&&['左眼','右眼'].includes(panels[group]?.[0])&&near(eye,.44,.43)){
      const k=sign<0?'L':'R';
      horiz='eyeSize'+k;vert=(y<eye.y-d*.16?'brow':'eyeY')+k;sy=vert.startsWith('brow')?-1:1;
    }
    if(!challenge&&panels[group]?.[0]==='嘴角'&&near(m,.62,.30)){
      vert=x<m.x?'smileL':'smileR';sy=-1;
    }
    if(!has(horiz))horiz=null;
    if(!has(vert))vert=null;
    if(horiz||vert)return {horiz,vert,sx,sy};
  }
  photo.onpointerdown=e=>{
    if(mode!=='edit'||drag||showing||e.button!==0)return;
    finishSlide();
    const rect=photo.getBoundingClientRect();
    const map=mapping((e.clientX-rect.left)*W/rect.width,(e.clientY-rect.top)*H/rect.height);
    if(!map){tip('试试拖动五官，或用滑杆微调');return;}
    photo.setPointerCapture(e.pointerId);
    drag={pid:e.pointerId,x:e.clientX,y:e.clientY,map,prev:{...values},scale:320/rect.width};
  };
  photo.onpointermove=e=>{
    if(mode!=='edit'||!drag||drag.pid!==e.pointerId)return;
    const t=drag,dx=e.clientX-t.x,dy=e.clientY-t.y,{horiz,vert,sx,sy}=t.map;
    if(!t.axis){
      if(Math.hypot(dx,dy)<3)return;
      t.axis=(Math.abs(dx)>Math.abs(dy)?horiz:vert)||vert||horiz;
      const idx=panels.findIndex(g=>g.includes(t.axis));
      if(idx!==group)changeGroup(idx);
    }
    const amount=t.axis===horiz?dx*sx:dy*sy;
    set(t.axis,(t.prev[t.axis]||0)+amount*t.scale);
    tip(labels[t.axis]+'  '+(values[t.axis]>0?'+':'')+values[t.axis],0);
  };
  function endMove(e,cancel){
    if(!drag||mode!=='edit'||(e&&drag.pid!==e.pointerId))return;
    const t=drag;drag=null;
    if(cancel){values=t.prev;status();request();}
    else commit(t.prev);
    if(!cancel&&!t.axis&&!challenge){
      const key=t.map.vert||t.map.horiz;
      const i=panels.findIndex(g=>g.includes(key));
      if(i>=0){changeGroup(i);tip(labels[key]+' · 拖动或调滑杆');return;}
    }
    if(zoomed&&t.axis)focusDetail();
    tip(t.axis?'':'按住五官拖动');
  }
  photo.onpointerup=e=>{photo.onpointermove(e);endMove(e,false);};
  photo.onpointercancel=photo.onlostpointercapture=e=>endMove(e,true);
  window.addEventListener('blur',()=>{finishSlide();endMove(null,true);stopCompare();});

  function showPNG(canvas,name){
    put('myExportTitle',name);
    $('myDownload').download='正脸挺好的-'+name+'.png';
    $('myPreview').src=$('myDownload').href=canvas.toDataURL('image/png');
    $('myExport').showModal();
  }
  $('myExportClose').onclick=()=>$('myExport').close();
  $('myExport').onclose=clearPreview;
  const sequence=['开局','你的作品','原照'];
  function selectCard(i){
    selected=i;
    [...$('myGallery').children].forEach((b,k)=>active(b,i===k));
    paint(i===0?challenge.start:i===1?pose(challenge,values):{});
    put('myCaption',sequence[i]);
  }
  function reveal(){
    if(mode!=='edit'||!challenge)return;
    const {score,rank,corrections}=grade(challenge,values);
    if(firstScore===null)firstScore=score;
    const delta=score-firstScore;
    attempt++;
    screen('end');
    $('myEnd').dataset.baseline=firstScore;
    $('myEnd').dataset.delta=delta;
    put('myScore',score+'%');put('myRank',rank);
    const summary=attempt===1?'首轮 · '+(peeks?'看原照 '+peeks+' 次':'全凭记忆')+' · 已调 '+adjusted()+'/6':
      '同题练习 · 首轮 '+firstScore+'% · '+(delta?'较首轮 '+(delta>0?'+':'')+delta+' 分':'与首轮持平');
    put('myFeedback',summary);
    $('myGallery').replaceChildren(...[challenge.start,pose(challenge,values),{}].map((v,i)=>{
      const b=button(sequence[i],()=>selectCard(i)),thumb=paper(225,245);
      paint(v);thumb.getContext('2d').drawImage(photo,0,0,225,245);b.prepend(thumb);return b;
    }));
    $('myReview').replaceChildren(...corrections.map(c=>{
      const b=button(c.part+'要'+c.action,()=>resume(c));
      const detail=document.createElement('small');
      b.dataset.reviewKey=c.id;detail.textContent=c.why+' · '+c.slide;
      b.append(detail);b.setAttribute('aria-label',b.textContent+'，点此调整');return b;
    }));
    if(!corrections.length)put('myReview','六处都对上了，试试下一题');
    selectCard(1);
  }
  $('myFinish').onclick=()=>{
    if(mode!=='edit'||showing||drag)return;
    finishSlide();paint();
    if(!challenge){showPNG(photo,portrait?(portrait.studio?'神颜写真-':'神颜重塑-')+portrait.name:'自由捏脸');return;}
    const missing=6-adjusted();
    if(missing)confirmAction('还有 '+missing+' 项没调','未调整的部位以开局状态计分。'+
      (attempt?'本次练习不会覆盖首轮成绩。':'揭晓后再改只算练习。'),'现在揭晓',reveal,'继续调整');
    else reveal();
  };
  function resume(c){
    screen('edit');status();paint();
    put('myFinish','查看练习成绩');
    if(!c)return;
    changeGroup(panels.findIndex(g=>g.includes(c.id)));
    const row=$('myRanges').querySelector('[data-key="'+c.id+'"]');
    row.classList.add('attention');clearTimeout(flashTimer);
    flashTimer=setTimeout(()=>row.classList.remove('attention'),2600);
    tip(c.part+'要'+c.action+' · '+c.slide,2600);
    row.querySelector('input').focus({preventScroll:true});
  }
  $('myContinue').onclick=()=>resume(grade(challenge,values).corrections[0]);
  $('myRetrySame').onclick=()=>startEdit();
  $('myAgain').onclick=()=>begin(true);
  $('mySave').onclick=()=>{
    const sheet=paper(1740,834),ctx=sheet.getContext('2d');
    ctx.fillStyle='#faf7f3';ctx.fillRect(0,0,1740,834);
    ctx.fillStyle='#332321';ctx.font='bold 47px sans-serif';
    ctx.fillText('正脸挺好的  ·  真人复刻'+(attempt>1?'  /  同题练习':'  /  首轮'),39,79);
    ctx.textAlign='right';ctx.fillStyle='#752a3e';
    ctx.fillText($('myRank').textContent+'  '+$('myScore').textContent,1700,79);
    ctx.textAlign='center';ctx.font='bold 37px sans-serif';
    const prior=selected;
    sequence.forEach((label,i)=>{
      const x=36+i*564;selectCard(i);
      ctx.drawImage(photo,x,122,540,588);ctx.fillStyle=i===1?'#752a3e':'#443d5b';ctx.fillText(label,x+270,781);
    });
    selectCard(prior);showPNG(sheet,'真人复刻三图海报');
  };
  window.addEventListener('pagehide',()=>{
    if(!mode)return;
    for(const id of ['myDialog','myExport'])$(id).close();
    home();
  });
})();
