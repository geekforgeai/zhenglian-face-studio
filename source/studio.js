const dataPrefix='zl.studio.38.';
let canSave=true,viewBack=null,workShown=null;
function warnSave(){
  canSave=false;$('#memory').hidden=false;$('#savewarn').hidden=false;
}
function readValue(k,fallback){
  try{
    let raw=localStorage.getItem(dataPrefix+k)??localStorage.getItem('zl.studio.37.'+k)??localStorage.getItem('zl.studio.36.'+k)??localStorage.getItem('zl.studio.35.'+k)??localStorage.getItem('zl.studio.34.'+k)??localStorage.getItem('zl.studio.33.'+k);
    if(raw===null&&k!=='best.copy')raw=localStorage.getItem('zl.studio.32.'+k)??localStorage.getItem('zl.studio.31.'+k);
    if(raw===null&&['album','gender','best.spot'].includes(k))raw=localStorage.getItem('zl.studio.3.'+k);
    return JSON.parse(raw)??fallback;
  }catch{warnSave();return fallback}
}
function writeValue(k,v){
  if(!canSave)return false;
  try{localStorage.setItem(dataPrefix+k,JSON.stringify(v));return true}
  catch{warnSave();return false}
}
const chosenCast=new Set(cast.map(f=>f.id));
const editorial={F:['F147','F119','F139','F130','F154','F133','F122','F151'],M:['M153','M121','M125','M131','M141','M148','M122','M133']};
const isCount=n=>Number.isSafeInteger(n)&&n>=0;
const validPerson=(id,k)=>chosenCast.has(id)&&id[0]===k;
const matchLength=s=>s.rematch?1:s.defender?4:7;
function contenders(s,n=s.picks.length){
  if(s.rematch)return s.ids;
  if(s.defender&&n===3)return s.slot===0?[s.defender,s.picks[2]]:[s.picks[2],s.defender];
  return s.ids.concat(s.picks).slice(n*2,n*2+2);
}
function deal(k,s,number){
  const entrants=pool(k).map(f=>f.id).filter(id=>id!==s.champ);
  const fresh=shuffle(entrants.filter(id=>!s.seen.includes(id)));
  if(fresh.length<number)
    fresh.push(...shuffle(entrants.filter(id=>!fresh.includes(id)&&!s.ids.includes(id))));
  return fresh.slice(0,number);
}
function clearPicks(s){
  s.picks=[];s.views=[];s.looked=[];s.front=null;s.done=false;s.sawProfile=false;
}
function newDraw(k,s,first=false){
  const continuing=s.champ;
  if(continuing&&(s.done||s.defender!==continuing)){
    s.slot=s.rounds%2?Math.floor(Math.random()*2):1-s.slot;
  }
  s.defender=continuing;
  s.rematch=false;
  if(first){
    const opening=editorial[k];
    s.ids=[...shuffle(opening.slice(0,2)),...shuffle(opening.slice(2))];
  }else s.ids=s.next||deal(k,s,continuing?4:8);
  s.next=null;
  if(s.ids.some(id=>s.seen.includes(id)))s.seen=[];
  s.seen.push(...s.ids);
  clearPicks(s);
}
function canAvenge(s){
  return s.done&&!s.rematch&&!!s.defender&&s.champ!==s.defender;
}
function revenge(s){
  if(!canAvenge(s))return;
  // Trade places, then trade viewing order. This match never grants a further replay.
  s.ids=contenders(s,matchLength(s)-1).slice().reverse();
  s.defender=s.champ;s.slot=s.ids.indexOf(s.champ);
  s.rematch=true;s.next=null;clearPicks(s);
}
function validateDraw(k,s){
  const person=id=>validPerson(id,k),ids=a=>Array.isArray(a)&&a.every(person);
  if(!s||typeof s.done!=='boolean'||![0,1].includes(s.slot)||!(s.defender===null||person(s.defender))||
     !ids(s.ids)||s.ids.length!==(s.rematch?2:s.defender?4:8)||new Set(s.ids).size!==s.ids.length||
     (s.rematch?(!s.defender||s.ids[s.slot]!==s.defender):s.ids.includes(s.defender))||
     (s.next!=null&&(!s.done||!ids(s.next)||s.next.length!==4||s.next.includes(s.champ)||new Set(s.next).size!==4))||
     (s.looked!=null&&(!ids(s.looked)||!s.looked.every(id=>s.ids.includes(id))))||
     !ids(s.picks)||!ids(s.seen)||s.seen.length>140||!Array.isArray(s.views)||s.views.length!==s.picks.length||
     !s.views.every(v=>typeof v==='boolean')||![s.rounds,s.streak,s.best,s.flips,s.profileVotes].every(isCount)||
     !s.votes||!Object.entries(s.votes).every(([id,n])=>person(id)&&isCount(n))||
     !Array.isArray(s.log)||s.log.length>8||!s.log.every(t=>t&&person(t.win)&&person(t.lost)&&t.win!==t.lost&&typeof t.changed==='boolean'&&
       (t.ended==null||isCount(t.ended)))||
     (s.rounds?!person(s.champ):s.champ!==null)||s.log.length!==Math.min(s.rounds,8)||
     (s.rounds&&s.log[0].win!==s.champ)||s.flips>s.rounds)return false;
  const count=matchLength(s);
  if(s.picks.length>count||s.done!==(s.picks.length===count))return false;
  for(let i=0;i<s.picks.length;i++)if(!contenders(s,i).includes(s.picks[i]))return false;
  if(s.done)return s.champ===s.picks.at(-1)&&contenders(s,count-1).includes(s.front);
  return s.champ===s.defender&&(s.front===null||s.picks.length===count-1&&contenders(s).includes(s.front));
}
const snapshot={};
function readDraw(k){
  const key='round.'+k;
  let prior;
  try{
    snapshot[k]=localStorage.getItem(dataPrefix+key);
    prior=snapshot[k]===null?readValue(key,null):JSON.parse(snapshot[k]);
  }catch{warnSave()}
  if(validateDraw(k,prior)){
    if(!prior.looked){
      // V3.1 counted every mandatory reveal as a voluntary profile view.
      prior.profileVotes=Math.max(0,prior.profileVotes-prior.rounds);
      prior.looked=prior.views.flatMap((side,i)=>side&&i<matchLength(prior)-1?contenders(prior,i):[]);
      prior.rematch=false;
    }
    if(prior.done&&!prior.next)prior.next=deal(k,prior,4);
    return prior;
  }
  const s={champ:null,defender:null,slot:0,streak:0,best:0,rounds:0,votes:{},seen:[],log:[],flips:0,profileVotes:0};
  newDraw(k,s,true);return s;
}
let group=readValue('gender','F')==='M'?'M':'F';
let arenaMode='spot';
const draws={F:readDraw('F'),M:readDraw('M')};
const revealPending=s=>!s.done&&!!s.front;
const defaultAngle=s=>s.done?s.log[0].side!==false:s.rematch?!s.front:revealPending(s);
let inProfile=defaultAngle(draws[group]),swapConfirm=0;
const runway=$('#runway');
function syncRound(k,explain=false){
  if(!canSave)return false;
  try{
    if(localStorage.getItem(dataPrefix+'round.'+k)===snapshot[k])return false;
  }catch{warnSave();return false}
  draws[k]=readDraw(k);
  if(group===k&&arenaMode==='classic'){
    swapConfirm=0;inProfile=defaultAngle(draws[k]);showRound();
    if(currentView==='taste'&&!layer.hidden)showTaste();
    if(explain)note('已同步另一页的对局，请按新画面选择');
  }
  return true;
}
// Check the exact bytes loaded by this tab, including before the first ballot.
// A storage event can arrive after a tap, especially in a suspended mobile tab.
function saveRound(){
  if(syncRound(group,true))return false;
  const s=draws[group];
  if(writeValue('round.'+group,s))snapshot[group]=JSON.stringify(s);
  return true;
}
function bestScore(name){
  const n=readValue('best.'+name,0);
  return isCount(n)&&n<=100?n:0;
}
window.addEventListener('storage',e=>{
  if(!canSave)return;
  for(const k of ['F','M'])if(e.key===dataPrefix+'round.'+k)syncRound(k);
  for(const name of ['copy','spot','pair','dozen'])if(e.key===dataPrefix+'best.'+name){
    bests[name]=Math.max(bests[name],bestScore(name));refreshMeta();
  }
});
window.addEventListener('pageshow',e=>{if(e.persisted)syncRound(group)});
const homeBtn=(k,t,css='')=>'<button data-go="'+k+'" class="'+css+'">'+t+'</button>';
function still(id,px,alt=false){
  return '<canvas width="'+px+'" height="'+px+'" data-face="'+id+'"'+(alt?' data-alternate':'')+'></canvas>';
}
function heartPhoto(id,label,picked,dual){
  const f=faces[id];
  return '<article class="'+(picked?'firstChoice':'')+'"><button class="photo ballot" disabled data-ballot="'+id+'" aria-label="选择'+f.name+'">'+still(id,624)+
    (label?'<small class="roleName">'+label+'</small>':'')+
    '<div class="overlayInfo"><b>'+f.name+'</b><span>'+f.tag+'</span></div>'+(dual?still(id,210,true):'')+'</button><button class="like" data-like="'+id+'">'+icon('heart')+'</button></article>';
}
function paintRunway(side,animate=false){
  const items=[...runway.querySelectorAll('[data-ballot]')],first=runway.querySelector('canvas');
  const stage=runway.querySelector('.duo,.winnerBanner');
  const s=draws[group];
  const motion=animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The reveal can put the next action directly under the confirmation thumb.
  // Keep this guard independent of the player's motion preference.
  if(animate&&s.done){
    const actions=runway.querySelectorAll('[data-go=more],[data-go=revenge],.roundFoot button');
    actions.forEach(b=>b.disabled=true);
    setTimeout(()=>{if(first.isConnected)actions.forEach(b=>b.disabled=false)},400);
  }
  if(motion)stage.classList.add('developing');
  mountCards(runway,side).then(ok=>{
    if(!first?.isConnected)return;
    stage.classList.remove('developing');
    if(!ok){
      const panel=document.createElement('div');panel.className='reloadVote';
      panel.innerHTML='人像未能完整显示'+homeBtn('retryPhoto','重新加载','secondary');
      stage.after(panel);return;
    }
    if(side&&!s.done&&s.picks.length<matchLength(s)-1&&!s.sawProfile){
      s.sawProfile=true;
      s.looked=[...new Set([...s.looked,...contenders(s)])];
      if(!saveRound())return;
    }
    if(motion)stage.classList.add('revealed');
    const enable=()=>{
      if(!first.isConnected)return;
      items.forEach(b=>b.disabled=false);
    };
    if(animate)setTimeout(enable,revealPending(s)?340:170);
    else enable();
  });
}
function outcome(s){
  const last=s.log[0];
  if(s.rematch)return s.defender===s.champ?'守住王座':'夺回王座';
  if(last.ended>=2)return '连胜终结';
  if(last.changed)return '侧脸翻盘';
  if(!s.defender)return '一眼心动';
  return s.defender===s.champ?'守擂成功':'新擂主诞生';
}
function victory(s){
  const f=faces[s.champ],last=s.log[0],other=faces[last.lost],former=canAvenge(s);
  const title=s.rematch?(s.champ===s.defender?'再胜前擂主':'复仇成功'):
    !s.defender?'首位擂主':former?'新擂主':'卫冕擂主';
  const highlight=last.ended>=2?f.name+'终结了'+other.name+'的 '+last.ended+' 连胜':
    s.rematch?(s.champ===s.defender?other.name+'未能夺回王座':f.name+'从'+other.name+'手中夺回王座'):
    s.defender===f.id?f.name+'击退了'+other.name:former?f.name+'取代了'+other.name:f.name+'胜过'+other.name;
  const line=last.changed?(s.rematch?'侧脸':'正脸')+'先选'+other.name+'，'+(s.rematch?'正脸':'侧脸')+'改选'+f.name:
    '正侧脸都选了'+f.name;
  const next=s.next.map(id=>faces[id]);
  return '<section class="winnerBanner"><div class="crownPhoto"><button class="photo" data-go="angle" aria-label="切换角度">'+still(f.id,624)+'</button><button class="like" data-like="'+f.id+'">'+icon('heart')+'</button></div><div class="verdict">'+
    icon('crown')+
    '<small>'+title+'</small><h2>'+f.name+'</h2><span>连胜 '+s.streak+' 局</span>'+homeBtn('angle',sideText(inProfile),'turn')+'</div></section>'+
    '<div class="recap">'+still(other.id,144)+'<span><b>'+highlight+'</b>'+line+'</span></div>'+
    (former?homeBtn('revenge',icon('undo')+'复仇赛 <small>仅一次 · 先看侧脸</small>'+icon('arrow'),'revengeBtn'):'')+
    homeBtn('more','<span class="onDeck">'+next.map(p=>still(p.id,106)).join('')+'</span><span>继续守擂</span>'+icon('arrow'),'primary nextFour')+
    '<div class="roundFoot">'+homeBtn('same',icon('sliders')+'捏同款')+homeBtn('starCopy','复刻'+f.name+icon('arrow'))+homeBtn('taste',icon('heart')+'我的偏好')+'</div>';
}
function showRound(animation=false){
  const isBlind=arenaMode==='blind';
  $('#playModes').innerHTML='<div class="modeOptions">'+['spot','blind','classic'].map((k,i)=>'<button data-go="'+k+'" aria-pressed="'+(arenaMode===k)+'">'+['神颜找茬','盲选守擂','轻松模式'][i]+'</button>').join('')+'</div>'+
    '<div class="genders">'+['F','M'].map((k,i)=>'<button data-go="'+k+'" aria-pressed="'+(k===group)+'">'+(i?'男生':'女生')+'</button>').join('')+'</div>';
  const mainGame=arenaMode==='spot';
  $('#studio').dataset.mode=arenaMode;
  window.calmUI?.sync();
  $('#homeSpot').hidden=!mainGame;
  runway.hidden=mainGame;
  if(mainGame){
    runway.replaceChildren();
    showHomeSpot();
    return;
  }
  $('#homeSpot').replaceChildren();
  runway.classList.toggle('blind',isBlind);
  runway.setAttribute('aria-label',isBlind?'盲选守擂':'轻松模式');
  if(isBlind){runway.classList.remove('rematch');blindMatch.render(animation);return}
  const s=draws[group],n=s.picks.length,count=matchLength(s),last=n===count-1;
  const compare=revealPending(s),fight=!!s.defender,rematch=!!s.rematch;
  const ids=s.done?[]:contenders(s);
  const dual=last&&(rematch||ids.some(id=>s.looked.includes(id)));
  const title=s.done?outcome(s):compare?'坚持还是改选？':rematch?'前擂主复仇赛':last?'正脸决赛':fight?'谁来挑战擂主？':'更心动哪一位？';
  const top='<div class="matchTitle"><h1>'+title+'</h1></div>';
  runway.dataset.phase=s.done?'winner':compare?'reveal':last?'front':fight?'defend':'select';
  runway.classList.toggle('rematch',rematch);
  if(s.done){
    runway.innerHTML=top+victory(s);paintRunway(inProfile,animation);return;
  }
  if(last&&!compare)inProfile=rematch;
  const phase=compare?'定心选':rematch?'一票夺冠':last?(fight?'守擂决赛':'决赛'):fight?(n<2?'选挑战者':'挑战者决赛'):(n<4?'八进四':'半决赛');
  const defender=fight?faces[s.defender]:null;
  const info=compare?dual?'正侧脸对照':'换个角度再选':rematch?'正脸定胜负':last?(dual?'正侧脸对比定胜负':'侧脸揭晓后可改选'):
    fight?'<span class="defender">'+icon('crown')+defender.name+' · '+s.streak+' 连胜</span>':'点照片投票，决赛看侧脸';
  const angle=last&&!compare?'<span class="lockTag">'+(rematch?'侧脸先选':'先选正脸')+'</span>':homeBtn('angle',sideText(inProfile),'turn');
  const badge=id=>last&&fight?(id===s.defender?'擂主':rematch?'前擂主':'挑战者'):'';
  const pair=ids.map(id=>heartPhoto(id,badge(id),s.front===id,dual&&compare)).join('');
  const decisions=compare?'<div class="confirmChoices">'+ids.map(id=>'<button disabled class="'+(s.front===id?'primary':'secondary')+'" data-ballot="'+id+'">'+(s.front===id?'坚持':'改选')+' · '+faces[id].name+'</button>').join('')+'</div>':'';
  const footer=compare||rematch?'<p class="decisionNote">'+(compare?'只记最后一票':'两人已交换站位')+'</p>':
    '<div class="roundFoot">'+homeBtn('reverse',icon('undo')+'撤回')+homeBtn('swap',icon('refresh')+'换一组')+homeBtn('taste',icon('heart')+'我的偏好')+'</div>';
  runway.innerHTML=top+'<div class="roundLine"><span>'+info+'</span>'+angle+'</div>'+
    '<div class="duo">'+pair+'</div>'+decisions+
    '<div class="meter"><b>'+phase+'</b><div>'+Array.from({length:count},(_,i)=>'<i class="'+(i<n?'passed':i===n?'now':'')+'"></i>').join('')+'</div><span>'+(n+1)+' / '+count+'</span></div>'+footer;
  if(!compare&&!rematch)runway.querySelector('[data-go=reverse]').disabled=!n;
  paintRunway(inProfile,animation);
}
function ballot(id){
  const s=draws[group];
  if(s.done||!contenders(s).includes(id))return;
  const last=s.picks.length===matchLength(s)-1;
  swapConfirm=0;
  if(last&&!s.front){
    s.front=id;inProfile=!s.rematch;
    if(saveRound())showRound(true);
    return;
  }
  const other=contenders(s).find(p=>p!==id);
  s.picks.push(id);s.views.push(!last&&s.sawProfile===true);s.sawProfile=false;
  if(last){
    const ended=s.defender&&s.defender!==id?s.streak:0;
    s.done=true;s.rounds++;s.streak=s.defender===id?s.streak+1:1;s.champ=id;
    s.best=Math.max(s.streak,s.best);s.flips+=Number(id!==s.front);
    s.profileVotes+=s.views.filter(Boolean).length;
    s.log.unshift({win:id,lost:other,changed:id!==s.front,side:inProfile,rematch:s.rematch,ended});
    s.log.length=Math.min(8,s.log.length);
    for(const choice of s.picks)s.votes[choice]=(s.votes[choice]||0)+1;
    s.next=deal(group,s,4);
  }else inProfile=false;
  if(saveRound())showRound(true);
}
function showTaste(){
  const s=draws[group],rank=Object.keys(s.votes).sort((a,b)=>s.votes[b]-s.votes[a]);
  const total=rank.reduce((n,id)=>n+s.votes[id],0);
  const turned=s.log.find(r=>r.changed);
  const clue=turned?(turned.rematch?'复仇赛':'决赛')+'从'+faces[turned.lost].name+'改选了'+faces[turned.win].name:
    '你选过 '+rank.length+' 位，'+(faces[rank[0]]?.name||'')+'拿到了 '+(s.votes[rank[0]]||0)+' 票。';
  currentView='taste';viewBack=null;enter();
  layer.innerHTML='<div class="pane booklet"><div class="head">'+action('back',icon('arrow')+'返回','back')+'<b>我的偏好</b><span>'+(group==='F'?'女生':'男生')+'组</span></div>'+
    (total?'<div class="taste"><h2>'+s.rounds+' 局里的 '+total+' 次心动</h2>'+

    '<div class="personal">'+[[s.flips,'决赛改票'],[s.profileVotes,'初赛看侧脸'],[s.best,'最高连胜']].map(([n,t])=>'<span><b>'+n+'</b>'+t+'</span>').join('')+'</div>'+
    '<h3>你最常选的人</h3><p>'+clue+'</p><div class="shortlist">'+rank.slice(0,6).map(id=>'<button data-short="'+id+'"><canvas data-face="'+id+'" width="280" height="280"></canvas><b>'+faces[id].name+'</b><span>'+s.votes[id]+' 票 · '+faces[id].tag+'</span></button>').join('')+'</div>'+
    '<h3>最近的决赛</h3><div class="memories">'+s.log.map((r,i)=>'<div><small>第 '+(s.rounds-i)+' 局</small><b>'+faces[r.win].name+'</b><span>胜过 '+faces[r.lost].name+'</span><i>'+(r.rematch?'复仇赛':r.ended>=2?'终结 '+r.ended+' 连胜':r.changed?'侧脸翻盘':'坚持初选')+'</i></div>').join('')+'</div></div>':
    '<div class="blank">'+icon('heart')+'<h2>还有 '+(7-s.picks.length)+' 票</h2><p>完成首轮，解锁心选记录。</p>'+homeBtn('resumeClassic','继续二选一','primary')+'</div>')+'</div>';
  mountCards(layer,false);
}
// Cover art must never give away a live puzzle, including when players
// switch groups or return to another tier with a partially solved face.
function coverFace(id){
  if(!heldFace(id))return id;
  return editorial[id[0]].find(other=>!heldFace(other))||pool(id[0]).find(f=>!heldFace(f.id)).id;
}
function reservePortrait(id,kind){
  homeGames.get(kind+id[0]).portraits.add(id);
  for(const canvas of document.querySelectorAll('#modes canvas[data-face="'+id+'"]')){
    const next=coverFace(id);
    canvas.width=canvas.width;
    canvas.dataset.face=next;
    // The menu uses glyphs. Decode portraits only when visible.
  }
}
function makeTiles(){
  const recent=recentFace(group);
  const tiles=group==='F'?['F78',recent?.id||'F143','F128','M148']:['M153',recent?.id||'M132','M120','F122'];
  const labels=[['copy','神颜复刻','挑战或练习'],['free','自由捏脸',recent?'续捏'+recent.name:'推拉五官'],['gallery','神颜图鉴','308 位人物'],['favorites','我的收藏','心选人物']];
  $('#modes').innerHTML=labels.map(([key,title,sub],i)=>homeBtn(key,
    '<canvas data-face="'+coverFace(tiles[i])+'" width="300" height="300"></canvas><b>'+title+'</b><small data-sub="'+key+'">'+sub+'</small>'+icon('arrow'),'entry')).join('');
  updateStars();refreshMeta();
}
const bests={};
for(const name of ['copy','spot','pair','dozen']){
  bests[name]=bestScore(name);
}
function refreshMeta(){
  insights.nav();
  $('#workCount').textContent=works.length||'';
  if(!$('#savewarn').hidden)warnSave();
  // A perfect beginner result must not appear to be a master record.
  const copyTile=$('[data-sub=copy]');
  if(copyTile){
    const progress=readValue('copy33',{})||{};
    const level=['入门','进阶','大师'][progress.tier],points=progress.best?.[progress.tier];
    copyTile.textContent=level?(progress.relax?level+' · 轻松':isCount(points)&&points&&points<=100?level+'最高 '+points:level+'挑战'):'挑战或练习';
  }
  const f=recentFace(group),btn=$('[data-go=free].entry');
  if(f&&btn){
    btn.querySelector('small').textContent='续捏'+f.name;
    const c=btn.querySelector('canvas');
    const id=coverFace(f.id);
    if(c.dataset.face!==id)c.dataset.face=id;
  }
}
