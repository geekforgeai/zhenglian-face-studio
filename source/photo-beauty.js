// Recommended values are ordinary, editable parameters. Metadata is kept
// off the string-keyed set of values used by PhotoModel.pose().
const PhotoBeauty=(()=>{
  const key=Symbol('look');
  const styles=[
    ['自然','轻调脸型与眉眼，保留皮肤纹理'],
    ['清透','提亮暗部，轻柔润色，弱化轮廓调整'],
    ['上镜','强化眉眼、唇色和轮廓，增加明暗层次'],
    ['只修肤','保留五官形状与原妆，调整皮肤与眼下'],
    ['明艳','收紧下颌，打开眉眼，提亮气色与唇色'],
    ['英气','突出下颌线、鼻梁与浓眉，保留皮肤质感']
  ];
  const positive=new Set(['smooth','underEye','blush']);
  const tonal=new Set(['smooth','underEye','blush','glow','warmth','rosy','brightEye','lipTint','browInk','exposure','contrast','saturation','shadows','highlights','clarity']);
  const clip=(n,min,max)=>Math.min(max,Math.max(min,n));
  const value=(id,v)=>Math.round(clip(v,positive.has(id)?0:-100,100));
  // Use the detected eye spacing as a ruler, so the same style adapts
  // to narrow and broad faces without knowing the person's identity.
  // Rounded landmark medians from ten built-in portraits per style
  // (lab/references.py). Use these as starting proportions, then exaggerate
  // the eyes and silhouette for this look. No user landmarks are persisted.
  const reference=[
    {forehead:.838,height:1.726,lower:.618,inner:.554,eye:.418,opening:.153,browGap:.492,
      brow:.305,browTilt:-.024,nose:.478,noseY:.736,mouth:.770,lipY:.388,upper:.117,bottom:.181},
    {forehead:.840,height:1.819,lower:.667,inner:.551,eye:.422,opening:.137,browGap:.485,
      brow:.269,browTilt:-.050,nose:.507,noseY:.741,mouth:.808,lipY:.414,upper:.109,bottom:.173}
  ];
  function sculpt(p,airy){
    const ref=reference[airy?0:1];
    const {leftEye:l,rightEye:r,nose:n,leftCheek:a,rightCheek:b,mouth:m,
      chin:c,leftLip:ll,rightLip:rl,detail:d}=p;
    const u=r.x-l.x,ex=(l.x+r.x)/2,ey=(l.y+r.y)/2;
    const h=(c.y-ey)/u,w=(b.x-a.x)/u;
    const dx=(i,j,f)=>d?(d[j].x-d[i].x)/u:f;
    const dy=(i,j,f)=>d?(d[j].y-d[i].y)/u:f;
    const jaw=dx(172,397,w*.8), lower=(c.y-m.y)/u;
    const eyes=(dx(33,133,.43)+dx(362,263,.43))/2;
    const leftH=dy(159,145,.15),rightH=dy(386,374,.15);
    const opening=(leftH+rightH)/2;
    const tilt=(dy(33,133,.025)+dy(263,362,.025))/2;
    const browSpace=(dy(105,159,.22)+dy(334,386,.22))/2;
    const browWidth=(dy(105,52,.074)+dy(334,282,.074))/2;
    const nose=dx(98,327,.5),noseY=(n.y-ey)/u;
    const lipW=(rl.x-ll.x)/u, smile=(m.y-(ll.y+rl.y)*.5)/u;
    const open=dy(13,14,0)>.038;
    const wide=w-clip(h-1.68,-.16,.2)*.37;
    const slant=Math.max(Math.abs(n.x-ex),Math.abs((a.x+b.x)/2-ex))/u;
    const trust=d?clip(1.21-slant*2.8,.44,1):.68;
    // Work in the upright crop. Remove shared head tilt before balancing
    // individual features, and reduce the correction for turned faces.
    const centerX=ex*.55+(a.x+b.x)*.225;
    const cornerDelta=(rl.y-ll.y)/u;
    const eyeDelta=d?.[468]&&d?.[473]?dy(468,473,0):0;
    const browDelta=(dy(105,159,.25)-dy(334,386,.25))*.5;
    const archSlope=(dy(70,107,0)+dy(300,336,0))*.5;
    const tweaks={
      forehead:d?clip((ref.forehead-(ey-d[10].y)/u)*265,-23,25):0,
      chinX:clip((centerX-c.x)/u*375,-18,18),
      noseX:clip((.72*ex+.28*m.x-n.x)/u*414,-19,19),
      lipX:clip((.55*ex+.45*c.x-m.x)/u*355,-15,15),
      innerEye:d?clip((dx(133,362,ref.inner)-ref.inner)*210+3,-9,14):0,
      browGap:d?clip((ref.browGap-dx(107,336,ref.browGap))*287,-15,16):0,
      eyeY:clip((h-ref.height)*117-(noseY-ref.noseY)*38,-18,21),
      eyeYL:clip(eyeDelta*315,-9,9),eyeYR:clip(-eyeDelta*315,-9,9),
      browL:clip(-browDelta*420,-14,14),browR:clip(browDelta*420,-14,14),
      smileL:clip(-cornerDelta*231,-10,10),smileR:clip(cornerDelta*231,-10,10),
      eyeSizeL:0,eyeSizeR:0,
      // The lower cheek and mandible taper together. Don't pinch an
      // already narrow face. A stronger jaw is part of the second style.
      width:-clip((wide-(airy?1.92:2.01))*122,0,52),
      cheekbone:-clip((wide-(airy?2.02:2.12))*65,0,25),
      temple:clip(8-(w-2.13)*25,-5,12),
      cheekY:-clip((h-1.48)*54,2,16),
      jaw:clip(((airy?1.42:1.54)-jaw)*159-(wide-1.95)*44,-75,6),
      jawY:clip((1.63-h)*52-7,-23,5),
      chin:clip((ref.lower+.019-lower)*275+(ref.height-h)*52,-45,32),
      chinW:clip(((airy?1.44:1.63)-jaw)*83-(airy?16:4),-52,8),
      // Spread the change over size, corners and eyelids so pupils stay round.
      eyeSize:clip((ref.opening+.037-opening)*325+(airy?18:11),7,46),
      eyeW:clip((ref.eye+(airy?.026:.016)-eyes)*208+4,0,25),
      eyeH:clip((ref.opening+.029-opening)*407,-7,38),
      tilt:clip(((airy?.055:.051)-tilt)*350+4,-9,21),
      eyeTail:clip((.465-eyes)*119+4,1,16),
      gap:clip((w-2.18)*51,-10,12),
      brow:clip((ref.brow-.026-browSpace)*158,-23,20),
      browTilt:d?clip((ref.browTilt-archSlope)*173+5,-13,28):12,browArch:airy?9:-6,
      browThick:clip(((airy?.089:.12)-browWidth)*280+(airy?8:12),0,32),
      noseW:-clip((nose-ref.nose+(airy?.095:.08))*176+10,5,44),
      tipW:-clip((nose-.38)*68+2,2,15),bridgeW:airy?-17:-11,
      noseRoot:airy?12:18,
      noseY:clip((ref.noseY-noseY)*172,-25,23),
      lipW:clip((ref.mouth-.028-lipW)*152,-17,18),
      lipY:clip((ref.lipY-(m.y-n.y)/u)*149,-27,16),
      smile:clip(((airy?.126:.071)-smile)*344,0,54),
      upperLip:open?0:clip((ref.upper-.005-dy(0,13,.092))*396,-10,24),
      lowerLip:open?0:clip((ref.bottom-.008-dy(14,17,.106))*287,-12,22),
      lipPeak:open?0:airy?12:5,
      lipTilt:clip(cornerDelta*224,-10,10)
    };
    if(d&&Math.min(leftH,rightH)>.073){
      // Correct a small difference in lid opening; avoid expanding a wink.
      const asym=clip((rightH-leftH)*460,-13,13);
      tweaks.eyeSizeL=asym;tweaks.eyeSizeR=-asym;
    }
    for(const k of Object.keys(tweaks))tweaks[k]*=trust;
    return tweaks;
  }
  function recommend(p,layer){
    const skin=layer.suggest;
    const {leftEye:l,rightEye:r,leftCheek:a,rightCheek:b,mouth:m,chin:c,leftLip:ll,rightLip:rl,detail:d}=p;
    const unit=r.x-l.x,spread=(b.x-a.x)/unit;
    const smile=(m.y-(ll.y+rl.y)/2)/unit;
    const eyeHeight=d?((d[145].y-d[159].y)+(d[374].y-d[386].y))/(2*unit):.155;
    const wing=d?(d[327].x-d[98].x)/unit:.48;
    const jaw=d?(d[397].x-d[172].x)/unit:spread*.8;
    // Small, bounded corrections. Already lifted mouth corners, narrow
    // silhouettes and wide open eyes shouldn't receive the same offsets.
    const geometry={
      width:-clip((spread-2.07)*38,0,16),
      jaw:-clip((jaw-1.52)*36,0,20),
      chin:clip((.66-(c.y-m.y)/unit)*28,-5,5),
      eyeSize:clip((.215-eyeHeight)*160,2,16),
      noseW:-clip((wing-.405)*95,0,13),
      smile:clip((.09-smile)*145,0,13),
      tilt:4,brow:3
    };
    const natural={...skin,...geometry};
    const airy={...skin};
    for(const [k,v] of Object.entries(geometry))airy[k]=v*.45;
    for(const [k,n] of Object.entries({glow:9,underEye:7,rosy:4,shadows:5,contrast:-3,warmth:-4,clarity:-4}))airy[k]=(skin[k]||0)+n;
    const camera={...skin};
    for(const [k,v] of Object.entries(geometry))camera[k]=v*1.5;
    for(const [k,n] of Object.entries({brightEye:9,lipTint:10,browInk:7,contrast:9,clarity:6,blush:6}))camera[k]=(skin[k]||0)+n;
    const soft={};
    for(const k of ['smooth','glow','underEye','rosy'])soft[k]=skin[k]||0;
    const bright=sculpt(p,true),bold=sculpt(p,false);
    for(const shape of [bright,bold]){
      // Give paired controls a shared budget: eye size also stretches the
      // eyelids, while brow rotation and brow height can compound.
      shape.eyeW*=.82;shape.eyeTail*=.8;shape.browTilt*=.73;
      shape.eyeSize*=.90;shape.browArch*=.85;shape.browThick*=.80;
      shape.jaw*=.92;shape.chinW*=.86;shape.smile*=.84;shape.noseW*=.92;
    }
    if(layer.glasses){
      for(const shape of [natural,airy,camera,bright,bold])
        for(const k of Object.keys(shape))if(/^(eye|gap|tilt|innerEye|bridgeW|noseRoot|brow|temple|width)/.test(k)&&!tonal.has(k))shape[k]*=.43;
    }
    return [natural,airy,camera,soft,
      {...layer.polish,...bright},{...layer.sharp,...bold}];
  }
  function blend(values,recipes,style,level){
    // On first use all existing sliders were set by hand.
    const fixed=values[key]?.fixed??{...values};
    const next={};
    for(const [k,n] of Object.entries(recipes[style])){
      if(!Number.isFinite(n))continue;
      const base=Math.min(100,level);
      let scaled=n*base/65;
      // Give the last third of both strong looks room to keep changing.
      // The manual sliders can still reach the full ±100 range.
      if(style>=4&&base>65&&Math.abs(n)>60){
        const end=Math.min(99,92+.21*(Math.abs(n)-60));
        scaled=n+Math.sign(n)*(end-Math.abs(n))*(base-65)/35;
      }
      if(level>100){
        // Above 100% let structure lead. Tones and local lip/eye details
        // grow more slowly. Keep each result editable on the normal slider.
        const gain=tonal.has(k)?(k==='smooth'?.32:.19):
          /^(eyeSize|eyeH|smile|noseW|tipW|browThick|innerEye|lipPeak)/.test(k)?.33:.49;
        const room=Math.max(0,100-Math.abs(scaled));
        const extra=Math.min(Math.abs(scaled)*gain,room);
        scaled+=Math.sign(n)*(level-100)*extra/50;
      }
      next[k]=value(k,scaled);
    }
    Object.assign(next,fixed);
    next[key]={style,level,fixed};
    return next;
  }
  function tuned(values,plan,level=100,tried=0){
    const fixed=values[key]?.fixed??{...values};
    const next={};
    for(const [k,n] of Object.entries(plan)){
      // 100% reproduces the winning sliders exactly. Scaling is always
      // relative to that result, never to the preceding slider event.
      const weight=level<=100?level/100:1+(level-100)*(tonal.has(k)?.004:.007);
      next[k]=value(k,n*weight);
    }
    Object.assign(next,fixed);
    next[key]={style:-1,plan,level,tried,fixed};
    return next;
  }
  function change(values,id,n){
    const v=value(id,n),recipe=values[key];
    if(!recipe&&!v)delete values[id];
    else values[id]=v;
    // Preserve deliberate manual edits when changing styles or intensity.
    if(recipe)values[key]={...recipe,fixed:{...recipe.fixed,[id]:v}};
  }
  return {key,styles,positive,tonal,recommend,blend,tuned,change};
})();
