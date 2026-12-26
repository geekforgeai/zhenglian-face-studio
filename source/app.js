const $=q=>document.querySelector(q);
const icon=id=>'<svg aria-hidden="true"><use href="#'+id+'"/></svg>';
const records=[...cast,...archive];
const faces=Object.fromEntries(records.map(f=>[f.id,f]));
const byName=new Map(records.map(f=>[f.name,f]));
const styleNames={C:'中式',J:'日系',K:'韩系'};
const byId=id=>faces[id];
const pool=k=>cast.filter(f=>f.id[0]===k);
const storeKey='zl.studio.v38.faces', legacyKey='zl.casting.east.v1', initialKey='zl.casting.v2.9.200';
const legacyState=()=>localStorage.getItem('zl.studio.v37.faces')??localStorage.getItem('zl.studio.v36.faces')??localStorage.getItem('zl.studio.v35.faces')??localStorage.getItem('zl.studio.v34.faces')??localStorage.getItem('zl.studio.v33.faces')??localStorage.getItem('zl.studio.v32.faces')??localStorage.getItem('zl.studio.v31.faces')??localStorage.getItem('zl.studio.v3.faces')??localStorage.getItem('zl.casting.east.v2')??localStorage.getItem(legacyKey)??localStorage.getItem(initialKey);
const validKeys=new Set(CastingRenderer.keys);
const grid=$('#grid'), layer=$('#overlay');
let selection='F', gallerySide=false, saved={}, stars=new Set(), active=null, focusReturn=null;
let model, currentView, overlaySide=false, pending=0, flash, comparing=false;
const cache=new Map();
const views=['editors','new','C','J','K','all','archive'];
let range='all';
const isNew=f=>Number(f.id.slice(1))>118;
const allowedRange=f=>range==='all'||(range==='archive'?!!f.replacement:range==='editors'?!!f.pick:range==='new'?isNew(f):f.style===range);
const tabKey=storeKey+'.currentRange';
function saveTab(){try{sessionStorage.setItem(tabKey,range)}catch{}}
function restoreTab(){
  if(selection==='L'){range='all';return}
  try{
    const prior=sessionStorage.getItem(tabKey);
    if(views.includes(prior))range=prior;
  }catch{}
}
const runs={F:null,M:null,L:null};
// A hundred entrants can take several visits. Keep each filtered contest
// within its tab and only resume when all the candidate IDs still agree.
const sessionKey=signature=>storeKey+'.match.'+selection+'.'+signature;
function recordRun(run){
  try{
    sessionStorage.setItem(sessionKey(run.signature),JSON.stringify([
      run.queue.map(f=>f.id),run.history.map(f=>f.id)
    ]));
  }catch{} // Memory-only play remains available.
}
function resumeRun(signature){
  try{
    const pair=JSON.parse(sessionStorage.getItem(sessionKey(signature)));
    if(!pair)return null;
    const [ids,ballots]=pair;
    if(!Array.isArray(ids)||!Array.isArray(ballots)||ids.length<2||
       ids.length>records.length||ballots.length>=ids.length||
       ids.some(id=>!faces[id])||ids.slice().sort().join(',')!==signature)return null;
    for(let i=0;i<ballots.length;i++){
      if(ballots[i]!==ids[i+1]&&ballots[i]!==(!i?ids[0]:ballots[i-1]))return null;
    }
    return {queue:ids.map(byId),history:ballots.map(byId),signature};
  }catch{return null}
}
function note(message){
  const e=$('#notice');clearTimeout(flash);e.textContent=message;e.classList.add('show');
  flash=setTimeout(()=>e.classList.remove('show'),1750);
}
function readState(){
  const state=JSON.parse(localStorage.getItem(storeKey)??legacyState()??'{}')||{};
  const liked=Array.isArray(state.liked)?[...new Set(state.liked.filter(id=>typeof id==='string'&&Object.hasOwn(faces,id)))]:[];
  const edits={};
  for(const f of records){
    const t=state.edits?.[f.id];
    if(t&&typeof t==='object')edits[f.id]=Object.fromEntries(Object.entries(t).filter(([k,v])=>validKeys.has(k)&&Number.isFinite(v)&&v!==0&&Math.abs(v)<=100));
  }
  return {liked,edits,filter:state.filter};
}
function previousView(initial=true){
  try{
    const state=readState();
    stars=new Set(state.liked);saved=state.edits;
    if(!initial&&active&&currentView==='edit')acceptPeerEdit(saved[active.id]);
    if(initial&&(state.filter==='F'||state.filter==='M'||state.filter==='L'&&stars.size))selection=state.filter;
    // Snapshot the smaller collection once. A still-open old tab must never
    // drop post-expansion IDs when it rewrites its own shorter collection.
    if(initial&&canSave&&localStorage.getItem(storeKey)===null&&legacyState()!==null)
      localStorage.setItem(storeKey,JSON.stringify(state));
  }catch{$('#savewarn').hidden=false;warnSave()}
}
function writeConfirmed(key,data){
  const value=JSON.stringify(data);
  localStorage.setItem(key,value);
  if(localStorage.getItem(key)!==value)throw Error('本机存储写入未确认');
}
let dirty=false;
function persist(kind,id){
  const editing=dirty&&active&&currentView==='edit'&&!seedEdit;
  if(!canSave||!$('#savewarn').hidden)return false;
  let state;
  try{state=readState()}catch{warnSave();return false}
  try{
    // A different open preview may have modified another person.
    if(kind==='like'){
      const merged=new Set(state.liked);
      if(stars.has(id))merged.add(id);else merged.delete(id);
      stars=merged;state.liked=[...merged];
    }
    if(kind==='filter')state.filter=selection;
    if(editing){
      acceptPeerEdit(state.edits[active.id],true);
      saved[active.id]={...draft};
      if(hasEdit(active))state.edits[active.id]=saved[active.id];
      else delete state.edits[active.id];
    }else if(!kind)return true;
    writeConfirmed(storeKey,state);
    if(editing){draftBase={...draft};editProtection.bufferDraft(active.id)}
    dirty=false;return true;
  }
  catch{
    if(editing){
      const kept=editProtection.bufferDraft(active.id,draftBase,draft);
      note(kept?'试捏暂存于此标签页，请腾出空间后重试':'试捏未保存，请检查存储空间后重试');
    }
    // A failed filter or favourite write must not disable the next save.
    // Favourite toggles already indicate when they are session-only.
    return false;
  }
}
window.addEventListener('storage',e=>{
  if(e.key!==storeKey||!canSave||!$('#savewarn').hidden)return;
  previousView(false);
  if(layer.hidden&&membershipAffectsList())renderGallery();else updateStars();
});
// Keep two normal slots and reserve one overflow slot for a visible portrait
// if both normal slots are held by slow, still-visible thumbnails.
const waitingSheets=new Map();
const retrySheets=new Set();
let activeLoads=0;
function cancelSheet(n){
  const job=waitingSheets.get(n);
  if(!job?.started)return;
  // Cancel the transfer, not its promise. A hidden game or album may
  // still need this same sheet when the editor requests a retry.
  retrySheets.add(n);job.stop();
}
function pumpSheets(){
  // Reclaim in-flight requests as soon as a search, scroll or navigation
  // retires the final consumer. A coalesced request keeps every live user.
  for(const job of waitingSheets.values()){
    if(!job.live.some(fn=>fn())){
      if(job.started)job.stop();
      waitingSheets.delete(job.n);job.resolve(null);
    }
  }
  while(activeLoads<3){
    const candidates=[...waitingSheets.values()].filter(p=>!p.started);
    const job=candidates.find(p=>p.urgent)||candidates[0];
    if(!job)return;
    if(activeLoads>=2&&(!job.urgent||![...waitingSheets.values()].some(p=>p.started&&!p.urgent)))return;
    job.started=true;activeLoads++;
    const img=job.img=new Image();img.decoding='async';
    img.fetchPriority=job.urgent?'high':'low';
    const timeout=setTimeout(()=>settle(false),20000);
    function release(){
      clearTimeout(timeout);
      img.onload=img.onerror=null;activeLoads--;
    }
    job.stop=()=>{
      release();img.removeAttribute('src');
      job.started=false;job.img=null;
    };
    function settle(ok){
      release();waitingSheets.delete(job.n);
      if(ok){
        if(job.live.some(fn=>fn())){
          cache.set(job.n,img);while(cache.size>6)cache.delete(cache.keys().next().value);
        }
        job.resolve(img);
      }else{
        img.removeAttribute('src');retrySheets.add(job.n);
        job.reject(new Error('人像读取失败 '+job.n));
      }
      pumpSheets();
    }
    img.onload=()=>settle(!!img.naturalWidth);
    img.onerror=()=>settle(false);
    const src=document.getElementById(sheets[job.n])?.textContent||'data:,';
    // Do not join a stalled preload again after tapping Retry.
    img.src=retrySheets.delete(job.n)&&src.startsWith('cards/')?src+'?retry='+Date.now():src;
  }
}
function load(n,live=()=>true,urgent=true){
  if(cache.has(n)){
    const img=cache.get(n);
    cache.delete(n);cache.set(n,img);return Promise.resolve(img);
  }
  let job=waitingSheets.get(n);
  if(!job){
    job={n,live:[],urgent,started:false};
    job.promise=new Promise((resolve,reject)=>Object.assign(job,{resolve,reject}));
    waitingSheets.set(n,job);
  }
  if(urgent&&job.img)job.img.fetchPriority='high';
  job.live.push(live);job.urgent ||= urgent;pumpSheets();
  return job.promise;
}
async function native(canvas,f,side){
  canvas.toggleAttribute('data-profile',!!side);
  const token=canvas._draw=(canvas._draw||0)+1;
  const live=()=>canvas.isConnected&&canvas._draw===token;
  delete canvas.dataset.loaded;delete canvas.dataset.failed;
  try{
    const img=await load(f.sheet,live,!grid.contains(canvas));
    if(!live()||!img)return false;
    const w=img.naturalWidth>>1,[a,b]=f.row;
    const c=canvas.getContext('2d');
    if(!c||c.isContextLost?.())throw Error('无法绘制人像');
    c.imageSmoothingQuality='high';
    c.drawImage(img,side?w+2:2,a+2,w-4,b-a-4,0,0,canvas.width,canvas.height);
    canvas.dataset.loaded=f.id;return true;
  }catch{
    if(live())canvas.dataset.failed=f.id;
    return false;
  }
}
function offlineFailure(el){
  if(!el?.isConnected)return;
  const box=el.closest('.pane');
  if(!box)return;
  const warn=document.createElement('div');
  warn.className='subtext';warn.textContent='未能加载人像，请重试。';
  const retry=document.createElement('button');
  retry.className='primary';retry.textContent='重试';
  retry.onclick=()=>{
    if(currentView==='match'||currentView==='final')showMatch();
    else openFace(active);
  };
  box.replaceChildren(box.querySelector('.head'),warn,retry);
}
function sideText(side){return icon('face-icon')+(side?'看正脸':'看侧脸')}
function liked(id){return stars.has(id)}
function card(f,duel=false){
  return '<article><button class="photo" data-'+(duel?'vote':'view')+'="'+f.id+'" aria-label="'+(duel?'选择':'查看')+f.name+'"><canvas data-face="'+f.id+'" width="440" height="440"></canvas></button>'+
  '<button class="like" data-like="'+f.id+'">'+icon('heart')+'</button>'+
  '<div class="meta"><b>'+f.name+'<i class="number">'+f.id+'</i></b><span>'+f.tag+'</span></div></article>';
}
function updateStars(){
  $('#count').textContent=stars.size;
  const savedCount=$('[data-sub=favorites]');
  if(savedCount)savedCount.textContent=stars.size?'已收藏 '+stars.size+' 位':'点爱心收藏';
  const list=selected(),signature=lineup(list);
  if(layer.hidden&&list.length>1&&runs[selection]?.signature!==signature){
    const cached=resumeRun(signature);
    if(cached)runs[selection]=cached;
  }
  const run=runs[selection];
  $('#duel').disabled=list.length<2;
  const ongoing=run?.history.length>0&&run.history.length<run.queue.length-1&&run.signature===signature;
  const left=ongoing?list.length-1-run.history.length:Math.max(0,list.length-1);
  const title=ongoing?'继续淘汰赛':selection==='L'?'收藏淘汰赛':range==='all'&&!$('#search').value?'全库淘汰赛':'分组淘汰赛';
  $('#duel').innerHTML=icon('star')+'<span>'+title+'<small>'+(left?(ongoing?'还剩 ':'共 ')+left+' 票 · 可续玩':'至少需要 2 位')+'</small></span>';
  document.querySelectorAll('[data-like]').forEach(el=>{
    const id=el.dataset.like,s=liked(id);
    el.classList.toggle('liked',s);el.setAttribute('aria-pressed',String(s));
    el.setAttribute('aria-label',(s?'取消收藏':'收藏')+faces[id].name);
    if(el.querySelector('span'))el.querySelector('span').textContent=s?'已收藏':'收藏';
  });
}
function toggle(id){
  if(liked(id))stars.delete(id);else stars.add(id);
  let ok=persist('like',id);
  if(layer.hidden&&membershipAffectsList())renderGallery();else updateStars();
  note((liked(id)?'已收藏 ':'已移出 ')+faces[id].name+(ok?'':' · 仅本次有效'));
}
// Retired portraits keep their numbers and are only listed in the archive,
// favourites or exact search. Endless puzzles use all 308, separate from the main draw.
function membershipAffectsList(){return selection==='L'}
function selected(){
  const q=$('#search').value.trim().toLowerCase(),code=q.match(/^([fm]?)(\d+)$/);
  const rank=f=>f.pick||(isNew(f)?20:f.previousPick?25:f.classicOrder?30+f.classicOrder:200);
  const list=selection==='L'?[...stars].map(byId):range==='archive'?archive.filter(f=>f.id[0]===selection):pool(selection).sort((a,b)=>rank(a)-rank(b));
  const exact=byName.get(q);
  if(exact)return list.filter(f=>f===exact&&allowedRange(f));
  return list.filter(f=>allowedRange(f)&&(!q||(code?
    (!code[1]||f.id[0].toLowerCase()===code[1])&&Number(f.id.slice(1))===Number(code[2]):
    [f.id.toLowerCase(),f.name,f.tag,styleNames[f.style]||''].some(t=>t.includes(q)))));
}
function lineup(list){return list.map(f=>f.id).sort().join(',')}
function displayThumb(c,show){
  if(!c.isConnected)return;
  if(!show){
    if(c.width>1){
      c._draw=(c._draw||0)+1;c.width=c.height=1;
      delete c.dataset.loaded;delete c.dataset.failed;
      c.closest('article').querySelector('.retryPic')?.remove();
    }
    return;
  }
  if(c.width!==1)return;
  c.width=c.height=Math.min(440,Math.max(240,Math.round(c.clientWidth*(devicePixelRatio||1))));
  native(c,faces[c.dataset.face],gallerySide).then(ok=>{
    if(ok||!c.isConnected||!c.dataset.failed)return;
    const holder=c.closest('article');
    if(holder.querySelector('.retryPic'))return;
    const b=document.createElement('button');b.className='retryPic';b.textContent='重新加载';
    b.onclick=()=>{b.remove();c.width=c.height=1;displayThumb(c,true)};
    holder.append(b);
  });
}
const visible=typeof IntersectionObserver==='undefined'?null:new IntersectionObserver(entries=>{
  for(const entry of entries)displayThumb(entry.target,entry.isIntersecting);
  pumpSheets();
},{rootMargin:'200px 0px'});
let scrollFrame=0;
function oldBrowserWindow(){
  if(visible||scrollFrame||$('#gallery').hidden)return;
  scrollFrame=requestAnimationFrame(()=>{
    scrollFrame=0;
    for(const c of grid.querySelectorAll('canvas[data-face]')){
      const r=c.getBoundingClientRect();displayThumb(c,r.bottom>-200&&r.top<innerHeight+200);
    }
    pumpSheets();
  });
}
if(!visible){
  window.addEventListener('scroll',oldBrowserWindow,{passive:true});
  window.addEventListener('resize',oldBrowserWindow);
}
function mountCards(el,side){
  const drawings=[];
  el.querySelectorAll('canvas[data-face]').forEach(canvas=>{
    if(el===grid){
      canvas.width=canvas.height=1;visible?.observe(canvas);
    }else drawings.push(native(canvas,faces[canvas.dataset.face],canvas.closest('.onDeck')?false:canvas.hasAttribute('data-alternate')?!side:side));
  });
  if(el===grid)oldBrowserWindow();
  updateStars();
  return Promise.all(drawings).then(results=>results.every(Boolean));
}
function renderGallery(){
  const list=selected();
  visible?.disconnect();
  grid.innerHTML=list.length?list.map(f=>card(f)).join(''):'<div class="empty">'+icon('heart')+'<h2>还没留下心动的脸</h2><p>轻点照片上的爱心，即可加入名单。</p><button class="primary" data-filter="F">去看候选人</button></div>';
  if(!list.length&&($('#search').value||range!=='all')){
    grid.innerHTML='<div class="empty"><h2>这里没有匹配的人物</h2><p>试试姓名、风格，或当前分组的人物编号。</p><button class="secondary" data-range="all">清除筛选</button></div>';
  }
  const base=selection==='L'?[...stars].map(byId):pool(selection);
  const captions={editors:'精选',new:'新作',...styleNames,all:'全库',archive:'往期'};
  document.querySelectorAll('#ranges button').forEach(b=>{
    b.textContent=captions[b.dataset.range];
    b.disabled=selection==='L'&&b.dataset.range!=='all'&&!base.some(f=>b.dataset.range==='archive'?f.replacement:b.dataset.range==='editors'?f.pick:b.dataset.range==='new'?isNew(f):f.style===b.dataset.range);
    b.setAttribute('aria-pressed',String(range===b.dataset.range));
  });
  document.querySelectorAll('#bar nav button').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.filter===selection)));
  $('#total').textContent=list.length+' 位';
  $('#turn').innerHTML=sideText(gallerySide);
  $('#turn').disabled=!list.length;
  mountCards(grid,gallerySide);
  if(!list.length)pumpSheets();
}
function enter(){
  if(layer.hidden)focusReturn=document.activeElement;
  $('#gallery').inert=true;$('#studio').inert=true;
  layer.hidden=false;document.body.style.overflow='hidden';layer.scrollTop=0;
}
function close(){
  followChallenge=null;
  viewBack=null;
  if(currentView==='edit'){pauseSculpting();editZoom?.dispose();editZoom=null}
  currentView=null;comparing=false;model=null;active=null;pending++;
  layer.hidden=true;layer.innerHTML='';document.body.style.overflow='';$('#gallery').inert=false;$('#studio').inert=false;refreshMeta();
  if(!$('#gallery').hidden&&membershipAffectsList())renderGallery();else updateStars();
  if(focusReturn?.isConnected)focusReturn.focus({preventScroll:true});
  queueMicrotask(resumeHome);
}
function head(title,back='返回'){
  return '<div class="head"><button class="back" data-action="back">'+icon('arrow')+back+'</button><b>'+title+'</b><button class="turn" data-action="side">'+sideText(overlaySide)+'</button></div>';
}
const action=(k,t,cls='secondary')=>'<button class="'+cls+'" data-action="'+k+'">'+t+'</button>';
const fav=f=>'<button class="secondary" data-like="'+f.id+'">'+icon('heart')+'<span>收藏</span></button>';
const caption=f=>'<div><h2>'+f.name+'</h2><p class="tagline">'+f.id+'　/　'+f.tag+'</p></div>';
let deck=[],previewEdit=false;
function openFace(f,initial=false){
  if(initial){viewBack=null;deck=selected();overlaySide=gallerySide;previewEdit=false}
  if(f!==active||!hasEdit(f))previewEdit=false;
  pending++;model=null;comparing=false;active=f;currentView='portrait';enter();
  layer.innerHTML='<div class="pane">'+head(previewEdit?'试捏效果':'原生双照')+'<div class="stage"><div class="imagebox"><button class="photo" data-action="side" aria-label="切换角度"><canvas id="portrait" width="624" height="624"></canvas></button>'+
    (hasEdit(f)?action('preview',previewEdit?'看原生脸':'看试捏','hold'):'')+'</div>'+
    '<div class="strip">'+action('prev',icon('arrow'),'prev')+caption(f)+action('next',icon('arrow'),'next')+'</div>'+
    '<div class="actions">'+fav(f)+action('edit',icon('sliders')+(hasEdit(f)?'继续捏脸':'一键捏同款'),'primary')+'</div>'+
    '<div class="actions portraitGames">'+action('spot','用这张找茬')+action('copy','复刻这张脸')+'</div></div></div>';
  layer.querySelector('[data-action=prev]').setAttribute('aria-label','上一位');
  layer.querySelector('[data-action=next]').setAttribute('aria-label','下一位');
  const c=layer.querySelector('#portrait');
  if(!previewEdit)native(c,f,overlaySide).then(ok=>{if(!ok)offlineFailure(c)});
  else load(f.sheet,()=>c.isConnected).then(img=>{
    if(!c.isConnected)return;
    CastingRenderer.open(img,f.id[0]==='F',f.row,true,f).draw(c.getContext('2d'),{x:0,y:0,w:624,h:624},overlaySide,saved[f.id]);
    c.dataset.loaded=f.id;
  },()=>offlineFailure(c));
  updateStars();
}
function step(d){
  if(!deck.length||currentView!=='portrait')return;
  openFace(deck[(deck.indexOf(active)+d+deck.length)%deck.length])
}
function hasEdit(f){return Object.keys(saved[f.id]||{}).length>0}
function exportList(){exportBackup()}
const columns=[
    '轮廓 width脸宽 jaw下颌宽 chinY下巴长短',
    '骨相 length脸长 mid中庭长度 axis面中起伏',
    '眼睛 eyeH眼睛大小 gap眼距 tilt眼尾上扬',
    '鼻子 noseW鼻翼宽 noseY鼻位高低 up鼻尖上翘',
    '嘴唇 lipW嘴唇宽 smile嘴角上扬 pout唇部前突',
    '侧脸 bridge鼻梁高度 tip鼻尖前后 chinZ下巴前后',
    '额头 temple太阳穴 forehead额头高度 foreDepth额头饱满',
    '颧骨 cheek颧骨宽 cheekY颧骨高度 cheekZ颧骨前突',
    '下颌 angle颌角下移 chinW下巴宽 lowerJaw下颌前移',
    '眼眶 orbital眼窝深度 ridge眉骨突出 eyeY眼位高低',
    '面颊 hollow脸颊饱满 apple苹果肌 base鼻基底',
    '眼型 eyeW眼睛宽度 inner内眼角 lid眼睑开合',
    '眉形 browY眉毛高度 arc眉峰弧度 thick眉毛粗细',
    '眉尾 browW眉毛长度 tail眉尾上扬 browGap眉间距',
    '鼻型 root山根宽度 ball鼻头大小 noseX鼻尖左右',
    '唇形 upper上唇厚度 lower下唇厚度 lipY唇位高低',
    '唇峰 bow唇峰弧度 lipX嘴唇左右 philtrum人中长度',
    '下巴 chinX下巴左右 chinRound尖圆度 ear耳朵大小',
    '头发 hairLength发束长短 hairVolume两侧蓬松 hairTop发顶高度',
    '发际 hairPart偏分方向 hairLine发际线 hairBack后脑饱满'
  ].map(t=>{
  const [title,...arr]=t.split(' ');
  return {title,params:arr.map(p=>p.match(/^([a-zA-Z]+)(.*)$/).slice(1))};
});
const profileKeys='pout bridge tip chinZ foreDepth cheekZ lowerJaw orbital ridge axis base hairBack'.split(' ');
const sharedKeys='length mid chinY noseY up smile forehead cheekY angle hollow apple browY eyeY upper lower lipY philtrum ear hairLength hairTop hairLine'.split(' ');
function showSide(v){
  overlaySide=v;
  const btn=layer.querySelector('.head .turn');
  if(btn)btn.innerHTML=sideText(v);
}
function shuffle(a){
  for(let i=a.length-1;i>0;--i){const b=Math.floor(Math.random()*(i+1));[a[i],a[b]]=[a[b],a[i]]}
  return a;
}
let sex='F',votetime=0;
function startMatch(fresh=false){
  viewBack=null;
  sex=selection;
  const list=selected(), signature=lineup(list);
  if(list.length<2){note('先收藏至少两位人物');return}
  if(fresh||runs[sex]?.signature!==signature){
    const queue=shuffle(list);
    runs[sex]=(!fresh&&resumeRun(signature))||{queue,history:[],signature};
    recordRun(runs[sex]);
  }
  overlaySide=false;showMatch();
}
function showMatch(){
  const g=runs[sex],n=g.history.length,total=g.queue.length-1;
  const first=g.history[n-1]||g.queue[0],second=g.queue[n+1];
  const title=({F:'女生',M:'男生',L:'收藏'}[sex])+' · 淘汰赛';
  enter();pending++;model=null;
  if(n===total){
    currentView='final';active=first;
    layer.innerHTML='<div class="pane pair">'+head('本场心选')+'<div class="stage"><div class="eyebrow">N° 01　/　'+g.queue.length+'</div><h2>'+first.name+'</h2>'+
      '<p class="subtext">'+first.tag+'　·　你选了 '+g.history.filter(f=>f===first).length+' 次</p><button class="photo" data-action="side" aria-label="切换角度"><canvas width="624" height="624" id="winner"></canvas></button>'+
      '<div class="actions">'+fav(first)+action('edit','捏同款','primary')+'</div><div class="actions">'+action('undo','撤回最后一票')+action('again','再来一轮')+'</div></div></div>';
    const winner=$('#winner');native(winner,first,overlaySide).then(ok=>{if(!ok)offlineFailure(winner)});updateStars();return;
  }
  active=null;currentView='match';votetime=performance.now();
  layer.innerHTML='<div class="pane pair">'+head(title)+'<div class="eyebrow">第 '+(n+1)+' / '+total+' 票</div><h2>哪一张更让你心动？</h2><div class="progress"><i style="width:'+(n/total*100)+'%"></i></div>'+
    '<div class="arena">'+card(first,true)+card(second,true)+'</div><p class="subtext">点照片决定谁留下 · 本场独立计票，可在本标签页续玩</p>'+
    '<div class="pair-actions">'+action('undo',icon('undo')+'撤回')+action('leave','返回图鉴')+'</div></div>';
  const area=$('.arena');const paint=mountCards(area,overlaySide);
  layer.querySelector('[data-action=undo]').disabled=!n;
  const buttons=area.querySelectorAll('[data-vote]');
  buttons.forEach(btn=>btn.disabled=true);
  paint.then(ok=>{
    if(!area.isConnected)return;
    if(!ok)return offlineFailure(area);
    setTimeout(()=>{if(area.isConnected)buttons.forEach(btn=>btn.disabled=false)},Math.max(0,150-performance.now()+votetime));
  });
}
function side(){
  if(currentView==='edit'&&(gesture||comparing||sliderTouch))return;
  showSide(!overlaySide);
  if(currentView==='portrait')openFace(active);
  else if(currentView==='work')viewWork(workShown);
  else if(currentView==='match'||currentView==='final')showMatch();
  else if(currentView==='edit'){
    if(editZoom?.active)editZoom.side();
    else{panelIndex=overlaySide?5:0;sliderPanels()}
    schedule();
  }
}
function goBack(){
  if(currentView==='edit'&&editZoom?.active){if(!editZoom.dismiss())editZoom.exit();return}
  if(currentView==='edit')saveEdit(false);else if(viewBack)popView();else close();
}
function pick(id){
  const g=runs[sex],a=faces[id],n=g.history.length;
  if(currentView!=='match')return;
  if(a!==(g.history[n-1]||g.queue[0])&&a!==g.queue[n+1])return;
  g.history.push(a);recordRun(g);overlaySide=false;showMatch();
}
const commands={spot:()=>launch('spot',active),copy:()=>launch('copy',active),back:goBack,prev:()=>step(-1),next:()=>step(1),side,reset:resetAll,edit,done:()=>saveEdit(true),
  preview:()=>{previewEdit=!previewEdit;openFace(active)},
  undo:()=>{runs[sex].history.pop();recordRun(runs[sex]);showMatch()},again:()=>startMatch(true),leave:close};
document.addEventListener('click',e=>{
  if($('#challenge').contains(e.target))return;
  const b=e.target.closest('button');if(!b||b.disabled||!b.isConnected)return;
  const d=b.dataset;
  if(d.like)toggle(d.like);
  else if(d.view){
    if(choosingFace){goHome();openEditor(faces[d.view],undefined,chooseFullscreen)}
    else openFace(faces[d.view],true);
  }
  else if(d.filter){
    if(selection==='L'||d.filter==='L')range='all';
    $('#search').value='';saveTab();
    selection=d.filter;renderGallery();persist('filter');window.scrollTo(0,0)
  }
  else if(d.range){
    range=d.range;saveTab();$('#search').value='';renderGallery();window.scrollTo(0,0)
  }
  else if(d.action)commands[d.action]?.();
  else if(d.vote)pick(d.vote);
  else if(d.panel!=null){panelIndex=Number(d.panel);sliderPanels()}
});
layer.addEventListener('input',changeParam);
document.addEventListener('keydown',e=>{
  if(layer.hidden||!$('#challenge').hidden)return;
  if(e.key==='Escape')goBack();
  if(currentView==='portrait'&&['ArrowLeft','ArrowRight'].includes(e.key))step(e.key==='ArrowLeft'?-1:1);
});
$('#turn').onclick=()=>{gallerySide=!gallerySide;renderGallery()};
$('#search').oninput=()=>{
  const query=$('#search').value.trim();
  const code=query.toUpperCase().match(/^([FM])(\d{1,3})$/);
  const target=code?.[1]||byName.get(query)?.id[0];
  if(selection!=='L'&&(target||/^\d{1,3}$/.test(query))){
    if(target&&selection!==target){selection=target;persist('filter')}
    const number=code?.[2]||query;
    const found=byName.get(query)||faces[selection+String(Number(number)).padStart(2,'0')];
    range=found?.replacement?'archive':'all';saveTab();
  }
  renderGallery();window.scrollTo(0,0)
};
$('#up').onclick=()=>window.scrollTo(0,0);
window.addEventListener('scroll',()=>{$('#up').hidden=window.scrollY<innerHeight*.85},{passive:true});
$('#out').onclick=exportList;
$('#duel').onclick=()=>startMatch();
