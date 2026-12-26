// The vote belongs to this portrait. Changing the visible side must never
// change the order of the canvas hit planes or disclose the answer.
const Reversal = (() => {
  const voted = value => value === 'A' || value === 'B';
  function mount({root, initial, onPick}) {
    const el = selector => root.querySelector(selector);
    const frames = [...root.querySelectorAll('.spot-twin .spot-frame')];
    const prompt = document.createElement('p');
    prompt.className = 'rv-prompt';
    prompt.innerHTML = '<b>哪张是原图？</b><span>猜错不扣机会</span>';
    el('.spot-heading').append(prompt);
    const votes = document.createElement('div');
    votes.className = 'rv-vote';
    votes.setAttribute('role','group');
    votes.setAttribute('aria-label','猜猜哪张是原图');
    votes.innerHTML = ['A','B'].map(side =>
      '<button type="button" data-guess="'+side+'">选 <em>'+side+'</em></button>'
    ).join('');
    const skip = document.createElement('button');
    skip.type = 'button';
    skip.dataset.guess = 'skip';
    skip.className = 'rv-skip';
    skip.textContent = '跳过';
    el('.spot-foot').prepend(votes);
    el('.spot-actions').append(skip);

    let closed = false;
    function sync(value) {
      if (closed) return;
      const done = voted(value) || value === 'skip';
      root.dataset.reversal = voted(value) ? 'picked' : done ? 'skip' : 'choose';
      votes.hidden = skip.hidden = prompt.hidden = done;
      for (const frame of frames) {
        const side=frame.dataset.label[0];
        frame.querySelector('canvas').setAttribute('aria-label',
          side+' 图，'+(done?'轻点两图不同的位置':'选为原图，猜错不扣机会'));
        if (voted(value) && frame.dataset.label[0] === value) frame.dataset.rvChoice = value;
        else delete frame.dataset.rvChoice;
      }
    }
    function choose(value) {
      if (closed || root.dataset.reversal !== 'choose' || !(voted(value) || value==='skip')) return false;
      if (!onPick(value)) return false;
      sync(value);
      return true;
    }
    function pick(event) {
      const btn = event.target.closest('button[data-guess]');
      if (btn) choose(btn.dataset.guess);
    }
    votes.addEventListener('click',pick);
    skip.addEventListener('click',pick);
    sync(initial);
    return {
      sync, choose,
      dispose() {
        if (closed) return;
        closed = true;
        votes.removeEventListener('click',pick);
        skip.removeEventListener('click',pick);
        for (const node of [prompt,votes,skip]) node.remove();
        for (const frame of frames) delete frame.dataset.rvChoice;
        delete root.dataset.reversal;
      }
    };
  }

  // Prefer a missed feature, then a second feature far enough from the first
  // for the two gold rings to stay separate on a narrow screen.
  function highlights(spots, width) {
    if (!spots.length) return [];
    const first = spots.find(p => !p.found) || spots[0];
    const distance = p => Math.hypot(p.hitX - first.hitX,p.hitY - first.hitY);
    const second = spots.reduce((best,p) => distance(p) > distance(best) ? p : best);
    return distance(second) > width * .16 ? [first, second] : [first];
  }

  function reveal({root, original, opening, originalSide, guess, spots, onDone}) {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const twin = root.querySelector('.spot-twin');
    const stage = document.createElement('div');
    stage.className = 'rv-film';
    stage.style.setProperty('--crop',twin.style.getPropertyValue('--crop') || '.71');
    stage.innerHTML =
      '<div class="rv-intro"><small>真 假 神 颜</small>'+
      '<b role="status">回看开局</b></div>'+
      '<div class="rv-duo"></div>'+
      '<div class="rv-detail" aria-live="polite"></div>'+
      '<button type="button" data-reversal-skip>跳过揭晓'+
      '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="m4 4 5 5-5 5m6-10 5 5-5 5"/></svg></button>';
    const duo = stage.querySelector('.rv-duo');
    const title = stage.querySelector('b');
    const detail = stage.querySelector('.rv-detail');
    const skip = stage.querySelector('button');
    const chosen = voted(guess);
    detail.textContent = chosen ? '你选了 '+guess+' 图' : '哪一张保留了原来的五官？';
    const points = highlights(spots, original.width);
    const panes = ['A','B'].map(side => {
      const photo = document.createElement('div');
      photo.className = 'rv-photo';
      photo.innerHTML = '<div class="rv-plane"><canvas></canvas></div><span></span><strong></strong>';
      photo.querySelector('span').textContent = side + (side === guess ? ' · 已选' : '');
      const source = side === originalSide ? original : opening;
      const image = photo.querySelector('canvas');
      image.width = source.width;
      image.height = source.height;
      image.getContext('2d').putImageData(source,0,0);
      duo.append(photo);
      return {photo,side};
    });
    root.dataset.reversal = 'show';
    root.querySelector('.spot-body').append(stage);

    let ready = 0, end = 0, closed = false;
    function dispose() {
      if (closed) return;
      closed = true;
      clearTimeout(ready);
      clearTimeout(end);
      skip.removeEventListener('click',done);
      stage.remove();
      delete root.dataset.reversal;
    }
    function done() {
      if (closed) return;
      dispose();
      onDone();
    }
    function show() {
      if (closed) return;
      stage.classList.add('rv-open');
      for (const {photo,side} of panes) {
        const real = side === originalSide;
        photo.classList.add(real ? 'rv-real' : 'rv-edited');
        photo.querySelector('strong').textContent = real ? '原图' : '调整后';
        if (real) continue;
        for (const p of points) {
          const ring = document.createElement('i');
          ring.style.left = 100 * p.hitX / opening.width + '%';
          ring.style.top = 100 * p.hitY / opening.height + '%';
          photo.querySelector('.rv-plane').append(ring);
        }
      }
      title.textContent = originalSide+' 是原图';
      detail.textContent = chosen ? (guess===originalSide?'猜对了':'差一点') : points.map(p=>p.name).join(' · ');
      skip.firstChild.nodeValue = '查看成绩';
      end = setTimeout(done,reduce ? 1400 : 2100);
    }
    skip.addEventListener('click',done);
    if (reduce) show();
    else ready = setTimeout(show,640);
    return dispose;
  }
  return {mount,reveal};
})();
