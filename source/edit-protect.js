// A work or challenge is a separate trial. Only committed, numeric edits
// belong in its tab-local recovery slot. Never touch the album on discard.
const editProtection=(()=>{
  const key=storeKey+'.seedTrials',lifetime=24*60*60*1000;
  const signature=p=>JSON.stringify(Object.keys(p).sort().map(k=>[k,p[k]]));
  let trial=null,items=null,prompt=null,failedDraft=null;
  // Only a failed free draft needs this fallback. Keep its original revision
  // so a stale tab can never replay an old write over a newer shared draft.
  const retryKey=id=>storeKey+'.retry.'+id;
  function bufferDraft(id,base,p){
    failedDraft=p?{...p}:null;
    try{
      if(!p)sessionStorage.removeItem(retryKey(id));
      else sessionStorage.setItem(retryKey(id),JSON.stringify({base,p,at:Date.now()}));
      return true;
    }catch{return false}
  }
  function retryDraft(id){
    try{
      const item=JSON.parse(sessionStorage.getItem(retryKey(id)));
      if(!item)return null;
      const base=safeParams(readState().edits[id]);
      const valid=p=>p&&typeof p==='object'&&!Array.isArray(p)&&
        Object.keys(p).length===Object.keys(safeParams(p)).length;
      if(item.at>Date.now()-lifetime&&item.at<=Date.now()&&valid(item.base)&&valid(item.p)){
        // A different tab may have edited this person while this tab was
        // showing another face. Restore only fields still on our revision.
        const p={...base};
        for(const k of validKeys){
          if(item.base[k]!==base[k]||item.base[k]===item.p[k])continue;
          if(item.p[k])p[k]=item.p[k];else delete p[k];
        }
        const changed=signature(p)!==signature(base);
        if(changed)failedDraft={...p};
        else bufferDraft(id);
        return {base,p,changed};
      }
      bufferDraft(id);
    }catch{}
    return null;
  }
  function loadTrials(){
    if(items===null){
      try{
        const data=JSON.parse(sessionStorage.getItem(key));
        if(Array.isArray(data))items=data;
      }catch{} // The in-memory exit guard still works without storage.
      items??=[];
    }
    const now=Date.now();
    items=items.filter(t=>t&&t.at<=now&&t.at>now-lifetime&&typeof t.slot==='string'&&
      t.p&&typeof t.p==='object'&&!Array.isArray(t.p)&&
      Object.keys(t.p).length===Object.keys(safeParams(t.p)).length).slice(0,8);
  }
  function flush(){
    try{
      if(items.length)sessionStorage.setItem(key,JSON.stringify(items));
      else sessionStorage.removeItem(key);
    }catch{}
  }
  function begin(id,initial){
    trial=null;failedDraft=null;
    if(!seedEdit)return initial;
    const base=signature(initial);
    const source=origin==='work'&&workShown?workKey(workShown):origin||'challenge';
    const slot=JSON.stringify([id,source,base]);
    trial={id,slot,base};
    loadTrials();flush();
    const restore=items.find(t=>t.slot===slot);
    if(!restore)return initial;
    editStack.push({...initial});
    note('已恢复上次调整，可撤销');
    return safeParams(restore.p);
  }
  function pending(){
    return !!trial&&seedEdit&&currentView==='edit'&&active?.id===trial.id&&
      signature(draft)!==trial.base;
  }
  function track(){
    if(!trial||currentView!=='edit'||active?.id!==trial.id)return;
    items=items.filter(t=>t.slot!==trial.slot);
    if(pending())items.unshift({slot:trial.slot,p:safeParams(draft),at:Date.now()});
    items.length=Math.min(items.length,8);
    flush();
  }
  function clear(){
    if(!trial)return;
    items=items.filter(t=>t.slot!==trial.slot);
    trial=null;flush();
  }
  function guard(discard,afterSave){
    if(prompt)return true;
    if(!pending())return false;
    track();
    const token=trial;
    const sheet=prompt=document.createElement('dialog');
    sheet.id='editProtect';
    sheet.setAttribute('aria-labelledby','editProtectTitle');
    sheet.setAttribute('aria-describedby','editProtectDescription');
    const empty=!Object.keys(draft).length;
    const description=empty?'已恢复原脸，继续编辑可撤销。':
      !model?'载入人像后可以另存作品。':origin==='work'?'另存一份，原作品保持不变。':'另存到作品集，保留本次调整。';
    sheet.innerHTML='<div class="trialCard"><h2 id="editProtectTitle">保留这次调整？</h2>'+
      '<p id="editProtectDescription">'+description+'</p>'+
      '<button type="button" data-trial="save">另存作品</button>'+
      '<button type="button" data-trial="discard">放弃修改</button></div>'+
      '<button type="button" data-trial="continue" autofocus>继续编辑</button>';
    sheet.querySelector('[data-trial=save]').hidden=empty||!model;
    const opener=document.activeElement;
    const exit=choice=>{
      if(prompt!==sheet)return;
      window.removeEventListener('keydown',keyboard,true);
      prompt=null;
      if(sheet.open)sheet.close?.();
      sheet.remove();
      if(token!==trial||currentView!=='edit'||active?.id!==trial.id)return;
      if(opener?.isConnected)opener.focus({preventScroll:true});
      if(choice==='save')saveEdit(true,afterSave); // Only a successful save clears the slot.
      if(choice==='discard'){clear();discard()}
    };
    function keyboard(e){
      if(e.key!=='Escape')return;
      e.preventDefault();e.stopImmediatePropagation();exit('continue');
    }
    sheet.addEventListener('cancel',e=>{e.preventDefault();exit('continue')});
    sheet.addEventListener('click',e=>{
      const choice=e.target.closest('[data-trial]')?.dataset.trial;
      if(choice||e.target===sheet)exit(choice);
    });
    document.body.append(sheet);
    window.addEventListener('keydown',keyboard,true);
    if(sheet.showModal)sheet.showModal();
    else{
      sheet.setAttribute('open','');
      sheet.classList.add('trialFallback');
      sheet.lastElementChild.focus({preventScroll:true});
    }
    return true;
  }
  window.addEventListener('pagehide',track);
  return {begin,track,pending,clear,guard,bufferDraft,retryDraft,get failedDraft(){return failedDraft}};
})();
