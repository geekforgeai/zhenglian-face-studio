// Coordinates used by the photo editor are always pixels in the upright crop.
const PhotoModel=(()=>{
  const W=900,H=980;
  const anchors={leftEye:'左眼中心',rightEye:'右眼中心',nose:'鼻尖',mouth:'唇缝中心',chin:'下巴尖',
    leftCheek:'左侧脸缘',rightCheek:'右侧脸缘',leftLip:'左嘴角',rightLip:'右嘴角'};
  const labels={width:'脸宽',jaw:'下颌宽度',chin:'下巴长度',eyeSize:'眼睛大小',gap:'眼距',
    tilt:'眼尾上扬',brow:'眉毛高度',noseW:'鼻翼宽度',noseY:'鼻尖下移',lipW:'嘴唇宽度',lipY:'嘴唇下移',smile:'嘴角上扬'};
  Object.assign(labels,{
    temple:'太阳穴',cheekbone:'颧骨宽度',cheekY:'颧骨位置',jawY:'下颌位置',chinW:'下巴宽度',chinX:'下巴偏移',forehead:'额头高度',
    eyeW:'眼睛长度',eyeH:'眼睛高度',eyeY:'双眼位置',innerEye:'内眼角',eyeTail:'外眼角',
    browGap:'眉间距',browTilt:'眉尾上扬',browArch:'眉峰高度',browThick:'眉毛粗细',
    bridgeW:'鼻梁宽度',tipW:'鼻头宽度',noseX:'鼻尖偏移',noseRoot:'鼻根高度',
    upperLip:'上唇厚度',lowerLip:'下唇厚度',lipPeak:'唇峰高度',lipX:'嘴唇偏移',lipTilt:'唇线倾斜',
    eyeSizeL:'左眼大小',eyeSizeR:'右眼大小',eyeYL:'左眼位置',eyeYR:'右眼位置',browL:'左眉高度',browR:'右眉高度',
    smileL:'左嘴角',smileR:'右嘴角',
    smooth:'细腻磨皮',glow:'肤色提亮',warmth:'冷暖',rosy:'红润',underEye:'淡黑眼圈',brightEye:'亮眼',
    lipTint:'唇色',blush:'腮红',browInk:'眉色深浅',exposure:'曝光',contrast:'对比度',
    saturation:'饱和度',shadows:'阴影',highlights:'高光',clarity:'清晰度'
  });
  const groups=[
    ['常用','jaw','eyeSize','smile'],['肤质','smooth','glow','underEye'],['气色','warmth','rosy','blush'],['妆感','brightEye','lipTint','browInk'],
    ['轮廓','width','temple','forehead'],['颧颌','cheekbone','cheekY','jawY'],['下巴','chin','chinW','chinX'],
    ['眼型','eyeW','eyeH','gap'],['眼角','tilt','innerEye','eyeTail'],['眉形','brow','browTilt','browArch'],['眉眼','eyeY','browGap','browThick'],
    ['鼻型','noseW','noseY','noseX'],['鼻梁','bridgeW','tipW','noseRoot'],['唇型','lipW','lipY','lipX'],['唇厚','upperLip','lowerLip','lipPeak'],
    ['嘴角','smileL','smileR','lipTilt'],['左眼','eyeSizeL','eyeYL','browL'],['右眼','eyeSizeR','eyeYR','browR'],
    ['光影','exposure','highlights','shadows'],['质感','contrast','saturation','clarity']
  ];
  const limit=(x,min,max)=>Math.max(min,Math.min(max,x));
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  function fallback(){
    const pts=[[333,409],[567,409],[450,559],[450,663],[450,839],[190,474],[710,474],[355,656],[545,656]];
    return Object.fromEntries(Object.keys(anchors).map((id,i)=>[id,{x:pts[i][0],y:pts[i][1]}]));
  }
  function invalid(p){
    const {leftEye:l,rightEye:r,mouth:m,nose:n,chin:c,leftCheek:a,rightCheek:b,leftLip:u,rightLip:v}=p;
    const eyes=(l.y+r.y)*.5,span=r.x-l.x;
    if(!Object.keys(anchors).every(k=>p[k].x>0&&p[k].x<W&&p[k].y>0&&p[k].y<H))return '请换一张五官完整的单人正脸照';
    if(span<65||Math.abs(r.y-l.y)>span*.29)return '请对准两眼中心，左右按屏幕方向区分';
    if(c.y>H-.14*span)return '请在下巴下方留一点空间，方便调整轮廓';
    if(a.x>l.x-16||b.x<r.x+16||b.x-a.x>span*4||Math.abs(b.y-a.y)>span*.65)return '把两侧的点移到脸颊最宽处';
    if(n.y<eyes+span*.16||n.y>m.y-10||n.x<=l.x||n.x>=r.x)return '请把鼻尖对准双眼和嘴唇之间';
    if(u.x>m.x-12||v.x<m.x+12||v.x-u.x>span*1.6||Math.max(Math.abs(u.y-m.y),Math.abs(v.y-m.y))>.38*span)return '请分别对准嘴角和唇缝中心';
    if(c.y<m.y+span*.21||c.y-eyes>span*3||m.x<=l.x||m.x>=r.x||c.x<=l.x||c.x>=r.x)return '嘴唇和下巴位置不合适，请拖动调整';
    return '';
  }
  function frame(image,landmarks){
    const w=image.width,h=image.height;
    const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#e4dedb';ctx.fillRect(0,0,W,H);
    let points;
    if(landmarks){
      const pts=landmarks.map(p=>({x:p.x*w,y:p.y*h}));
      // Eye contours stay centered even if the person is looking away.
      const mean=(...ids)=>({x:ids.reduce((sum,i)=>sum+pts[i].x,0)/ids.length,y:ids.reduce((sum,i)=>sum+pts[i].y,0)/ids.length});
      const le=mean(33,133,159,145),re=mean(263,362,386,374);
      const eye={x:(le.x+re.x)/2,y:(le.y+re.y)/2};
      const angle=Math.atan2(re.y-le.y,re.x-le.x);
      const co=Math.cos(angle),si=Math.sin(angle);
      const center={x:eye.x-si*distance(eye,pts[152])*.18,y:eye.y+co*distance(eye,pts[152])*.18};
      const zoom=Math.min(545/distance(pts[234],pts[454]),425/distance(eye,pts[152]));
      const bw=Math.abs(W*co)+Math.abs(H*si),bh=Math.abs(W*si)+Math.abs(H*co);
      const scale=Math.min(zoom*1.19,Math.max(zoom,bw/w,bh/h));
      const hx=bw/(2*scale),hy=bh/(2*scale);
      const cx=hx>w/2?w/2:limit(center.x,hx,w-hx),cy=hy>h/2?h/2:limit(center.y,hy,h-hy);
      ctx.translate(W/2,H/2);ctx.scale(scale,scale);ctx.rotate(-angle);ctx.translate(-cx,-cy);
      const map=p=>({x:W/2+scale*((p.x-cx)*co+(p.y-cy)*si),y:H/2+scale*((p.y-cy)*co-(p.x-cx)*si)});
      points={leftEye:map(le),rightEye:map(re),nose:map(pts[1]),mouth:map(mean(13,14)),chin:map(pts[152]),
        leftCheek:map(pts[234]),rightCheek:map(pts[454]),leftLip:map(pts[61]),rightLip:map(pts[291]),
        detail:pts.map(map)};
    }else{
      const s=Math.min(W/w,H/h);
      ctx.translate((W-w*s)/2,(H-h*s)/2);ctx.scale(s,s);points=fallback();
    }
    ctx.imageSmoothingQuality='high';ctx.drawImage(image,0,0);
    return {canvas,points};
  }
  function makeRound(random=Math.random){
    const choose=ids=>ids[Math.floor(random()*ids.length)];
    const pair=(a,b)=>[choose(a),choose(b)];
    const panels=[['轮廓',...pair(['width','jaw'],['chin'])],
      ['眉眼',...pair(['eyeSize','gap'],['tilt','brow'])],
      ['鼻唇',...pair(['noseW','noseY'],['lipW','smile','lipY'])]];
    const start={},answers={};
    for(const id of panels.flatMap(g=>g.slice(1))){
      const sign=random()<.5?1:-1;
      start[id]=sign*(.58+random()*.35);
      answers[id]=-sign*Math.round(40+random()*44);
    }
    return {panels,start,answers};
  }
  function pose(round,changes){
    if(!round)return Object.fromEntries(Object.entries(changes).map(([k,n])=>[k,n/100]));
    const out={};
    for(const [k,x] of Object.entries(round.start))out[k]=Rounds.adjust(x,(changes[k]||0)/100,round.answers[k]);
    return out;
  }
  const directions={
    width:['脸型','收窄','加宽'],jaw:['下颌','收窄','加宽'],chin:['下巴','缩短','拉长'],
    eyeSize:['眼睛','缩小','放大'],gap:['眼距','缩小','拉开'],tilt:['眼尾','下压','上扬'],
    brow:['眉毛','降低','抬高'],noseW:['鼻翼','收窄','加宽'],noseY:['鼻尖','上移','下移'],
    lipW:['嘴唇','收窄','加宽'],lipY:['嘴唇','上移','下移'],smile:['嘴角','下压','上扬']
  };
  function correction(id,round,changes){
    const current=changes[id]||0,target=round.answers[id],right=target>current;
    const [part,less,more]=directions[id];
    const why=!current?'还没调':current*target<0?'方向反了':
      Math.abs(current)>Math.abs(target)?'调过头了':'还差一点';
    return {id,why,part,action:right?more:less,slide:right?'向右滑':'向左滑'};
  }
  function grade(round,changes){
    const rows=Object.entries(pose(round,changes)).map(([id,v])=>({id,error:Math.abs(v)})).sort((a,b)=>b.error-a.error);
    const rms=Math.sqrt(rows.reduce((sum,row)=>sum+row.error**2,0)/rows.length);
    const error=.74*rms+.26*rows[0].error;
    const score=rows[0].error<=.045?100:Math.min(99,Math.round(100*Math.max(0,1-error)**.84));
    const corrections=rows.filter(row=>row.error>.045).slice(0,2).map(row=>correction(row.id,round,changes));
    return {score,corrections,worst:rows[0].id,rank:score===100?'完美还原':score>=90?'神级记忆':score>=80?'一眼就认出':score>=65?'越来越像了':'再仔细看看'};
  }
  return {W,H,anchors,labels,groups,frame,invalid,makeRound,pose,grade};
})();
