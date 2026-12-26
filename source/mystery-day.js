// The five encounters share a seed per local date, not the campaign's route,
// gender preference, lives or streak. Only a level's first result is official.
const MysteryDay=(()=>{
  const key='mystery.day.v1';
  const rules=[
    {kind:'normal',title:'眼力热身',count:4,lives:4,level:2},
    {kind:'mystery',title:'真假神颜',count:5,lives:4,level:6},
    {kind:'focus',title:'火眼金睛',count:1,lives:2,level:10},
    {kind:'perfect',title:'完美主义',count:3,lives:1,level:14},
    {kind:'collapse',title:'神颜崩坏',count:10,lives:4,level:20}
  ];
  let memory=null,active=null;
  function stamp(){
    const d=new Date(),pad=x=>String(x).padStart(2,'0');
    return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
  }
  function schedule(day){
    let seed=Number(day.replaceAll('-',''));
    const draw=()=>{
      seed=(seed+0x6d2b79f5)|0;
      let n=Math.imul(seed^(seed>>>15),seed|1);
      n^=n+Math.imul(n^(n>>>7),n|61);
      return (n^(n>>>14))>>>0;
    };
    const pools=['F','M'].map(k=>records.filter(f=>f.id[0]===k)
      .sort((a,b)=>Number(a.id.slice(1))-Number(b.id.slice(1))));
    const first=draw()%2;
    return rules.map((spec,i)=>{
      const list=pools[(i+first)%2];
      const [face]=list.splice(draw()%list.length,1);
      return {face,seed:draw()};
    });
  }
  const blank=(guess=null)=>({mask:0,misses:0,help:false,guess});
  const fresh=day=>({day,index:0,attempt:0,results:[],progress:blank()});
  const validGuess=x=>x===null||['A','B','skip'].includes(x);
  function check(s,day){
    if(!s||s.day!==day||!isCount(s.index)||s.index>5||!isCount(s.attempt)||
       s.index===5&&s.attempt||!Array.isArray(s.results)||s.results.length!==s.index+(s.attempt?1:0))return false;
    if(!s.results.every(r=>r&&isCount(r.score)&&r.score<=100&&typeof r.won==='boolean'&&
       (r.correct===null||typeof r.correct==='boolean')))return false;
    const p=s.progress,r=rules[s.index];
    return !r||p&&isCount(p.mask)&&p.mask<(1<<r.count)-1&&isCount(p.misses)&&p.misses<r.lives&&
      typeof p.help==='boolean'&&validGuess(p.guess)&&(!p.guess||r.kind==='mystery');
  }
  function read(day=stamp()){
    const s=memory||readValue(key,null);
    return check(s,day)?s:fresh(day);
  }
  function put(s){
    memory=writeValue(key,s)?null:s;
    refresh();
  }
  const sum=s=>s.results.reduce((n,r)=>n+r.score,0);
  function cardBody(s){
    const end=s.index===5,started=s.index||s.attempt||s.progress.mask||s.progress.misses;
    const sub=end?'今日 '+sum(s)+' 分 · 明天换新题':started?'第 '+(s.index+1)+' 关 · '+rules[s.index].title:'今日同题 · 五关连闯';
    return '<span class="md-gem">'+icon('crown')+'</span><span><b>每日神秘挑战</b><small>'+sub+
      '</small></span><strong>'+(end?'看战报':started?'继续':'开挑战')+icon('arrow')+'</strong>';
  }
  function card(){return homeBtn('mysteryDay',cardBody(read()),'md-entry')}
  function refresh(){
    const body=cardBody(read());
    for(const btn of document.querySelectorAll('.md-entry')){
      if(btn.dataset.message===body)continue;
      btn.dataset.message=body;btn.innerHTML=body;
    }
  }

  function open(){
    if(active)return;
    const modal=document.createElement('dialog');
    modal.className='md-dialog';
    modal.setAttribute('aria-label','每日神秘挑战');
    modal.innerHTML='<div class="day-board"></div><div class="md-tip" role="status" hidden></div>';
    const host=modal.firstElementChild,tip=modal.lastElementChild;
    const scroll=document.body.style.overflow;
    document.body.append(modal);modal.showModal();
    document.body.style.overflow='hidden';
    let dispose=null,token=0,timer,practice=null,day=stamp();
    const state=()=>practice||read(day);
    function toast(message){
      clearTimeout(timer);tip.textContent=message;tip.hidden=false;
      timer=setTimeout(()=>tip.hidden=true,2000);
    }
    function clear(){
      token++;dispose?.();dispose=null;
      modal.querySelector('.md-status')?.remove();
      modal.scrollTop=0;
    }
    function exit(){
      if(!active)return;
      clear();clearTimeout(timer);modal.close();modal.remove();
      document.body.style.overflow=scroll;active=null;refresh();
    }
    modal.addEventListener('cancel',e=>{e.preventDefault();exit()});
    modal.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation()});
    function rows(s){
      return '<ol class="md-rows">'+rules.map((r,i)=>{
        const rec=s.results[i],selected=i===s.index;
        const tag=rec?(rec.won?(rec.score===100?'满分':'首过'):'重试'):'';
        const note=r.kind==='mystery'&&rec?(rec.correct===null?'未猜':rec.correct?'猜中原图':'猜错原图'):r.count+' 处';
        return '<li'+(selected?' aria-current="step"':'')+'><em>0'+(i+1)+'</em><b>'+r.title+
          '</b><small>'+note+'</small><span>'+(rec?tag+' · '+rec.score+' 分':selected?'挑战中':'待解锁')+'</span></li>';
      }).join('')+'</ol>';
    }
    function status(){
      if(syncDate())return;
      const s=state();
      if(s.index===5)return show();
      const panel=document.createElement('dialog');
      panel.className='md-status';
      panel.setAttribute('aria-label','今日关卡进度');
      panel.innerHTML='<h2>'+(practice?'五关重练':'每日神秘挑战')+'</h2>'+rows(s)+
        '<p>每关只计第一次得分。失手可以重试，过关后继续。'+(practice?'重练不影响今日成绩。':'每日零点换题，不影响闯关连胜。')+
        '</p><button type="button" class="primary" data-md-continue>继续第 '+(s.index+1)+' 关</button>';
      panel.querySelector('button').onclick=()=>panel.close();
      panel.addEventListener('close',()=>panel.remove(),{once:true});
      modal.append(panel);panel.showModal();
    }
    function summary(s){
      const total=sum(s),wins=s.results.filter(r=>r.won).length,official=practice?read(day):s;
      const title=total===500?'全场满分':wins===5?'一战全胜':'五关全通';
      host.innerHTML='<section class="md-summary"><div class="md-kicker">'+icon('star')+
        day.slice(5).replace('-',' / ')+'　'+(practice?'重练战报':'每日神秘挑战')+icon('star')+'</div>'+
        '<div class="md-hero">'+icon('crown')+'<h2>'+title+'</h2><strong>'+total+'</strong> / 500 分'+
        '<small>首次过关 '+wins+' / 5　·　满分 '+s.results.filter(r=>r.score===100).length+' 关</small></div>'+
        rows(s)+'<p>'+(practice?'今日首轮 '+sum(official)+' 分，重练不改分。':'每关取首次得分，明天零点更新。')+
        '</p><div class="md-buttons"><button class="secondary" data-md-replay>'+icon('refresh')+
        '重练五关</button><button class="primary" data-md-close>完成</button></div></section>';
      host.querySelector('[data-md-close]').onclick=exit;
      host.querySelector('[data-md-replay]').onclick=()=>{practice=fresh(day);show()};
      host.querySelector('[data-md-close]').focus({preventScroll:true});
    }
    function syncDate(){
      if(stamp()===day)return false;
      day=stamp();practice=null;show();toast('新的一天，已换成今日五关');
      return true;
    }
    async function show(){
      if(!active||syncDate())return;
      clear();
      const s=state(),i=s.index,id=token,attempt=s.attempt;
      if(i===5)return summary(s);
      const {face,seed}=schedule(day)[i],{level,...spec}=rules[i];
      const live=()=>id===token&&modal.open;
      const stale=()=>{
        if(!live()||day!==stamp())return true;
        const v=state();return v.index!==i||v.attempt!==attempt;
      };
      const storeRun=v=>{if(practice)practice=v;else put(v)};
      const daily={
        index:i+1,level,spec:{...spec,rest:false},seed,practice:!!practice,
        progress:()=>({...state().progress}),stale,status,
        retrying:attempt>0,
        firstScore:()=>read(day).results[i]?.score??null,
        save(change){
          if(stale())return false;
          const v=state(),p=v.progress;
          const next={...p,...change,mask:p.mask|change.mask,misses:Math.max(p.misses,change.misses??0),
            help:p.help||!!change.help,guess:p.guess||change.guess||null};
          if(!check({...v,progress:next},day))return false;
          if(p.mask!==next.mask||p.misses!==next.misses||p.help!==next.help||p.guess!==next.guess)
            storeRun({...v,progress:next});
          return true;
        },
        settle({won,score,correct}){
          if(stale()||!isCount(score)||score>100)return false;
          const v=state(),results=v.results.slice();
          if(!results[i])results.push({score,won,correct:typeof correct==='boolean'?correct:null});
          storeRun({...v,results,index:i+(won?1:0),attempt:won?0:attempt+1,
            progress:blank(won?null:v.progress.guess)});
          return true;
        }
      };
      host.innerHTML='<div class="md-loading" role="status">'+icon('mark')+'正在准备今日人像…</div>';
      try{
        const api=await makeRound('climb',face,null,live,false);
        if(!live())return;
        if(stale())return show();
        dispose=window.startSpot(host,{...api,paired:true,home:false,daily,exit,next:show,
          finish:()=>{},edit:()=>{},toast});
        if(host.querySelector('[data-spot-state="error"]'))throw new Error('daily picture');
        const heading=host.querySelector('.spot-heading');
        const progress=document.createElement('div');
        progress.className='md-progress';
        progress.setAttribute('aria-label','第 '+(i+1)+' 关，共 5 关');
        progress.innerHTML=rules.map((_,j)=>'<i class="'+(j<i?'done':j===i?'here':'')+'"></i>').join('');
        heading.append(progress);
        const label=document.createElement('div');
        label.className='md-rule';
        label.textContent=practice?'五关重练 · 不改变今日计分':
          attempt?'今日计分 '+s.results[i].score+' 分 · 本次练习':'每关只记首次得分 · 可重试过关';
        host.querySelector('.spot-body').append(label);
        modal.scrollTop=0;
      }catch{
        if(!live())return;
        dispose?.();dispose=null;
        host.innerHTML='<div class="md-loading">人像加载失败<button class="primary">重新加载</button><button class="secondary">返回</button></div>';
        host.querySelector('.primary').onclick=show;host.querySelector('.secondary').onclick=exit;
      }
    }
    active={syncDate,update(){
      if(syncDate()||practice||!host.querySelector('[data-spot-state="play"]'))return;
      if(dispose?.stale?.()){show();toast('已同步今日进度')}
      else dispose?.refresh?.();
    }};
    show();
  }
  window.addEventListener('storage',e=>{
    if(e.key===dataPrefix+key||e.key===null){refresh();active?.update()}
  });
  function rollover(){refresh();active?.syncDate()}
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)rollover()});
  setInterval(rollover,60000);
  return {open,card,refresh};
})();
