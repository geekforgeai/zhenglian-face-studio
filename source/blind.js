// Each set is four face-offs. The elected champion moves on to the next
// face-off even when they are the challenger. One change of heart per set.
const blindMatch=(()=>{
  const size=4,cacheByGroup={},lastBytes={};
  const types={eyes:'眉眼',lips:'唇形',side:'侧颜',eye:'眼尾',nose:'鼻尖'};
  const regions=Object.keys(types);
  const key=k=>'blind.'+k;
  const day=()=>new Date().toDateString();
  const milestones=[5,10,20];
  const used=s=>s.history.some(h=>h.first!==h.win);
  const over=s=>s.history.length===size;
  const pending=s=>s.pick!==null;
  const needsRecall=s=>s.champ&&!pending(s)&&!over(s)&&s.openedDay!==day();
  const perfect=s=>over(s)&&s.history.every(h=>!h.defender||h.first===h.defender);
  const label=n=>n?'B':'A';
  const num=n=>String(n).padStart(2,'0');
  const btn=(cmd,content,cls='',lock=false)=>'<button data-blind="'+cmd+'" class="'+cls+'"'+(lock?' disabled':'')+'>'+content+'</button>';
  function nextPair(k,s){
    s.pick=null;
    s.openedDay=day();
    if(over(s)){s.pair=[];return}
    const people=pool(k).map(f=>f.id).filter(id=>id!==s.champ);
    const n=s.champ?1:2;
    // Keep the last 16 faces out of circulation, including across a deck
    // boundary. Older games retain their current pair and start a short log.
    const recent=s.recent=Array.isArray(s.recent)?s.recent.slice(-16):s.seen.slice(-16);
    if(!s.clueByFace||typeof s.clueByFace!=='object'||Array.isArray(s.clueByFace))s.clueByFace={};
    const eligible=id=>!recent.includes(id)&&!s.history.some(h=>h.pair.includes(id));
    let fresh=people.filter(id=>!s.seen.includes(id)&&eligible(id));
    if(fresh.length<n){
      s.seen=s.champ?[s.champ]:[];
      fresh=people.filter(eligible);
    }
    // A long reign can exhaust a shortlist. Keep the opener fresh and
    // reserve late-set rematches for distant rivals shown from a new angle.
    const starters=fresh.filter(id=>faces[id].pick&&!['F128','F143','M120','M132','M153'].includes(id));
    const i=s.history.length,clue=s.clues[i];
    let options=fresh;
    if(!s.champ&&starters.length>=2)options=starters;
    if(s.champ){
      const list=rivals[s.champ][clue],rank=list.filter(id=>fresh.includes(id));
      const cap=(s.sets?[8,5,3,2]:[20,14,6,3])[i];
      if(rank.length)options=rank.slice(0,cap);
      else if(i&&s.sets>=6){
        const rematch=list.filter(id=>eligible(id)&&s.clueByFace[id]&&s.clueByFace[id]!==clue);
        if(rematch.length)options=rematch.slice(0,cap);
      }
    }
    const newFaces=shuffle(options).slice(0,n);
    for(const id of newFaces)if(!s.seen.includes(id))s.seen.push(id);
    s.pair=shuffle(s.champ?[s.champ,...newFaces]:newFaces);
    for(const id of s.pair){
      const at=recent.indexOf(id);
      if(at!==-1)recent.splice(at,1);
      recent.push(id);s.clueByFace[id]=clue;
    }
    s.recent=recent.slice(-16);
  }
  function newSet(k,s){
    const last=s.clues?.at(-1);
    s.history=[];
    if(!s.sets)s.clues=['eyes',...shuffle(['lips','nose','side'])];
    else{
      s.clues=shuffle(regions.slice()).slice(0,size);
      // The podium shows the front portrait. Always give the next side
      // question a preceding reveal where both angles are visible.
      const lead=s.clues.findIndex(t=>t!==last&&t!=='side');
      [s.clues[0],s.clues[lead]]=[s.clues[lead],s.clues[0]];
    }
    nextPair(k,s);
  }
  function freshState(k){
    const s={sets:0,champ:null,streak:0,best:0,seen:[],history:[],reads:0,tests:0};
    newSet(k,s);
    return s;
  }
  function valid(k,s){
    const person=id=>validPerson(id,k);
    const pair=p=>Array.isArray(p)&&p.length===2&&p.every(person)&&p[0]!==p[1];
    if(!s||![s.sets,s.streak,s.best,s.reads,s.tests].every(isCount)||s.reads>s.tests||s.streak>s.best||
       !Array.isArray(s.history)||s.history.length>size||!Array.isArray(s.seen)||s.seen.length>pool(k).length||
       !s.seen.every(person)||!Array.isArray(s.clues)||s.clues.length!==size||
       !s.clues.every(t=>regions.includes(t))||new Set(s.clues).size!==size)return false;
    let changes=0;
    for(const [i,h] of s.history.entries()){
      if(!h||!pair(h.pair)||!h.pair.includes(h.win)||!h.pair.includes(h.first)||
         (h.defender!==null&&!h.pair.includes(h.defender))||(i&&h.defender!==s.history[i-1].win))return false;
      changes+=Number(h.first!==h.win);
    }
    if(changes>1||s.history.length&&s.history.at(-1).win!==s.champ)return false;
    if(s.champ===null?(s.history.length||s.sets||s.streak):!person(s.champ)||!s.streak)return false;
    if(over(s))return s.sets>0&&Array.isArray(s.pair)&&s.pair.length===0&&!pending(s);
    return pair(s.pair)&&(!s.champ||s.pair.includes(s.champ))&&(!pending(s)||s.pair.includes(s.pick));
  }
  // Recognition belongs to the player. Corrections can only change the crown.
  const emptyStats=()=>({run:0,record:0,parts:Object.fromEntries(regions.map(t=>[t,[0,0]]))});
  function recordPick(stats,t,hit){
    stats.run=hit?stats.run+1:0;
    stats.record=Math.max(stats.record,stats.run);
    stats.parts[t][0]+=Number(hit);stats.parts[t][1]++;
  }
  function initStats(s){
    if(!(isCount(s.stats?.run)&&isCount(s.stats.record)&&s.stats.record>=s.stats.run&&
       regions.every(t=>{const p=s.stats.parts?.[t];return Array.isArray(p)&&p.length===2&&p.every(isCount)&&p[0]<=p[1]}))){
      // Older saves only include the last set's individual answers.
      s.stats=emptyStats();
      s.history.forEach((h,i)=>{if(h.defender)recordPick(s.stats,s.clues[i],h.defender===h.first)});
      if(pending(s)&&s.champ)recordPick(s.stats,s.clues[s.history.length],s.champ===s.pick);
    }
    const stats=s.stats;
    if(!isCount(stats.importedPerfect)||stats.importedPerfect>stats.perfectSets)stats.importedPerfect=0;
    if(!isCount(stats.perfectSets)||stats.perfectSets-stats.importedPerfect>s.sets){
      stats.perfectSets=Number(perfect(s));stats.importedPerfect=0;
    }
    // Freeze the record to beat for the duration of a run. Only the first
    // step beyond that mark deserves a separate celebration.
    if(!isCount(s.benchmark)||s.benchmark>stats.record)s.benchmark=stats.record;
    if(!isCount(s.broken)||s.broken>stats.record)s.broken=0;
  }
  function mergeRecords(k,record,perfectSets){
    if(!['F','M'].includes(k)||!isCount(record)||!isCount(perfectSets))return false;
    const s=current(k),stats=s.stats;
    if(record<=stats.record&&perfectSets<=stats.perfectSets)return false;
    if(record>stats.record)s.benchmark=stats.record=record;
    if(perfectSets>stats.perfectSets){
      stats.importedPerfect+=perfectSets-stats.perfectSets;
      stats.perfectSets=perfectSets;
    }
    save(k,s);return true;
  }
  function summary(k){
    const s=current(k),inHand=!!(s.champ&&pending(s));
    return {...s.stats,hits:s.reads+Number(inHand&&s.champ===s.pick),total:s.tests+Number(inHand)};
  }
  function snapshot(k){
    if(!canSave)return null;
    try{return localStorage.getItem(dataPrefix+key(k))}
    catch{warnSave();return null}
  }
  function save(k,s){
    if(writeValue(key(k),s))lastBytes[k]=JSON.stringify(s);
  }
  function current(k){
    const raw=snapshot(k);
    if(cacheByGroup[k]&&(!canSave||raw===lastBytes[k]))return cacheByGroup[k];
    let s;
    try{s=raw===null?readValue(key(k),null):JSON.parse(raw)}catch{}
    lastBytes[k]=raw;
    const reused=valid(k,s);
    if(!reused)s=freshState(k);
    initStats(s);
    const legacy=typeof s.openedDay!=='string';
    if(legacy)s.openedDay=day();
    if(!reused||raw===null||legacy)save(k,s);
    cacheByGroup[k]=s;
    return s;
  }
  function sync(){
    if(arenaMode==='blind'&&canSave&&lastBytes[group]!==snapshot(group)){
      showRound();return true;
    }
    return false;
  }
  window.addEventListener('storage',e=>{if(e.key===dataPrefix+key(group)||e.key===null)sync()});
  function resumeDay(){
    if(arenaMode==='blind'&&!sync()&&runway.dataset.phase==='mask'&&needsRecall(current(group)))render();
  }
  window.addEventListener('pageshow',e=>{if(e.persisted)resumeDay()});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)resumeDay()});
  function settle(s,id){
    const defender=s.champ;
    if(defender){
      s.tests++;
      if(s.pick===defender)s.reads++;
    }
    s.history.push({pair:s.pair,first:s.pick,win:id,defender});
    s.streak=defender===id?s.streak+1:1;
    s.best=Math.max(s.best,s.streak);
    s.champ=id;
    if(over(s)){
      s.sets++;
      if(perfect(s))s.stats.perfectSets++;
    }
    nextPair(group,s);
  }
  // Use source landmarks. No full-size portrait, name, ID or like state is
  // mounted in the blind cards. Both candidates use the same region and scale.
  function crop(f,clue,width,zoom){
    const [a,b,cx,eyes,half,nose,mouth,tx,ty]=f.row;
    const h=b-a,side=clue==='side';
    const [x,y,w]={
      eyes:[cx,eyes-.23*half,4.48*half],
      lips:[cx,mouth,3.12*half],
      nose:[cx,nose-.36*half,2.30*half],
      side:[tx-.217*width,ty+.02*h,.628*width],
      eye:[cx+half,eyes-.17*half,2.45*half]
    }[clue];
    const sw=Math.min(w*zoom,width-4,(h-4)*2),sh=sw/2;
    const left=Math.min(width-sw-2,Math.max(2,x-sw/2));
    const top=Math.min(h-sh-2,Math.max(2,y-sh/2));
    return [(side?width:0)+left,a+top,sw,sh];
  }
  async function paintStrip(c,f,clue,zoom){
    try{
      const img=await load(f.sheet,()=>c.isConnected);
      if(!img||!c.isConnected)return false;
      const ctx=c.getContext('2d');
      if(!ctx||ctx.isContextLost?.())return false;
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(img,...crop(f,clue,img.naturalWidth>>1,zoom),0,0,c.width,c.height);
      c.dataset.ready='true';return true;
    }catch{return false}
  }
  function heading(title,n){
    return '<div class="blindTitle"><h1>'+title+'</h1><span><b>'+num(n)+'</b> / 04</span></div>';
  }
  function award(prize,title,s){
    if(!prize)return title;
    const style={
      perfect:['star','首次单组全中'],
      5:['star','初露锋芒 · 5 连对'],
      10:['heart','慧眼如炬 · 10 连对'],
      20:['crown','鉴定大师 · 20 连对'],
      record:['crown','破纪录 · '+s.stats.run+' 连对']
    }[prize];
    return '<span class="blindAward" role="status" data-award="'+prize+'">'+icon(style[0])+style[1]+'</span>';
  }
  function chase(s){
    const {run,record}=s.stats;
    const medal=milestones.find(n=>n>record);
    const best=s.benchmark>=run&&s.benchmark>0?s.benchmark+1:0;
    if(best&&(!medal||best<=medal))return {goal:best,text:'再对 '+(best-run)+' 次破纪录'};
    if(medal)return {goal:medal,text:'再对 '+(medal-run)+' 次拿徽章'};
    return {goal:run,text:'刷新个人纪录'};
  }
  function tracker(s){
    const {run,record}=s.stats,{goal,text}=chase(s);
    const message=record&&!run?'个人最佳 '+record+' 次':text;
    const state=run&&goal===run+1?' closeGoal':'';
    return '<span class="blindTrack'+state+'" style="--done:'+Math.min(100,100*run/Math.max(1,goal))+'%">'+
      '<b>'+icon(run>=20?'crown':run>=10?'heart':'star')+(run?run+' 连对':'找出擂主')+'</b>'+
      '<small>'+message+'</small></span>';
  }
  function recall(s){
    const n=s.history.length,f=faces[s.champ];
    return heading('还记得擂主吗？',n+1)+
      '<section class="winnerBanner blindRecall"><div class="crownPhoto"><button class="photo" data-blind="angle" aria-label="切换角度" disabled>'+still(f.id,624)+'</button></div>'+
      '<div class="verdict">'+icon('crown')+'<small>上次的擂主</small><strong>'+f.name+'</strong><span>本题看'+types[s.clues[n]]+'</span>'+btn('angle',sideText(false),'turn',true)+'</div></section>'+
      progress(s)+'<p class="blindTip">进度和连对已保留</p>'+
      btn('resume','继续守擂'+icon('arrow'),'primary blindNext',true);
  }
  function progress(s){
    const marks=Array.from({length:size},(_,i)=>{
      const h=s.history[i],status=h?(!h.defender?'start':h.first===h.defender?'held':'miss'):i===s.history.length?'now':'';
      return '<i class="'+status+'"></i>';
    }).join('');
    return '<div class="blindSteps" aria-hidden="true">'+marks+'</div>';
  }
  function mystery(s){
    const n=s.history.length,t=types[s.clues[n]];
    const title=s.champ?'看'+t+'，谁是擂主？':'看'+t+'，选擂主';
    const info=s.champ?tracker(s):'<span>'+icon('crown')+'首票不计分</span>';
    const pick=i=>'<button type="button" class="blindCard" disabled data-blind="pick'+i+'" aria-label="选 '+label(i)+'，揭晓全脸">'+
       '<span class="foil">'+label(i)+'</span><canvas width="600" height="300"></canvas><span class="pickText">选这位 '+icon('arrow')+'</span></button>';
    return heading(title,n+1)+
       '<div class="blindRule">'+info+'<em class="'+(used(s)?'spent':'')+'">'+icon('undo')+(used(s)?'已改选':'可改选 1 次')+'</em></div>'+
       '<div class="duo mysteries">'+pick(0)+pick(1)+'</div>'+
       progress(s)+'<p class="blindTip">'+(!s.champ?'记住擂主，接下来认出 TA 三次':used(s)?'点照片揭晓新擂主':'只计初选，改选可换擂主')+'</p>';
  }
  function reveal(s,prize){
    const n=s.history.length,picked=s.pick,hit=s.champ===picked,spent=used(s);
    const missTitle=s.broken>=2?s.broken+' 连对中断':'这次认错了';
    const title=!s.champ?'第一眼心动':hit?(s.stats.run>1?'连续认对 '+s.stats.run+' 次':'一眼认出擂主'):missTitle;
    const chosenName=faces[picked].name,otherName=faces[s.pair.find(id=>id!==picked)].name;
    const info=!s.champ?'你选中了'+chosenName:hit?types[s.clues[n]]+'认对了 · 擂主'+chosenName:
      '原擂主是'+otherName+'，'+(spent?chosenName+'接擂':'初选了'+chosenName);
    const next=s.clues[n+1],nextSide=next==='side';
    const tip=!next?(spent?chosenName+'夺冠 · 点照片看成绩':'只计初选，最后一票定冠军'):
      spent?'下题认'+chosenName+'的'+types[next]:
      '下题看'+types[next]+'，记住你留下的人';
    const role=id=>id===s.champ?(hit&&spent?' · 卫冕':' · 原擂主'):id===picked&&spent?' · 新擂主':'';
    const cards=s.pair.map((id,i)=>'<article class="'+(id===picked?'firstChoice':'')+'">'+
      '<button disabled data-blind="card'+(spent?s.pair.indexOf(picked):i)+'" aria-label="'+(spent?'继续':(id===picked?'确认':'改选')+faces[id].name)+'" class="photo ballot">'+still(id,624)+'<small class="roleName">'+label(i)+role(id)+'</small>'+
      '<div class="overlayInfo"><b>'+faces[id].name+'</b><span>'+faces[id].tag+'</span></div>'+(nextSide?still(id,210,true):'')+'</button>'+
      '<button class="like" data-like="'+id+'">'+icon('heart')+'</button></article>').join('');
    const buttons=spent?btn('keep'+s.pair.indexOf(picked),(n===size-1?'看本组成绩':'下一场')+icon('arrow'),'primary fastKeep',true):s.pair.map((id,i)=>{
      const chosen=id===picked;
      const call=chosen?(n===size-1?'确认夺冠':s.champ?'坚持':'选为擂主'):s.champ&&!hit?'改选留住':'改选';
      return btn('keep'+i,call+' · '+faces[id].name,chosen?'primary':'secondary',true);
    }).join('');
    return heading(award(prize,title,s),n+1)+
      '<div class="blindRule"><span>'+info+'</span>'+btn('angle',sideText(false),'turn',true)+'</div>'+
      '<div class="duo openCards">'+cards+'</div><div class="confirmChoices">'+buttons+'</div>'+progress(s)+
      '<p class="blindTip">'+tip+'</p>';
  }
  function lastMiss(s){
    for(let i=s.history.length-1;i>=0;i--){
      const h=s.history[i];
      if(h.defender&&h.first!==h.defender)return i;
    }
    return -1;
  }
  function podium(s,prize){
    const f=faces[s.champ],defenses=s.history.filter(h=>h.defender);
    const hits=defenses.filter(h=>h.first===h.defender).length,miss=lastMiss(s);
    const title=hits===defenses.length?'一眼全中':hits===0?'再认一次吧':hits===defenses.length-1?'差一点全中':'本组鉴定完成';
    const timeline=s.history.map((h,i)=>{
      const out=h.pair.find(id=>id!==h.win);
      return '<button data-blind="visit'+i+'" aria-label="查看落选者'+faces[out].name+'">'+still(out,128)+
        '<span>'+types[s.clues[i]]+'<b>'+(!h.defender?'首选':h.first===h.defender?'认对':'看错')+'</b></span></button>';
    }).join('');
    const target=chase(s);
    const next=s.stats.run>0&&target.goal===s.stats.run+1?target.text:'';
    return '<div class="blindTitle"><h1>'+award(prize,title,s)+'</h1><span>第 '+s.sets+' 组</span></div>'+
      '<section class="winnerBanner"><div class="crownPhoto"><button class="photo" data-blind="angle" aria-label="切换角度" disabled>'+still(f.id,624)+'</button><button class="like" data-like="'+f.id+'">'+icon('heart')+'</button><span class="crownName">'+icon('crown')+f.name+' · '+s.streak+' 连胜</span></div>'+
      '<div class="verdict"><small>初选认对</small><h2>'+hits+' <i>/ '+defenses.length+'</i></h2><span>连对 '+s.stats.run+' · 最长 '+s.stats.record+'</span>'+btn('angle',sideText(false),'turn',true)+'</div></section>'+
      '<div class="blindStats"><b>本组落选者</b>'+(miss>=0?btn('train','再练'+types[s.clues[miss]]+icon('arrow')):'<span>'+(target.goal===s.stats.run+1?'累计全中 '+s.stats.perfectSets+' 组':target.text)+'</span>')+'</div>'+
      '<div class="recents">'+timeline+'</div>'+btn('next','继续守擂'+(next?' · '+next:'')+icon('arrow'),'primary blindNext',true)+
      '<div class="roundFoot">'+btn('same',icon('sliders')+'捏同款')+btn('copy','复刻'+f.name+icon('arrow'))+btn('stats',icon('undo')+'本组复盘')+'</div>';
  }
  let inspectSide=false,guardUntil=0;
  function render(animate=false,turn=false,prize=null){
    const s=current(group),remind=needsRecall(s),hidden=!remind&&!pending(s)&&!over(s);
    if(!turn)inspectSide=!!remind&&s.clues[s.history.length]==='side';
    const phase=remind?'recall':hidden?'mask':over(s)?'podium':'unmask';
    runway.dataset.phase=phase;
    runway.innerHTML=remind?recall(s):hidden?mystery(s):over(s)?podium(s,prize):reveal(s,prize);
    const stage=runway.querySelector('.duo,.winnerBanner');
    const controls=runway.querySelectorAll('[data-blind]');
    const motion=animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
    controls.forEach(b=>b.disabled=true);
    if(inspectSide)runway.querySelector('.turn').innerHTML=sideText(true);
    if(motion)stage.classList.add('developing');
    const clue=s.clues[s.history.length];
    const painting=hidden?Promise.all(Array.from(stage.querySelectorAll('canvas'),(c,i)=>
      paintStrip(c,faces[s.pair[i]],clue,s.sets ? .88 : 1))).then(results=>results.every(Boolean)):
      mountCards(runway,inspectSide);
    painting.then(ok=>{
      if(!stage.isConnected)return;
      stage.classList.remove('developing');
      if(!ok){
        const el=document.createElement('div');el.className='reloadVote';
        el.innerHTML='人像未能完整显示'+btn('retry','重新加载','secondary');
        stage.after(el);return;
      }
      if(motion)stage.classList.add('revealed');
      if(animate)guardUntil=performance.now()+(hidden?210:400);
      const enable=()=>{
        if(stage.isConnected)controls.forEach(b=>b.disabled=false);
      };
      const wait=guardUntil-performance.now();
      if(wait>0)setTimeout(enable,wait);else enable();
    });
  }
  runway.addEventListener('click',e=>{
    const b=e.target.closest('[data-blind]');
    if(!b||!b.isConnected||b.disabled||arenaMode!=='blind'||!challenge.hidden||!layer.hidden)return;
    const cmd=b.dataset.blind;
    if(sync()){note('已同步另一页的盲选进度');return}
    const s=current(group),index=Number(cmd.at(-1));
    let prize=null;
    if(cmd==='retry')return render();
    if(cmd==='angle'&&(pending(s)||over(s)||needsRecall(s))){
      inspectSide=!inspectSide;render(false,true);return;
    }
    if(needsRecall(s)){
      if(cmd!=='resume')return render();
      s.openedDay=day();
    }else if(over(s)){
      if(cmd==='same')return openEditor(faces[s.champ]);
      if(cmd==='copy')return launch('copy',faces[s.champ]);
      if(cmd==='stats')return insights.recap(s);
      if(cmd==='train'){
        const i=lastMiss(s);
        if(i>=0)return insights.drill(s.clues[i],s.history[i]);
        return;
      }
      if(cmd.startsWith('visit')){
        deck=s.history.map(h=>faces[h.pair.find(id=>id!==h.win)]);viewBack=null;previewEdit=overlaySide=false;
        return openFace(deck[index]);
      }
      if(cmd!=='next')return;
      newSet(group,s);
    }else if(cmd.startsWith('pick')&&!pending(s)&&s.pair[index]){
      s.pick=s.pair[index];
      if(s.champ){
        const previous=s.stats.record;
        s.broken=s.pick!==s.champ?s.stats.run:0;
        if(s.pick!==s.champ)s.benchmark=previous;
        recordPick(s.stats,s.clues[s.history.length],s.pick===s.champ);
        if(s.stats.record>previous){
          if(milestones.includes(s.stats.run))prize=s.stats.run;
          else if(previous>0&&s.benchmark===previous)prize='record';
        }
      }
    }else if((cmd.startsWith('keep')||cmd.startsWith('card'))&&pending(s)&&s.pair[index]){
      if(s.pair[index]!==s.pick&&used(s))return;
      settle(s,s.pair[index]);
      if(perfect(s)&&s.stats.perfectSets===1)prize='perfect';
    }else return;
    if(sync()){note('这场已在另一页更新');return}
    save(group,s);render(true,false,prize);
    if(window.scrollY>runway.offsetTop)window.scrollTo(0,0);
  });
  return {render,paintStrip,types,summary,mergeRecords};
})();
