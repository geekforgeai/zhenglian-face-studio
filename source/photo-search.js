// Search the same controls and measure the same mesh and texture as the editor.
// Each yield is a cancellation point. Candidates never enter undo/redo history.
const PhotoSearch=(()=>{
  const limits={
    width:[-39,12],temple:[-15,16],forehead:[-22,23],cheekbone:[-22,15],
    cheekY:[-16,12],jaw:[-65,15],jawY:[-19,15],chin:[-38,33],chinW:[-36,14],chinX:[-24,24],
    eyeSize:[-11,37],eyeW:[-14,22],eyeH:[-14,29],gap:[-14,15],tilt:[-9,16],
    innerEye:[-10,12],eyeTail:[-7,14],eyeY:[-19,18],brow:[-23,19],browGap:[-15,14],
    browTilt:[-10,17],browArch:[-8,12],browThick:[-8,18],
    eyeSizeL:[-10,10],eyeSizeR:[-10,10],eyeYL:[-10,10],eyeYR:[-10,10],
    browL:[-14,14],browR:[-14,14],noseW:[-34,10],noseY:[-22,24],noseX:[-19,19],
    bridgeW:[-15,7],tipW:[-13,6],noseRoot:[-5,14],lipW:[-17,18],lipY:[-23,18],
    lipX:[-15,15],lipTilt:[-11,11],upperLip:[-12,17],lowerLip:[-12,17],
    lipPeak:[-5,11],smile:[-5,40],smileL:[-10,10],smileR:[-10,10],
    smooth:[18,78],glow:[-7,32],warmth:[-12,12],rosy:[-10,11],underEye:[3,49],
    brightEye:[-2,42],lipTint:[0,26],blush:[0,13],browInk:[-5,32],
    exposure:[-16,23],contrast:[-10,21],saturation:[-10,9],shadows:[-7,29],
    highlights:[-28,7],clarity:[-6,18]
  };
  const keys=Object.keys(limits),tones=keys.filter(k=>PhotoBeauty.tonal.has(k));
  const geometry=keys.filter(k=>!PhotoBeauty.tonal.has(k));
  const clamp=(v,a,b)=>Math.round(Math.max(a,Math.min(v,b)));
  const pairs=[
    {eyeSize:1,eyeW:-.65,eyeH:-.5},{eyeW:1,innerEye:-.75,eyeTail:-.75},
    {eyeY:1,brow:-.75},{width:1,cheekbone:-.8},{jaw:1,chinW:-1},
    {noseY:1,lipY:1},{lipY:1,chin:1},{smile:1,lipW:-.6},
    {browL:1,browR:-1},{eyeYL:1,eyeYR:-1},{smileL:1,smileR:-1}
  ];
  function* search({source,points,original,mesh,start,score,prior,remake=false}){
    // Keep private buffers, because the editor uses a two-canvas texture
    // cache. Overwriting either live canvas would spoil cancel or undo.
    const layer=PhotoRetouch.create(source,points);
    const meter=PhotoRating.create(original,source);
    try{
      const look=start[PhotoBeauty.key],locked=look?.fixed??{...start};
      const free=k=>!Object.prototype.hasOwnProperty.call(locked,k);
      const recipes=PhotoBeauty.recommend(points,layer);
      const mix=look?.style===4?.78:look?.style===5?.08:.36;
      const d=points.detail,unit=Math.max(1,original.rightEye.x-original.leftEye.x);
      const opening=(d[145].y-d[159].y+d[374].y-d[386].y)/(2*unit);
      const eyeRoom=Math.min(1,Math.max(0,(.136-opening)/.042));
      const jawRoom=Math.min(1,Math.max(0,((d[397].x-d[172].x)/unit-1.68)/.14));
      const ranges={},base={};
      for(const k of keys){
        let [lo,hi]=limits[k];
        if(k==='eyeSize')hi+=9*eyeRoom;
        if(k==='eyeH')hi+=11*eyeRoom;
        if(k==='jaw')lo-=17*jawRoom;
        const value=recipes[4][k]*mix+recipes[5][k]*(1-mix);
        if(layer.glasses&&/^(eye|gap|tilt|innerEye|bridgeW|noseRoot|brow|temple|width)/.test(k)){
          lo*=.43;hi*=.43;
        }
        if(PhotoBeauty.tonal.has(k)){
          // Stay near the lighting analysis. The score does not directly
          // judge lip colour, colour casts or the darkness of the brows.
          const r=/^(rosy|warmth|blush|saturation|lipTint)$/.test(k)?5:12;
          const center=clamp(value,lo,hi);
          lo=Math.max(lo,center-r);hi=Math.min(hi,center+r);
        }
        // A reference portrait is already styled. Keep this finishing pass
        // small, leaving the donor's makeup, expression and eye shape intact.
        if(remake){
          if(PhotoBeauty.tonal.has(k)){
            lo=/^(smooth|blush|underEye)$/.test(k)?0:-6;
            hi=/^(smooth|shadows|underEye|clarity|contrast)$/.test(k)?14:6;
          }else{
            lo=Math.max(lo,-13);hi=Math.min(hi,13);
          }
        }
        ranges[k]=[Math.round(lo),Math.round(hi)];
        base[k]=clamp(remake?0:value,...ranges[k]);
      }
      const safe=(k,n)=>free(k)?clamp(n,...ranges[k]):locked[k];
      const seed=o=>Object.fromEntries(keys.map(k=>[k,safe(k,o[k]??0)]));
      const natural=seed(base);
      const span=(a,b,axis)=>Math.abs(d[b][axis]-d[a][axis]);
      // Reject extreme changes of the aperture, canthus spacing or nose
      // even when several individually valid edits compound in one area.
      const bounds=[
        [33,133,'x',.90,1.145],[362,263,'x',.90,1.145],
        [159,145,'y',.87,1.235+.08*eyeRoom],[386,374,'y',.87,1.235+.08*eyeRoom],
        [98,327,'x',.865,1.12],[61,291,'x',.91,1.14],
        [0,17,'y',.88,1.16],[172,397,'x',.90-.014*jawRoom,1.09],
        [234,454,'x',.93,1.07]
      ].map(([a,b,axis,lo,hi])=>{
        const distance=span(a,b,axis);
        return [a,b,axis,distance*lo,distance*hi];
      });
      // A user can deliberately take one feature beyond the automatic
      // limits. Accept it at that boundary without amplifying it further.
      if(!keys.some(free))return {tried:0,score,values:null};
      if(geometry.some(k=>!free(k))){
        mesh.project(PhotoModel.pose(null,locked));
        for(const rule of bounds){
          const [a,b,axis]=rule;
          const size=Math.abs(mesh.landmark(d[b])[axis]-mesh.landmark(d[a])[axis]);
          rule[3]=Math.min(rule[3],size-.0001);
          rule[4]=Math.max(rule[4],size+.0001);
        }
      }
      function plausible(){
        for(const [a,b,axis,lo,hi] of bounds){
          const size=Math.abs(mesh.landmark(d[b])[axis]-mesh.landmark(d[a])[axis]);
          if(hi>5&&(size<lo||size>hi))return false;
        }
        return true;
      }
      let best=null,tried=0,phase='匹配脸型',pass=0;
      function probe(candidate,pixels,checkShape=true){
        if(checkShape){
          mesh.project(PhotoModel.pose(null,candidate));
          if(!plausible())return;
        }
        const result=meter.measure(pixels,mesh);
        if(!result)return;
        tried++;
        let cost=0;
        for(const k of keys){
          const [lo,hi]=ranges[k];
          const variance=(candidate[k]-natural[k])/Math.max(10,hi-lo);
          cost+=variance*variance;
        }
        // Prefer the closest, least exaggerated combination within a tie.
        if(!best||result.score>best.score||(result.score===best.score&&cost<best.cost-1e-6))
          best={values:candidate,score:result.score,cost};
      }
      const progress=()=>({phase,pass,tried,score:Math.max(score,best?.score??0)});
      // All geometry trials use one fixed light layer. The light and shape
      // terms of PhotoRating are independent; only one needs to vary at once.
      const fixedLight=layer.render(natural);
      const starts=[natural,{},start,prior,recipes[0],recipes[4],recipes[5],
        PhotoBeauty.blend({},recipes,4,89),PhotoBeauty.blend({},recipes,5,89)];
      for(const raw of starts){
        if(!raw)continue;
        const v={...natural};
        for(const k of geometry)v[k]=safe(k,raw[k]??0);
        probe(v,fixedLight);yield progress();
      }
      if(!best)return {tried,score,values:null};
      const shapeSteps=remake?[7,3]:[15,8,4,2];
      for(const step of shapeSteps){
        const last=best.score;
        pass++;phase='协调五官与轮廓';
        const moves=geometry.map(k=>({[k]:1})).concat(pairs);
        if(pass%2===0)moves.reverse();
        for(const move of moves){
          const entry=best.values;
          for(const sign of [-1,1]){
            const next={...entry};let changed=false;
            for(const [k,amount] of Object.entries(move)){
              next[k]=safe(k,entry[k]+sign*amount*step);
              if(next[k]!==entry[k])changed=true;
            }
            if(changed)probe(next,fixedLight);
            yield progress();
          }
        }
        if(pass>=2&&best.score===last)break;
      }
      mesh.project(PhotoModel.pose(null,best.values));
      phase='平衡肤质与光影';pass=1;
      for(const raw of [start,prior,recipes[0],recipes[4],recipes[5]]){
        if(!raw)continue;
        const next={...best.values};
        for(const k of tones)next[k]=safe(k,raw[k]??0);
        probe(next,layer.render(next),false);yield progress();
      }
      for(const step of (remake?[5]:[8,3])){
        const last=best.score;
        for(const k of tones){
          if(!free(k))continue;
          const entry=best.values;
          for(const sign of [-1,1]){
            const v=safe(k,entry[k]+sign*step);
            if(v===entry[k])continue;
            const next={...entry,[k]:v};
            probe(next,layer.render(next),false);yield progress();
          }
        }
        if(best.score===last)break;
        pass++;
      }
      const improved=best.score>score;
      return {tried,score:improved?best.score:score,values:improved?best.values:null};
    }finally{
      layer.dispose();meter?.dispose();
    }
  }
  return {search};
})();
