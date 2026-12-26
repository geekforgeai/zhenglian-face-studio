// A run stores totals, never an ever-growing list of puzzles. Only a fresh
// attempt at the frontier can change its streak, even across portrait groups.
const StageRun=(()=>{
  const key='endless.v3',names=['新锐','敏锐','慧眼','鉴赏家','鉴定师','鉴定大师'];
  const medals=[3,5,10,20,50,100];
  const stars=s=>s===100?3:s===98?2:s===96||s===94||s===92?1:0;
  let fallback=null;
  function legacy(arr){
    if(!Array.isArray(arr)||arr.length!==12)return null;
    let cleared=0,total=0,perfect=0;
    for(const score of arr){
      if(score===0)continue;
      if(score===92||!stars(score)||arr[cleared]===0)return null;
      cleared++;total+=stars(score);
      if(score===100)perfect++;
    }
    return checked({cleared,stars:total,perfect,best:0,streak:0});
  }
  function checked(v){
    if(!v||typeof v!=='object'||Array.isArray(v))return null;
    const {cleared,stars,perfect,best,streak}=v;
    if(![cleared,stars,perfect,best,streak].every(isCount)||
       !Number.isSafeInteger(3*cleared)||perfect>cleared||best>cleared||streak>best||
       stars<cleared+2*perfect||stars>cleared*2+perfect)return null;
    const shield=v.shield===undefined?false:v.shield;
    if(typeof shield!=='boolean'||shield&&streak<5)return null;
    const quiz=v.quiz===undefined?{tries:0,hits:0,chain:0,record:0}:v.quiz;
    if(!quiz||![quiz.tries,quiz.hits,quiz.chain,quiz.record].every(isCount)||
       quiz.hits>quiz.tries||quiz.chain>quiz.record||quiz.record>quiz.hits)return null;
    const quizBest=v.quizBest===undefined?quiz.record:v.quizBest;
    if(!isCount(quizBest)||quizBest<quiz.record||quizBest>quiz.tries)return null;
    const validPart=(a,limit)=>a&&[a.n,a.stars,a.perfect].every(isCount)&&a.n<=limit&&
      a.perfect<=a.n&&a.stars>=a.n+2*a.perfect&&a.stars<=a.n*2+a.perfect&&a.stars<=stars&&a.perfect<=perfect;
    const part=v.part===undefined?{n:0,stars:0,perfect:0}:v.part,last=v.last??null;
    if(!validPart(part,cleared%10)||last!==null&&(!validPart(last,10)||!last.n||
        !isCount(last.end)||!last.end||last.end%10||last.end>cleared))return null;
    const list=v=>Array.isArray(v)&&v.length===5&&v.every(isCount)?v.slice():[0,0,0,0,0];
    const block=a=>({n:a.n,stars:a.stars,perfect:a.perfect,seen:list(a.seen),missed:list(a.missed),delta:Number.isInteger(a.delta)&&Math.abs(a.delta)<=30?a.delta:null});
    return {cleared,stars,perfect,best,streak,shield,quizBest,
      quiz:{tries:quiz.tries,hits:quiz.hits,chain:quiz.chain,record:quiz.record},
      part:block(part),last:last?{...block(last),end:last.end}:null};
  }
  function status(){
    const data=fallback||readValue(key,null),current=checked(data);
    if(current&&isCount(data.attempt))return {...current,attempt:data.attempt};
    // Read old records once. A V3.18 tab may still write its shorter schema.
    const prior=readValue('endless.v2',null);
    const old=checked(prior)?prior:readValue('endless.v1',null),past=checked(old);
    const from=past||legacy(readValue('stages.v1',null))||legacy(Array(12).fill(0));
    const next={...from,attempt:past&&isCount(old.attempt)?old.attempt:0};
    save(next);
    return next;
  }
  function save(data){
    fallback=writeValue(key,data)?null:data;
  }
  const resolve=()=>status().cleared+1;
  const difficulty=n=>(n-1)/(n+19);
  function chapter(n){
    const d=difficulty(n);
    return d<.25?0:d<.55?1:d<.81?2:3;
  }
  // Generate one short section at a time. A local route seed keeps the rules
  // identical after reloads, retries and switches between portrait groups.
  let route;
  function routeSeed(){
    if(route!==undefined)return route;
    const saved=readValue('adventure.route',null);
    if(isCount(saved)&&saved<4294967296)return route=saved;
    route=Math.floor(Math.random()*4294967296);
    writeValue('adventure.route',route);
    return route;
  }
  const labels={normal:'普通关',focus:'火眼金睛',twins:'双胞胎',mystery:'真假神颜',perfect:'完美主义',collapse:'神颜崩坏'};
  function plan(n){
    const section=Math.floor((n-1)/20);
    let seed=(routeSeed()^Math.imul(section+1,0x9e3779b9)^Math.floor(section/4294967296))>>>0;
    function draw(max){
      seed=(Math.imul(1664525,seed)+1013904223)>>>0;
      return Math.floor(seed/4294967296*max);
    }
    // Each block has one mystery at 3..5. Jitter is independent across
    // blocks, so any two are 8..12 stages apart. The first run avoids
    // zero-tolerance rounds until players have met both puzzle sizes.
    const deck=['twins','focus','perfect'];
    if(draw(2))[deck[0],deck[1]]=[deck[1],deck[0]];
    if(section>0){
      const j=draw(3);[deck[2],deck[j]]=[deck[j],deck[2]];
    }
    const slots={10:'collapse',20:'collapse'};
    const first=section===0?1:1+draw(2);
    let cursor=0;
    for(let half=0;half<2;half++){
      const offset=half*10,seat=3+draw(3),count=half?3-first:first;
      slots[offset+seat]='mystery';
      const options=[];
      for(let x=section===0&&!half?seat+2:2;x<=8;x++){
        if(Math.abs(seat-x)<2)continue;
        if(count===1){options.push([x]);continue}
        for(let y=x+2;y<=8;y++)if(Math.abs(seat-y)>=2)options.push([x,y]);
      }
      for(const pos of options[draw(options.length)])slots[offset+pos]=deck[cursor++];
    }
    let last=0;
    for(let i=1;i<=20;i++){
      const number=20*section+i,kind=slots[i]||'normal';
      const rest=kind==='normal'&&number>1&&(i===1||!!slots[i-1]);
      let lives=4,count;
      if(kind==='focus'){count=1;lives=2}
      else if(kind==='twins'){count=3;lives=3}
      else if(kind==='perfect'){count=Math.min(5,3+section);lives=1}
      else if(kind==='collapse')count=number===10?10:number===20?11+draw(2):number===30?12+draw(3):13+draw(3);
      else{
        const [low,high]=number<=5?[3,5]:number<=15?[4,7]:number<=30?[5,9]:number<=50?[5,10]:[4,11];
        const max=kind==='mystery'?(number<=5?4:6):rest?low+1:high;
        const choices=[];
        for(let v=low;v<=max;v++){
          if(v!==last&&!(v===3&&slots[i+1]==='twins')&&!(v===Math.min(5,3+section)&&slots[i+1]==='perfect'))choices.push(v);
        }
        count=number===1?3:choices.length?choices[draw(choices.length)]:last===low?low+1:low;
      }
      if(n===number)return {kind,count,lives,rest,title:labels[kind]};
      last=count;
    }
  }
  function preview(n){
    let at=n;
    while(at<n+10&&plan(at).kind==='normal')at++;
    return {at,...plan(at)};
  }
  function settle(stage,attempt,won,score,detail={}){
    const s=status();
    if(stage!==s.cleared+1||s.attempt!==attempt||(won&&(!stars(score)||score===92&&!detail.help)))return null;
    // The first submitted portrait owns the quiz across both groups.
    const locked=board(s).locked;
    if(locked&&detail.face!==locked.id)return null;
    const correct=locked?locked.guess==='skip'?undefined:locked.guess===(locked.seed>=2147483648?'B':'A'):detail.correct;
    if(typeof correct==='boolean'&&plan(stage).kind==='mystery'){
      const q=s.quiz;
      q.tries++;
      if(correct){q.hits++;q.chain++;q.record=Math.max(q.record,q.chain)}
      else q.chain=0;
      s.quizBest=Math.max(s.quizBest,q.record);
    }
    for(const point of detail.points||[]){
      const slot=({eye:0,brow:0,nose:1,mouth:2,mark:4})[point.group]??3;
      s.part.seen[slot]++;
      if(!point.found)s.part.missed[slot]++;
    }
    if(won){
      s.cleared++;s.stars+=stars(score);s.streak++;
      s.best=Math.max(s.best,s.streak);
      s.part.n++;s.part.stars+=stars(score);
      if(score===100){s.perfect++;s.part.perfect++}
      if(stage%10===0){
        const delta=s.last?.n===10&&s.part.n===10?s.part.stars-s.last.stars:null;
        s.last={...s.part,end:stage,delta};
        s.part={n:0,stars:0,perfect:0,seen:[0,0,0,0,0],missed:[0,0,0,0,0],delta:null};
      }
      if(s.streak%5===0)s.shield=true;
      s.attempt=0;
    }else{
      if(s.shield)s.shield=false;
      else s.streak=0;
      s.attempt++;
    }
    save(s);
    return s;
  }
  function combine(a,b){
    a=checked(a);b=checked(b);
    if(!a||!b)throw Error('闯关成绩无效');
    // Never restore spent protection at the same frontier or add duplicates.
    const live=b.cleared>a.cleared?b:a;
    const result=b.cleared>a.cleared||b.cleared===a.cleared&&b.stars>a.stars?b:a;
    // A backup may share a prefix: never add the two sets of guesses.
    const quiz=b.quiz.tries>a.quiz.tries||b.quiz.tries===a.quiz.tries&&b.quiz.hits>a.quiz.hits?b.quiz:a.quiz;
    const quizBest=Math.max(a.quizBest,b.quizBest);
    return {...result,best:Math.max(a.best,b.best),streak:live.streak,shield:live.shield,quiz,quizBest};
  }
  function merge(incoming){
    const local=status(),v=combine(local,incoming);
    save({...v,attempt:v.cleared>local.cleared?0:local.attempt});
  }
  // One small checkpoint per group. They share this stage's lives, but each
  // portrait keeps its own seed and up to 15 repair bits. A settlement changes
  // either cleared or attempt and makes the previous checkpoint obsolete.
  let localBoard=null;
  function board(s=status()){
    const v=localBoard||readValue('flip.board.1',null);
    const out={cleared:s.cleared,attempt:s.attempt,misses:0,help:false};
    if(v?.cleared!==s.cleared||v.attempt!==s.attempt)return out;
    const rules=plan(s.cleared+1);
    out.help=v.help===true;
    if(isCount(v.misses)&&v.misses<rules.lives)out.misses=v.misses;
    for(const k of ['F','M']){
      const a=v[k];
      if(a&&typeof a.id==='string'&&a.id[0]===k&&Object.hasOwn(faces,a.id)&&
         isCount(a.seed)&&a.seed<4294967296&&isCount(a.mask)&&a.mask<(1<<rules.count)-1)
        out[k]={id:a.id,seed:a.seed,mask:a.mask,guess:['A','B','skip'].includes(a.guess)?a.guess:null};
    }
    if(rules.kind==='mystery'&&['F','M'].includes(v.lock)&&out[v.lock]?.guess)
      out.locked=out[v.lock];
    return out;
  }
  function checkpoint(s,id,seed,mask,misses,guess=null,help=false){
    const current=status();
    if(s.cleared!==current.cleared||s.attempt!==current.attempt)return;
    const v=board(current);
    if(v.locked&&(v.locked.id!==id||v.locked.seed!==seed||v.locked.guess!==guess))return false;
    if(guess&&plan(s.cleared+1).kind==='mystery')v.lock=id[0];
    delete v.locked;
    const was=v[id[0]];
    if(was?.id===id&&seed===was.seed)mask|=was.mask;
    v[id[0]]={id,seed,mask,guess};
    v.misses=Math.max(v.misses,misses);
    v.help=v.help||help;
    localBoard=writeValue('flip.board.1',v)?null:v;
    return true;
  }
  const shieldIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 3.8 5.6v5.8c0 4.7 3.8 8.5 8.2 10.6 4.4-2.1 8.2-5.9 8.2-10.6V5.6Z"/><path d="m8 12 2.6 2.6 5.4-5.4"/></svg>';
  const tiers=[[0,'审美新手'],[10,'细节侦探'],[20,'识颜高手'],[30,'神颜鉴赏家'],[50,'首席鉴定师'],[100,'神颜鉴定大师'],[200,'神颜鉴定王'],[500,'传奇鉴定王']];
  function rank(s){
    let i=tiers.length-1;
    while(i>0&&s.cleared<tiers[i][0])i--;
    const [base,name]=tiers[i],next=tiers[i+1];
    return {name,base,next,pct:next?100*(s.cleared-base)/(next[0]-base):100};
  }
  function rankCard(s){
    const {name,pct,next}=rank(s);
    const label=next?'再过 '+(next[0]-s.cleared)+' 关 · '+next[1]:'最高段位 · 已过 '+s.cleared+' 关';
    return '<div class="flip-rank"><b>'+icon('crown')+name+'</b><span>'+label+'</span><i><em style="width:'+pct+'%"></em></i></div>';
  }
  function finding(r){
    const names=['眉眼','鼻部','唇部','轮廓','皮肤细节'];
    const n=Math.max(...r.missed),i=r.missed.indexOf(n);
    const finds=r.seen.map((v,j)=>v-r.missed[j]),top=Math.max(...finds);
    const hint=n?'漏得最多 · '+names[i]+' '+n+' 处':top?'找到最多 · '+names[finds.indexOf(top)]+' '+top+' 处':'';
    const delta=r.delta===null?'':r.delta===0?'和上轮持平':'比上轮'+(r.delta>0?'多 ':'少 ')+Math.abs(r.delta)+' 星';
    return hint||delta?'<p class="flip-finding"><span>'+hint+'</span><span>'+delta+'</span></p>':'';
  }
  function recap(r){
    if(!r)return '';
    const ratio=r.stars/(3*r.n);
    const title=r.n<10?(ratio===1?'全部满星':'鉴定完成'):ratio===1?'十关满星':ratio>=.85?'高分通关':ratio>=.6?'稳稳过关':'十关突破';
    const label=r.n===1?r.end+' 关 · 本关战报':(r.end-r.n+1)+'–'+r.end+' 关 · 阶段战报';
    return '<div class="king-recap"><div><small>第 '+label+'</small><b>'+title+'</b></div>'+
      '<div><strong>★ '+r.stars+' / '+(r.n*3)+'</strong><span>满分 '+r.perfect+' 关</span></div>'+finding(r)+'</div>';
  }
  function quizLine(q,best){
    return '<div class="king-quiz"><b>真假神颜</b><strong>'+(q.tries?Math.round(100*q.hits/q.tries)+'%':'待挑战')+'</strong>'+
      '<span>'+(q.tries?'猜中 '+q.hits+' / '+q.tries+'　·　当前 '+q.chain+' 连中　·　最高 '+best+' 连中':'先猜原图，再找不同。猜错不扣机会。')+'</span></div>';
  }
  function reward(s){
    const i=medals.indexOf(s.streak);
    const parts=[];
    if(s.cleared%10===0)parts.push(rank(s).base===s.cleared?'晋升 · '+rank(s).name:'突破 '+s.cleared+' 关');
    if(i>=0)parts.push(s.streak+' 连胜'+(parts.length?'':' · '+names[i]));
    if(!parts.length&&s.streak%5===0)parts.push(s.streak+' 连胜');
    return parts.join('　');
  }
  function select(practice,go){
    const s=status();
    const panel=document.createElement('dialog');
    panel.className='stage-map';
    panel.setAttribute('aria-label','随机奇遇成就');
    const target=preview(s.cleared+1);
    const next=medals.find(t=>s.best<t);
    const left=5-s.streak%5;
    const goal=next&&next-s.streak<=left?'再赢 '+(next-s.streak)+' 关，解锁「'+names[medals.indexOf(next)]+'」':
      !s.shield?'再赢 '+left+' 关，获得连胜护盾':'再过 '+(10-s.cleared%10)+' 关，揭晓阶段战报';
    const items=medals.map((n,i)=>{
      const done=s.best>=n;
      return '<li class="'+(done?'earned':'')+'" aria-label="'+names[i]+'，'+n+' 连胜，'+(done?'已解锁':'未解锁')+'">'+
       '<div>'+icon(done?'crown':'trophy')+'<b>'+n+' 连胜</b></div><span>'+names[i]+'</span></li>';
    }).join('');
    panel.innerHTML='<div class="stage-map-title"><h2>鉴定段位</h2><button aria-label="关闭成就" data-stage-close>×</button></div>'+
      rankCard(s)+'<div class="stage-tally"><b>已过 '+s.cleared+' 关</b><span>★ '+s.stars+'　满分 '+s.perfect+' 关</span></div>'+
      '<div class="run-line"><b>当前 '+s.streak+' 连胜</b><span>最高 '+s.best+' 连胜</span></div>'+
      '<ul class="run-medals">'+items+'</ul>'+
      '<strong class="run-goal">'+goal+'</strong>'+
      '<div class="king-safe">'+shieldIcon+'<b>'+(s.shield?'连胜护盾已就绪':'每 5 连胜获得护盾')+'</b><span>'+(s.shield?'可抵一次断连':'最多存 1 次')+'</span></div>'+
      '<p class="run-clue">第 '+target.at+' 关 · '+target.title+'　'+target.count+' 处不同</p>'+
      '<details class="rank-rules"><summary>计分与求助</summary><p>满分 3 星。点错或求助减 1 星，通关至少 1 星。最后一处等 15 秒可求助。</p><p>竞猜后锁定本局人像。护盾保留连胜，本关仍需重试。</p></details>'+
      '<button class="primary" data-stage-continue>'+(practice?'返回练习':'继续第 '+(s.cleared+1)+' 关')+'</button>';
    panel.addEventListener('click',e=>{
      if(!e.target.closest('button')&&e.target!==panel)return;
      panel.close();
      if(!practice&&e.target.closest('[data-stage-continue]'))go();
    });
    panel.addEventListener('close',()=>panel.remove(),{once:true});
    document.body.append(panel);panel.showModal();
  }
  return {plan,preview,rank,rankCard,recap,quizLine,shieldIcon,status,board,checkpoint,legacy,checked,merge,combine,resolve,chapter,difficulty,settle,stars,reward,select};
})();

function pairTabs(mode){
  const names=[['climb','随机奇遇'],['dozen','自选难度'],['pair','只差一处']];
  return '<div class="pair-tabs" role="group" aria-label="双图玩法">'+names.map(([id,label])=>
    '<button data-go="'+id+'" aria-pressed="'+(id===mode)+'">'+(id==='climb'?icon('trophy'):'')+label+'</button>').join('')+'</div>';
}
