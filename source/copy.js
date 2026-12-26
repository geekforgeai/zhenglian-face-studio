;(() => {
'use strict';

const groups = [
  ['轮廓', 'width', 'jaw', 'chinY'],
  ['眉眼', 'eyeH', 'gap', 'tilt'],
  ['鼻唇', 'noseW', 'lipW', 'smile'],
  ['侧脸', 'bridge', 'pout', 'chinZ']
];
// Each pair of hints describes the actual direction of the geometry channel.
const features = {
  width: ['脸宽', '收窄', '加宽'],
  jaw: ['下颌宽度', '收窄', '加宽'],
  chinY: ['下巴长度', '缩短', '拉长'],
  eyeH: ['眼睛大小', '缩小', '放大'],
  gap: ['眼距', '收窄', '拉开'],
  tilt: ['眼尾', '下压', '上扬'],
  noseW: ['鼻翼', '收窄', '加宽'],
  lipW: ['唇宽', '收窄', '加宽'],
  smile: ['嘴角', '下压', '上扬'],
  bridge: ['鼻梁', '降低', '抬高'],
  pout: ['嘴唇', '后收', '前移'],
  chinZ: ['下巴', '后收', '前移']
};
// Only use the kind of control to choose a close-up. The size and sign of
// the hidden correction must never change the camera during a challenge.
const closeUps = new Set(['eyeH','tilt','noseW','lipW','smile','bridge','pout','chinZ']);
const profileTips = {
  bridge:'从眉心看到鼻尖，对比鼻梁的弧度',
  pout:'对比唇尖和鼻尖，看嘴唇伸出多少',
  chinZ:'对比下唇和下巴尖，观察前后位置'
};
const levels = [
  {name:'入门', size:1, margin:5, hints:3, pass:80, limit:0, range:[27,58]},
  {name:'进阶', size:2, margin:3, hints:2, pass:85, limit:24, range:[19,55]},
  {name:'大师', size:3, margin:1, hints:1, pass:90, limit:20, range:[15,52]}
];
// The same travel on the width and jaw controls moves a much larger area
// than the nostril or lip controls. Compress that measured difference so
// local details still matter after zooming in.
const visibility = {
  width:1.24, jaw:1.14, chinY:.87,
  eyeH:.95, gap:1.02, tilt:.87,
  noseW:.76, lipW:.80, smile:.93,
  bridge:.95, pout:.88, chinZ:1.02
};
let memory;
const validScore = n => Number.isInteger(n) && n>=0 && n<=100 ? n : 0;
function progress() {
  const saved = readValue('copy33',{}) || {};
  // Old results keep access to the higher tiers, not their new records.
  const old = readValue('copy31',{}) || {};
  const best = levels.map((_,i) => Math.max(validScore(saved.best?.[i]),validScore(memory?.best[i])));
  const passed = i => validScore(old.best?.[i]) >= 85 || best[i] >= levels[i].pass;
  const unlocked = !passed(0) ? 0 : !passed(1) ? 1 : 2;
  const relax = (memory?.relax ?? saved.relax) === true;
  const chosen = memory?.tier ?? saved.tier ?? old.tier;
  const tier = Number.isInteger(chosen) && chosen >= 0 && chosen <= (relax ? 2 : unlocked) ? chosen : unlocked;
  return {tier,unlocked,best,relax};
}
function saveProgress(state) {
  // A different tab may have posted a higher score during this round.
  const best = progress().best;
  state.best = state.best.map((n,i) => Math.max(n,best[i]));
  memory = writeValue('copy33',state) === false ? state : null;
}

function mix(items) {
  const list = [...items];
  for (let i=list.length-1;i>0;i--) {
    const j = Math.floor(Math.random()*(i+1));
    [list[i],list[j]] = [list[j],list[i]];
  }
  return list;
}
function challenge(level) {
  // Sample every sign and size separately. In particular a known direction
  // or magnitude of one slider must not reveal another slider's answer.
  const opening = {};
  const cap = {width:48,jaw:50,chinY:53,noseW:50,lipW:50,smile:50,pout:52};
  const [min,max] = level.range;
  for (const [, ...pool] of groups) {
    for (const k of mix(pool).slice(0,level.size)) {
      const lo = Math.round(min/Math.min(1,visibility[k]));
      const hi = Math.min(max,cap[k] || max);
      const n = lo+Math.floor(Math.random()*(hi-lo+1));
      opening[k] = n*(Math.random()<.5 ? -1 : 1);
    }
  }
  return opening;
}

// For a correction in the wrong direction, distribute the remaining travel
// across the entire track. Moving past the goal still costs points.
function pose(opening, values) {
  const current = {};
  for (const k of Object.keys(opening)) {
    const a = opening[k], v = values[k] || 0;
    const n = a + (a*v>0 ? Math.round(v*(100-Math.abs(a))/100) : v);
    if (n) current[k] = Math.min(100,Math.max(-100,n));
  }
  return current;
}

function deviation(k, current, margin) {
  const ticks = Math.abs(current[k] || 0), weight = visibility[k];
  const fine = margin+Math.max(0,1-weight)*7;
  return .25*Math.min(ticks,fine)+Math.max(0,ticks-fine)*weight;
}
function grade(ids, current, margin) {
  // Blend mean and RMS across the active controls. One imperfect feature
  // can cost points without deciding the outcome of a twelve-part round.
  let sum = 0, squares = 0, worst = -1, weak;
  for (const k of ids) {
    const error = deviation(k,current,margin);
    const loss = Math.tanh(error/39);
    sum += loss;
    squares += loss*loss;
    if (error > worst) { worst = error; weak = k; }
  }
  const loss = .50*sum/ids.length + .50*Math.sqrt(squares/ids.length);
  return {weak, score: !worst ? 100 : Math.min(99,Math.round(100*(1-loss)))};
}

const paths = {
  back: 'M15 5l-7 7 7 7',
  next: 'M5 12h14m-6-6 6 6-6 6',
  down: 'm6 9 6 6 6-6',
  lock: 'M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  heart: 'M12 21C8 18 2 14 2 8a5.4 5.4 0 0 1 10-2.2A5.4 5.4 0 0 1 22 8c0 6-6 10-10 13Z',
  side: 'M8 21c1-5-4-5-4-11 0-10 14-10 14-1l2.4 3.9-2.6.9-.7 4.3c-.2 1.4-1.2 1.4-3.5 1.1V21M14 10h1',
  split: 'M12 2v20M8 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-3M6 12h2m8 0h2',
  pair: 'M3 4h7v16H3ZM14 4h7v16h-7Z',
  zoom: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6M7 10h6M10 7v6',
  reduce: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6M7 10h6',
  undo: 'm9 4-5 5 5 5M4 9h11a5 5 0 0 1 0 10H9',
  hint: 'M9 17c0-3-4-3-4-8a7 7 0 1 1 14 0c0 5-4 5-4 8Zm1 4h4M12 17v-6l-2-2m2 2 2-2',
  minus: 'M5 12h14',
  plus: 'M5 12h14M12 5v14',
  check: 'm4 12 5 5L20 6',
  drag: 'm8 7-5 5 5 5m8-10 5 5-5 5',
  star: 'M12 1Q13 11 23 12 13 13 12 23 11 13 1 12 11 11 12 1Z',
  edit: 'M4 6h6m4 0h6M4 18h10m4 0h2M4 12h2m4 0h10M12 4a2 2 0 1 0 0 4 2 2 0 1 0 0-4Zm4 12a2 2 0 1 0 0 4 2 2 0 1 0 0-4ZM8 10a2 2 0 1 0 0 4 2 2 0 1 0 0-4Z'
};
const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[name]+'"/></svg>';
const button = (id, text, cls='') => '<button type="button" class="copy-'+id+' '+cls+'" data-copy="'+id+'">'+text+'</button>';
const signed = n => (n > 0 ? '+' : '')+n;

window.startCopy = function(host, api) {
  const rounds = new Map(), face = api.face;
  let tier, level, opening, values, history, hints, active, front, keys, parts, bases;
  let mode, moves, limit, pass, pointer, bands;
  let asking = false, zoom = false, focusKey = null, reference = null;
  let zoomPreference = [];
  const official = () => mode === 'challenge';
  const exhausted = () => limit > 0 && moves >= limit;
  const guided = () => !official() || tier === 0;
  let result = false, before = false;
  let side = false, split = false, frame = 0, lastSide = null, disposed = false;
  let stroke = null, retryGroup = 0, earned;
  const shell = document.createElement('section');
  shell.className = 'copy-shell';
  shell.dataset.copyFace = face.id;
  shell.innerHTML =
    '<div class="copy-top">'+button('back',icon('back')+'返回')+
    '<div class="copy-title"><h2>神颜复刻</h2>'+button('tier','')+'</div>'+button('like',icon('heart')+'<span></span>')+'</div>'+
    '<div class="copy-body"><div class="copy-view">'+
      '<div class="copy-photos">'+
        '<div class="copy-shot copy-goal"><canvas width="624" height="624" data-copy-canvas="target" aria-label="原生目标脸"></canvas><span class="copy-meta">目标 · <b></b></span></div>'+
        '<div class="copy-shot copy-mine"><canvas width="624" height="624" data-copy-canvas="mine" aria-label="我的复刻"></canvas><span>待复刻</span>'+
        '<div class="copy-compare-result" hidden>'+button('before','开局')+button('after','复刻后')+'</div></div>'+
        '<div class="copy-curtain" hidden><input data-copy-wipe type="range" min="0" max="100" value="50" aria-label="左右拖动对照目标和我的复刻"><i>'+icon('drag')+'</i></div>'+
      '</div>'+
      '<div class="copy-tools" role="group" aria-label="查看与对照">'+button('side','')+button('duo','')+button('zoom','')+button('undo',icon('undo')+'撤销')+'</div>'+
    '</div><div class="copy-editor"></div></div>';
  host.replaceChildren(shell);
  host.scrollTop = 0;

  const find = sel => shell.querySelector(sel);
  const btn = id => find('[data-copy="'+id+'"]');
  const panel = find('.copy-editor'), photos = find('.copy-photos');
  const target = find('.copy-goal canvas'), mine = find('.copy-mine canvas');
  const goalCtx = target.getContext('2d'), ctx = mine.getContext('2d');
  const box = {x:0,y:0,w:mine.width,h:mine.height};
  find('.copy-meta b').textContent = face.name;
  btn('back').setAttribute('aria-label','返回');

  // Frame both canvases from the same unedited landmarks. Keep the zoom
  // independent of the player's correction, in both split and paired views.
  function frameDetail() {
    const w = mine.clientWidth, h = mine.clientHeight;
    if (!zoom || !w || !h || !focusKey) return;
    const [top,bottom,cx,eyes,half,nose,lips,tx,ty] = face.row;
    const size = (api.image.naturalWidth>>1)-4, height = bottom-top-4, unit = lips-eyes;
    const [x,y,span] = {
      width:[cx,eyes+.28*unit,5.4*half], jaw:[cx,lips-.10*unit,4.6*half],
      chinY:[cx,lips+.54*unit,3.3*half], eyeH:[cx+half,eyes,2.6*half],
      gap:[cx,eyes,4.15*half], tilt:[cx+half,eyes,2.6*half],
      noseW:[cx,nose,2.15*half], lipW:[cx,lips,2.8*half], smile:[cx,lips,2.8*half],
      bridge:[tx-.26*unit,ty-.26*unit,2.5*half], pout:[tx-.30*unit,ty+.42*unit,2.25*half],
      chinZ:[tx-.42*unit,ty+.91*unit,2.7*half]
    }[focusKey];
    const scale = Math.max(1.12,Math.min(3.2,w*size/(span*Math.max(w,h))));
    const edge = scale*Math.max(w,h);
    const origin = (pos,len) => Math.max(0,Math.min(100,100*(edge*pos-len/2)/(edge-len)))+'%';
    photos.style.setProperty('--copy-scale',scale);
    photos.style.setProperty('--copy-origin',origin((x-2)/size,w)+' '+origin((y-2)/height,h));
  }
  const resize = window.ResizeObserver ? new ResizeObserver(frameDetail) : null;
  resize?.observe(mine);
  function focusDetail(k) {
    focusKey = k;
    photos.classList.toggle('copy-detail',zoom);
    btn('zoom').setAttribute('aria-pressed',String(zoom));
    btn('zoom').innerHTML = zoom ? icon('reduce')+'还原' : icon('zoom')+'放大';
    for (const el of panel.querySelectorAll('[data-copy-focus],[data-copy-review]')) {
      const focused = zoom && (el.dataset.copyFocus || el.dataset.copyReview)===k;
      el.setAttribute('aria-pressed',String(focused));
      if (el.dataset.copyFocus) {
        el.setAttribute('aria-label',(focused ? '还原' : '放大')+features[el.dataset.copyFocus][0]);
      }
    }
    frameDetail();
  }
  function focusControl(k) {
    zoom = zoomPreference[active] ?? closeUps.has(k);
    focusDetail(k);
  }
  function toggleDetail(k) {
    zoom = !(zoom && focusKey===k);
    if (!result) zoomPreference[active] = zoom;
    focusDetail(k);
    update();
  }

  function draw() {
    if (disposed) return;
    if (lastSide !== side) {
      api.renderer.draw(goalCtx,box,side,{});
      lastSide = side;
    }
    api.renderer.draw(ctx,box,side,before ? opening : pose(opening,values));
    const caption = find('.copy-mine span');
    const switchable = result && !split;
    const text = before ? '开局' : result ? '复刻后' :
      Object.keys(values).length ? '我的复刻' : '待复刻';
    if (caption.textContent !== text) caption.textContent = text;
    caption.hidden = switchable;
    find('.copy-compare-result').hidden = !switchable;
    btn('before').setAttribute('aria-pressed',String(before));
    btn('after').setAttribute('aria-pressed',String(!before));
    mine.setAttribute('aria-label',text);
    shell.dataset.copyView = side ? 'side' : 'front';
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw(); });
  }
  function showView() {
    photos.classList.toggle('copy-profile',side);
    photos.classList.toggle('copy-split',split);
    find('.copy-curtain').hidden = !split;
    btn('side').innerHTML = icon('side')+(side ? '正脸' : '侧脸');
    btn('duo').innerHTML = split ? icon('pair')+'并排' : icon('split')+'对照';
    btn('duo').setAttribute('aria-pressed',String(split));
    focusDetail(focusKey);
    draw();
  }
  function updateLike(liked) {
    btn('like').setAttribute('aria-pressed',String(liked));
    btn('like').setAttribute('aria-label',(liked ? '取消收藏' : '收藏')+face.name);
    find('.copy-like span').textContent = liked ? '已收藏' : '收藏';
  }
  function setMode(next) {
    mode = next;
    limit = official() ? level.limit : 0;
    // Retrying a submitted challenge keeps its original star threshold.
    pass = mode==='relax' ? Math.min(85,level.pass) : level.pass;
    shell.dataset.copyMode = mode;
    shell.dataset.copyLimit = limit;
  }
  function switchTier(i, relax=false) {
    const state = progress();
    if (!levels[i] || (!relax && i > state.unlocked)) return;
    if (tier != null) {
      // Independent random puzzle per mode. Revisiting a live challenge also
      // restores all spent moves and hints. A submitted challenge stays closed.
      if (mode !== 'practice') rounds.set(mode+tier,{opening,values,history,hints,active,front,moves,bands});
      state.tier = i;
      state.relax = relax;
      saveProgress(state);
    }
    tier = i;
    level = levels[tier];
    setMode(relax ? 'relax' : 'challenge');
    shell.dataset.copyLevel = level.name;
    reference = null;
    zoomPreference = [];
    zoom = false;
    ({opening,values,history,hints,active,front,moves,bands} = rounds.get(mode+tier) || {
      opening:challenge(level), values:{}, history:[], hints:new Map(), active:0, front:0, moves:0, bands:[]
    });
    keys = Object.keys(opening);
    parts = groups.map(g => g.slice(1).filter(k => k in opening));
    bases = guided() ? parts.map(ids => grade(ids,opening,level.margin).score) : null;
    select(active);
  }
  function chooseTier() {
    if (result) return;
    const menu = find('.copy-levels');
    if (menu.hidden) {
      const {best,unlocked} = progress();
      menu.innerHTML = '<div class="copy-options"><b>晋级挑战</b><b>轻松模式</b></div>'+
        levels.map(({name,size,limit},i) => {
          const locked = i > unlocked;
          const info = locked ? levels[i-1].name+' '+levels[i-1].pass+' 分解锁' :
            best[i] ? '最高 '+best[i]+' 分' : ['实时评分','每组一次评价','交卷后评分'][i];
          return '<div class="copy-options"><button type="button" data-copy-tier="'+i+'" aria-pressed="'+(i===tier&&official())+'"'+(locked ? ' disabled' : '')+'>'+
            '<b>'+name+' <small>'+(limit ? limit+' 次' : '不限次')+'</small></b><span>'+info+'</span>'+
            (locked ? icon('lock') : tier===i && official() ? icon('check') : icon('next'))+'</button>'+
            '<button type="button" data-copy-relax="'+i+'" aria-pressed="'+(i===tier&&mode==='relax')+'">'+
            '<b>'+name+' <small>'+4*size+' 项</small></b><span>实时评分 · 不限次</span>'+
            (tier===i&&mode==='relax' ? icon('check') : icon('next'))+'</button></div>';
        }).join('')+'<p>切换保留进度，轻松模式不计纪录</p>';
    }
    menu.hidden = !menu.hidden;
    btn('tier').setAttribute('aria-expanded',String(!menu.hidden));
    find('.copy-controls').inert = !menu.hidden;
  }
  function remember(before) {
    if (!before || !keys.some(k => (values[k] || 0) !== (before[k] || 0))) return;
    history.push({values:before,group:active});
    if (history.length > 60) history.shift();
    moves++;
    // Freeze one qualitative reading at first completion. Undo and tier
    // changes keep this reading; repeated probes cannot refine it.
    if (official() && tier===1 && !bands[active] && parts[active].every(k=>values[k])) {
      const n = grade(parts[active],pose(opening,values),level.margin).score;
      bands[active] = n<60 ? '差距明显' : n<82 ? '有些接近' : '比较接近';
    }
  }
  function commit(cancel=false) {
    if (!stroke) return;
    if (cancel === true) { values = stroke; schedule(); }
    else remember(stroke);
    stroke = null;
    update();
  }
  function setValue(k, n, drag=false) {
    n = Math.min(100,Math.max(-100,Math.round(n)));
    if (exhausted() || result) return;
    if (!parts[active].includes(k) || (values[k] || 0) === n || !Number.isFinite(n)) return;
    asking = false;
    if (focusKey !== k) focusControl(k);
    const before = {...values};
    if (n) values[k] = n;
    else delete values[k];
    if (drag) stroke ??= before;
    else remember(before);
    update();
    schedule();
  }
  function feedback(k) {
    const diff = -opening[k]-(values[k] || 0);
    const [label,down,up] = features[k];
    if (!diff) return label+'已对准，试试下一项';
    if (Math.abs(diff) <= level.margin) return label+'接近了，点几次'+(diff > 0 ? '加号' : '减号')+'微调';
    return label+'再'+(diff > 0 ? up : down)+'一点，向'+(diff > 0 ? '右' : '左')+'拖动';
  }
  function update() {
    if (result) return;
    const exact = guided();
    const count = Object.keys(values).length;
    // In limited modes no numerical score, alignment marker, browser
    // accessibility text or CSS variable may reveal an exact correction.
    const current = exact ? pose(opening,values) : null;
    const tip = hints.get(active);
    const locked = exhausted();
    shell.dataset.copyMoves = moves;
    find('.copy-count').textContent = limit ? '余 '+(limit-moves)+' / '+limit+' 次' : '已调 '+count+' / '+keys.length;
    btn('undo').disabled = !history.length && !stroke;
    const left = level.hints-hints.size;
    btn('hint').disabled = !left || !!tip || locked;
    const hintText = asking ? '取消提示' : tip ? '提示中' : '提示 · '+left;
    if (btn('hint').textContent !== hintText) btn('hint').innerHTML = icon('hint')+hintText;
    const next = find('.copy-main');
    if (locked && !btn('finish')) {
      next.dataset.copy = 'finish';
      next.classList.replace('copy-advance','copy-finish');
      next.innerHTML = icon('star')+'交卷揭晓';
    }
    if (btn('finish')) btn('finish').disabled = !count && !locked;
    let partScore = 0;
    for (const tab of panel.querySelectorAll('[data-copy-group]')) {
      const i = Number(tab.dataset.copyGroup);
      const ids = parts[i];
      const done = ids.every(k => values[k]);
      const part = exact ? grade(ids,current,level.margin).score : 0;
      if (i === active) partScore = part;
      const mark = exact && part >= pass ? 'star' : done ? 'check' : '';
      if (tab.dataset.mark !== mark) {
        tab.dataset.mark = mark;
        tab.querySelector('i').innerHTML = mark ? icon(mark) : '';
      }
    }
    for (const input of panel.querySelectorAll('[data-copy-key]')) {
      const k = input.dataset.copyKey, n = values[k] || 0;
      const row = input.closest('.copy-row');
      const aligned = exact && !current[k];
      row.classList.toggle('copy-suggest',tip?.key === k);
      row.classList.toggle('copy-aligned',aligned);
      input.setAttribute('aria-valuetext',signed(n)+(aligned ? '，已对准' : ''));
      row.querySelector('.copy-value').textContent = signed(n);
      row.querySelector('.copy-value').disabled = locked || !n;
      row.querySelector('.copy-minus').disabled = locked || n <= -100;
      row.querySelector('.copy-plus').disabled = locked || n >= 100;
      input.disabled = locked;
      if (input.valueAsNumber !== n) input.value = String(n);
      input.style.setProperty('--copy-lower',Math.min(50,(n+100)/2)+'%');
      input.style.setProperty('--copy-upper',Math.max(50,(n+100)/2)+'%');
    }
    let advice;
    if (!exact) {
      const meter = find('.copy-blind');
      const label = meter.querySelector('b');
      if (tier===2) {
        label.textContent = '交卷后评分';
      } else {
        label.textContent = bands[active] ? '首轮 · '+bands[active] : '调完仅评一次';
      }
      advice = locked ? '次数用完，可撤销后交卷' :
        tip ? tip.text :
        limit-moves <= 3 ? '还剩 '+(limit-moves)+' 次，先对比正侧脸再调整' :
        active===3 ? profileTips[focusKey] :
        !moves ? '拖动或点按扣 1 次，撤销不返还' :
        moves===1 ? '点部位名称放大' :
        '放大、对照不扣次数';
    } else {
      const meter = find('.copy-meter'), gain = partScore-bases[active];
      meter.dataset.copyPart = partScore;
      meter.classList.toggle('copy-lit',partScore>=pass);
      meter.style.setProperty('--copy-part',partScore+'%');
      meter.style.setProperty('--copy-pass',pass+'%');
      meter.querySelector('b').textContent = partScore;
      const touched = parts[active].some(k => values[k]);
      meter.querySelector('em').textContent = gain ? signed(gain) : (reference || touched) ? '±0' : '开局';
      advice = partScore === 100 ? groups[active][0]+'已对准' :
        tip ? feedback(tip.key) :
        partScore >= pass ? '已达标，可继续微调' :
        active===3 && !touched ? profileTips[focusKey] :
        !official() ? '不限次数，不计纪录' :
        !count ? '照着左图调整，总分 '+pass+' 晋级' :
        !touched ? '点部位名称放大，拖动滑块调整' :
        gain < 0 ? '试试往另一边拖' :
        '这组达到 '+pass+' 分亮星';
      if (reference && !tip) {
        const total = grade(keys,current,level.margin).score;
        advice = '总分 '+total+' · '+targetGap(total)+' · '+practiceChange(total);
      }
    }
    const note = find('.copy-note');
    note.hidden = asking;
    find('.copy-picker').hidden = !asking;
    if (note.textContent !== advice) note.textContent = advice;
  }
  function slider(k) {
    const [label,down,up] = features[k];
    const control = (name,step,hint) => '<button type="button" class="copy-'+name+'" data-copy-step="'+step+'" aria-label="'+label+hint+'">'+icon(name)+'</button>';
    return '<div class="copy-row"><button type="button" class="copy-feature" data-copy-focus="'+k+'" aria-label="放大'+label+'">'+label+'</button>'+control('minus',-1,'减一')+
      '<input type="range" data-copy-key="'+k+'" aria-label="'+label+'" min="-100" max="100" step="1" value="0">'+
      control('plus',1,'加一')+'<button type="button" class="copy-value" data-copy-step="0" aria-label="'+label+'回到开局" title="点按回到开局"></button>'+
      (tier===0 ? '<small>'+down+'</small><small>'+up+'</small>' : '')+'</div>';
  }
  function select(i, k) {
    commit();
    result = before = asking = false;
    active = i;
    focusKey = k && parts[active].includes(k) ? k : parts[active][0];
    zoom = zoomPreference[active] ?? closeUps.has(focusKey);
    if (active !== 3) front = active;
    side = active === 3;
    shell.dataset.copyPhase = 'play';
    const finish = active === groups.length-1 || exhausted();
    const modeLabel = mode==='practice' ? '重练' : official() ? '挑战' : '轻松';
    panel.innerHTML =
      '<div class="copy-levels" hidden></div><div class="copy-controls">'+
      '<div class="copy-tabs">'+groups.map(([title],j) => '<button type="button" aria-pressed="'+(j===active)+'" data-copy-group="'+j+'"><i></i>'+title+'</button>').join('')+'</div>'+
      (guided() ? '<div class="copy-meter"><span class="copy-count"></span><i></i><b></b><em></em></div>' :
        '<div class="copy-blind"><span class="copy-count"></span><b></b><em>'+pass+' 分'+(tier===2 ? '通关' : '晋级')+'</em></div>')+
      '<div class="copy-rows">'+parts[active].map(slider).join('')+'</div>'+
      '<p class="copy-note" role="status"></p>'+
      '<div class="copy-picker" hidden><span>提示</span>'+parts[active].map(k=>'<button type="button" data-copy-clue="'+k+'">'+features[k][0]+'</button>').join('')+'</div>'+
      '<div class="copy-actions">'+button('hint','','copy-light')+
      (finish ? button('finish',icon('star')+(official() ? '交卷揭晓' : '看看有多像'),'copy-main') :
        button('advance','下一步 · '+groups[active+1][0]+icon('next'),'copy-main'))+'</div></div>';
    btn('tier').hidden = btn('undo').hidden = false;
    btn('tier').innerHTML = (official() ? level.name : modeLabel+' · '+level.name)+icon('down');
    btn('tier').setAttribute('aria-label','切换难度或轻松模式，当前'+level.name+modeLabel);
    btn('tier').setAttribute('aria-expanded','false');
    update();
    showView();
  }
  function hint(k) {
    if (exhausted() || hints.has(active) || hints.size>=level.hints) return;
    const ids = parts[active];
    if (guided()) {
      const {weak,score} = grade(ids,pose(opening,values),level.margin);
      if (score === 100) return api.toast('这一组已经对准了');
      k = weak;
    } else if (!k) {
      asking = !asking;
      return update();
    } else if (!asking || !ids.includes(k)) return;
    asking = false;
    // A player chooses the channel. Only its initial direction is exposed.
    const [name,down,up] = features[k];
    hints.set(active,{key:k,text:'对照开局，'+name+'需要'+(opening[k]>0 ? down : up)});
    focusControl(k);
    update();
  }

  function targetGap(score) {
    return score < pass ? '离 '+pass+' 分还差 '+(pass-score)+' 分' : '已达 '+pass+' 分目标';
  }
  function practiceChange(score) {
    return score===reference.score ? '与正赛持平' : '较正赛 '+signed(score-reference.score)+' 分';
  }
  function reviewReason(k,current) {
    if (!values[k]) return '尚未调整';
    if (opening[k]*values[k]>0) return '方向反了';
    if (opening[k]*current[k]<0) return '调过头了';
    return Math.abs(current[k]) <= level.margin+4 ? '还差一点' : '还没调够';
  }
  function finish() {
    if (result || (!Object.keys(values).length && !exhausted())) return;
    commit();
    result = true;
    shell.dataset.copyPhase = 'result';
    btn('tier').hidden = btn('undo').hidden = true;
    const current = pose(opening,values);
    const {score,weak} = grade(keys,current,level.margin);
    const breakdown = parts.map(ids=>grade(ids,current,level.margin).score);
    const priority = k => deviation(k,current,level.margin);
    const review = keys.filter(k=>current[k]).sort((a,b)=>priority(b)-priority(a)).slice(0,3);
    const initial = grade(keys,opening,level.margin).score;
    const state = progress();
    const promote = official() && score >= pass && tier < levels.length-1;
    earned = promote ? tier+1 : tier;
    if (official()) {
      rounds.delete(mode+tier);
      state.best[tier] = Math.max(state.best[tier],score);
      state.relax = false;
      if (earned > state.unlocked) state.unlocked = state.tier = earned;
      saveProgress(state);
      reference = {score,breakdown};
      api.finish({score,level:level.name,tier,parts:breakdown.slice(),moves});
    }
    retryGroup = groups.findIndex(g => g.includes(weak));
    const mark = mode==='practice' ? targetGap(score) : !official() ? '练习成绩' : score===100 ? '分毫不差' :
      score>=pass ? (promote ? '晋级成功' : '大师通关') : '还差 '+(pass-score)+' 分';
    const record = official() ? level.name+'最高 <b data-copy-best>'+state.best[tier]+'</b> 分' : '不计入纪录';
    const summary = mode==='practice' && reference!=null ?
      '重练 · 正赛 '+reference.score+' 分 · <b data-copy-delta="'+(score-reference.score)+'">'+practiceChange(score)+'</b>' :
      '开局 '+initial+' 分 · '+record;
    const near = official() && score < pass && pass-score<=3;
    const tips = score === 100 ? '<p class="copy-note">正侧脸全部对准，'+keys.length+' 项满分</p>' :
      '<div class="copy-review"><span>优先调整</span>'+review.map((k,index)=>{
        const [name,down,up] = features[k];
        const correction = current[k]>0 ? down : up;
        const gap = Math.abs(-opening[k]-(values[k]||0));
        const hint=reason=>index===0 ? reason+' · '+gap+'格' : reason;
        const reason = reviewReason(k,current);
        return '<button type="button" '+(index===0?'class="copy-first-fix" ':'')+'aria-pressed="false" data-copy-review="'+k+'" aria-label="'+name+'，'+reason+'，建议'+correction+'，放大对照">'+
          '<b>'+name.slice(0,2)+'要'+correction+'</b><small>'+hint(reason)+'</small></button>';
      }).join('')+'</div>';
    before = split = zoom = false;
    side = score < 100 && retryGroup === 3;
    focusKey = score < 100 ? weak : parts[0][0];
    panel.innerHTML =
      '<div class="copy-reveal"><div class="copy-total"><span data-copy-score="'+score+'">'+score+'</span> 分</div>'+
      '<div><h3>'+mark+'</h3><p>'+summary+'</p></div>'+
      '<div class="copy-flare" aria-hidden="true">'+icon('star')+icon('star')+icon('star')+'</div></div>'+
      '<div class="copy-breakdown">'+groups.map(([title],i) => {
        const part = breakdown[i];
        return '<button type="button" data-copy-group="'+i+'" aria-label="'+title+' '+part+' 分，进入同题练习"'+
          (score<100 && retryGroup===i ? ' class="copy-weak"' : '')+'>'+title+
          '<b>'+part+'</b><i style="--copy-part:'+part+'%"></i></button>';
      }).join('')+'</div>'+
      tips+
      '<div class="copy-actions">'+button('retry',near?'差 '+(pass-score)+' 分 · 同题练习':official() ? '同题练习' : '继续微调',near?'copy-main':'copy-light')+
        button('next',(promote ? '晋级 · ' : mode==='practice' ? '重返挑战 · ' : '下一局 · ')+levels[earned].name+icon('next'),near?'copy-light':'copy-main')+'</div>'+
      button('edit',icon('edit')+'转到自由捏脸');
    showView();
  }

  function openGroup(i) {
    // In review, jump directly to the selected issue or the most costly
    // remaining error in that group. Never use the error while playing blind.
    let key;
    if (result) {
      const current = pose(opening,values);
      key = zoom && parts[i].includes(focusKey) ? focusKey : grade(parts[i],current,level.margin).weak;
      if (current[key]) zoomPreference[i] = true;
    }
    if (result && official()) {
      setMode('practice');
      bases = reference.breakdown;
      hints.clear();
      history = [];
      moves = 0;
    }
    select(i,key);
  }
  const actions = {
    back: () => api.exit(),
    like: () => updateLike(api.like()),
    side: () => {
      if (!result) select(side ? front : 3);
      else {
        side = !side;
        focusKey = parts[side ? 3 : front][0];
        showView();
      }
    },
    zoom: () => toggleDetail(focusKey),
    duo: () => {
      split = !split;
      find('[data-copy-wipe]').value = '50';
      photos.style.setProperty('--copy-wipe','50%');
      showView();
    },
    before: () => { before = true; draw(); },
    after: () => { before = false; draw(); },
    tier: chooseTier,
    advance: () => select(active+1),
    hint, finish,
    retry: () => openGroup(retryGroup),
    next: () => {
      const state = progress();
      state.tier = earned;
      state.relax = mode==='relax';
      saveProgress(state);
      api.next();
    },
    undo: () => {
      const last = history.pop();
      if (last) { values = last.values; select(last.group); }
    },
    edit: () => api.edit(pose(opening,values),{tier,relax:mode==='relax'})
  };
  shell.onclick = event => {
    const b = event.target.closest('button');
    if (!b || b.disabled || !shell.contains(b) || pointer) return;
    commit();
    const d = b.dataset;
    if (d.copyTier != null) switchTier(Number(d.copyTier));
    else if (d.copyRelax != null) switchTier(Number(d.copyRelax),true);
    else if (d.copyClue) hint(d.copyClue);
    else if (d.copyFocus) toggleDetail(d.copyFocus);
    else if (d.copyReview && result) {
      const k = d.copyReview;
      retryGroup = parts.findIndex(ids=>ids.includes(k));
      for (const tab of panel.querySelectorAll('[data-copy-group]')) {
        tab.classList.toggle('copy-weak',Number(tab.dataset.copyGroup)===retryGroup);
      }
      side = retryGroup===3;
      if (!side) front = retryGroup;
      before = false;
      zoom = !(zoom && focusKey===k);
      focusKey = k;
      showView();
    }
    else if (d.copyGroup != null) openGroup(Number(d.copyGroup));
    else if (d.copyStep != null) {
      const k = b.closest('.copy-row').querySelector('input').dataset.copyKey;
      const step = Number(d.copyStep);
      setValue(k,step ? (values[k] || 0)+step : 0);
    } else actions[d.copy]?.();
  };
  shell.oninput = ({target:input}) => {
    const k = input.dataset.copyKey;
    if (k) {
      if (pointer && pointer.input !== input || exhausted()) { input.value = values[k] || 0; return; }
      setValue(k,input.valueAsNumber,true);
    }
    else if (input.hasAttribute('data-copy-wipe')) photos.style.setProperty('--copy-wipe',input.value+'%');
  };
  // A drag is one move regardless of input event count. A cancelled touch
  // or releasing back at the starting value costs nothing.
  shell.addEventListener('pointerdown',e => {
    if (!e.target.dataset.copyKey || e.button!==0) return;
    if (pointer || !e.isPrimary) { e.preventDefault(); return; }
    commit();
    if (focusKey !== e.target.dataset.copyKey) {
      focusControl(e.target.dataset.copyKey);
      update();
    }
    pointer = {id:e.pointerId,input:e.target};
  },true);
  const releaseRange = e => {
    if (!pointer || e && e.pointerId!==pointer.id) return;
    pointer = null;
    commit(e?.type==='pointercancel');
  };
  shell.onchange = e => { if (e.target.dataset.copyKey && !pointer) commit(); };
  window.addEventListener('pointerup',releaseRange,true);
  window.addEventListener('pointercancel',releaseRange,true);
  const release = () => releaseRange();
  window.addEventListener('blur',release);
  updateLike(api.liked());
  const saved = progress(), resume = api.resume;
  const initialState = resume && Number.isInteger(resume.tier) && levels[resume.tier] &&
    typeof resume.relax==='boolean' && (resume.relax || resume.tier <= saved.unlocked) ? resume : saved;
  switchTier(initialState.tier,initialState.relax);
  return () => {
    disposed = true;
    resize?.disconnect();
    cancelAnimationFrame(frame);
    window.removeEventListener('blur',release);
    window.removeEventListener('pointerup',releaseRange,true);
    window.removeEventListener('pointercancel',releaseRange,true);
    shell.remove();
  };
};
})();
