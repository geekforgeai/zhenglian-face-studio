;(() => {
  'use strict';

  const SIZE = 624, CLUE_COST = 2;
  const levels = [
    {name:'简单', count:8, lives:5, strength:.98, radius:.96, contrast:.93},
    {name:'经典', count:10, lives:4, strength:.80, radius:.88, contrast:.70},
    {name:'困难', count:14, lives:3, strength:.65, radius:.81, contrast:.54},
    {name:'极限', count:18, lives:3, strength:.52, radius:.75, contrast:.40}
  ];
  const pairLevels = [
    {name:'简单', count:12, lives:4, pixels:14, radius:.96, contrast:.93},
    {name:'经典', count:12, lives:4, pixels:10, radius:.88, contrast:.70},
    {name:'困难', count:12, lives:4, pixels:7, radius:.81, contrast:.54},
    {name:'极限', count:12, lives:4, pixels:4.5, radius:.75, contrast:.40}
  ];
  const singleDetail={name:'只差一处',count:1,lives:2,pixels:4.5};
  function courseLevel(stage,spec=StageRun.plan(stage)){
    const {kind,count,rest}=spec;
    // Short breaks and accuracy rounds deliberately use more visible edits.
    const d=StageRun.difficulty(stage)*(rest?.67:kind==='perfect'?.73:kind==='collapse'?.92:1);
    let easy=Math.max(1,Math.round(count*(.13+.56*(1-d)**2)));
    let fine=Math.min(count-easy,Math.round(count*.72*d*d));
    if(kind==='mystery'){easy=0;fine=Math.max(1,fine)}
    if(kind==='twins'){easy=0;fine=1+Math.round(2*d)}
    if(kind==='focus'){easy=0;fine=1}
    // Continuous interpolation keeps freckles and other small details
    // from jumping back to a darker, larger setting on a tier boundary.
    function band(count,pixels){
      const j=pixels>=10?0:pixels>=7?1:2;
      const high=pairLevels[j],low=pairLevels[j+1];
      const t=(pixels-high.pixels)/(low.pixels-high.pixels);
      const mix=k=>high[k]+(low[k]-high[k])*t;
      return {count,pixels,radius:mix('radius'),contrast:mix('contrast')};
    }
    // The first few one-detail rounds teach progressively finer changes.
    const focus=[7.5,6.5,5.7,5.2][Math.floor((stage-1)/20)]??(4.5+.7*60/(stage-20));
    const bands=[band(easy,14-3.5*d),band(count-easy-fine,kind==='twins'?8-1.5*d:10-3*d),
      band(fine,kind==='focus'?focus:6.5-2*d)];
    const pixels=bands.reduce((sum,b)=>sum+b.count*b.pixels,0)/count;
    return {...pairLevels[StageRun.chapter(stage)],...spec,...band(count,pixels),bands};
  }
  const singleLevels=levels;
  const tierMemory={},highs={spot:[0,0,0,0],pair:[0,0,0,0],dozen:[0,0,0,0]};
  const rect = { x: 0, y: 0, w: SIZE, h: SIZE };
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const distance2 = (p, x, y) => ((x - p.x) / p.rx) ** 2 + ((y - p.y) / p.ry) ** 2;
  const icon = id => '<svg aria-hidden="true"><use href="#' + id + '"/></svg>';
  const eye = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M1.8 12Q12-4 22.2 12Q12 28 1.8 12Z"/><circle cx="12" cy="12" r="3.5"/></svg>';
  const lens = '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6M7 10h6m-3-3v6"/></svg>';
  const laurel = '<svg class="spot-laurel" aria-hidden="true" viewBox="0 0 25 42">' +
    '<path d="M18 3C4 9 2 29 23 39" fill="none" stroke="currentColor" stroke-width="1"/>' +
    '<path d="M12 8C12 3 17 1 22 1Q19 7 12 8ZM9 15Q4 10 8 3Q12 8 9 15ZM8 22Q2 19 1 12Q8 15 8 22ZM12 30Q5 30 1 23Q9 23 12 30ZM20 37Q13 40 6 34Q13 31 20 37ZM9 18Q10 10 18 9Q16 16 9 18ZM10 25Q10 18 16 15Q16 22 10 25ZM16 32Q11 27 16 21Q19 27 16 32ZM22 37Q16 33 20 27Q24 31 22 37Z"/></svg>';

  // Inverse sampling keeps the borders of a correction continuous. Measure
  // the same field at lower resolution when comparing possible locations.
  function field(p, step, visit) {
    const {x, y, w, h, shiftX, shiftY, scaleX, scaleY, tilt} = p;
    const left = Math.max(0, Math.floor(x - w)), right = Math.min(SIZE, x + w);
    const top = Math.max(0, Math.floor(y - h)), bottom = Math.min(SIZE, y + h);
    for (let j = top; j < bottom; j += step) {
      const v = j - y, span = 1 - (v / h) ** 2;
      for (let i = left; i < right; i += step) {
        const u = i - x, r = span - (u / w) ** 2;
        if (r <= 0) continue;
        // A neighbouring jaw or eyebrow must never move a protected feature.
        // Fade out the field at the boundary so no hard seams are introduced.
        let gain = r * r;
        for (const keep of p.limits) {
          gain *= clamp((distance2(keep, i, j) - 1) * .9, 0, 1);
        }
        if (!gain) continue;
        visit(i, j, (u * scaleX - shiftX) * gain, (v * scaleY - shiftY + u * tilt) * gain);
      }
    }
  }

  // Reject fields that move too few pixels to see on a mobile display.
  function measure(p, pixels) {
    let weight = 0, cx = 0, cy = 0;
    field(p, 3, (i, j, dx, dy) => {
      const a = 4 * (i + j * SIZE);
      const b = 4 * (clamp(Math.round(i + dx), 0, SIZE - 1) +
        SIZE * clamp(Math.round(j + dy), 0, SIZE - 1));
      const diff = (Math.abs(pixels[a] - pixels[b]) + Math.abs(pixels[a+1] - pixels[b+1]) +
        Math.abs(pixels[a+2] - pixels[b+2])) / 3;
      const amount = clamp(diff - 11, 0, 55);
      weight += amount;
      cx += amount * i;
      cy += amount * j;
    });
    p.weight = weight;
    p.hitX = weight ? cx / weight : p.x;
    p.hitY = weight ? cy / weight : p.y;
    return p;
  }

  // Only extend a jaw or chin hit to a point that this warp actually
  // changes. Sampling the single field avoids crediting a neighbouring edit.
  function contourPixel(p,x,y,image){
    if(!image||(p.group!=='jaw'&&p.group!=='chin'))return false;
    const i=Math.round(x),j=Math.round(y),u=i-p.x,v=j-p.y;
    const span=1-(u/p.w)**2-(v/p.h)**2;
    if(span<=0||i<0||j<0||i>=SIZE||j>=SIZE)return false;
    let gain=span*span;
    for(const keep of p.limits)gain*=clamp((distance2(keep,i,j)-1)*.9,0,1);
    if(!gain)return false;
    const xx=clamp(i+(u*p.scaleX-p.shiftX)*gain,0,SIZE-1);
    const yy=clamp(j+(v*p.scaleY-p.shiftY+u*p.tilt)*gain,0,SIZE-1);
    const x0=Math.floor(xx),y0=Math.floor(yy),a=xx-x0,b=yy-y0;
    const data=image.data;
    const value=(x,y)=>{
      const k=(y*SIZE+x)*4;
      return .2126*data[k]+.7152*data[k+1]+.0722*data[k+2];
    };
    const row=y=>value(x0,y)*(1-a)+value(Math.min(SIZE-1,x0+1),y)*a;
    return Math.abs(value(i,j)-row(y0)*(1-b)-row(Math.min(SIZE-1,y0+1))*b)>=12;
  }


  function puzzle(api,original,level){
    if(level.bands||level.count===12&&level.pixels)return dealDozen(api,original,level);
    // Retry with different protected areas, never relax the skin checks.
    let best=[];
    const goal=level.count===18?16:level.count===14?13:level.count;
    // Only unusually sparse, partly covered faces need extra attempts.
    // All attempts share exactly the same visibility and spacing checks.
    const minimum=level.count===18?12:level.count===14?11:level.count;
    const attempts=level.pixels?32:16;
    for(let n=0;n<5||(n<attempts&&best.length<minimum);n++){
      const set=dealSpots(api,original,level);
      if(set.length>best.length)best=set;
      if(best.length>=goal)break;
    }
    if(!best.length)throw new Error('照片细节不足');
    return best;
  }

  function dealDozen(api,original,level) {
    // Preserve one natural area per board. When coverage is tight, resample
    // with a smaller mask before changing spacing, never the skin checks.
    const collapse=level.kind==='collapse';
    let best=[];
    for(let pass=0;pass<16;pass++){
      const spots=dealSpots(api,original,level,pass);
      if(spots.length===level.count)return spots;
      if(collapse&&spots.length>best.length)best=spots;
    }
    // Very sparse or obscured faces can use the lower end of the special
    // round's range. Keep the measured spots rather than hiding one in hair.
    if(collapse&&best.length>=12)return best;
    throw new Error('可见的五官细节不足');
  }

  function dealSpots(api, original, level, pass=0) {
    const {count: COUNT, strength, radius, contrast, pixels} = level;
    const random=level.random||Math.random;
    const sign=()=>random()<.5?-1:1;
    const sample=items=>items[Math.floor(random()*items.length)];
    const paired=!!level.bands||!!pixels&&COUNT===12;
    const detailOnly=level.kind==='focus'||level.kind==='twins';
    // Shuffle the quota separately from the candidate order. Each spot gets
    // one ticket only after it passes all face, visibility and spacing tests.
    const bands=paired&&level.bands;
    const tickets=[];
    if(bands){
      for(const [i,band] of bands.entries())
        for(let k=0;k<band.count;k++)tickets.push(i);
      for(let i=tickets.length-1;i>0;i--){
        const j=Math.floor(random()*(i+1));
        [tickets[i],tickets[j]]=[tickets[j],tickets[i]];
      }
    }
    const [top, bottom, center, eyes, half, nose, lips] = api.face.row;
    // Match the two-pixel sheet trim used by CastingRenderer for both axes.
    const sx = SIZE / ((api.image.naturalWidth >> 1) - 4), sy = SIZE / (bottom - top - 4);
    const originX = (center - 2) * sx, originY = (eyes - 2) * sy;
    const unitX = half * sx, unitY = (lips - eyes) * sy / 2.24;
    const noseY = (nose - eyes) * sy / unitY;
    // Keep a major area intact. Then independently spare one side of several
    // paired features. This varies clusters without narrowing tap targets.
    // Each mask also prevents neighbouring edits from moving the original.
    const regions=['eye-1','eye1','brow-1','brow1','mouth','nose'];
    const untouched=[];
    if(paired){
      if(pass<3)untouched.push(sample(['eye-1','eye1','brow-1','brow1','nose-1','nose1','chin']));
      if(pass<2)untouched.push('jaw'+sign());
    }else{
      untouched.push(sample(regions));
      if(random() < .06)untouched.push(sample([...regions,'chin'].filter(k=>k!==untouched[0])));
      if(random()<.70)untouched.push('eye'+sign());
      if(random()<.75)untouched.push('jaw'+sign());
      if(random()<.60)untouched.push('chin');
      if(random()<.75)untouched.push('cheek'+sign());
      if(!untouched.includes('nose')&&random()<.73)untouched.push('nose'+sign());
    }
    const reserved=(group,x)=>untouched.includes(group)||untouched.includes(group+Math.sign(x));
    const preserve = [];
    function protect(group, x, y, rx, ry) {
      if(!reserved(group,x))return;
      preserve.push({x:originX+x*unitX, y:originY+y*unitY, rx:rx*unitX, ry:ry*unitY});
    }
    for (const d of [-1,1]) {
      protect('eye',d,-.05,.79,.40);
      protect('brow',1.07*d,-.64,.84,.28);
      protect('cheek',d*1.43,1.38,.44,.46);
      protect('jaw',d*1.57,2.21,.44,.49);
      protect('nose',d*.46,noseY-.16,.34,.32);
    }
    protect('nose',0,noseY-.12,.65,.45);
    protect('mouth',0,2.24,1,.41);
    protect('chin',0,3.52,.94,.55);
    // Vary the small landmarks too. A protected nose tip alone does not
    // cover the bridge. Use the same masks for drawing and hit testing.
    const landmarks=[
      ['鼻梁',0,.59,.49,.43],['左嘴角',-.77,2.20,.42,.39],
      ['右嘴角',.77,2.20,.42,.39],['唇峰',0,2.15,.39,.40]
    ];
    const kept=new Set();
    function keepLandmark([name,u,v,rx,ry]){
      kept.add(name);
      preserve.push({x:originX+u*unitX,y:originY+v*unitY,rx:rx*unitX,ry:ry*unitY});
    }
    if(reserved('nose',0))keepLandmark(landmarks[0]);
    if(!reserved('mouth',0)&&(!paired||pass<2)){
      const count=paired?1:random()<.64?2:1;
      while(kept.size<count)keepLandmark(sample(landmarks.filter(([name])=>!kept.has(name))));
    }
    // Sample skin around the actual landmarks. A high-contrast edge on a
    // fringe is not evidence of a visible eyebrow. Require clear skin above
    // the brow and on the inside of a contour before using either.
    const bytes=original.data;
    const X=u=>originX+u*unitX,Y=v=>originY+v*unitY;
    const at=(x,y)=>4*(Math.round(y)*SIZE+Math.round(x));
    const ref=[];
    for(const d of [-1,1])for(let i=0;i<5;i++)for(let j=0;j<5;j++)
      ref.push(bytes[at(X(d*(.56+i*.17)),Y(.52+j*.14))]);
    const light=ref.sort((a,b)=>a-b)[30];
    function skin(x,y){
      if(x<3||x>SIZE-4||y<3||y>SIZE-4)return false;
      const i=at(x,y),r=bytes[i],g=bytes[i+1],b=bytes[i+2];
      return r>=light*.55 && g>=light*.28 && r>=g+2 && r>=b+4;
    }
    // The warm backdrop in some sheets passes a loose skin test.
    // Check a 13px patch against the stronger colour of real face contours.
    function onFace(x,y){
      if(x<7||x>SIZE-8||y<7||y>SIZE-8)return false;
      let count=0;
      for(let j=-6;j<=6;j+=6)for(let i=-6;i<=6;i+=6){
        const k=at(x+i,y+j),r=bytes[k],g=bytes[k+1],b=bytes[k+2];
        if(r>=light*.55&&g>=light*.28&&r-g>=15&&r-b>=22)count++;
        else if(!i&&!j)return false;
      }
      return count>=7;
    }
    function clear(u,v,w,h,needed){
      let hits=0;
      for(let i=-3;i<=3;i++)for(let j=-2;j<=2;j++)
        hits+=Number(skin(X(u+w*i/3),Y(v+h*j/2)));
      return hits>=needed;
    }
    const options=[];
    function add(...args){
      if(!bands){
        const p=feature(null,...args);
        if(p)options.push(p);
        return;
      }
      // Do not resize a picked warp after measuring it. Each strength changes
      // the visible area and even the most natural point to tap.
      const variants=bands.map((b,i)=>b.count?feature(i,...args):null);
      const rank=Math.max(...variants.map(p=>p?.rank||0));
      if(rank>0)options.push({
        // In short rounds the highest-contrast landmark should not be
        // picked automatically. The visibility threshold is checked in fill.
        rank:COUNT<=6?.25*rank+.75*random():rank,variants
      });
    }
    function feature(band,name,group,u,v,w,h,dx,dy,scaleX=0,scaleY=0,tilt=0,priority=1){
      if(reserved(group,u)||kept.has(name)||(name==='嘴唇'&&kept.has('唇峰')))return;
      const x=X(u),y=Y(v);
      const limits=preserve.filter(q=>Math.abs(q.x-x)<w*unitX+1.5*q.rx && Math.abs(q.y-y)<h*unitY+1.5*q.ry);
      // Silhouettes can look cut out at the same displacement as a pupil.
      const contour=['jaw','chin','cheek'].includes(group);
      if(pixels&&contour&&(!paired||detailOnly||group==='cheek'||level.kind==='perfect'&&group==='jaw'))return;
      const gain=contour ? strength*.78 : strength;
      const base={name,group,x,y,limits,preserve,w:w*unitX,h:h*unitY};
      // A few subtle one-axis edits in the advanced solo game, too.
      const fine=(band===null?pixels:bands[band].pixels)||(!contour&&COUNT>=14&&random()<(COUNT===18?.33:.18)?(COUNT===18?6.5:8):0);
      let p;
      if(fine){
        const horizontal=group==='nose'&&(!bands||name==='鼻梁'||random()>.25)||
          paired&&group==='jaw'||name.endsWith('瞳孔')||name.endsWith('眼神')||
          bands&&name.endsWith('嘴角')&&(smile?widen:random()<.28);
        // Very low-contrast faces may need a slightly greater shift in
        // a retry. Cap the adjustment below the previous difficulty's range.
        let step=paired&&pass>=5
          ? fine*(bands&&COUNT>12&&pass<11?sign():pass%2?-1:1)*Math.min(1.25,1+.05*(pass-5))
          : fine*sign()*(.95+.10*random());
        if(bands&&name.endsWith('眼神'))step=bigEye*Math.abs(step);
        if(smile&&name.endsWith('嘴角'))step=(horizontal?Math.sign(u)*crooked:crooked)*Math.abs(step);
        p=measure({...base,shiftX:horizontal?step:0,shiftY:horizontal?0:step,
          scaleX:0,scaleY:0,tilt:0,fine:true},bytes);
        if(p.weight<Math.max(140,unitX*unitY*.10)){
          if(pixels)return;
          p=null;
        }
      }
      if(!p)p=measure({...base,shiftX:dx*unitX*gain,shiftY:dy*unitY*gain,
        scaleX:scaleX*gain,scaleY:scaleY*gain,tilt:tilt*gain},bytes);
      if(!p.weight)return;
      // Keep broad and fine edits in the pool as displacements shrink.
      // The centre and protected areas always use the actual, smaller field.
      p.weight/=p.fine?Math.min(1,fine/14):Math.max(.61,gain);
      if(contour){
        // The changed contour can move a full fingertip away from its old
        // position. Require skin at the target both before and after warping.
        const sx=group==='chin'?0:-Math.sign(u)*unitX*.04;
        const sy=group==='chin'?-unitY*.04:group==='jaw'?-unitY*.018:0;
        let safe=false;
        for(let i=0;i<=9;i++){
          const a=p.hitX-x,b=p.hitY-y;
          const gain=Math.max(0,1-(a/p.w)**2-(b/p.h)**2)**2;
          const px=p.hitX+(a*p.scaleX-p.shiftX)*gain;
          const py=p.hitY+(b*p.scaleY-p.shiftY+a*p.tilt)*gain;
          if(onFace(p.hitX,p.hitY)&&onFace(px,py)){
            safe=true;break;
          }
          p.hitX+=sx;p.hitY+=sy;
        }
        if(!safe||Math.abs(p.hitX-originX)>2.05*unitX)return;
      }
      p.rank=(.35+.65*random())*priority*Math.min(1,p.weight/(Math.min(1.30,1.50*w*h)*unitX*unitY));
      if(band!==null)p.band=band;
      return p;
    }
    const detail=!!pixels||COUNT>10;
    const bigEye=sign(),highBrow=sign(),jaw=sign(),crooked=sign();
    // Keep a single gaze direction and a coherent smile when both sides
    // happen to be picked. Local edits still have independent hit targets.
    const look=bands&&random()<.38,smile=bands&&random()<.56;
    const widen=smile&&random()<.28;
    for(const d of [-1,1]){
      const label=d<0?'左':'右',size=bigEye*d;
      // A single broad edit or two separated local edits. Never stack a
      // whole-eye deformation on a pupil or a whole lip over two corners.
      if(clear(d,.40,.42,.08,9)){
        if(!detail||(!paired||!pass)&&random()<(COUNT===14?.38:.09)){
          add(label+'眼','eye',d,0,.94,.51,.10*sign(),.082*size,.36*size,.45*size,.24*sign());
        }else{
          // If the pupil sits too close to an outer lid in a dense board,
          // the inner corner provides a separate, anatomically local option.
          if(bands&&(pass>=2||random()<.21)&&clear(.46*d,.32,.18,.08,24))
            add(label+'内眼角','eye',d*.47,.035,.46,.4,0,.11*sign(),0,0,0,pass>=2?.84:.58);
          if(look)add(label+'眼神','eye',d*.975,-.015,.58,.43,.15*bigEye,0);
          else add(label+'瞳孔','eye',d*.874,0,.48,.41,.134*sign(),.06*sign(),.43*size,.44*size);
          if(bands&&(!pass||COUNT<10||pass%2)&&random()<.34&&clear(1.45*d,.34,.21,.12,24))
            add(label+'下眼睑','eye',d*1.36,.18,.57,.42,0,.16*sign());
          else add(label+'眼尾','eye',d*1.61,-.05,.56,.44,.115*d,.21*sign(),0,.13,.28*sign());
        }
      }
      if(clear(1.02*d,-1.07,.60,.125,25)){
        const high=d===highBrow?-.224:.17;
        if(!detail||(!paired||!pass)&&random()<(COUNT===14?.38:.11)){
          add(label+'眉','brow',d*1.05,-.63,1.02,.47,.12*sign(),high,.10,-.24,.33*d*sign());
        }else{
          add(label+'眉头','brow',d*.58,-.61,.59,.44,.14*d,high,.10,.23);
          if(bands&&random()<.34&&clear(1.63*d,-.90,.23,.13,32))
            add(label+'眉梢','brow',d*1.68,-.57,.57,.46,0,-high);
          else if(clear(1.49*d,-.97,.26,.09,31))
            add(label+'眉峰','brow',d*1.47,-.67,.60,.45,.095*sign(),-high,.12,.22,.35*d);
        }
      }
      // Only a visible lower jaw, never the temple, ear, hair or neckline.
      if(clear(d*1.26,2.23,.24,.17,28)){
        const v=sample([1.97,2.15,2.38,2.58,2.75]),u=d*(1.81-(v-2.12)*.51);
        add(label+'下颌','jaw',u,v,.83,.87,.323*jaw,.115*sign(),0,0,.08*sign());
      }
      if(clear(1.39*d,1.31,.38,.37,31)){
        add(label+'颧骨','cheek',1.48*d,1.05+.48*random(),.68,.69,.23*sign(),.28*sign(),.4*sign(),-.2);
      }
      if(detail||random()<.45)
        add(label+'鼻翼','nose',d*.46,noseY-.16,.51,.525,d*.225*sign(),.10*sign(),.33*sign(),.21);
      add(label+'嘴角','mouth',d*.77,2.20,.58,.49,.13*d*sign(),.21*crooked*d,.13,.10,.28*sign());
    }
    add('鼻梁','nose',0,.59,.65,.81,.32*sign(),.06,.27*sign(),.08);
    // A broad tip would move the protected wing or waste the other slot.
    if(!reserved('nose',1)&&!reserved('nose',-1))
      add('鼻尖','nose',0,noseY-.16,.84,.65,.28*sign(),.12*sign(),.32*sign(),.17,0,detail ? .92 : 1);
    if(detail){
      if(bands&&!kept.has('唇峰')&&random()<.46)
        add('下唇','mouth',0,2.41,.59,.51,0,.15*sign());
      else add('唇峰','mouth',0,2.15,.51,.52,.07*sign(),.145*sign(),-.15,.43*sign());
    }else{
      add('嘴唇','mouth',0,2.24,1.23,.71,.185*sign(),.087*sign(),.25*sign(),-.35,.36*sign());
    }
    if(clear(0,2.94,.31,.12,27))
      add('下巴','chin',0,3.37,1.18,.85,.25*sign(),.30*sign(),.2*sign());
    // Small, distinct complexion changes. The entire brush must be within
    // an unobstructed skin patch. No dots on fringes, lips or neck.
    const kinds=['mole','freckle','blemish'];
    const markLimit=detailOnly||level.kind==='mystery'||level.kind==='perfect'&&pass<5?0:bands?
      Math.min(Math.floor(COUNT/2),Math.floor((COUNT+2)/5)+(pass<10?0:pass<12?1:3)):
      paired?(pass<2?4:pass<5?5:7):COUNT===18?7:COUNT===14?6:COUNT===10?4:3;
    const skinSites=[
      ['眼下',1.15,.61],['面颊',1.41,1.27],['颊侧',1.35,1.81],
      ['唇侧',1.12,2.47],['额角',1.02,-1.34],['前额',.39,-1.31],
      ['下颌',.69,2.84],['鼻侧',.69,1.04],['眉间',.19,-.69],
      ['额头',.70,-1.81],['额角',1.36,-1.41],['下颌',1.16,2.74],
      ['颊侧',1.64,.82],['眼下',.71,.55]
    ];
    if(paired&&pass>=4)skinSites.push(['下巴',.27,3.03],['颊侧',1.13,1.73],['眼下',1.55,.52],['下颌',1.46,2.17]);
    if(markLimit&&(!pixels||paired))for(const d of [-1,1])for(const [label,u,v] of skinSites){
      // For sparse or shadowed faces sweep the clear patches in both
      // directions. Different types must remain available even on a re-deal.
      const sweep=paired&&pass>=5;
      const a=d*(u+.29*(sweep?((pass*7%11)/10-.5):random()-.5));
      const b=v+.20*(sweep?((pass*3%11)/10-.5):random()-.5);
      const x=X(a),y=Y(b);
      if(preserve.some(p=>distance2(p,x,y)<2.0)||!clear(a,b,.235,.218,35)||!onFace(x,y))continue;
      const kind=sweep?kinds[(options.length+pass)%3]:sample(kinds);
      const mark=(kind==='blemish'?10:kind==='mole'?7.8:5.7)*radius*(bands?1.10:1)*(.96+random()*.13);
      // Store the pattern with the puzzle: a repair or replay cannot reroll it.
      const angle=kind==='freckle'?random()*Math.PI*2:0;
      options.push({name:(d<0?'左':'右')+label+(kind==='mole'?'痣':kind==='freckle'?'雀斑':'痘印'),
        group:'mark',kind,angle,contrast,x,y,hitX:x,hitY:y,preserve,w:unitX*.43,h:unitY*.43,mark,
        rank:.3+random()*.64,weight:unitX*unitY*2});
    }
    const selected=[];
    options.sort((a,b)=>b.rank-a.rank);
    function available(p,gap){
      if(Math.min(p.hitX,p.hitY,SIZE-p.hitX,SIZE-p.hitY)<32)return false;
      if(p.mark&&(selected.filter(q=>q.mark).length>=markLimit||
        selected.filter(q=>q.kind===p.kind).length>=(COUNT>=14||paired&&pass>=5?3:2)))return false;
      if(preserve.some(q=>distance2(q,p.hitX,p.hitY)<1.3))return false;
      for(const q of selected){
        const dx=p.hitX-q.hitX,dy=p.hitY-q.hitY;
        if(Math.hypot(dx,dy)<(bands&&pass<2?63:bands&&pass<4?54:bands&&pass<10?50:bands&&pass<12?47:paired&&pass<6?44:40)||Math.hypot(dx/unitX,dy/unitY)<gap)return false;
        if(p.mark&&q.mark&&(Math.hypot(dx/unitX,dy/unitY)<(bands&&COUNT>12&&pass>=4?.72:.82)||
          (p.kind===q.kind&&Math.abs(dy)<unitY*.35)))return false;
        if(q.group===p.group){
          if(p.name==='鼻尖'||q.name==='鼻尖') {
            if(![p.name,q.name].includes('鼻梁'))return false;
          }
          if(p.name==='嘴唇'||q.name==='嘴唇')return false;
        }
      }
      return true;
    }
    const used=new Set();
    function fill(pool,limit,spacing,threshold){
      for(const candidate of pool){
        if(selected.length>=limit)break;
        if(used.has(candidate))continue;
        let tried=0;
        for(let i=0;i<(bands?tickets.length:1);i++){
          const band=tickets[i];
          if(bands){
            if(tried&(1<<band))continue;
            tried|=1<<band;
          }
          const p=candidate.variants?candidate.variants[band]:candidate;
          if(!p)continue;
          // Score a pupil and a full jaw in proportion to their area.
          const area=Math.min(1,Math.max(.25,p.w*p.h/(unitX*unitY)*1.18));
          if(p.weight<threshold*area*unitX*unitY||!available(p,spacing))continue;
          if(bands){
            if(p.mark){
              p.band=band;
              p.mark*=bands[band].radius/radius;
              p.contrast=bands[band].contrast;
            }
            tickets.splice(i,1);
            used.add(candidate);
          }
          selected.push(p);
          break;
        }
      }
    }
    // Prefer recognisable facial expressions. A covered brow is never
    // backfilled with hair or an invisible distortion to reach the quota.
    if(paired){
      const features=options.filter(p=>!p.mark);
      // Give the densest boards 2–3 complexion details. Only a sparse or
      // unusually obscured portrait may need extra marks as a fallback.
      const target=bands?COUNT-(detailOnly||COUNT<=4&&random()<.38?0:Math.max(0,COUNT-13,
        Math.floor(random()*(Math.min(markLimit,3)+1)))):pass<2?8+Math.floor(random()*3):9;
      fill(features,target,.88,.74);
      fill(features,target,.70,.54);
      fill(options,COUNT,.78,.57);
      fill(options,COUNT,.60,.45);
      if(bands&&COUNT>12&&pass>=4)fill(options,COUNT,.55,.44);
      return selected;
    }
    if(pixels){
      fill(options,COUNT,1.08,.85);
      fill(options,COUNT,.73,.44);
      return selected;
    }
    const features=options.filter(p=>!p.mark);
    fill(features,COUNT-(detail?3:1),detail ? .71 : .90,.71);
    fill(options,COUNT,detail ? .69 : .81,.64);
    fill(options,COUNT,.58,.54);

    return selected;
  }

  // Sum displacements before a single bilinear resampling pass. Never warp
  // the already edited image, so the final fix restores the source exactly.
  function paint(original, current, offsets, spots) {
    offsets.fill(0);
    for (const p of spots) {
      if (p.found || p.mark) continue;
      field(p, 1, (x, y, dx, dy) => {
        const n = (y * SIZE + x) * 2;
        offsets[n] += dx;
        offsets[n+1] += dy;
      });
    }
    const src = original.data, dst = current.data, stride = SIZE * 4;
    dst.set(src);
    for (let j = 0, t = 0; j < SIZE; j++) {
      for (let i = 0; i < SIZE; i++, t += 2) {
        if (!(offsets[t] || offsets[t+1])) continue;
        const x = clamp(i + offsets[t], 0, SIZE - 1.001);
        const y = clamp(j + offsets[t+1], 0, SIZE - 1.001);
        const a = Math.floor(x), b = Math.floor(y), k = 4 * (b * SIZE + a);
        const u = x - a, v = y - b;
        for (let c = 0; c < 3; c++) {
          const n = k + c;
          dst[2*t+c] = (1-v) * ((1-u)*src[n] + u*src[n+4]) +
            v * ((1-u)*src[n+stride] + u*src[n+stride+4]);
        }
      }
    }
    // Sample a compact skin patch, then draw in one pass from the original
    // on every change so that removing a spot cannot leave a stain.
    function dab(x,y,radius,pigment,alpha){
      for(let j=Math.floor(y-radius);j<=y+radius;j++){
        for(let i=Math.floor(x-radius);i<=x+radius;i++){
          const r=((i-x)/radius)**2+((j-y)/radius)**2;
          if(r>=1)continue;
          const shade=alpha*(1-r)**1.45,n=4*(j*SIZE+i);
          // Blend with local brightness. A small floor keeps shadow detail
          // visible on phones and the cap avoids solid black marks.
          for(let k=0;k<3;k++){
            const channel=dst[n+k],depth=Math.min(pigment[k],38+channel*.62);
            dst[n+k]-=Math.min(depth*shade,channel*.72);
          }
        }
      }
    }
    for(const {mark,kind,angle,contrast,found,x,y} of spots){
      if(!mark||found)continue;
      if(kind==='blemish'){
        dab(x,y,mark*1.17,[37,86,78],contrast);
        dab(x,y,mark*.58,[56,64,59],contrast);
      }else if(kind==='freckle'){
        const c=Math.cos(angle),s=Math.sin(angle);
        for(const [u,v,z,a] of [[-.97,.12,.91,.83],[.18,-.56,1,1],[.93,.72,.73,.68]])
          dab(x+(u*c-v*s)*mark,y+(v*c+u*s)*mark,mark*z,[100,118,115],contrast*a);
      }else dab(x,y,mark,[136,144,138],contrast);
    }
  }


  window.startSpot = function(host, api) {
    const paired=!!api.paired,mode=paired?api.kind:'spot';
    const course=mode==='climb',one=mode==='pair';
    const day=api.daily;
    const run=course&&!day?StageRun.status():null;
    const stage=day?day.index:run?run.cleared+1:0;
    const difficulty=day?courseLevel(day.level,day.spec):course?courseLevel(stage):null;
    const mystery=difficulty?.kind==='mystery';
    const lockedTier=course?StageRun.chapter(stage):one?3:null;
    const levels=paired?pairLevels:singleLevels, memoryBests=highs[mode];
    const levelAt=i=>difficulty||(one?singleDetail:levels[i]);
    let stagePassed=false,settled=null,stale=false;
    function readBoard(){
      if(!day)return StageRun.board(run);
      const a=day.progress()||{};
      return {misses:a.misses||0,help:!!a.help,[api.face.id[0]]:{id:api.face.id,seed:day.seed,guess:a.guess||null,mask:a.mask||0}};
    }
    const checkpoint=course&&readBoard();
    const prior=checkpoint?.[api.face.id[0]];
    const samePhoto=course&&prior?.id===api.face.id;
    const seed=course?(samePhoto?prior.seed:Math.floor(Math.random()*4294967296)):0;
    if(course){
      let state=seed;
      difficulty.random=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
    }
    function bestFor(index){
      if(course)return 0;
      const n=readValue(mode+'.best.'+index,0);
      return Math.max(memoryBests[index],Number.isInteger(n)&&n>=0&&n<=100?n:0);
    }
    const stored = lockedTier ?? api.resume?.tier ?? tierMemory[mode] ?? readValue(mode+'.tier',1);
    // Before tiers existed the only score belonged to the ten-spot round.
    if (!paired&&!levels.some((_,i)=>bestFor(i))) {
      const legacy = readValue('best.spot',0);
      if (Number.isInteger(legacy) && legacy > 0 && legacy <= 100) {
        memoryBests[1] = legacy;
        writeValue('spot.best.1', legacy);
      }
    }
    let tier = Number.isInteger(stored) && levels[stored] ? stored : 1;
    function rememberTier(){
      // A slow load in a different group must not override a newer choice.
      if(api.home&&(!host.isConnected||host.closest('[hidden],[inert]')))return;
      tierMemory[mode]=writeValue(mode+'.tier',tier)?undefined:tier;
    }
    if(lockedTier===null&&api.resume&&!api.resume.initial)rememberTier();
    let {count:COUNT, lives:LIVES} = levelAt(tier);
    const games=new Map(),firstFound=new Map(),initialTier=tier,initialApi=api;
    const ready=new Map([[initialTier,initialApi]]);
    let switching=false;
    const root = document.createElement('section');
    root.className = 'spot-game';
    root.dataset.spotMode=paired?'pair':'spot';
    if(paired)root.dataset.pairMode=mode;
    if(course){
      root.dataset.stageNumber=String(stage);
      root.dataset.stageKind=difficulty.kind;
      root.dataset.stageDigits=String(String(stage).length);
    }
    root.dataset.spotState = 'play';
    root.dataset.spotAttempt = 'first';
    root.dataset.spotFace = api.face.id;
    const button = (key, inner, style = '') => '<button type="button" class="spot-' +
      key + (style ? ' spot-' + style : '') + '" data-spot="' + key + '">' + inner + '</button>';
    root.innerHTML = '<div class="spot-head">' +
      button('back', icon('arrow') + '返回') + '<b>神颜找茬</b>' +
      button('like', icon('heart') + '<span>收藏</span>') + '</div>' +
      '<div class="spot-body"><div class="spot-heading">' +
      '<div class="spot-tiers" role="group" aria-label="难度">' +
      levels.map((l,i)=>'<button type="button" data-spot-tier="'+i+'">'+l.name+
        '<small>最多 '+l.count+' 处</small></button>').join('')+'</div><h2 class="spot-title"></h2>' +
      '<p class="spot-hint" role="status"></p></div>' +
      '<div class="spot-frame"><canvas data-spot="photo" width="624" height="624" aria-label="轻点人像上不同的地方"></canvas>' +
      '<div class="spot-face-label" hidden></div></div>' +
      '<div class="spot-foot"><div class="spot-stats"><div class="spot-score">' +
      '<span>已修复 <b data-spot="found">0</b> / <span data-spot="total"></span></span>' +
      '<span class="spot-lives"></span></div>' +
      '<div class="spot-track" aria-hidden="true"></div></div>' +
      '<div class="spot-options">' + '<span class="spot-rescueNote"></span>' +
      button('compare', eye + '<span>按住看开局</span>', 'main') +
      button('clue', eye + '闪看原脸 · −' + CLUE_COST + ' 分') +
      button('review', lens + '<span>看漏点</span>') +
      button('side', icon('face-icon') + '<span>看侧脸</span>', 'plain') + '</div>' +
      '<div class="spot-actions">' + button('edit', icon('sliders') + '去捏同款', 'plain') +
      button('retry', icon('undo') + '同题练习') +
      button('next', icon('refresh') + '<span>换张脸</span>', 'plain') +
      '</div></div></div>';
    host.replaceChildren(root);
    host.scrollTop = 0;
    const el = q => root.querySelector(q);
    const frame = el('.spot-frame'), canvas = el('canvas'), heading = el('.spot-title');
    const info = el('.spot-hint'), hold = el('.spot-compare'), side = el('.spot-side');
    const like = el('.spot-like'), name = el('.spot-face-label');
    const review = el('.spot-review'), retry = el('.spot-retry'), foot = el('.spot-foot');
    const clue = el('.spot-clue');
    clue.setAttribute('aria-label','仅一次，闪看原脸 1.5 秒，扣 '+CLUE_COST+' 分');
    const badge=document.createElement('span');
    if(api.home){
      el('.spot-head').hidden=true;
      el('.spot-heading').insertAdjacentHTML('beforeend',spotFormatSwitch(paired));
      badge.className='spot-record';
      like.hidden=true;
      frame.append(badge,like);
      if(course)el('.spot-body').insertAdjacentHTML('beforeend','<div class="adventure-trail"></div>');
      if(paired)el('.spot-body').insertAdjacentHTML('beforeend',pairTabs(mode));
      el('.spot-tiers').hidden=lockedTier!==null;
      el('.spot-body').append(el('.spot-tiers'));
    }
    if(day){
      root.dataset.dailyRound=String(day.index);
      el('.spot-tiers').hidden=true;
      el('.spot-body').insertAdjacentHTML('beforeend','<div class="adventure-trail" hidden></div>');
      el('.spot-edit').hidden=true;
      like.hidden=true;
    }
    let guess=mystery&&samePhoto?prior.guess:null, voteGuardUntil=0;
    let quizUI=null,endReveal=null;
    function persist(bits,errors,choice,help){
      if(day)return day.save({mask:bits,misses:errors,guess:choice,help:!!help})!==false;
      return StageRun.checkpoint(run,api.face.id,seed,bits,errors,choice,help)===true;
    }
    const originalSide=mystery&&seed>=2147483648?'B':'A';
    const tapLabel=mystery?(originalSide==='A'?'B':'A')+' 图，轻点两图不同的位置':paired?'对照图，轻点两图不同的位置':canvas.getAttribute('aria-label');
    clue.hidden = review.hidden = retry.hidden = true;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const events = new AbortController();
    function listen(target, event, handler) {
      target.addEventListener(event, handler, { signal: events.signal });
    }
    let phase = 'play', found = 0, misses = 0, comparing = null, view = 'front';
    let rings = null, summary = '';
    let ctx, original, current, offsets, opening, spots, lastTap = null;
    let practice = false, assisted = false, flashing = false;
    let feedbackTimer, revealTimer, clueTimer;
    const pair=paired?mountPair(frame,canvas,el('.spot-options'),listen,()=>{
      info.textContent=prompt();
    }):null;
    if(mystery){
      // Keep the two hit planes unchanged. Only their presentation order
      // changes, so either side can be tapped and dragged in either layout.
      const left=pair.reference.closest('.spot-frame');
      if(originalSide==='B')frame.after(left);
      left.dataset.label=originalSide+' 图';
      frame.dataset.label=(originalSide==='A'?'B':'A')+' 图';
      pair.reference.setAttribute('aria-label',left.dataset.label+'，轻点两图不同的位置');
    }
    function detachQuiz(){
      quizUI?.dispose();quizUI=null;
      endReveal?.();endReveal=null;
    }
    function pick(choice){
      if(phase!=='play'||practice||guess||found)return false;
      if(!syncRound()){api.toast('已同步另一页面的进度');api.next(nextOptions());return false}
      if(guess)return false;
      if(!persist(mask(),misses,choice,assisted)){api.toast('已同步另一页面的选择');api.next(nextOptions());return false}
      guess=choice;
      info.textContent=prompt();trail();
      return true;
    }
    let rescueTimer=0,softTimer=0,guide='';
    function showGuide(message){
      guide=message;
      if(!info.classList.contains('spot-feedback')&&phase==='play')info.textContent=prompt();
    }
    function resetRescue(){
      clearTimeout(rescueTimer);rescueTimer=0;
      clearTimeout(softTimer);softTimer=0;guide='';
      delete root.dataset.lastChance;
      root.querySelectorAll('.king-region').forEach(n=>n.remove());
      const offer=el('[data-king-help]');
      if(offer)offer.hidden=true;
    }
    function eligible(){
      return course&&phase==='play'&&!practice&&found===COUNT-1&&misses<LIVES;
    }
    function hintArea(){
      const p=spots.find(pt=>!pt.found);
      if(!p)return;
      const xx=Math.round(5*p.hitX/SIZE)*20,yy=Math.round(5*p.hitY/SIZE)*20;
      for(const plane of pair.planes){
        if(plane.querySelector('.king-region'))continue;
        const area=document.createElement('i');
        area.className='king-region';
        area.style.left=clamp(xx,20,80)+'%';area.style.top=clamp(yy,16,84)+'%';
        area.setAttribute('aria-hidden','true');
        plane.append(area);
      }
      root.dataset.spotAssisted='true';
      root.dataset.lastChance='used';
      el('[data-king-help]').hidden=true;
    }
    function checkRescue(){
      if(!course)return;
      if(!eligible()){
        if(phase==='play'&&!practice&&COUNT>=5&&COUNT-found===2&&misses<LIVES&&!assisted){
          if(!softTimer)softTimer=setTimeout(()=>{
            if(phase!=='play'||COUNT-found!==2)return;
            const p=spots.find(p=>!p.found);
            const region=p.hitY/SIZE<.46?'上半张脸':p.hitY/SIZE>.65?'嘴角和下巴附近':'面部中间';
            showGuide('还剩 2 处 · 试着放大看看'+region);
          },8000);
          return;
        }
        resetRescue();return;
      }
      if(assisted){hintArea();return}
      if(rescueTimer||root.dataset.lastChance)return;
      clearTimeout(softTimer);guide='';
      softTimer=setTimeout(()=>{
        if(eligible()&&!assisted)showGuide('只差最后一处 · 10 秒后可看提示');
      },5000);
      rescueTimer=setTimeout(()=>{
        rescueTimer=0;
        if(!eligible()||assisted)return;
        root.dataset.lastChance='ready';
        el('[data-king-help]').hidden=false;
        showGuide('提示已就绪 · 可查看大致区域');
      },15000);
    }
    if(course){
      const offer=document.createElement('button');
      offer.type='button';offer.dataset.kingHelp='';offer.className='king-help';
      offer.innerHTML=lens+'<b>提示</b><span>−2 分</span>';
      offer.hidden=true;
      el('.spot-options').append(offer);
      listen(offer,'click',()=>{
        if(!eligible())return;
        if(!syncRound()){api.next(nextOptions());return}
        if(assisted||!eligible())return;
        clearTimeout(feedbackTimer);
        assisted=true;pair.reset();hintArea();
        persist(mask(),misses,guess,true);
        info.classList.remove('spot-feedback');
        info.textContent=prompt();
      });
    }
    function dispose() {
      if (phase === 'closed') return;
      resetRescue();
      phase = 'closed';detachQuiz();
      events.abort();
      clearTimeout(feedbackTimer);
      clearTimeout(revealTimer);
      clearTimeout(clueTimer);
      root.remove();
    }
    function favorite(value) {
      like.setAttribute('aria-pressed', String(value));
      like.querySelector('span').textContent = value ? '已收藏' : '收藏';
    }
    function refresh(){
      favorite(api.liked());
      if(!api.home)return;
      like.setAttribute('aria-label',api.liked()?'取消收藏':'收藏这张脸');
      const best=bestFor(tier);
      root.dataset.spotBest=String(best);
      badge.hidden=!practice&&!best;
      badge.innerHTML=practice?icon('undo')+'同题练习':icon('trophy')+'本档最高 '+best;
    }
    function mask(){
      return spots.reduce((m,p,i)=>p.found?m|(1<<i):m,0);
    }
    function syncRound(){
      if(!course||practice||phase!=='play'||!spots)return true;
      if(dispose.stale())return false;
      const board=readBoard(),portrait=board[api.face.id[0]];
      const repaired=portrait?.seed===seed&&portrait.id===api.face.id?portrait.mask:0;
      if(mystery&&!guess&&portrait?.seed===seed&&portrait.guess){
        guess=portrait.guess;quizUI?.sync(guess);trail();
      }
      if(board.help&&!assisted){
        assisted=true;
        root.dataset.spotAssisted='true';
        checkRescue();
        info.textContent=prompt();
      }
      const combined=mask()|repaired;
      if(combined===mask()&&misses===board.misses)return true;
      if(combined>=(1<<COUNT)-1)return false;
      misses=board.misses;
      spots.forEach((p,i)=>p.found=!!(combined&(1<<i)));
      found=spots.filter(p=>p.found).length;
      paint(original,current,offsets,spots);render();stats();
      if(mystery)trail();
      info.textContent=prompt();
      return true;
    }
    dispose.refresh=()=>{refresh();syncRound()};
    if(course)dispose.stale=()=>{
      if(day)return day.stale();
      const current=StageRun.status();
      if(mystery&&!practice&&phase==='play'){
        const lock=StageRun.board(current).locked;
        if(lock&&(lock.id!==api.face.id||lock.seed!==seed))return true;
      }
      const known=settled||run;
      return current.cleared!==known.cleared||current.attempt!==known.attempt;
    };
    if(!api.home)listen(like, 'click', () => favorite(api.like()));
    refresh();
    listen(el('.spot-back'), 'click', () => api.exit());
    function nextOptions(){
      if(day)return {};
      if(!course)return {tier};
      return {stage:StageRun.resolve()};
    }
    listen(el('.spot-next'), 'click', () => {
      if(switching||phase==='reveal')return;
      if(day&&phase==='play'){day.status?.();return}
      if(course&&phase==='play'){
        StageRun.select(practice,()=>{if(!syncRound())api.next(nextOptions())});
      }else api.next(nextOptions());
    });
    listen(el('.spot-edit'), 'click', () => {
      if(phase==='result')api.edit(undefined,nextOptions());
    });
    function setPhase(state) {
      if(state!=='play'){resetRescue();root.querySelectorAll('.flip-found').forEach(n=>n.remove())}
      root.dataset.spotState = phase = state;
      if(api.home){
        // Adding a puzzle to favourites exposes its original portrait.
        like.hidden=state!=='result';
        if(like.hidden)delete like.dataset.like;
        else like.dataset.like=api.face.id;
      }
      el('.spot-tiers').inert = state === 'reveal';
      if(paired&&!day)el('.pair-tabs').inert=state==='reveal';
    }
    function render() {
      const pressed = comparing !== null;
      if(phase==='play'){
        // Guess rounds stay blind until reveal. Mirror hit markers on both
        // opening frames, rather than letting just one portrait visibly move.
        if(mystery&&!practice){
          ctx.putImageData(opening,0,0);
          for(const plane of pair.planes){
            plane.querySelectorAll('.flip-found').forEach(node=>node.remove());
            for(const p of spots)if(p.found){
              const ring=document.createElement('i');
              ring.className='flip-found';
              ring.setAttribute('aria-hidden','true');
              ring.style.left=p.hitX*100/SIZE+'%';ring.style.top=p.hitY*100/SIZE+'%';
              plane.append(ring);
            }
          }
        }else ctx.putImageData(flashing?original:current,0,0);
        return;
      }
      const showOriginal=view==='review';
      hold.setAttribute('aria-pressed', String(pressed));
      hold.querySelector('span').textContent = showOriginal
        ? (pressed ? '原生正脸' : '按住看原脸')
        : (pressed ? '开局正脸' : '按住看开局');
      frame.classList.toggle('spot-comparing', pressed);

      if (phase !== 'result') return;
      const reviewing = view === 'review';
      if (rings) rings.hidden = pressed || !reviewing;
      info.textContent = reviewing ?
        (pressed ? '原生正脸 · 松开回到漏点图' : '开局图 · 圈出了漏掉的 ' + (COUNT - found) + ' 处') :
        summary;
      const showOpening = reviewing ? !pressed : pressed;
      if (showOpening) ctx.putImageData(opening, 0, 0);
      else if (view === 'side') api.renderer.draw(ctx, rect, true, {});
      else ctx.putImageData(original, 0, 0);
      canvas.setAttribute('aria-label', api.face.name +
        (showOpening ? '的开局正脸' : view === 'side' ? '的原生侧脸' : '的原生正脸'));
    }

    // Create annotations only after a completed attempt and an explicit
    // review request. Keep them separate from the unmarked opening pixels.
    function missedSpots() {
      const layer = document.createElement('div');
      layer.className = 'spot-rings';
      layer.setAttribute('role', 'img');
      const missing = spots.filter(p => !p.found);
      layer.setAttribute('aria-label', '漏掉了' + missing.map(p => p.name).join('、'));
      for (const p of missing) {
        const mark = document.createElement('i');
        mark.className = 'spot-ring';
        mark.style.left = 100 * p.hitX / SIZE + '%';
        mark.style.top = 100 * p.hitY / SIZE + '%';
        // Leave a gap between adjacent features such as an eye and a brow.
        let size = 1;
        for (const q of missing) {
          if (q === p) continue;
          const gap = Math.hypot((p.hitX-q.hitX) / (p.w+q.w), (p.hitY-q.hitY) / (p.h+q.h));
          size = Math.min(size, 1.24 * gap);
        }
        // Keep the whole ring within the visible photograph.
        const rx = Math.min(size * (['jaw','cheek'].includes(p.group) ? .52 : .67) * p.w, p.hitX - 7, SIZE - p.hitX - 7);
        const ry = Math.min(Math.max(14, size * .64 * p.h), p.hitY - 7, SIZE - p.hitY - 7);
        mark.style.width = 200 * rx / SIZE + '%';
        mark.style.height = 200 * ry / SIZE + '%';
        layer.append(mark);
      }
      frame.append(layer);
      return layer;
    }
    function resultView(next) {
      if (phase !== 'result' || comparing !== null) return;
      const reviewing = next === 'review';
      if (reviewing && found === COUNT) return;
      if (reviewing && !rings) rings = missedSpots();
      root.dataset.spotView = view = next;
      name.hidden = reviewing;
      review.setAttribute('aria-pressed', String(reviewing));
      review.querySelector('span').textContent = reviewing ? '收起漏点' : '看漏点';
      side.querySelector('span').textContent = view === 'side' ? '看正脸' : '看侧脸';
      render();
    }
    function replay() {
      if (phase !== 'result' || comparing !== null) return;
      playRound({spots, practice:true, restart:true});
    }
    function playRound(saved) {
      detachQuiz();resetRescue();
      root.querySelector('.king-finish')?.remove();
      clearTimeout(feedbackTimer);
      clearTimeout(revealTimer);
      clearClue();
      rings?.remove();
      rings = null;
      frame.querySelectorAll('.spot-pulse').forEach(mark => mark.remove());
      frame.querySelector('.run-reward')?.remove();
      LIVES=levelAt(tier).lives;
      spots=saved?.spots||puzzle(api,original,levelAt(tier));
      COUNT=spots.length;
      if(course&&!saved){
        const repaired=samePhoto&&prior.mask<(1<<COUNT)-1?prior.mask:0;
        spots.forEach((p,i)=>p.found=!!(repaired&(1<<i)));
        saved={misses:checkpoint.misses,assisted:checkpoint.help};
        persist(repaired,checkpoint.misses,guess,checkpoint.help);
      }
      root.dataset.spotLevel = levelAt(tier).name;
      root.dataset.spotChances = String(LIVES);
      root.dataset.spotCount = String(COUNT);
      root.dataset.spotBest = String(bestFor(tier));
      for (const b of root.querySelectorAll('[data-spot-tier]')) {
        const index = +b.dataset.spotTier;
        b.setAttribute('aria-pressed', String(index === tier));
        b.setAttribute('aria-label', levels[index].name + '，最多 ' + levels[index].count + ' 处，' +
          levels[index].lives + ' 次机会，最高 ' + bestFor(index) + ' 分');
      }
      if(mystery)el('.spot-score span').firstChild.nodeValue=saved?.practice?'已修复 ':'已找到 ';
      el('[data-spot=total]').textContent = COUNT;
      el('.spot-lives').innerHTML = ('<i>'+icon('heart')+'</i>').repeat(LIVES);
      el('.spot-track').innerHTML = '<i></i>'.repeat(COUNT);

      const solved = spots.filter(p => p.found);
      for (const p of solved) p.found = false;
      paint(original,current,offsets,spots);
      opening.data.set(current.data);
      if (saved && !saved.restart) {
        for (const p of solved) p.found = true;
        if (solved.length) paint(original,current,offsets,spots);
      }
      found = saved?.restart ? 0 : solved.length;
      misses = saved?.misses || 0;
      practice = !!saved?.practice;
      assisted = !!saved?.assisted;
      lastTap = null;
      voteGuardUntil = 0;
      root.dataset.spotAttempt = practice ? 'practice' : 'first';
      if (assisted) root.dataset.spotAssisted = 'true';
      else delete root.dataset.spotAssisted;
      refresh();
      el('.spot-head b').textContent = day?(day.practice?'五关重练':'每日神秘挑战'):practice ? '同题练习' : '神颜找茬';
      comparing=null;
      frame.classList.remove('spot-comparing');
      hold.setAttribute('aria-pressed','false');
      view = 'front';
      summary = '';
      delete root.dataset.spotScore;
      delete root.dataset.spotView;
      delete root.dataset.spotRank;
      setPhase('play');
      pair?.prepare(original,spots);
      name.hidden = review.hidden = retry.hidden = true;
      review.setAttribute('aria-pressed', 'false');
      review.querySelector('span').textContent = '看漏点';
      side.querySelector('span').textContent = '看侧脸';
      trail();
      const live=run?StageRun.status():null,streak=live?.streak;
      el('.spot-next').innerHTML=day?icon('trophy')+'<span>第 '+day.index+' / 5 关</span>':course?(live.shield?StageRun.shieldIcon:icon('trophy'))+'<span>'+(streak?streak+' 连胜'+(live.shield?' · 护盾':''):'连胜成就')+'</span>':icon('refresh')+'<span>换张脸</span>';
      canvas.setAttribute('aria-label', tapLabel);
      info.classList.remove('spot-feedback');
      info.textContent = prompt();
      stats();
      render();
      if(mystery&&!practice)quizUI=Reversal.mount({root,initial:guess,onPick:pick,originalSide});
    }
    function trail(won=false){
      if(!course)return;
      const dest=el('.adventure-trail');
      if(day){dest.hidden=true;return}
      const n=won?stage+1:stage,base=10*Math.floor((n-1)/10);
      const upcoming=StageRun.preview(won?n:n+1);
      const justWon=won&&upcoming.at===n;
      const message=justWon?'下一关 · '+upcoming.title:
        !won&&stage%10===0?'每十关 · 神颜崩坏':
        upcoming.at===n+1&&!won?'下一关 · '+upcoming.title:
        won?'下一关 · '+StageRun.plan(n).count+' 处不同':'第 '+upcoming.at+' 关有奇遇';
      const route=Array.from({length:10},(_,i)=>{
        const at=base+i+1,kind=StageRun.plan(at).kind;
        const state=at<n?'past':at===n?'here':'';
        return '<i class="'+state+' '+(kind==='normal'?'dot':'gem')+'">'+(kind==='collapse'?icon('crown'):'')+'</i>';
      }).join('');
      dest.innerHTML='<span class="trail-track" aria-hidden="true">'+route+'</span><strong>'+message+'</strong>';
      dest.classList.toggle('near',justWon||upcoming.at===n+1&&!won);
      dest.hidden=practice;
    }
    function prompt(){
      if(paired&&guide&&!assisted)return guide;
      if(paired&&pair.zoomed())return '拖动同步查看';
      if(paired&&eligible()&&assisted)return '留意金色区域 · −2 分';
      if(!paired&&flashing)return '记住原脸';
      if(course&&difficulty.kind==='perfect')return '点错一次就要重试';
      if(misses&&misses===LIVES-1)return '最后一次机会';
      if(practice&&!found)return '练习不计分';
      if(course&&!found)return ({focus:'细看五官的位置',twins:'细看微小变化',
          mystery:'找齐后揭晓',collapse:'逐处还原'})[difficulty.kind]||'';
      if(!paired&&!found)return '轻点变形或斑点';
      return '';
    }
    // A last-chance rescue can open early, but shares the same single
    // use and penalty with the final three, including across tier changes.
    function canRescue(){
      return !paired&&phase==='play'&&!assisted&&found<COUNT&&misses<LIVES&&
        (COUNT-found<=3||(found*2>=COUNT&&misses===LIVES-1));
    }
    function clearClue(){
      clearTimeout(clueTimer);
      if(!flashing)return;
      flashing=false;
      delete root.dataset.spotFlash;
      frame.classList.remove('spot-comparing');
      if(phase==='play'){
        canvas.setAttribute('aria-label',tapLabel);
        info.textContent=prompt();
        render();stats();
      }
    }
    listen(clue,'click',()=>{
      if(!canRescue()||switching)return;
      clearTimeout(feedbackTimer);
      assisted=flashing=true;
      root.dataset.spotAssisted='true';
      root.dataset.spotFlash='true';
      info.classList.remove('spot-feedback');
      info.textContent=prompt();
      frame.classList.add('spot-comparing');
      canvas.setAttribute('aria-label','救援中的原生正脸');
      stats();render();
      clueTimer=setTimeout(clearClue,1500);
    });
    function stats(){
      clue.hidden=!canRescue();
      const tip=el('.spot-rescueNote');
      tip.hidden=paired||!clue.hidden;
      const toHalf=Math.ceil(COUNT/2)-found;
      tip.innerHTML=flashing?eye+'闪看原脸 · 1.5 秒':assisted?'本题救援已用 · −'+CLUE_COST+' 分':
        toHalf<=0?eye+'剩 3 处或 1 次机会可求助':
        misses===LIVES-1?eye+'再找 '+Math.min(toHalf,COUNT-found-3)+' 处可求助':
        eye+'<span>剩 3 处可闪看原脸<small>修满一半且剩 1 次也可用</small></span>';
      checkRescue();
      root.dataset.spotFound = String(found);
      root.dataset.spotMisses = String(misses);
      heading.removeAttribute('aria-label');
      heading.innerHTML = (found ? '还剩 ' : '找出 ') + '<em>' + (COUNT-found) +
        '</em> 处' + (paired?'不同':'异常');
      el('[data-spot=found]').textContent = found;
      el('.spot-lives').setAttribute('aria-label', '还剩 ' + (LIVES-misses) + ' 次机会');
      root.querySelectorAll('.spot-lives i').forEach((pip, i) => pip.classList.toggle('spot-lit', i < LIVES-misses));
      root.querySelectorAll('.spot-track i').forEach((pip, i) => pip.classList.toggle('spot-lit', i < found));
    }
    function showError() {
      setPhase('error');
      heading.textContent = '这张人像加载失败';
      info.textContent = '请换张脸试试';
    }
    try {
      ctx = canvas.getContext('2d', { willReadFrequently: true });
      api.renderer.draw(ctx, rect, false, {});
      original = ctx.getImageData(0, 0, SIZE, SIZE);
      offsets = new Float32Array(SIZE * SIZE * 2);
      current = ctx.createImageData(SIZE, SIZE);
      opening = ctx.createImageData(SIZE, SIZE);
      playRound();
    } catch {
      showError();
      return dispose;
    }
    dispose.fromReport=index=>{
      if(switching||phase==='reveal')return;
      const active=phase==='play'&&!practice;
      if(course){
        const open=StageRun.resolve();
        if(!active||stage!==open)api.next({stage:open});
      }else if(one){
        if(!active)api.next({tier});
      }else if(mode==='dozen'){
        // Reuse a live board. A finished attempt needs a fresh, scored round.
        chooseTier(index,index===tier?!active:!!games.get(index)?.practice);
      }
    };
    listen(el('.spot-tiers'),'click',e=>{
      const button=e.target.closest('[data-spot-tier]');
      if(button)chooseTier(Number(button.dataset.spotTier));
    });
    async function chooseTier(next,fresh=false){
      if(lockedTier!==null||phase==='reveal'||comparing!==null||switching)return;
      if(next===tier&&!fresh)return;
      clearClue();
      if(phase==='play')games.set(tier,{spots,practice,misses,assisted});
      if(phase==='result')games.set(tier,{spots,practice:true,restart:true});
      // Each tab keeps its own person and attempt. The back control stays
      // active while a portrait is being decoded.
      const body=el('.spot-body');
      switching=body.inert=true;
      try{
        if(fresh||!ready.has(next)){
          const other=await initialApi.forTier(next,fresh);
          if(!other||phase==='closed')return;
          if(fresh){
            ready.get(next)?.release();
            games.delete(next);
            firstFound.delete(next);
          }
          ready.set(next,other);
        }
        api=ready.get(next);
        tier=next;
        root.dataset.spotFace=api.face.id;
        favorite(api.liked());
        api.renderer.draw(ctx,rect,false,{});
        original=ctx.getImageData(0,0,SIZE,SIZE);
        playRound(games.get(tier));
        rememberTier();
      }catch{
        if(phase!=='closed'){
          if(tier!==next)api.toast('这张脸没加载好，请再试一次');
          else showError();
        }
      }finally{
        switching=body.inert=false;
      }
    }

    function compare(id) {
      if (comparing !== null || phase !== 'result') return;
      comparing = id;
      render();
    }
    function release(id) {
      if (comparing === null || id !== comparing) return;
      comparing = null;
      render();
    }
    listen(hold, 'pointerdown', e => {
      if (e.button !== 0 || !e.isPrimary) return;
      e.preventDefault();
      try { hold.setPointerCapture(e.pointerId); } catch {}
      compare(e.pointerId);
    });
    listen(hold, 'contextmenu', e => e.preventDefault());
    listen(hold, 'keydown', e => {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      compare('key');
    });
    listen(hold, 'keyup', e => { if (e.key === ' ' || e.key === 'Enter') release('key'); });
    listen(hold, 'blur', () => release('key'));
    listen(hold, 'lostpointercapture', e => release(e.pointerId));
    for (const event of ['pointerup', 'pointercancel']) listen(window, event, e => release(e.pointerId));
    function interrupt(){release(comparing);clearClue()}
    listen(window,'blur',interrupt);
    listen(document,'visibilitychange',interrupt);
    listen(side, 'click', () => resultView(view === 'side' ? 'front' : 'side'));
    listen(review, 'click', () => resultView(view === 'review' ? 'front' : 'review'));
    listen(retry, 'click', replay);

    function feedback(x, y, success, label) {
      const mark = document.createElement('span');
      mark.className = 'spot-pulse ' + (success===null?'spot-neutral':success ? 'spot-correct' : 'spot-wrong');
      mark.style.left = 100 * x / SIZE + '%';
      mark.style.top = 100 * y / SIZE + '%';
      mark.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' +
        (success===null?'M12 4a8 8 0 1 0 0 16 8 8 0 1 0 0-16':success ? 'M5 12l5 5 9-10' : 'M6 6l12 12M18 6 6 18') + '"/></svg>';
      for(const plane of pair?.planes||[frame]){
        const pulse=mark.cloneNode(true);
        plane.append(pulse);
        pulse.addEventListener('animationend',()=>pulse.remove(),{once:true});
      }
      clearTimeout(feedbackTimer);
      info.textContent = label;
      info.classList.add('spot-feedback');
      feedbackTimer = setTimeout(() => {
        if (phase !== 'play') return;
        info.classList.remove('spot-feedback');
        info.textContent = prompt();
      }, 1080);
    }

    function finish() {
      detachQuiz();pair?.reset();
      setPhase('reveal');
      clearTimeout(feedbackTimer);
      clearClue();
      foot.inert = true;
      const won = found === COUNT;
      const score = Math.max(0, Math.round(100 * found / COUNT) - 2 * misses - (assisted ? CLUE_COST : 0));
      // The same answers are reused even when the player skipped review.
      // Only a freshly generated puzzle can submit a score.
      const verdict=mystery&&guess&&guess!=='skip'?guess===originalSide:undefined;
      let best = null;
      if (!practice) {
        firstFound.set(tier,found);
        try {
          if(day){
            stale=day.settle({won,score,correct:verdict,assisted,misses,found,total:COUNT})===false;
            stagePassed=won&&!stale;
            best=stagePassed?score:0;
          }else if(course){
            settled=StageRun.settle(stage,run.attempt,won,score,{correct:verdict,help:assisted,face:api.face.id,points:spots});
            stale=!settled;
            stagePassed=won&&!stale;
            best=stagePassed?score:0;
          }else{
            best=memoryBests[tier]=Math.max(score,bestFor(tier));
            writeValue(mode+'.best.'+tier,best);
          }
          root.dataset.spotBest=String(best);
          if(!stale&&!day)api.finish({score,found,total:COUNT,misses,won,assisted,tier,stage,encounter:difficulty?.kind,correct:verdict});
        }
        catch { if(course&&!settled)stale=true;api.toast('本局成绩未能保存'); }
      }
      refresh();
      root.dataset.spotScore = String(score);
      const perfect = won && !practice && !misses && !assisted;
      root.dataset.spotRank = practice ? 'practice' : perfect ? 'perfect' : won ? 'complete' : 'partial';
      const title = practice ? (won ? '练习通关' : '练习结束') :
        course&&stale?'本题已结算':course&&won ? ({collapse:'神颜回归',focus:'火眼金睛',twins:'细节大师',perfect:'完美通关',mystery:'真相揭晓'}[difficulty.kind]||'过关成功') :
        won ? (perfect ? '一击不差' : '全部修复') :
        found === COUNT - 1 ? '只差一处' : '原脸揭晓';
      heading.innerHTML = '<em>'+score+'</em> 分';
      heading.setAttribute('aria-label',title+'，'+score+' 分');
      info.classList.remove('spot-feedback');
      const delta = found - firstFound.get(tier);
      const progress = delta ? '比首局' + (delta>0?'多':'少') + '找 ' + Math.abs(delta) + ' 处' : '与首局持平';
      const record = practice ? progress : best === null ? '未保存' : '本档最高 ' + best;
      let outcome=found+'/'+COUNT;
      if(one){
        const detail=spots[0];
        const direction=detail.shiftX?(detail.shiftX>0?'向右':'向左'):(detail.shiftY>0?'向下':'向上');
        outcome=detail.name+direction+'微移';
      }
      info.textContent = summary = outcome +
        ' · 错' + misses + '次' + (assisted ? ' · 救援−' + CLUE_COST : '') + ' · ' + record;
      const quizAnswer=(!mystery?'':(verdict===undefined?'':verdict?'猜对了！':'猜错了，')+originalSide+' 图是原图 · ');
      if(day){
        const first=day.firstScore?.();
        const training=day.practice||day.retrying;
        if(training&&!stale){
          heading.innerHTML='本次练习 <em>'+score+'</em> 分';
          heading.setAttribute('aria-label','本次练习 '+score+' 分');
        }
        const rule=el('.md-rule');
        if(rule)rule.hidden=true;
        const header=training&&first!=null?'今日计分 '+first+' 分':'第 '+stage+' / 5 关';
        info.textContent=summary=stale?'记录已更新，请继续':quizAnswer+header+' · '+(won?'已通过':'还差 '+(COUNT-found)+' 处');
      }else if(course&&!practice){
        const stars=StageRun.stars(score);
        summary=stale?'其他页面已结算 · 本局不重复计分':
          (won?'★'.repeat(stars)+'☆'.repeat(3-stars)+' · '+settled.streak+' 连胜':
          '还差 '+(COUNT-found)+' 处'+(run.streak&&!run.shield?' · 连胜中断':''));
        if(!stale&&mystery)summary=quizAnswer+(won?'★'.repeat(stars)+'☆'.repeat(3-stars)+' · '+settled.streak+' 连胜':'还差 '+(COUNT-found)+' 处');
        if(!stale&&difficulty.kind==='focus'){
          const p=spots[0];
          const dir=p.shiftX?(p.shiftX>0?'向右':'向左'):(p.shiftY>0?'向下':'向上');
          summary=p.name+dir+'微移 · '+(won?'★'.repeat(stars)+' · '+settled.streak+' 连胜':'点击看漏点');
        }
        if(settled){
          let line='';
          if(won&&stage%10===0)line+=StageRun.recap(settled.last);
          if(!won&&run.shield||won&&settled.shield&&!run.shield){
            line+='<div class="king-protected">'+StageRun.shieldIcon+'<b>'+
              (won?'获得连胜护盾':'护盾已生效')+'</b><span>'+
              (won?'下次失手可保连胜':'保住 '+settled.streak+' 连胜 · 请重试')+'</span></div>';
          }
          if(typeof verdict==='boolean'){
            const q=settled.quiz;
            line+='<div class="king-protected"><b>猜中 '+q.hits+' / '+q.tries+'</b><span>命中率 '+Math.round(q.hits*100/q.tries)+'% · 最高 '+settled.quizBest+' 连中</span></div>';
          }
          if(line){
            const strip=document.createElement('div');
            strip.className='king-finish';
            strip.innerHTML=line;
            strip.setAttribute('role','status');
            el('.adventure-trail').before(strip);
          }
        }
        const shieldChange=settled&&(won?settled.shield&&!run.shield:run.shield);
        const medal=won&&settled&&StageRun.reward(settled);
        if(medal||shieldChange){
          const award=document.createElement('span');
          award.className='run-reward';
          award.setAttribute('role','status');
          const badge=shieldChange?(won?'获得护盾':'保住 '+settled.streak+' 连胜'):'';
          award.innerHTML=(shieldChange?StageRun.shieldIcon:icon('trophy'))+
            '<b>'+[medal,badge].filter(Boolean).join(' · ')+'</b>';
          frame.append(award);
        }
        info.textContent=summary;
      }
      name.innerHTML = won ? icon(perfect ? 'crown' : 'star') : '';
      name.append(api.face.name + '  /  ' + api.face.tag);
      name.hidden = false;
      hold.querySelector('span').textContent = '按住看开局';
      if(course)trail(stagePassed);
      const nextLabel=day?(stale?'继续':stagePassed?(day.index===5?'看战报':'下一关'):'重新挑战'):!course?'下一题':stale?'继续闯关':stagePassed?'下一关':'重试本关';
      el('.spot-next').innerHTML=icon(course&&stagePassed?'arrow':'refresh')+'<span>'+nextLabel+'</span>';
      canvas.setAttribute('aria-label', api.face.name + '的原生人像');
      function completeReveal(){
        if(phase!=='reveal')return;
        endReveal=null;
        frame.querySelectorAll('.spot-pulse').forEach(mark => mark.remove());
        setPhase('result');
        review.hidden = won;
        foot.inert=false;
        retry.hidden=!!day;
        resultView('front');
      }
      ctx.putImageData(original,0,0);
      if(mystery&&!practice&&!stale){
        endReveal=Reversal.reveal({root,original,opening,originalSide,guess,spots,onDone:completeReveal});
        return;
      }
      const before = document.createElement('canvas');
      before.width = before.height = SIZE;
      before.className = 'spot-before';
      before.getContext('2d').putImageData(opening, 0, 0);
      (pair?.planes[1]||canvas).after(before);
      const fast=course&&difficulty.kind==='normal';
      if(fast)before.style.animationDuration='.46s';
      revealTimer = setTimeout(()=>{before.remove();completeReveal()},reduced?0:fast?680:1080);
    }

    function tap(e) {
      const now = performance.now();
      if (phase !== 'play' || comparing !== null || flashing || switching) return;
      if(pair?.suppressTap()||now<voteGuardUntil)return;
      const choosing=mystery&&!guess&&!practice;
      if(!syncRound()){
        api.toast('本关已在其他页面结算，已同步进度');
        api.next(nextOptions());return;
      }
      if(choosing){
        // A vote and a repair must never consume the same touch. syncRound
        // can also have received a vote from a second tab in the meantime.
        const side=e.currentTarget.closest('.spot-frame').dataset.label[0];
        if(!guess&&quizUI?.choose(side))voteGuardUntil=performance.now()+240;
        return;
      }
      const bounds = e.currentTarget.getBoundingClientRect();
      const x = (e.clientX - bounds.left) * SIZE / bounds.width;
      const y = (e.clientY - bounds.top) * SIZE / bounds.height;
      if (!(x >= 0 && y >= 0 && x < SIZE && y < SIZE)) return;
      let best = 1, match = null;
      const pixel=SIZE/bounds.width,finger=16*pixel;
      // Wider spacing on dense rounds should not reward random taps.
      const reach=(spots.length>=10 && spots[0].band!=null) ? .95 : 1;
      let nearest=Infinity,runnerUp=Infinity,guard=Infinity,contour=false;
      for(const q of spots[0].preserve)guard=Math.min(guard,distance2(q,x,y));
      const source=typeof original==='undefined'?null:original;
      for(const p of spots){
        const dx=x-p.hitX,dy=y-p.hitY;
        const radius=Math.sqrt(dx*dx+dy*dy)/pixel;
        if(radius<nearest){runnerUp=nearest;nearest=radius}
        else if(radius<runnerUp)runnerUp=radius;
        if(guard<1)continue;
        const rx=Math.max(finger,p.w*.8),ry=Math.max(finger,p.h*.81);
        const d=(dx/rx)**2+(dy/ry)**2;
        // At finger scale use the closest centre. Further out keep the
        // original elliptical boundary and accept proven contour changes.
        let rank=radius<=12?radius/24: .5+.5*d/(reach*reach);
        if(radius>6&&contourPixel(p,x,y,source)){rank=.25;contour=true}
        if(rank<best){best=rank;match=p}
      }
      // An unresolved boundary tap neither reveals a target nor costs a life.
      const ambiguous=guard<1
        ? guard>.25&&nearest<=10.5
        : !contour&&nearest>6&&runnerUp<=12&&runnerUp-nearest<4;
      if(ambiguous)match=null;

      // Reject accidental double taps, not rapid hits on different features.
      // A corrected feature still owns its original slice of the hit map.
      if (lastTap && now - lastTap.time < 230 && lastTap.match === match &&
          Math.hypot(lastTap.x - x, lastTap.y - y) < finger * .5) return;
      lastTap = {time: now, match, x, y};
      if(ambiguous){
        const note=paired&&!pair.zoomed()?'位置靠近边界，可放大再点':'请点准变化位置';
        feedback(x,y,null,note+' · 不扣机会');return;
      }
      if (match?.found) {
        feedback(x, y, null, '已找到，不扣机会');
        return;
      }
      if (match) {
        match.found = true;

        found++;
        paint(original, current, offsets, spots);
        render();
        feedback(x, y, true, match.name + (mystery&&!practice?' · 已标记':'已修复'));
      } else {
        misses++;
        feedback(x, y, false, '这里相同 · −1');
      }
      stats();
      if (found === COUNT || misses === LIVES) finish();
      else if(course&&!practice){
        persist(mask(),misses,guess,assisted);
        if(mystery&&found===1)trail();
      }
    }
    listen(canvas, 'click', tap);
    if(pair)listen(pair.reference, 'click', tap);
    return dispose;
  };
})();
