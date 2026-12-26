function safeParams(p){
  if(!p||typeof p!=='object')return {};
  return Object.fromEntries(Object.entries(p).filter(([k,v])=>validKeys.has(k)&&Number.isFinite(v)&&v!==0&&Math.abs(v)<=100));
}
function validWork(w){
  return w&&typeof w.id==='string'&&Object.hasOwn(faces,w.id)&&isCount(w.when)&&w.when<9e13&&w.p&&typeof w.p==='object'&&!Array.isArray(w.p);
}
function workKey(w){return w.id+'-'+w.when}
function mergeWorks(...groups){
  const all=new Map();
  for(const list of groups)if(Array.isArray(list))for(const w of list)if(validWork(w)&&!all.has(workKey(w))){
    all.set(workKey(w),{id:w.id,when:w.when,p:safeParams(w.p)});
  }
  return Array.from(all.values()).sort((a,b)=>b.when-a.when);
}
const backupLimit=5*1024*1024;
const backupSize=json=>new Blob([json]).size;
function backupJSON(list,likes=stars,edits=saved,progress=insights.milestones()){
  const entries=records.filter(f=>likes.has(f.id)||Object.keys(edits[f.id]||{}).length)
    .map(f=>({编号:f.id,人物:f.name,风格:f.tag,收藏:likes.has(f.id),参数:edits[f.id]||{}}));
  return JSON.stringify({版本:'正脸挺好的 · V3.28',收藏名单:[...likes],选择和试捏记录:entries,作品:list,挑战纪录:progress||undefined});
}
function readAlbum(){
  const list=readValue('album',[]);
  if(!Array.isArray(list)||!list.every(validWork))warnSave();
  return list;
}
let works=mergeWorks(readAlbum());
const backupReserve=records.length*(256+validKeys.size*40);
const fitsAlbum=list=>backupSize(JSON.stringify(list))+backupReserve<=backupLimit;
function syncAlbum(){
  const stored=readAlbum();
  works=mergeWorks(works,stored);
  $('#workCount').textContent=works.length||'';
  return stored;
}
window.addEventListener('storage',e=>{
  if(e.key!==dataPrefix+'album'||!canSave)return;
  syncAlbum();
});
function storeWork(f,p){
  const item={id:f.id,when:Date.now(),p:safeParams(p)};
  const keys=Object.keys(item.p);
  if(!keys.length)return null;
  const stored=syncAlbum(),list=works.slice();
  if(!canSave){note('本机存储不可用，作品未保存');return null}
  const matches=w=>w.id===f.id&&Object.keys(w.p).length===keys.length&&keys.every(k=>w.p[k]===item.p[k]);
  const same=list.find(matches);
  if(same&&stored.some(matches))return same;
  if(!same){
    while(list.some(w=>w.id===f.id&&w.when===item.when))item.when++;
    list.unshift(item);
  }
  // Leave room for all cast members' favourites and 60 slider values.
  if(!fitsAlbum(list)){
    note('作品集容量已满，未新增作品。请先导出备份');return null;
  }
  // Publish only after the write succeeds. A temporary quota failure must
  // not leave a phantom duplicate, clear the trial, or disable the retry.
  try{writeConfirmed(dataPrefix+'album',list)}
  catch{note('作品未保存，请检查存储空间后重试');return null}
  works=list;
  refreshMeta();return same||item;
}
function exportBackup(){
  syncAlbum();
  if(!stars.size&&!records.some(hasEdit)&&!works.length&&!insights.milestones())return note('完成一次挑战或保存作品后就能备份');
  try{
    const data=new Blob([backupJSON(works)],{type:'application/json;charset=utf-8'});
    if(data.size>backupLimit)return note('备份超过 5 MiB，未导出。现有记录已保留');
    const a=document.createElement('a');
    a.href=URL.createObjectURL(data);
    a.download='正脸挺好的-V3.28-作品与挑战纪录.json';
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  }catch{note('备份下载失败，请重试')}
}
function popView(){const fn=viewBack;viewBack=null;fn()}
const dateOf=w=>new Date(w.when).toLocaleDateString('zh-CN',{month:'numeric',day:'numeric'});
function openAlbum(){
  syncAlbum();
  enter();viewBack=null;currentView='album';active=null;pending++;
  let page=0;
  const size=backupSize(backupJSON(works));
  layer.innerHTML='<div class="pane booklet"><div class="head">'+action('back',icon('arrow')+'返回','back')+'<b>作品集</b><span>'+works.length+' 件</span></div>'+
    '<div id="collection"></div><div class="actions">'+action('importList','导入备份')+action('exportList',icon('down')+'导出备份')+'</div>'+
    (!canSave?'<p class="subtext" role="alert">仅当前页面有效，请及时导出。</p>':size>backupLimit*.8?'<p class="subtext" role="alert">备份接近 5 MiB，请及时导出。</p>':'')+
    '<details class="studioNote"><summary>备份范围</summary>含收藏、试捏、作品、每日首轮、最高分和徽章。<br>不含真人照片、当前连对及逐局明细。<br>支持旧版名单。导入保留本机答题进度，纪录取较高值。</details></div>';
  function paintPage(){
    const target=$('#collection'),start=page*8,list=works.slice(start,start+8);
    target.innerHTML=list.length?'<div class="collectionGrid">'+list.map((w,i)=>'<button data-item="'+i+'"><canvas width="300" height="300"></canvas><b>'+faces[w.id].name+'</b><span>'+dateOf(w)+' · '+Object.keys(w.p).length+' 项</span></button>').join('')+'</div>'+
      (works.length>8?'<div class="roundFoot"><button id="aprev">上一页</button><span>'+(page+1)+' / '+Math.ceil(works.length/8)+'</span><button id="anext">下一页</button></div>':''):
      '<div class="blank">'+icon('album')+'<h2>还没有作品</h2><p>捏好内置人物后，点「保存作品」。<br>真人照片仅导出到设备。</p>'+homeBtn('free','开始捏脸','primary')+'</div>';
    target.querySelectorAll('[data-item]').forEach(b=>{
      const w=list[+b.dataset.item],f=faces[w.id],c=b.querySelector('canvas');
      const live=()=>c.isConnected,caption=b.querySelector('span'),details=caption.textContent;
      async function paintItem(){
        b.disabled=true;caption.textContent='读取中…';
        try{
          const img=await load(f.sheet,live,false);
          if(!live())return;
          drawPortrait(c,CastingRenderer.open(img,f.id[0]==='F',f.row,true,f),false,w.p);
          c.dataset.loaded=f.id;c.hidden=false;caption.textContent=details;
          b.onclick=()=>{viewBack=openAlbum;overlaySide=false;viewWork(w)};
        }catch{
          if(!live())return;
          c.hidden=true;caption.textContent='未能显示 · 点此重试';
          b.onclick=()=>{cache.delete(f.sheet);paintItem()};
        }
        b.disabled=false;
      }
      paintItem();
    });
    if(works.length>8){
      $('#aprev').disabled=!page;$('#anext').disabled=start+8>=works.length;
      $('#aprev').onclick=()=>{page--;paintPage()};
      $('#anext').onclick=()=>{page++;paintPage()};
    }
  }
  paintPage();
}
function wireComparison(box,position){
  const input=box.querySelector('[data-work-split]'),controls=$('.workModes');
  function show(mode){
    const paired=mode==='pair';
    box.classList.toggle('paired',paired);
    if(!paired)input.value=mode;
    const n=input.valueAsNumber;
    box.classList.toggle('single',!paired&&(n===0||n===100));
    box.style.setProperty('--split',n+'%');
    box.querySelector('.beforeLabel').hidden=!paired&&n<30;
    box.querySelector('.afterLabel').hidden=!paired&&n>70;
    input.hidden=paired;
    input.setAttribute('aria-valuetext','原生占 '+n+'%，作品占 '+(100-n)+'%');
    const selected=paired?'pair':n&&n<100?'50':String(n);
    controls.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(selected===b.dataset.mode)));
  }
  controls.querySelectorAll('button').forEach(b=>b.onclick=()=>show(b.dataset.mode));
  input.oninput=()=>show(input.value);
  // Keep the native range for keyboard and assistive input. A vertical
  // swipe over the photo belongs to the page, so defer taps until release.
  let drag=null;
  function move(e){
    const rect=box.getBoundingClientRect();
    show(Math.round(100*(e.clientX-rect.left)/rect.width));
  }
  box.onpointerdown=e=>{
    if(input.hidden||input.disabled||!e.isPrimary||e.button!==0)return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,sliding:false};
    box.setPointerCapture(e.pointerId);
  };
  box.onpointermove=box.onpointerup=e=>{
    if(drag?.id!==e.pointerId)return;
    const dx=Math.abs(e.clientX-drag.x),dy=Math.abs(e.clientY-drag.y);
    if(!drag.sliding&&Math.max(dx,dy)>=6){
      if(dy>dx){drag=null;return}
      drag.sliding=true;
    }
    if(drag.sliding||e.type==='pointerup')move(e);
    if(e.type==='pointerup')drag=null;
  };
  box.onpointercancel=box.onlostpointercapture=e=>{if(e.pointerId===drag?.id)drag=null};
  box.oncontextmenu=e=>e.preventDefault();
  show(position);
}
function viewWork(w){
  const old=workShown===w&&currentView==='work'?$('.workCompare'):null;
  const position=old?.classList.contains('paired')?'pair':old?.querySelector('[data-work-split]')?.value??50;
  workShown=w;currentView='work';const f=active=faces[w.id];model=null;pending++;enter();
  layer.innerHTML='<div class="pane booklet workDetail">'+head('作品 · '+f.name)+'<div class="stage workStage"><div class="workCompare">'+
    '<div><canvas width="624" height="624"></canvas><span class="beforeLabel">原生</span></div>'+
    '<div class="after"><canvas width="624" height="624"></canvas><span class="afterLabel">作品</span></div>'+
    '<i aria-hidden="true">'+icon('arrow')+icon('arrow')+'</i>'+
    '<input data-work-split type="range" min="0" max="100" value="50" aria-label="滑动查看原生与作品"></div>'+
    '<div class="workTools"><div class="workModes" role="group" aria-label="对比方式"><button data-mode="100">原生</button><button data-mode="50">滑动对比</button><button data-mode="0">作品</button><button data-mode="pair">并排</button></div>'+
    '<p class="subtext">'+f.tag+'　·　调整 '+Object.keys(w.p).length+' 项</p><div class="actions">'+action('resumeWork','继续捏脸')+action('poster',icon('down')+'对比海报','primary')+'</div><div class="actions">'+fav(f)+homeBtn('works','全部作品','secondary')+'</div></div></div></div>';
  if(followChallenge?.f===f){
    $('.workTools').insertAdjacentHTML('beforeend',homeBtn('continueGame',(followChallenge.kind==='climb'?'继续闯关':(followChallenge.kind==='copy'?'继续复刻':followChallenge.kind==='spot'?'继续找茬':'继续双图')+' · 下一题')+icon('arrow'),'secondary nextGame'));
  }
  const box=$('.workCompare'),canvases=box.querySelectorAll('canvas'),side=overlaySide,live=()=>box.isConnected;
  box.toggleAttribute('data-profile',side);
  wireComparison(box,position);
  const controls=layer.querySelectorAll('.turn,[data-action=resumeWork],[data-action=poster],[data-like],.workModes button,[data-work-split]');
  controls.forEach(b=>b.disabled=true);
  load(f.sheet,live).then(img=>{
    if(!live())return;
    const renderer=CastingRenderer.open(img,f.id[0]==='F',f.row,true,f);
    canvases.forEach((c,i)=>drawPortrait(c,renderer,side,i?w.p:{}));
    canvases.forEach(c=>c.dataset.loaded=f.id);
    controls.forEach(b=>b.disabled=false);
  }).catch(()=>{
    if(!live())return;
    box.className='blank';
    $('.workModes').hidden=true;
    box.innerHTML='<p>未能显示作品，原记录已保留。</p><button class="primary">重试</button>';
    box.querySelector('button').onclick=()=>{cache.delete(f.sheet);viewWork(w)};
  });
  updateStars();
}
function poster(){
  const pics=layer.querySelectorAll('.workCompare canvas');
  if(!pics[1]?.dataset.loaded)return note('图片准备中');
  const c=document.createElement('canvas');c.width=1392;c.height=962;
  const ctx=c.getContext('2d');
  ctx.fillStyle='#fbfaf8';ctx.fillRect(0,0,1392,962);
  ctx.fillStyle='#242227';ctx.font='600 48px system-ui, sans-serif';ctx.fillText('正脸挺好的',60,92);
  ctx.textAlign='right';ctx.font='30px system-ui, sans-serif';ctx.fillStyle='#6d686c';ctx.fillText(active.name+'　·　'+active.tag,1332,90);
  ctx.textAlign='center';
  pics.forEach((im,i)=>{
    const x=60+648*i;
    ctx.save();
    if(ctx.roundRect){ctx.beginPath();ctx.roundRect(x,150,624,624,40);ctx.clip()}
    ctx.drawImage(im,x,150);
    ctx.restore();
    ctx.fillStyle=i?'#8a314c':'#242227';
    ctx.fillText(i?'我的作品':'原生',x+312,839);
  });
  ctx.fillStyle='#6d686c';ctx.font='24px system-ui, sans-serif';ctx.fillText(active.id+'　·　'+(overlaySide?'侧脸':'正脸'),696,917);
  const a=document.createElement('a');a.download=active.name+'-'+(overlaySide?'侧脸':'正脸')+'-对比海报.png';
  a.href=c.toDataURL('image/png');document.body.append(a);a.click();a.remove();
}
function mergeBackup(data){
  const entries=data.选择和试捏记录;
  if(!Array.isArray(entries)||typeof data.版本!=='string'||!data.版本.startsWith('正脸挺好的'))throw Error();
  let prior={liked:[],edits:{}};
  try{prior=readState()}catch{warnSave()}
  const likes=new Set([...prior.liked,...stars]),edits={...prior.edits,...saved};
  const changed=new Set(),kept=new Set();
  let valid=false;
  for(const entry of entries){
    const id=entry?.编号;
    if(typeof id!=='string'||!Object.hasOwn(faces,id))continue;
    valid=true;
    if((entry.收藏===true||entry.留用===true)&&!likes.has(id)){
      likes.add(id);changed.add(id);
    }
    const p=safeParams(entry.参数);
    if(!Object.keys(p).length)continue;
    const existing=edits[id]||{};
    if(!Object.keys(existing).length){
      edits[id]=p;changed.add(id);
    }else if(Object.keys(existing).length!==Object.keys(p).length||
             Object.keys(p).some(k=>existing[k]!==p[k]))kept.add(id);
  }
  const incoming=mergeWorks(data.作品);
  const progress=insights.planMerge(data.挑战纪录);
  if(!valid&&!incoming.length&&!progress)throw Error();
  const local=readAlbum(),priorWorks=mergeWorks(works,local);
  const list=mergeWorks(priorWorks,incoming),added=list.length-priorWorks.length;
  const updates=[];
  if(changed.size)updates.push('更新 '+changed.size+' 位人物');
  if(added)updates.push('新增 '+added+' 件作品');
  if(progress?.changed)updates.push('已合并挑战纪录');
  const retained=kept.size?'保留 '+kept.size+' 份本机试捏':'';
  if(!updates.length)return note((retained||'已是最新')+(canSave?'':' · 仅本次有效'));
  if(!fitsAlbum(list)||backupSize(backupJSON(list,likes,edits,progress?.snap))>backupLimit)
    return note('合并后没有足够的空间保留试捏，未导入。现有记录不变');
  if(canSave)try{
    const before=localStorage.getItem(storeKey);
    const next={liked:[...likes],edits,filter:selection};
    writeConfirmed(storeKey,next);
    // Don't show a partial import as saved. Only roll back our own revision.
    if(list.length!==local.length)try{writeConfirmed(dataPrefix+'album',list)}
    catch{
      if(localStorage.getItem(storeKey)===JSON.stringify(next)){
        if(before===null)localStorage.removeItem(storeKey);
        else localStorage.setItem(storeKey,before);
      }
      return note('作品未导入，请检查存储空间后重试');
    }
  }catch{return note('备份写入未完成，请保留备份并重试')}
  stars=likes;saved=edits;works=list;
  if(progress?.changed&&canSave){
    progress.apply();
    if(arenaMode==='spot'&&spotFormat==='climb')showHomeSpot();
  }
  if(currentView==='album')openAlbum();
  refreshMeta();updateStars();
  if(!$('#gallery').hidden)renderGallery();
  if(progress?.changed&&!canSave)return note('存储空间不足，挑战纪录可能未全部导入。请保留备份。');
  if(retained)updates.push(retained);
  note(updates.join('，')+(canSave?'':' · 仅本次有效'));
}
function importList(){
  const i=document.createElement('input'),stamp=pending;
  i.type='file';i.accept='.json,application/json';
  i.onchange=async()=>{
    const file=i.files?.[0];if(!file)return;
    // V3.0 used indented JSON. Bound its raw input, then check compact UTF-8 bytes.
    if(file.size>backupLimit*3)return note('文件过大，请选择游戏导出的 JSON');
    let raw;
    try{raw=await file.text()}catch{return note('文件读取失败，请重新选择')}
    if(stamp!==pending)return;
    try{
      const data=JSON.parse(raw);
      if(file.size>backupLimit&&(data.版本!=='正脸挺好的 · V3.0'||backupSize(JSON.stringify(data))>backupLimit))
        return note('备份超过 5 MiB，未导入');
      mergeBackup(data);
    }catch{note('请选用游戏导出的 JSON 备份')}
  };
  i.click();
}
Object.assign(commands,{poster,resumeWork:()=>edit(workShown.p),importList,exportList});
