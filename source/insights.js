// The daily set is generated locally. Answers are saved as soon as the
// player taps. Reopening a question never takes it back to its memory card.
const insights=(()=>{
  const {paintStrip,types,summary}=blindMatch;
  const levels=['简单','经典','困难','极限'];
  const regions=Object.keys(types),modes={copy:['入门','进阶','大师'],spot:levels,pair:levels,dozen:levels,climb:levels};
  // V3.15 pairs remain readable, but only the last tier was a one-detail round.
  const limits={spot:[8,10,14,18],pair:[3,4,5,1]};
  const pairPoints=['轮廓','眉眼','鼻唇','侧脸'],pad=n=>String(n).padStart(2,'0');
  const stamp=(delta=0)=>{
    const d=new Date();
    d.setDate(d.getDate()+delta);
    return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
  };
  const memory={};
  function read(key,def){
    if(!canSave&&memory[key]!=null)return memory[key];
    return memory[key]=readValue(key,def);
  }
  function write(key,v){memory[key]=v;writeValue(key,v)}
  const controls=(cmd,title,css='secondary')=>'<button class="'+css+'" data-exam="'+cmd+'">'+title+'</button>';
  const header=(title,right)=>'<div class="head">'+action('back',icon('arrow')+'返回','back')+'<b>'+title+'</b><span>'+right+'</span></div>';
  const place=(name,body)=>{
    enter();currentView=name;viewBack=null;
    layer.innerHTML='<div class="pane assessment">'+body+'</div>';
    return layer.firstElementChild;
  };
  function schedule(day,drill,miss){
    let seed=day?Number(day.replaceAll('-','')):Math.random()*4294967296>>>0;
    const rand=n=>{
      seed=(seed+0x6d2b79f5)|0;
      let z=Math.imul(seed^(seed>>>15),seed|1);
      z=(z^z+Math.imul(z^(z>>>7),z|61))^z;
      return Math.floor(((z^(z>>>14))>>>0)/4294967296*n);
    };
    const draw=list=>list[rand(list.length)];
    const order=drill?Array(3).fill(drill):regions.slice();
    if(!drill)for(let i=order.length-1;i>0;i--){const j=rand(i+1);[order[i],order[j]]=[order[j],order[i]]}
    const used=new Set(),first=rand(2);
    return order.map((type,i)=>{
      const k=drill?(miss?.defender[0]||group):((first+i)%2?'F':'M');
      const repeat=!i&&miss;
      const id=repeat?miss.defender:draw(cast.filter(f=>f.id[0]===k&&!used.has(f.id))).id;
      const rival=repeat?miss.first:draw(rivals[id][type].filter(x=>!used.has(x)).slice(0,[16,10,7,4,2][i]));
      used.add(id);used.add(rival);
      const correct=rand(2);
      return {type,id,correct,pair:correct?[rival,id]:[id,rival]};
    });
  }
  const blank=()=>({answers:[],phase:'look'});
  function diary(){
    const log=read('daily',{}),out={};
    if(log&&typeof log==='object')for(const [day,d] of Object.entries(log)){
      if(!/^\d{4}-\d\d-\d\d$/.test(day)||!Array.isArray(d?.answers)||d.answers.length>5||!d.answers.every(x=>x===0||x===1))continue;
      if(d.phase==='review'?d.answers.length>0:d.phase==='end'?d.answers.length===5:['look','choose'].includes(d.phase)&&d.answers.length<5)out[day]=d;
    }
    return out;
  }
  const total=(items,d)=>d.answers.filter((x,i)=>items[i].correct===x).length;
  function streak(log){
    let n=0,first=log[stamp()]?.answers.length===5?0:1;
    while(log[stamp(-first-n)]?.answers.length===5)n++;
    return n;
  }
  function nav(){
    const day=stamp(),book=diary(),d=book[day],n=d?.answers.length||0;
    const r=rematch(book);
    const state=n===5?'认对 '+total(schedule(day),d)+'/5':d?'已答 '+n+'/5':r&&!r.done?'昨日错题复仇':'今日 5 题';
    const el=$('#insightNav');
    const html=homeBtn('daily','<span class="dateSeal">'+day.slice(-2)+'</span><span>每日认脸<small>'+state+'</small></span>'+icon('arrow'))+
      homeBtn('report',icon('mark')+'<span>鉴定报告<small>我的成绩</small></span>'+icon('arrow'));
    if(el.dataset.stamp===day+state)return;
    el.dataset.stamp=day+state;el.innerHTML=html;
  }
  let exam=null,reportDaily=false;
  // The warm-up has a separate ledger. Only yesterday's official first
  // attempt can nominate a rival. Never consume one of today's five answers.
  function missedFor(day,prev,playDay){
    if(prev?.answers.length!==5)return null;
    const wrong=schedule(day).filter((p,j)=>p.correct!==prev.answers[j]);
    if(!wrong.length)return null;
    return wrong[Number(playDay.slice(-2))%wrong.length];
  }
  function rematch(book){
    const date=stamp(-1),q=missedFor(date,book[date],stamp());
    if(!q)return null;
    const raw=read('revenge',null),key=date+'.'+q.id;
    const state=raw?.key===key&&['look','choose','review','skip'].includes(raw.phase)&&
      [0,1].includes(raw.correct)&&(raw.phase!=='review'||[0,1].includes(raw.answer))?raw:null;
    return {q,key,state,done:state?.phase==='review'||state?.phase==='skip'};
  }
  function rearrange(q,correct){
    const rival=q.pair.find(id=>id!==q.id);
    return {...q,pair:correct?[rival,q.id]:[q.id,rival],correct};
  }
  function warm(r,viewOnly=false){
    const state=r.state||{key:r.key,phase:'look',correct:Math.floor(Math.random()*2)};
    if(state.phase==='skip'||!r.state){
      state.phase='look';write('revenge',state);
    }
    exam={day:stamp(),items:[rearrange(r.q,state.correct)],warm:'real',viewOnly,official:false,
      base:JSON.stringify(state),d:{phase:state.phase,answers:state.phase==='review'?[state.answer]:[]}};
    drawExam();
  }
  function preview(){
    const q=missedFor(stamp(),diary()[stamp()],stamp(1));
    const item=q||schedule(stamp(-1))[0];
    exam={day:stamp(),items:[rearrange(item,Math.floor(Math.random()*2))],warm:'demo',official:false,
      demoMiss:!!q,d:blank()};
    drawExam();
  }
  function daily(repeat=false,bypass=false){
    const day=stamp(),book=diary(),d=book[day];
    if(repeat&&d?.answers.length!==5)repeat=false;
    const r=rematch(book);
    if(!repeat&&!bypass&&!d&&r&&!r.done)return warm(r);
    exam={day,items:schedule(day),d:repeat?blank():d||blank(),official:!repeat,base:JSON.stringify(d||blank())};
    drawExam();
  }
  function drill(type,miss){
    if(!regions.includes(type))return;
    exam={items:schedule(null,type,miss),d:blank(),official:false,drill:type,miss};
    drawExam();
  }
  function retryQuestion(q){
    drill(q.type,{defender:q.id,first:q.pair.find(id=>id!==q.id)});
    exam.fromDaily=true;
  }
  function stale(book){
    if(!exam||exam.drill)return false;
    if(exam.day!==stamp()){daily();note('新的一天，已换成今日题目');return true}
    if(exam.warm==='real'){
      const r=rematch(book);
      if(!r||JSON.stringify(r.state)!==exam.base||book[exam.day]&&!exam.viewOnly){
        daily(false,!!book[exam.day]);note('已同步今日进度');return true;
      }
    }
    if(exam.official&&exam.base!==JSON.stringify(book[exam.day]||blank())){
      daily();note('已同步另一页的答题进度');return true;
    }
    return false;
  }
  function commit(next){
    const book=diary();
    if(stale(book))return;
    exam.d=next;
    if(exam.warm==='real'){
      const state={key:JSON.parse(exam.base).key,correct:exam.items[0].correct,phase:next.phase,answer:next.answers[0]};
      write('revenge',state);exam.base=JSON.stringify(state);nav();
    }
    if(exam.official){
      book[exam.day]=next;
      exam.base=JSON.stringify(next);
      write('daily',book);nav();
    }
    drawExam();
  }
  function drawExam(){
    const {items,d,official,day,drill,miss,warm}=exam;
    const demo=warm==='demo';
    const done=d.phase==='end',reveal=d.phase==='review',looking=d.phase==='look',n=items.length;
    const i=d.answers.length-Number(reveal),q=items[i],name=warm?(demo?'复仇预演':'昨日错题复仇'):drill?types[drill]+'特训':official?'每日认脸':'每日重练';
    const title=header(name,warm?'热身 1 题':day?day.slice(5).replace('-',' / '):'不计分');
    const marks=items.map((p,j)=>'<i class="'+(j<d.answers.length?(p.correct===d.answers[j]?'ok':'wrong'):j===i?'active':'')+'"></i>').join('');
    const steps='<div class="examSteps">'+marks+'</div>';
    if(done){
      const count=total(items,d),pick=items.find((p,j)=>p.correct!==d.answers[j]);
      const line=official?'今日首轮 · 连续 '+streak(diary())+' 天':'练习完成 · 不影响正式成绩';
      const rows=items.map((p,j)=>'<div class="examLine">'+still(p.id,142,p.type==='side')+
        '<b>'+faces[p.id].name+'<span>'+types[p.type]+'</span></b><em class="'+(p.correct===d.answers[j]?'ok':'')+'">'+(p.correct===d.answers[j]?'认对':'看错')+'</em>'+
        '<button data-like="'+p.id+'">'+icon('heart')+'</button>'+controls('match'+j,'复刻'+icon('arrow'),'textBtn')+'</div>').join('');
      const result=place('exam',title+'<div class="examHero"><small>'+line+'</small><h2>'+(count===n?'一眼全中':'认对 '+count+' / '+n)+'</h2>'+steps+'</div>'+
        '<div class="examRows">'+rows+'</div><div class="actions">'+controls('again',icon('refresh')+(drill?'再练三题':'重练'))+
        controls('report','鉴定报告'+icon('arrow'),'primary')+'</div>'+
        (pick?'<div class="practiceLinks">'+controls('retry'+items.indexOf(pick),'再练'+types[pick.type]+' · 3 题'+icon('arrow'),'focusLink')+(official?controls('preview','预演明日复仇','textBtn'):'')+'</div>':'')+
        '<p class="subtext">'+(official?'零点更新，重练保留首轮成绩':'仅每日首轮计分')+'</p>');
      mountCards(result,false);updateStars();return;
    }
    const hit=d.answers[i]===q.correct,t=types[q.type],side=q.type==='side';
    const subtitle=warm?(looking?(demo?'这次能认出 TA 吗？':'还记得这张脸吗？'):reveal?(hit?'复仇成功':'记住这处差别'):'哪张是刚才的'+t+'？'):looking?(miss&&i===0?'重新记住这张脸':'记住这张脸'):reveal?(hit?'认对了':'再看一眼'):'哪张是刚才的'+t+'？';
    const prompt=looking?'下题只看'+t:reveal?'答案 '+(q.correct?'B':'A')+' · '+faces[q.id].name:warm?'位置已重排':'选定后不可修改';
    const sub=warm?(demo?(exam.demoMiss?'今日错题预演 · 不计分':'样题 · 不计分'):'热身不计分'):official?'只计首轮，离开可续答':drill?'练习不计分':'重练保留首轮成绩';
    let body='<div class="examTitle"><small>'+pad(i+1)+' / '+pad(n)+'</small><h2>'+subtitle+'</h2><p>'+prompt+'</p></div>'+steps;
    if(warm){
      body='<div class="revengeIntro'+(reveal&&hit?' reclaimed':'')+'"><small>'+icon(reveal&&hit?'crown':'refresh')+
        t+'</small><h2>'+subtitle+'</h2><p>'+prompt+'</p></div>';
    }
    if(looking){
      body+='<div class="learnPhoto">'+still(q.id,624,side)+still(q.id,286,!side)+'</div>'+
        controls('hide','记住了'+icon('arrow'),'primary examNext');
    }else{
      const card=(id,j)=>{
        const label=j?'B':'A';
        const strip='<canvas class="detailStrip" width="600" height="300"></canvas>';
        if(!reveal)return '<button class="blindCard" data-exam="vote'+j+'"><span class="foil">'+label+'</span>'+strip+'<span class="pickText">选这位'+icon('arrow')+'</span></button>';
        return '<div class="reviewPhoto '+(j===q.correct?'answer':'')+'">'+still(id,536,side)+strip+'<b>'+label+' · '+faces[id].name+'</b><small>'+(j===q.correct?(hit?'你选对了':'正确答案'):(hit?'另一位':'你的选择'))+'</small></div>';
      };
      body+='<div class="duo examPair">'+q.pair.map(card).join('')+'</div>';
      if(reveal&&warm){
        const yesterdayChoice=q.pair[1-q.correct];
        body+='<div class="revengeResult">'+(demo&&!exam.demoMiss?'本次预演':'上次选了 '+faces[yesterdayChoice].name)+
          '<b>'+icon('arrow')+'</b>这次选了 '+faces[q.pair[d.answers[0]]].name+'</div>';
        body+=controls('today',diary()[day]?'返回每日认脸':'开始今日 5 题'+icon('arrow'),'primary examNext');
        if(!hit)body+=controls('retry0','再练'+t+' · 3 题','focusLink');
      }else if(reveal)body+=controls('next',i===n-1?'揭晓成绩':'下一题'+icon('arrow'),'primary examNext');
    }
    if(warm&&!reveal)body+=controls('today','跳过热身','focusLink');
    const pane=place('exam',title+body+(looking?'<p class="subtext">'+sub+'</p>':''));
    if(warm)pane.dataset.revenge=warm;
    const buttons=[...pane.querySelectorAll(reveal?'[data-exam]':'[data-exam]:not([data-exam=today])')];
    buttons.forEach(b=>b.disabled=true);
    Promise.all([mountCards(pane,false),...[...pane.querySelectorAll('.detailStrip')].map((c,j)=>paintStrip(c,faces[q.pair[j]],q.type,i>=3?.9:1))]).then(ok=>{
      if(!pane.isConnected)return;
      if(!ok.every(Boolean)){
        const title=pane.querySelector('.examTitle,.revengeIntro');
        title.innerHTML=controls('reload','人像未显示 · 点此重试');return;
      }
      setTimeout(()=>buttons.forEach(b=>b.disabled=false),reveal?350:190);
    });
  }
  function recap(s){
    const choices=s.history.map((h,i)=>{
      const t=s.clues[i],hit=h.defender===h.first;
      const changed=h.win!==h.first;
      const desc=!h.defender?'首选擂主':hit?'认对':'看错';
      const pair=h.pair.map((id,j)=>{
        const label=(j?'B':'A')+' · '+faces[id].name;
        const role=(h.defender===id?'擂主 ':'')+(h.first===id?'初选':changed?'改选':'');
        return '<div class="'+(id===h.win?'elected':'')+'"><canvas width="470" height="235"></canvas><span>'+label+'<small>'+role+'</small></span></div>';
      }).join('');
      return '<div class="recheck"><div class="resultRow"><b>'+pad(i+1)+'　'+types[t]+' · '+desc+'</b>'+
        (!h.defender?'<small>不计分</small>':controls('recall'+i,'再练'+types[t]+icon('arrow'),'textBtn'))+'</div><div class="duo">'+pair+'</div></div>';
    }).join('');
    const pane=place('recap',header('本组复盘','第 '+s.sets+' 组')+'<p>红框为最终人选，成绩按初选计算。</p>'+choices+controls('report','看全部成绩'+icon('arrow'),'primary examNext'));
    const zoom=s.sets>1?.88:1;
    pane.querySelectorAll('.recheck').forEach((el,i)=>{
      el.querySelectorAll('canvas').forEach((c,j)=>paintStrip(c,faces[s.history[i].pair[j]],s.clues[i],zoom));
      const b=el.querySelector('[data-exam]');
      if(b)b.onclick=()=>drill(s.clues[i],{defender:s.history[i].defender,first:s.history[i].pair.find(id=>id!==s.history[i].defender)});
    });
  }
  function results(){
    const rows=read('graded',[]);
    return !Array.isArray(rows)?[]:rows.filter(r=>r&&Object.hasOwn(modes,r.kind)&&isCount(r.tier)&&modes[r.kind][r.tier]&&
      isCount(r.score)&&r.score<=100&&Object.hasOwn(faces,r.id)&&
      (r.kind==='copy'?Array.isArray(r.parts)&&r.parts.length===4&&r.parts.every(n=>isCount(n)&&n<=100):
      isCount(r.found)&&isCount(r.total)&&r.total>0&&r.found<=r.total&&isCount(r.misses)&&
      (r.kind==='climb'?r.total<=15:r.kind==='dozen'?r.total===12:r.total<=limits[r.kind][r.tier])&&
      (r.kind!=='climb'||isCount(r.stage)&&r.stage>=1)));
  }
  function record(kind,data,id){
    const {tier,score,parts,found,total,misses,won,assisted}=data;
    const r={kind,tier,score:Math.round(score),id};
    if(kind==='copy')r.parts=parts?.map(Math.round);
    else Object.assign(r,{found,total,misses,won,assisted});
    if(kind==='climb'){r.stage=data.stage;r.encounter=data.encounter;if(typeof data.correct==='boolean')r.correct=data.correct}
    write('graded',[r,...results()].slice(0,100));
  }
  // Transfer only completed daily attempts and permanent personal bests.
  // A new device keeps its own unsubmitted puzzles, run and current opponents.
  const saneScore=n=>isCount(n)&&n<=100?n:0;
  function milestones(){
    const copyProgress=readValue('copy33',null);
    const copy=[0,1,2].map(i=>saneScore(copyProgress?.best?.[i]));
    const scores=kind=>levels.map((_,i)=>saneScore(readValue(kind+'.best.'+i,0)));
    const spot=scores('spot'),pair=scores('pair'),dozen=scores('dozen'),endless=StageRun.checked(StageRun.status());
    if(!spot.some(Boolean))spot[1]=saneScore(bestScore('spot'));
    const daily=Object.fromEntries(Object.entries(diary()).filter(([k,d])=>k<=stamp()&&d.answers.length===5)
      .map(([k,d])=>[k,d.answers.join('')]));
    const blind=['F','M'].map(k=>{const s=summary(k);return [s.record,s.perfectSets||0]});
    if(![...copy,...spot,...pair,...dozen,endless.cleared,endless.quiz.tries,...blind.flat()].some(Boolean)&&!Object.keys(daily).length)return null;
    return {format:1,copy,spot,pair,dozen,endless,blind,daily};
  }
  function planMerge(raw){
    if(!raw||raw.format!==1)return null;
    const set=(arr,n)=>Array.isArray(arr)&&arr.length===n&&arr.every(x=>saneScore(x)===x);
    // Older format 1 saves can predate any of the double-portrait games.
    const pairScores=Object.hasOwn(raw,'pair')?raw.pair:[0,0,0,0];
    const dozenScores=Object.hasOwn(raw,'dozen')?raw.dozen:[0,0,0,0];
    const migrated=StageRun.legacy(Object.hasOwn(raw,'stages')?raw.stages:Array(12).fill(0));
    const incoming=Object.hasOwn(raw,'endless')?StageRun.checked(raw.endless):migrated;
    if(!set(dozenScores,4)||!incoming||!migrated)throw Error('双图成绩或闯关进度无效');
    if(!set(raw.copy,3)||!set(raw.spot,4)||!set(pairScores,4)||!Array.isArray(raw.blind)||raw.blind.length!==2||
       !raw.blind.every(a=>Array.isArray(a)&&a.length===2&&a.every(x=>isCount(x)&&x<=10000000))||
       !raw.daily||typeof raw.daily!=='object'||Array.isArray(raw.daily))throw Error('成绩格式无效');
    const book=diary(),now=stamp();
    let changed=false;
    for(const [day,a] of Object.entries(raw.daily)){
      if(!/^\d{4}-\d\d-\d\d$/.test(day)||!Number.isFinite(Date.parse(day))||new Date(day+'T00:00:00Z').toISOString().slice(0,10)!==day||
         typeof a!=='string'||!/^[01]{5}$/.test(a))throw Error('每日记录无效');
      if(day<=now&&!book[day]){
        book[day]={phase:'end',answers:a.split('').map(Number)};changed=true;
      }
    }
    const prior=milestones(),higher=(scores,mode)=>scores.map((v,i)=>Math.max(v,prior?.[mode][i]||0));
    const copy=higher(raw.copy,'copy'),spot=higher(raw.spot,'spot'),pair=higher(pairScores,'pair');
    const dozen=higher(dozenScores,'dozen'),endless=StageRun.combine(StageRun.status(),incoming);
    const blind=raw.blind.map((p,i)=>p.map((n,j)=>Math.max(n,prior?.blind[i][j]||0)));
    const snap={format:1,copy,spot,pair,dozen,endless,blind,daily:Object.fromEntries(Object.entries(book)
      .filter(([k,d])=>k<=now&&d.answers.length===5).map(([k,d])=>[k,d.answers.join('')]))};
    return {snap,changed:JSON.stringify(snap)!==JSON.stringify(prior),apply(){
      if(changed)write('daily',book);
      if(copy.some(Boolean))writeValue('copy33',{...readValue('copy33',{}),best:copy});
      if(endless.cleared||endless.quiz.tries)StageRun.merge(endless);
      for(const [name,arr] of [['spot',spot],['pair',pair],['dozen',dozen],['copy',copy]]){
        if(name!=='copy')arr.forEach((n,i)=>{if(n>0)writeValue(name+'.best.'+i,n)});
        const n=Math.max(...arr,bests[name],bestScore(name));
        if(n>0){bests[name]=n;writeValue('best.'+name,n)}
      }
      let updated=false;
      for(let i=0;i<2;i++)if(blindMatch.mergeRecords(i?'M':'F',...blind[i]))updated=true;
      if(updated&&arenaMode==='blind')showRound();
      nav();
    }};
  }
  function highlights(kind,history){
    const copy=kind==='copy',one=kind==='pair';
    const title=copy?'神颜复刻':one?'只差一处':kind==='dozen'?'双图找茬':'神颜找茬';
    const rows=history.filter(r=>r.kind===kind&&(!one||r.tier===3&&r.total===1)),last=rows[0];
    const button=controls('play'+kind,(last?'再挑战':'去挑战')+icon('arrow'),'textBtn');
    const high=one?saneScore(readValue('pair.best.3',0)):bests[kind];
    if(!last)return '<div class="resultRow"><b>'+title+(high?' · 最高 '+high+' 分':'')+'</b>'+button+'</div>';
    const recent=rows.filter(r=>r.tier===last.tier).slice(0,5);
    const avg=Math.round(recent.reduce((sum,r)=>sum+r.score,0)/recent.length);
    const diff=recent.length>1?last.score-recent[1].score:null;
    const score=last.score+' 分'+(diff==null?'':diff===0?' · 持平':' · '+(diff>0?'+':'')+diff);
    let detail;
    if(copy){
      const idx=last.parts.indexOf(Math.min(...last.parts));
      detail=last.parts.every(n=>n===100)?'四组全部复刻成功':'下次多看'+pairPoints[idx]+'（'+last.parts[idx]+' 分）';
    }else detail='找出 '+last.found+'/'+last.total+' 处 · 点空 '+last.misses+' 次'+(last.assisted?' · 用过救援':'');
    return '<div class="resultRow"><b>'+title+' · '+modes[kind][last.tier]+'</b>'+button+'</div>'+
      '<details class="studioNote"><summary>上次 · '+faces[last.id].name+'　'+score+'</summary>'+detail+'<br>同档近 '+recent.length+' 局均分 '+avg+'</details>';
  }
  function report(fromDaily=false){
    const stats=['F','M'].map(summary),log=diary(),day=stamp(),today=log[day];
    const hits=stats[0].hits+stats[1].hits,tests=stats[0].total+stats[1].total,record=Math.max(...stats.map(s=>s.record));
    const days=Object.values(log).filter(d=>d.answers.length===5).length;
    const week=Array.from({length:7},(_,j)=>{
      const date=stamp(j-6),r=log[date];
      const done=r?.answers.length===5;
      return '<span class="'+(done?'complete':'')+'">'+date.slice(-2)+'<b>'+(done?total(schedule(date),r):r?'…':'–')+'</b></span>';
    }).join('');
    const parts=regions.map(type=>{
      const [a,b]=stats.map(s=>s.parts[type]),wins=a[0]+b[0],n=a[1]+b[1];
      return {type,wins,n,ratio:n?wins/n:0};
    });
    const ranked=parts.filter(p=>p.n>=2).sort((a,b)=>b.ratio-a.ratio||b.n-a.n);
    const high=ranked[0],low=ranked.at(-1);
    const insight=ranked.length>1&&high.ratio>low.ratio?'目前最稳的是'+types[high.type]+'，可以多练'+types[low.type]+'。':
      tests?'多认几次不同部位，看看哪一项最准。':'先选一位擂主，下一张开始记录初选。';
    const chart=parts.map(p=>'<button data-exam="focus'+p.type+'" class="partRow"><b>'+types[p.type]+'</b><i><u style="width:'+Math.round(p.ratio*100)+'%"></u></i><span>'+(p.n?p.wins+' / '+p.n:'未测')+'</span>练习'+icon('arrow')+'</button>').join('');
    const status=today?.answers.length===5?'今日 '+total(schedule(day),today)+'/5':today?'接着答':'答题';
    const history=results();
    const current=stats[group==='F'?0:1].run,next=[5,10,20].find(n=>n>record);
    const heading=next?(group==='F'?'女生':'男生')+'组再对 '+(next-current)+' 次解锁 '+next+' 连对':'连对徽章已集齐';
    const perfect=stats.reduce((sum,s)=>sum+(s.perfectSets||0),0);
    const medals='<div class="medals"><span class="'+(perfect?'lit':'')+'" aria-label="全对组数 '+perfect+'">'+icon('crown')+'全对'+(perfect?' ×'+perfect:'')+'</span>'+
      [5,10,20].map((n,i)=>'<span class="'+(n<=record?'lit':'')+'" aria-label="'+n+' 连对'+(n<=record?'已达成':'未达成')+'">'+icon(['star','heart','crown'][i])+n+' 连对</span>').join('')+'</div>';
    const dailyMiss=today?.answers.length===5?schedule(day).filter((q,i)=>q.correct!==today.answers[i]):[];
    const missed=dailyMiss.length?'<div class="examDrills"><span>重看错题</span>'+dailyMiss.map(q=>controls('miss'+q.type,types[q.type]+icon('arrow'),'textBtn')).join('')+'</div>':'';
    const metric=(n,s)=>'<span><b>'+n+'</b>'+s+'</span>';
    const done=today?.answers.length===5;
    reportDaily=!!fromDaily||!!(done&&!tests);
    const lead=reportDaily&&done;
    const r=rematch(log);
    const revengeLink=r?controls('revisit',icon('refresh')+(r.state?.phase==='review'?(r.state.answer===r.state.correct?'复仇成功 · 看回放':'昨日再战 · 看回放'):'昨日错题复仇 · '+types[r.q.type])+icon('arrow'),'revengeLink'):'';
    const demoEntry=(!r&&!done&&!today)?controls('preview',icon('refresh')+'复仇预演'+icon('arrow'),'revengeLink'):'';
    const dailyBlock='<section class="dailyBlock"><div class="resultRow"><h3>每日认脸</h3>'+controls('daily',status+icon('arrow'),'textBtn')+'</div><div class="week">'+week+'</div><p>近七日答对题数'+(lead?'':' · 连续 '+streak(log)+' 天 · 累计 '+days+' 天')+'</p>'+missed+revengeLink+demoEntry+'</section>';
    const right=done?5-dailyMiss.length:0;
    const dailyHero=lead?'<div class="examHero dailyHero"><small>'+icon('star')+' 今日首轮 · '+(right===5?'五题全对':'每日认脸')+'</small><div class="numbers">'+metric(right+' / 5','今日认对')+metric(streak(log),'连续天数')+metric(days,'累计天数')+'</div>'+
      '<p>'+(right===5?'明天再来守住满分':'点错题，再认一次')+'</p></div>':'';
    const spotFirst=arenaMode==='spot'&&!fromDaily;
    const run=StageRun.status();
    const climb=StageRun.rankCard(run)+'<div class="resultRow"><b>随机奇遇 · 第 '+(run.cleared+1)+' 关</b>'+
      controls('playclimb',(run.cleared?'继续闯关':'去闯关')+icon('arrow'),'textBtn')+'</div>'+
      '<p class="run-recap">已过 '+run.cleared+' 关　·　最高 '+run.best+' 连胜　·　满分 '+run.perfect+' 关</p>'+StageRun.recap(run.last)+StageRun.quizLine(run.quiz,run.quizBest)+MysteryDay.card();
    const challenges='<section><h3>挑战记录</h3>'+climb+highlights('dozen',history)+highlights('spot',history)+highlights('pair',history)+highlights('copy',history)+'</section>';
    const body=header('鉴定报告',day.slice(5).replace('-',' / '))+(spotFirst?challenges:'')+(lead?dailyHero+dailyBlock:!tests?dailyBlock:'')+
      (tests||record||perfect?
      '<div class="examHero"><small>'+icon('star')+' 盲选守擂 · '+heading+'</small><div class="numbers">'+metric(tests?Math.round(hits/tests*100)+'%':'–','初选正确率')+metric(tests?hits+' / '+tests:'–','认对 / 总题')+metric(record,'最长连对')+'</div>'+medals+'<p>'+(tests?insight:'已恢复历史成就。下一次初选开始记录本机分项。')+'</p></div>':'')+
      (tests?
      '<section><div class="resultRow"><h3>盲选五官辨识</h3><small>男女组合计</small></div>'+chart+
      '<p>改选不加分，连对按组别分别计算。'+(tests>parts.reduce((s,p)=>s+p.n,0)?'部分旧成绩没有分项记录。':'')+'</p></section>':(!record&&!perfect?'<section class="blindEmpty"><div class="resultRow"><h3>盲选守擂</h3>'+controls('defend','去守擂'+icon('arrow'),'textBtn')+'</div><p>认出擂主，解锁五官辨识报告。</p></section>':''))+
      (lead||!tests?'':dailyBlock)+
      (spotFirst?'':challenges)+
      '<details class="studioNote"><summary>统计与备份</summary>分玩法统计，保留最近 100 局正赛。轻松、热身和重练不计入。<br>作品集可备份闯关进度与每日认脸成绩。神秘挑战仅存本机。</details>';
    place('report',body);
  }
  layer.addEventListener('click',e=>{
    const b=e.target.closest('[data-exam]');
    if(!b?.isConnected||b.disabled||!challenge.hidden)return;
    const cmd=b.dataset.exam;
    if(cmd==='report')return report(currentView==='exam'&&!!(exam?.day||exam?.fromDaily));
    if(cmd.startsWith('miss')&&currentView==='report'){
      const day=stamp(),d=diary()[day];
      const q=d?.answers.length===5&&schedule(day).find((p,i)=>p.type===cmd.slice(4)&&p.correct!==d.answers[i]);
      return q?retryQuestion(q):report(true);
    }
    if(cmd==='daily')return daily();
    if(cmd==='defend'){close();changeArena('blind');window.scrollTo(0,0);return}
    if(cmd==='preview')return preview();
    if(cmd==='revisit'&&currentView==='report'){
      const offer=rematch(diary());
      return offer?warm(offer,true):report(true);
    }
    if(cmd.startsWith('focus'))return drill(cmd.slice(5));
    if(cmd==='playclimb'){close();return showPairFromReport(null,'climb')}
    if(cmd==='playpair'){close();return showPairFromReport(3,'pair')}
    if(cmd==='playdozen'){
      const tier=results().find(r=>r.kind==='dozen')?.tier??1;
      close();return showPairFromReport(tier,'dozen');
    }
    if(cmd==='playcopy'||cmd==='playspot'){
      const kind=cmd.slice(4),last=results().find(r=>r.kind===kind);
      const tier=last?.tier??(kind==='spot'?1:0);
      close();return launch(kind,randomFace(kind,group,faces[last?.id]),{tier,relax:false});
    }
    if(currentView!=='exam'||!exam||stale(diary()))return;
    const {d,items}=exam;
    if(cmd==='today'&&exam.warm){
      if(exam.warm==='real'&&d.phase!=='review'){
        const state=JSON.parse(exam.base);
        write('revenge',{...state,phase:'skip'});nav();
      }
      return daily(false,true);
    }
    if(exam.warm&&d.phase==='review'&&cmd==='retry0')return retryQuestion(items[0]);
    if(d.phase==='end'&&/^match[0-4]$/.test(cmd))return launch('copy',faces[items[+cmd.at(-1)].id]);
    if(d.phase==='end'&&/^retry[0-4]$/.test(cmd)){
      const q=items[+cmd.at(-1)];
      if(exam.day||exam.fromDaily)return retryQuestion(q);
      return drill(q.type,{defender:q.id,first:q.pair.find(id=>id!==q.id)});
    }
    if(cmd==='reload')return drawExam();
    if(cmd==='again'){
      if(!exam.drill)return daily(true);
      const from=exam.fromDaily;drill(exam.drill);exam.fromDaily=from;return;
    }
    if(cmd==='hide'&&d.phase==='look')return commit({...d,phase:'choose'});
    if(/^vote[01]$/.test(cmd)&&d.phase==='choose')return commit({answers:[...d.answers,Number(cmd.at(-1))],phase:'review'});
    if(cmd==='next'&&d.phase==='review')return commit({...d,phase:d.answers.length===items.length?'end':'look'});
  });
  function update(){
    nav();
    if(currentView==='exam')stale(diary());
    if(currentView==='report')report(reportDaily);
  }
  window.addEventListener('storage',e=>{
    if(e.key===null||['daily','graded','blind.F','blind.M','revenge'].some(k=>e.key===dataPrefix+k))update();
  });
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)update()});
  function midnight(){
    const next=new Date();next.setHours(24,0,0,100);
    setTimeout(()=>{update();midnight()},Math.max(1000,next-Date.now()));
  }
  midnight();
  return {daily,drill,report,nav,record,recap,preview,milestones,planMerge};
})();
