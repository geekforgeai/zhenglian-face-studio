const challenge=$('#challenge');
let followChallenge=null;
function continueChallenge(){
  if(!followChallenge||currentView!=='work'||active!==followChallenge.f)return;
  const {kind,f,resume,home}=followChallenge;
  close();
  if(home)return nextHomeSpot(f,resume,kind);
  launch(kind,randomFace(kind,f.id[0],f),resume);
}
let cleanupGame=null,gameToken=0,gameFocus=null,choosingFace=false;
let chooseFullscreen=false;
function goGallery(k,choose=false,full=false){
  chooseFullscreen=choose&&full;
  if(!layer.hidden)close();
  if(k&&(selection!==k||choose||k==='L')){
    selection=k;range='all';saveTab();persist('filter');$('#search').value='';
  }
  choosingFace=choose;
  $('#gallery h1').textContent=choose?'点照片开始捏脸':'神颜图鉴';
  $('#duel').hidden=$('#out').hidden=choose;
  $('#gallery footer').textContent=choose?'点照片立即换人，已有试捏会保留。':'点照片看大图或捏同款，点爱心收藏。分组依据创作风格。';
  $('#studio').hidden=true;$('#gallery').hidden=false;renderGallery();window.scrollTo(0,0);
}
function goHome(){
  choosingFace=false;
  if(!layer.hidden)close();
  visible?.disconnect();grid.replaceChildren();
  $('#gallery').hidden=true;$('#studio').hidden=false;$('#up').hidden=true;
  window.scrollTo(0,0);refreshMeta();updateStars();
  queueMicrotask(resumeHome);
}
// Returning from the chooser can synchronously open another editor. Deal
// the first puzzle only once the player can actually see the home screen.
function resumeHome(){
  pumpSheets();
  if(!deferHome||!layer.hidden||!challenge.hidden||$('#studio').hidden)return;
  deferHome=false;
  showRound();
}
function openEditor(f,seed,full=false){
  if(!layer.hidden)close();
  overlaySide=false;active=f;viewBack=null;currentView=null;
  edit(seed,full);
}
const remaining={};
const puzzlePool=(kind,k)=>kind==='climb'?records.filter(f=>f.id[0]===k):pool(k);
function randomFace(kind,k,exclude){
  const key=kind+k,arr=remaining[key]??=[];
  if(!arr.length){
    arr.push(...shuffle(puzzlePool(kind,k)));
    if(kind!=='copy'&&!exclude){
      // Pick among the spotlight portraits for the first board only.
      const id=editorial[k][Math.floor(Math.random()*editorial[k].length)];
      arr.push(...arr.splice(arr.findIndex(p=>p.id===id),1));
    }
    if(kind==='copy'&&!exclude&&!readValue('copy.intro.'+k,false)){
      const first=faces[k==='F'?'F78':'M153'];
      arr.splice(arr.indexOf(first),1);arr.push(first);writeValue('copy.intro.'+k,true);
    }
  }
  if(arr.at(-1)===exclude)arr.unshift(arr.pop());
  return arr.pop();
}
function endGame(){
  ++gameToken;
  if(cleanupGame)cleanupGame();cleanupGame=null;
  challenge.replaceChildren();challenge.hidden=true;layer.inert=false;
  $('#gallery').inert=$('#studio').inert=!layer.hidden;
  document.body.style.overflow=layer.hidden?'':'hidden';refreshMeta();updateStars();
  if(gameFocus?.isConnected)gameFocus.focus({preventScroll:true});
  queueMicrotask(resumeHome);
}
// Home puzzles and full-screen challenges share the renderer, scoring and
// per-tier face allocation. Only full-screen games take over the navigation.
function makeRound(kind,f,resume,live,home=false){
  // A result in another tier must never reveal the face of a live puzzle.
  const opponents=new Map();
  async function forTier(index,fresh=false){
    if(fresh||!opponents.has(index)){
      const available=pool(f.id[0]).filter(p=>p!==f&&![...opponents.values()].includes(p)&&(!home||!heldFace(p.id)));
      opponents.set(index,available[Math.floor(Math.random()*available.length)]);
    }
    return bindFace(opponents.get(index));
  }
  async function bindFace(f){
    if(home)reservePortrait(f.id,kind);
    const img=await load(f.sheet,live);
    if(!live())return;
    return {
    forTier,home,kind,paired:home&&kind!=='spot',
    release(){if(home&&live())homeGames.get(kind+f.id[0]).portraits.delete(f.id)},
    resume,face:f,image:img,renderer:CastingRenderer.open(img,f.id[0]==='F',f.row,false),
    exit(){if(live()&&!home)endGame()},
    next(options){
      if(!live())return;
      if(home)return nextHomeSpot(f,options,kind);
      launch(kind,randomFace(kind,f.id[0],f),options);
    },
    edit(values,from){
      if(!live())return;
      if(!home)endGame();
      // Spot results have no preset values. Start a separate, empty trial
      // instead of loading and editing the player's saved free draft.
      const p=safeParams(values);
      if(currentView==='portrait'&&active===f){overlaySide=false;edit(p)}
      else openEditor(f,p);
      followChallenge={kind,f,resume:from,home};
    },
    finish(result){
      const {score}=result;
      if(live()&&Number.isFinite(score)){
        insights.record(kind,result,f.id);
        if(kind==='climb')return;
        bests[kind]=Math.max(bests[kind],bestScore(kind),Math.round(Math.min(100,score)));writeValue('best.'+kind,bests[kind]);
      }
      return bests[kind];
    },
    like(){if(live())toggle(f.id);return liked(f.id)},liked:()=>liked(f.id),toast:note
    };
  }
  return bindFace(f);
}

// Keep a separate board for each format and group. Detaching it preserves the
// corrections and rescue budget without exposing hidden controls to input.
const homeGames=new Map();
const requestedSpot=new URLSearchParams(location.search).get('spot');
const pairFormats=['climb','dozen','pair'];
const requestedFormat=new Map([['pair','dozen'],['one','pair'],['climb','climb']]).get(requestedSpot);
let spotFormat=requestedSpot==='single'?'spot':requestedFormat||'climb',lastPair=requestedFormat||'climb',introTier;
const heldFace=id=>['spot',...pairFormats].some(kind=>homeGames.get(kind+id[0])?.portraits.has(id));
function switchFormat(kind){
  if(arenaMode!=='spot'){
    spotFormat=kind;
    if(kind!=='spot')lastPair=kind;
    changeArena('spot');
    return;
  }
  if(spotFormat===kind)return;
  if(kind!=='spot')lastPair=kind;
  spotFormat=kind;
  clearTimeout(flash);$('#notice').classList.remove('show');
  showHomeSpot();
}
function newHomeFace(kind,k,exclude){
  const held=StageRun.board()[k]?.id;
  if(kind==='climb'&&held&&held!==exclude?.id)return faces[held];
  let f=randomFace(kind,k,exclude);
  // Never reveal another live board. Exclude the last 18 portraits of
  // this group, including across refreshes and failed attempts.
  const saved=kind==='climb'?readValue('run.faces.'+k,[]):[];
  const recent=Array.isArray(saved)?saved.slice(-18):[];
  const blocked=p=>p===exclude||heldFace(p.id)||p.id===held||recent.includes(p.id);
  for(let n=0;n<24&&blocked(f);n++)f=randomFace(kind,k,exclude);
  if(blocked(f))f=shuffle(puzzlePool(kind,k).filter(p=>!blocked(p)))[0];
  if(kind==='climb')writeValue('run.faces.'+k,[...recent,f.id].slice(-18));
  return f;
}
function showPairFromReport(tier,kind='dozen'){
  spotFormat=lastPair=kind;
  introTier=tier;
  if(arenaMode!=='spot')changeArena('spot');
  else showHomeSpot();
  window.scrollTo(0,0);
}
function showHomeSpot(){
  const lock=spotFormat==='climb'&&StageRun.board().locked;
  const k=lock&&lock.id[0];
  if(k&&group!==k){changeGroup(k);return}
  const saved=homeGames.get(spotFormat+group);
  const firstTier=introTier;
  introTier=undefined;
  const panel=saved?.host.querySelector('.spot-game');
  if(!saved||saved.dispose?.stale?.()||lock&&(
    panel?.dataset.spotState!=='play'||panel.dataset.spotFace!==lock.id||
    panel.dataset.spotAttempt!=='first'||Number(panel.dataset.stageNumber)!==StageRun.resolve())){
    const first=spotFormat==='dozen'&&Number.isInteger(firstTier)?{tier:firstTier,initial:true}:null;
    return dealHomeSpot(newHomeFace(spotFormat,group),first,spotFormat);
  }
  $('#homeSpot').replaceChildren(saved.host);
  saved.dispose?.refresh?.();
  if(firstTier!==undefined)saved.dispose?.fromReport?.(firstTier);
}
function nextHomeSpot(f,resume,kind){
  if(kind==='climb'&&StageRun.board().locked)return showHomeSpot();
  const next=newHomeFace(kind,f.id[0],f);
  dealHomeSpot(next,resume,kind);
  window.scrollTo(0,0);
}
async function dealHomeSpot(f,resume,kind){
  const k=kind+f.id[0],host=document.createElement('div');
  if(kind==='climb')resume={stage:StageRun.resolve()};
  homeGames.get(k)?.dispose?.();
  const slot={host,portraits:new Set()},live=()=>homeGames.get(k)===slot;
  homeGames.set(k,slot);
  host.className='spot-mount';
  host.innerHTML='<div class="spot-loading" role="status">'+icon('mark')+'正在准备人像…</div>';
  $('#homeSpot').replaceChildren(host);
  try{
    const api=await makeRound(kind,f,resume,live,true);
    if(!live())return;
    slot.dispose=window.startSpot(host,api);
  }catch(err){
    if(!live())return;
    host.innerHTML='<div class="spot-loading" role="status">人像加载失败<button class="secondary">重新加载</button></div>';
    host.querySelector('button').onclick=()=>dealHomeSpot(f,resume,kind);
    host.insertAdjacentHTML('beforeend',homeBtn('swapSpot',kind==='spot'?'双图找茬':'返回单图','secondary'));
  }
}
async function launch(kind,f,resume){
  if(challenge.hidden)gameFocus=document.activeElement;
  if(cleanupGame)cleanupGame();cleanupGame=null;
  const token=++gameToken,live=()=>token===gameToken;
  clearTimeout(flash);$('#notice').classList.remove('show');
  const host=document.createElement('div');host.className=kind==='spot'?'gameBody chosen-board':'gameBody';
  challenge.replaceChildren(host);challenge.hidden=false;challenge.scrollTop=0;
  layer.inert=$('#gallery').inert=$('#studio').inert=true;
  document.body.style.overflow='hidden';
  try{
    const api=await makeRound(kind,f,resume,live);
    if(live())cleanupGame=(kind==='spot'?window.startSpot:window.startCopy)(host,api);
  }catch(err){
    if(!live())return;
    console.error(err);endGame();note('挑战未能打开，请重新载入完整离线网页');
  }
}
function changeArena(mode){
  if(arenaMode===mode)return;
  arenaMode=mode;swapConfirm=0;
  clearTimeout(flash);$('#notice').classList.remove('show');
  if(mode==='classic'){syncRound(group);inProfile=defaultAngle(draws[group])}
  showRound();
}
const navActions={
  mysteryDay:()=>MysteryDay.open(),daily:()=>insights.daily(),report:()=>insights.report(),continueGame:continueChallenge,
  blind:()=>changeArena('blind'),classic:()=>changeArena('classic'),
  gallery:()=>goGallery(group),home:goHome,works:openAlbum,
  free:(full=false)=>openEditor((full&&recentFace())||recentFace(group)||faces[group==='F'?'F143':'M132'],undefined,full),
  swapSpot:()=>switchFormat(spotFormat==='spot'?lastPair:'spot'),
  climb:()=>switchFormat('climb'),dozen:()=>switchFormat('dozen'),pair:()=>switchFormat('pair'),
  single:()=>switchFormat('spot'),spot:()=>switchFormat('climb'),favorites:()=>goGallery('L'),
  copy:()=>launch('copy',randomFace('copy',group)),
  F:()=>changeGroup('F'),M:()=>changeGroup('M'),
  same:()=>openEditor(faces[draws[group].champ]),
  starCopy:()=>launch('copy',faces[draws[group].champ]),
  retryPhoto:()=>showRound(),
  angle:()=>{inProfile=!inProfile;showRound()},
  reverse:()=>{
    const s=draws[group];if(s.done||!s.picks.length)return;
    s.picks.pop();inProfile=s.views.pop();s.sawProfile=inProfile;swapConfirm=0;if(saveRound())showRound();
  },
  taste:showTaste,resumeClassic:()=>{close();changeArena('classic')},
  more:()=>{newDraw(group,draws[group]);inProfile=false;swapConfirm=0;if(saveRound())showRound();window.scrollTo(0,0)},
  revenge:()=>{
    const s=draws[group];if(!canAvenge(s))return;
    revenge(s);inProfile=true;
    if(saveRound())showRound(true);window.scrollTo(0,0);
  },
  swap:()=>{
    if(draws[group].picks.length&&performance.now()>swapConfirm){
      swapConfirm=performance.now()+2600;note('再点一次换组，会清除本轮投票');return;
    }
    swapConfirm=0;navActions.more();
  }
};
function changeGroup(k){
  if(group===k)return;
  if(arenaMode==='spot'&&spotFormat==='climb'){
    const locked=StageRun.board().locked;
    if(locked&&locked.id[0]!==k){note('本局已选定人像，揭晓后可换组');return}
  }
  syncRound(k);group=k;writeValue('gender',k);inProfile=defaultAngle(draws[k]);swapConfirm=0;
  showRound();makeTiles();
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b?.isConnected||b.disabled||!challenge.hidden)return;
  const d=b.dataset;
  if(d.go)navActions[d.go]?.();
  if(d.ballot)ballot(d.ballot);
  if(d.short){
    deck=Array.from(layer.querySelectorAll('[data-short]'),el=>faces[el.dataset.short]);
    viewBack=showTaste;overlaySide=false;previewEdit=false;openFace(faces[d.short]);
  }
});
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape')return;
  if(!challenge.hidden){e.stopImmediatePropagation();endGame()}
  else if(layer.hidden&&!$('#gallery').hidden)goHome();
},true);
$('#insightNav').insertAdjacentHTML('beforebegin',MysteryDay.card());
const entryHash=location.hash.toLowerCase();
const directEdit=!requestedSpot&&new URLSearchParams(location.search).get('edit')==='full'&&
  entryHash!=='#revenge'&&entryHash!=='#copy-f78';
let deferHome=directEdit;
previousView();restoreTab();
if(!deferHome)showRound();
makeTiles();calmUI.mount();
if(requestedSpot==='daily')MysteryDay.open();
if(requestedSpot==='menu')calmUI.open();
if(entryHash==='#revenge')insights.preview();
else if(entryHash==='#copy-f78')launch('copy',faces.F78);
else if(directEdit)navActions.free(true);
