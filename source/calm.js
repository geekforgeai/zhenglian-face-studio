// Page navigation is outside the board. Hidden games remain mounted in their
// original slots so returning never generates a new picture or resets lives.
const calmUI=window.calmUI=(()=>{
  const hub=$('#hub'),head=$('#calmHead'),title=$('#calmTitle'),action=$('#calmAction');
  const board=()=>document.querySelector('#homeSpot .spot-game');
  const paths={
    spot:'M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M7.5 10.5h6m-3-3v6',
    single:'M6 3h12q2 0 2 2v14q0 2-2 2H6q-2 0-2-2V5q0-2 2-2M9 10v.5m6-.5v.5M9 15q3 3 6 0',
    dozen:'M10 4H4Q2 4 2 6v12q0 2 2 2h6ZM14 4h6q2 0 2 2v12q0 2-2 2h-6Z',
    pair:'M12 1v5M12 18v5M1 12h5m12 0h5M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    classic:'M6 18a9 9 0 1 0 0-12q-6 6 0 12M9 9v1m6-1v1M8 14q4 5 8 0',
    blind:'M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M4 3l16 18',
    daily:'M7 3v4m10-4v4M3 10h18M6 5h12q3 0 3 3v10q0 3-3 3H6q-3 0-3-3V8q0-3 3-3M8 15l3 3 5-5',
    mysteryDay:'M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3ZM19 1v5m-2.5-2.5h5',
    report:'M4 20V9m8 11V4m8 16v-8',
    free:'M12 3C4 3 4 8 5 14q1 5 7 8 6-3 7-8C20 8 20 3 12 3M8 10h1m6 0h1M10 16q2 1.5 4 0',
    copy:'M10 8h8q3 0 3 3v7q0 3-3 3h-7q-3 0-3-3v-7q0-3 2-3M5 16q-2 0-2-3V6q0-3 3-3h7q3 0 3 2',
    gallery:'M4 3h16q1 0 1 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 1-2M3 16l5-5 4 5 5-6 4 4M9 7h.5',
    taste:'M3 6h11m4 0h3M3 12h3m4 0h11M3 18h9m4 0h5M14 4v4M9 10v4M13 16v4',
    more:'M4 12h.1M12 12h.1M20 12h.1',
    tick:'M5 12l4 4L20 5'
  };
  const glyph=k=>paths[k]?'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[k]+'"/></svg>':icon(k);
  const labels={
    spot:['闯关找茬','spot',1],dozen:['双图自选','dozen',2],pair:['只差一处','pair',3],single:['单图找茬','single',4],
    blind:['盲选守擂','blind',5],classic:['轻松模式','classic',6],
    mysteryDay:['每日神秘挑战','mysteryDay',8],daily:['每日认脸','daily',9],
    free:['自由捏脸','free',11],copy:['神颜复刻','copy',12],photo:['上传照片','camera',13],gallery:['神颜图鉴','gallery',14],
    works:['作品集','album',21],favorites:['我的收藏','heart',22],rank:['鉴定段位','trophy',23],report:['鉴定报告','report',24],taste:['我的偏好','taste',25]
  };
  function tab(name){
    hub.dataset.tab=name;
    for(const b of hub.querySelectorAll('[data-hub-tab]'))b.setAttribute('aria-pressed',String(name===b.dataset.hubTab));
    hub.querySelector('.hub-list').scrollTop=0;
  }
  function populate(){
    const current=arenaMode==='spot'?({climb:'spot',pair:'pair',dozen:'dozen',spot:'single'})[spotFormat]:arenaMode;
    for(const b of hub.querySelectorAll('button[data-go],[data-hub-rank]')){
      const key=b.hasAttribute('data-hub-rank')?'rank':b.dataset.go;
      if(!labels[key])continue;
      const [name,mark,i]=labels[key];
      b.classList.add('hub-line');
      b.dataset.category=i<10?'games':i<20?'make':'mine';
      b.style.order=i;
      b.setAttribute('aria-label',name);
      b.toggleAttribute('data-selected',key===current);
      b.classList.toggle('hub-start',[1,5,8,11,21].includes(i));
      b.classList.toggle('hub-end',[4,6,9,14,25].includes(i));
      // Keep existing data bindings (counts, favourites and lazy previews).
      const hint=key==='mysteryDay'?b.querySelector('small')?.textContent:
         key==='rank'?StageRun.rank(StageRun.status()).name:
         key==='gallery'?'308 人':key==='works'?$('#workCount')?.textContent:
         key==='free'&&recentFace(group)?'续捏'+recentFace(group).name:
         key==='copy'?b.querySelector('[data-sub=copy]')?.textContent.replace('挑战或练习',''):
         key==='daily'?b.querySelector('small')?.textContent:'';
      b.querySelector('.hub-content')?.remove();
      const label=document.createElement('span');label.className='hub-content';
      label.innerHTML=glyph(mark)+'<b></b><small></small>'+(key===current?glyph('tick'):icon('arrow'));
      label.querySelector('b').textContent=name;
      label.querySelector('small').textContent=hint||'';
      b.append(label);
    }
  }
  function open(name='games'){
    if(hub.open)return;
    populate();tab(name);hub.showModal();
    hub.querySelector('.hub-list').scrollTop=0;
  }
  function sync(){
    const g=board(),d=g?.dataset||{};
    const play=d.spotState==='play',course=d.pairMode==='climb';
    const tierable=arenaMode==='spot'&&g&&(d.pairMode==='dozen'||d.spotMode==='spot');
    const challenge=arenaMode==='spot';
    const film=d.reversal==='show';
    let caption=arenaMode==='blind'?'盲选守擂':arenaMode==='classic'?'轻松模式':
      film?'揭晓':d.spotAttempt==='practice'?'同题练习':
      course?(d.reversal==='choose'?'真假神颜':'第 '+d.stageNumber+' 关'):
      d.pairMode==='pair'?'只差一处':d.pairMode==='dozen'?'双图找茬':g?'单图找茬':'正脸挺好的';
    title.textContent=caption;
    title.disabled=!(tierable&&(play||d.spotState==='result'));
    if(!title.disabled)title.insertAdjacentHTML('beforeend','<span>'+d.spotLevel+'</span>'+icon('arrow'));
    head.dataset.phase=film?'film':d.spotState||'';
    document.body.classList.toggle('calm-film',!!film&&challenge);
    $('#studio').classList.toggle('in-film',!!film&&challenge);
    action.hidden=false;action.dataset.kind='';
    if(!challenge){
      action.dataset.kind='group';action.innerHTML=(group==='F'?'女生':'男生')+icon('arrow');
      action.setAttribute('aria-label','切换人物');
    }else if(film||!g||d.spotState==='reveal'||d.reversal==='choose'){
      action.hidden=true;
    }else if(d.spotState==='result'){
      action.dataset.kind='tools';
      const recap=g.querySelector('.king-recap');
      action.innerHTML=(recap?'战报':'')+glyph('more');
      action.setAttribute('aria-label',recap?'战报和更多操作':'更多操作');
    }else if(course){
      const s=StageRun.status();
      action.dataset.kind='rank';action.innerHTML=(s.shield?StageRun.shieldIcon:icon('trophy'))+(s.streak||'');
      action.setAttribute('aria-label','连胜 '+s.streak+'，查看鉴定段位'+(s.shield?'，护盾可用':''));
    }else{
      action.dataset.kind='swap';action.innerHTML=icon('refresh');action.setAttribute('aria-label','换张脸');
    }
  }
  function sheet(name,items,detail=''){
    const panel=document.createElement('dialog');
    panel.className='calm-sheet';panel.setAttribute('aria-label',name);
    panel.innerHTML='<h2>'+name+'</h2>'+detail+'<div class="calm-options"></div><button class="calm-cancel">取消</button>';
    const box=panel.querySelector('.calm-options');
    for(const [label,fn,on] of items){
      const b=document.createElement('button');
      b.textContent=label;
      if(on)b.insertAdjacentHTML('beforeend',glyph('tick'));
      b.onclick=()=>{panel.close();fn()};
      box.append(b);
    }
    panel.querySelector('.calm-cancel').onclick=()=>panel.close();
    panel.onclick=e=>{if(e.target===panel)panel.close()};
    panel.addEventListener('close',()=>panel.remove(),{once:true});
    document.body.append(panel);panel.showModal();
  }
  function tiers(){
    const g=board();if(!g)return;
    const list=[...g.querySelectorAll('[data-spot-tier]')].map(b=>[b.firstChild.textContent,()=>b.click(),b.getAttribute('aria-pressed')==='true']);
    sheet('选择难度',list);
  }
  function tools(g){
    const actions=[['看侧脸','.spot-side'],['看漏点','.spot-review'],['同题练习','.spot-retry'],['去捏同款','.spot-edit']];
    const items=actions.filter(([,key])=>!g.querySelector(key).hidden).map(([label,key])=>{
      const b=g.querySelector(key);
      return [b.querySelector('span')?.textContent||label,()=>b.click()];
    });
    if(g.dataset.pairMode==='climb')items.push(['鉴定段位',rank]);
    const strip=g.querySelector('.king-finish')?.outerHTML||'';
    sheet('本局回顾',items,strip);
  }
  function rank(){
    StageRun.select(false,()=>showPairFromReport(null,'climb'));
  }
  function mount(){
    head.querySelector('.calmGrid').onclick=()=>open();
    title.onclick=tiers;
    action.onclick=()=>{
      const g=board();
      switch(action.dataset.kind){
        case 'group':return sheet('人物',[['女生',()=>changeGroup('F'),group==='F'],['男生',()=>changeGroup('M'),group==='M']]);
        case 'tools':return tools(g);
        default:return g?.querySelector('.spot-next')?.click();
      }
    };
    hub.addEventListener('click',e=>{
      const b=e.target.closest('button');
      if(!b){if(e.target===hub)hub.close();return}
      if(b.dataset.hubTab)return tab(b.dataset.hubTab);
      if(!b.disabled)hub.close();
      if(b.hasAttribute('data-hub-rank'))rank();
    },true);
    new MutationObserver(()=>{
      if(hub.open&&[...hub.querySelectorAll('button[data-go]')].some(b=>labels[b.dataset.go]&&!b.querySelector('.hub-content')))populate();
    }).observe(hub,{childList:true,subtree:true});
    new MutationObserver(sync).observe($('#homeSpot'),{childList:true,subtree:true,attributes:true,
      attributeFilter:['data-spot-state','data-reversal','data-spot-level','data-spot-attempt','data-spot-view']});
    sync();
  }
  return {mount,open,sync,tools};
})();
