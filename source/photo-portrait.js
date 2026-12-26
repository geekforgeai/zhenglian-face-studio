// Full-length lighting, hair, styling and the base complexion come from
// the fictional portrait. The user's actual proportions define the warp.
// Only local contrast at the registered features crosses lighting setups.
const PhotoPortrait=(()=>{
  const {W,H}=PhotoModel;
  const names=['绯红夜宴','晴日初恋','蓝调映画','夜幕绅士','暖阳少年','冷调银幕'];
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const ease=x=>{x=clamp(x,0,1);return x*x*(3-2*x)};
  const paper=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
  const tiles=new Map();
  const lockedLips=/*LOCKED_LIPS*/[];
  function image(i){
    if(!tiles.has(i)){
      const img=new Image();
      const ready=new Promise((resolve,reject)=>{
        img.onload=()=>resolve(img);
        img.onerror=()=>{if(tiles.get(i)===ready)tiles.delete(i);reject(Error('写真底片加载失败'));};
        img.src=document.getElementById('studio-source-'+i).textContent;
      });
      tiles.set(i,ready);
      if(tiles.size>10)tiles.delete(tiles.keys().next().value);
    }
    const hit=tiles.get(i);
    tiles.delete(i);tiles.set(i,hit);
    return hit;
  }
  async function draw(index,canvas,slot=0){
    const img=await image(PortraitCast.source(index,slot));
    return PortraitCast.tile(index,slot,img,canvas);
  }
  function basis(p){
    const l=p.leftEye,r=p.rightEye;
    const x=(l.x+r.x)/2,y=(l.y+r.y)/2;
    const angle=Math.atan2(r.y-l.y,r.x-l.x),cos=Math.cos(angle),sin=Math.sin(angle);
    const u=Math.hypot(r.x-l.x,r.y-l.y);
    // Normalize the portrait scale without erasing the user's eye spacing.
    const unit=.32*u+.34*(p.rightCheek.x-p.leftCheek.x)/2.04+.34*(p.chin.y-y)/1.74;
    const normal=pt=>({x:((pt.x-x)*cos+(pt.y-y)*sin)/unit,
                       y:((pt.y-y)*cos-(pt.x-x)*sin)/unit});
    return {x,y,cos,sin,unit,u,normal};
  }
  const pairsByRegion=[
    // left and right contour, brows, eye corners and lids
    [[127,356],[234,454],[93,323],[132,361],[172,397],[150,379],[176,400],[148,377]],
    [[70,300],[105,334],[107,336],[46,276],[52,282],[55,285]],
    [[33,263],[133,362],[160,387],[159,386],[158,385],[144,373],[145,374],[153,380]],
    [[193,417],[129,358],[98,327],[49,279],[97,326],[2,2],[1,1],[6,6]],
    [[61,291],[37,267],[39,269],[80,310],[146,375],[84,314],[0,0],[13,13],[17,17]],
    [[152,152],[10,10],[109,338],[54,284],[67,297],[50,280],[205,425]]
  ];
  const kernel=(d2)=>d2>1e-10?d2*Math.log(d2):0;
  // One regularised thin-plate spline maps each target point back to two
  // sets of texture coordinates. Smooth the photo alignment more tightly
  // at the eyes and lips than at the jaw. Zero-motion guards pin the hair.
  function solve(controls){
    const n=controls.length,N=n+3;
    const A=Array.from({length:N},()=>new Float64Array(N+4));
    controls.forEach(([x,y,dx,dy,sx,sy,soft],i)=>{
      for(let j=0;j<i;j++){
        const [u,v]=controls[j];
        A[j][i]=A[i][j]=kernel((u-x)**2+(v-y)**2);
      }
      A[i][i]=soft;
      A[i][n]=A[n][i]=1;
      A[i][n+1]=A[n+1][i]=x;
      A[i][n+2]=A[n+2][i]=y;
      A[i].set([dx,dy,sx,sy],N);
    });
    for(let i=0;i<N;i++){
      let pivot=i;
      for(let j=i+1;j<N;j++)if(Math.abs(A[j][i])>Math.abs(A[pivot][i]))pivot=j;
      [A[i],A[pivot]]=[A[pivot],A[i]];
      const row=A[i],value=row[i];
      if(!Number.isFinite(value)||Math.abs(value)<1e-12)throw Error('五官控制点过近');
      for(let k=i;k<N+4;k++)row[k]/=value;
      for(let j=0;j<N;j++){
        if(j===i)continue;
        const m=A[j][i];
        if(m)for(let k=i;k<N+4;k++)A[j][k]-=m*row[k];
      }
    }
    const weights=A.map(row=>row.slice(N));
    return function fill(x,y,field,k){
      for(let t=0;t<4;t++)field[k+t]=weights[n][t]+weights[n+1][t]*x+weights[n+2][t]*y;
      for(let i=0;i<n;i++){
        const d2=(x-controls[i][0])**2+(y-controls[i][1])**2;
        const v=kernel(d2),row=weights[i];
        for(let t=0;t<4;t++)field[k+t]+=row[t]*v;
      }
    };
  }
  function registration(user,model,a,b){
    const controls=[];
    const anchors={1:'nose',61:'leftLip',291:'rightLip',152:'chin',234:'leftCheek',454:'rightCheek'};
    // Calibration pins correct the corresponding landmark groups. A moved
    // lip centre should not move both independently adjustable corners.
    const at=(p,basis,i)=>basis.normal(p[anchors[i]]||p.detail[i]);
    const d=user.detail;
    const shift=(anchor,idx)=>{
      const centre=basisPoint(user[anchor]);
      for(const i of idx){
        const q=basisPoint(d[i]);
        centre.x-=q.x/idx.length;centre.y-=q.y/idx.length;
      }
      return {x:clamp(centre.x,-.12,.12),y:clamp(centre.y,-.12,.12)};
    };
    const basisPoint=p=>a.normal(p);
    const lips=shift('mouth',[13,14]),eyes=[shift('leftEye',[33,133,159,145]),shift('rightEye',[263,362,386,374])];
    function corrected(g,i,eye){
      const p=at(user,a,i);
      const delta=g===2?eyes[eye]:g===4?lips:null;
      if(delta){
        const w=g===2?1:1-ease(Math.abs(p.x)/.34);
        p.x+=delta.x*w;p.y+=delta.y*w;
      }
      return p;
    }
    // Centre variations on the spread observed in the fictional test set.
    // Otherwise every wider jaw or smaller eye saturates the same limit.
    const span=(l,r)=>(d[r].x-d[l].x)/a.u;
    const height=(l,r)=>(d[r].y-d[l].y)/a.u;
    const vary=(value,centre,spread)=>Math.tanh((value-centre)/spread);
    const shape=PortraitCast.profile(model);
    const broad=ease((shape[2]-1.74)/.18);
    const grin=ease((shape[13]-.025)/.065);
    const jaw=vary(span(172,397),1.697,.115);
    const face=vary(span(234,454),2.123,.11);
    const chin=vary((user.chin.y-a.y)/a.u,1.779,.10);
    const brow=vary((height(105,159)+height(334,386))/2,.344,.045);
    const tilt=vary((height(33,133)+height(263,362))/2,.041,.024);
    const lids=vary((height(159,145)+height(386,374))/2,.13,.022);
    const extent=vary((span(33,133)+span(362,263))/2,.405,.023);
    const nose=vary(span(98,327),.504,.05);
    const lip=vary(span(61,291),.739,.075);
    const lipH=vary(height(0,17),.279,.045);
    const smile=vary((height(61,13)+height(291,13))/2,-.005,.026);
    const centre=b.normal(model.mouth),left=b.normal(model.leftEye),right=b.normal(model.rightEye);
    const taper=(v,limit)=>limit*Math.tanh(v/limit);
    // Preserve portrait perspective. Transfer symmetric proportions strongly,
    // but only a little of an off-axis camera or an uneven smile.
    pairsByRegion.forEach((region,g)=>{
      for(const [l,r] of region){
        const L=corrected(g,l,0),R=corrected(g,r,1),U=at(model,b,l),V=at(model,b,r);
        const width=(R.x-L.x-V.x+U.x)/2;
        const y=(R.y+L.y-V.y-U.y)/2;
        for(const sign of (l===r?[1]:[-1,1])){
          const from=sign<0?L:R,to=sign<0?U:V;
          const asymX=(from.x-to.x)-sign*width;
          const asymY=(from.y-to.y)-y;
          const mix=[.35,.53,.58,.58,.57,.39][g];
          let dx=(sign*width+asymX*.17)*mix,dy=(y+asymY*.27)*mix;
          if(g===0){
            const low=ease((to.y-.29)/.82);
            dx+=sign*((1-low)*face*.047+low*jaw*.056)*Math.min(1,Math.abs(to.x)*2.2);
            // A broad jaw is already present in the selected reference.
            // Avoid accentuating it a second time with the shape residual.
            if(sign*dx>0)dx*=1-low*broad*.78;
            dy+=low*chin*.045;
          }else if(g===1){
            dy-=brow*.032;
          }else if(g===2){
            const eye=sign<0?left:right;
            const relX=clamp((to.x-eye.x)*sign/.22,-1,1);
            dx+=sign*(extent*relX*.017-.014*face);
            dy+=lids*(to.y-eye.y)*.15-tilt*.011*relX;
          }else if(g===3){
            dx+=nose*to.x*.085;
          }else if(g===4){
            dx+=lip*(to.x-centre.x)*.094;
            const corner=ease(Math.abs(to.x-centre.x)/.38);
            dy+=lipH*(to.y-centre.y)*.16-smile*.022*corner;
            dy-=grin*(.018-.012*smile)*corner;
          }else if(l===152){
            dy+=chin*.052;
          }
          dx=taper(dx,[.088,.056,.061,.044,.078,.072][g]);
          dy=taper(dy,[.084,.072,.043,.069,.083,.103][g]);
          const u=to.x+dx,v=to.y+dy;
          controls.push([u,v,-dx,-dy,clamp(from.x-u,-.26,.26),clamp(from.y-v,-.28,.28),
            [ .036,.018,.009,.020,.014,.045][g]]);
        }
      }
    });
    for(let i=0;i<24;i++){
      const t=i*2*Math.PI/24;
      controls.push([1.43*Math.cos(t),.44+1.67*Math.sin(t),0,0,0,0,.03]);
    }
    return solve(controls);
  }
  // Inverse maps are sampled every 6px; interpolate smoothly inside a cell.
  function grid(fill,a,b){
    const step=6,nx=Math.ceil(W/step)+1,ny=Math.ceil(H/step)+1;
    const field=new Float32Array(nx*ny*4);
    for(let y=0,i=0;y<ny;y++)for(let x=0;x<nx;x++,i+=4){
      const px=x*step-b.x,py=y*step-b.y;
      const X=(px*b.cos+py*b.sin)/b.unit,Y=(py*b.cos-px*b.sin)/b.unit;
      const fade=1-ease((Math.hypot(X/1.46,(Y-.46)/1.74)-.81)/.19);
      if(!fade)continue;
      fill(X,Y,field,i);
      const dx=field[i]*fade*b.unit,dy=field[i+1]*fade*b.unit;
      const sx=X+field[i+2],sy=Y+field[i+3];
      field[i]=dx*b.cos-dy*b.sin;
      field[i+1]=dy*b.cos+dx*b.sin;
      field[i+2]=a.x+a.unit*(sx*a.cos-sy*a.sin);
      field[i+3]=a.y+a.unit*(sx*a.sin+sy*a.cos);
    }
    return function interpolate(x,y,out){
      const gx=x/step,gy=y/step,fx=gx-(gx|0),fy=gy-(gy|0);
      const j=4*((gy|0)*nx+(gx|0)),k=j+nx*4;
      for(let i=0;i<4;i++)out[i]=(field[j+i]*(1-fx)+field[j+i+4]*fx)*(1-fy)
        +(field[k+i]*(1-fx)+field[k+i+4]*fx)*fy;
    };
  }
  const bell=(x,y,w,h)=>ease(1-(x/w)**2-(y/h)**2);
  function intensity(data,x,y){
    x=clamp(Math.round(x),0,W-1);y=clamp(Math.round(y),0,H-1);
    const j=(y*W+x)*4;
    return (data[j]+2*data[j+1]+data[j+2])/4;
  }
  function band(data,x,y,r){
    const mean=(intensity(data,x-r,y)+intensity(data,x+r,y)+intensity(data,x,y-r)+intensity(data,x,y+r)
      +intensity(data,x-r*.68,y-r*.68)+intensity(data,x+r*.68,y-r*.68)
      +intensity(data,x-r*.68,y+r*.68)+intensity(data,x+r*.68,y+r*.68))/8;
    return intensity(data,x,y)-mean;
  }
  function combine(user,points,photo,base){
    const a=basis(points),b=basis(base);
    const warp=grid(registration(points,base,a,b),a,b);
    const raw=user.getContext('2d').getImageData(0,0,W,H).data;
    const ctx=photo.getContext('2d'),frame=ctx.getImageData(0,0,W,H);
    const pixels=frame.data,sample=pixels.slice();
    const probe=PhotoRetouch.create(user,points),glasses=probe.glasses;probe.dispose();
    // A small colour adaptation extends continuously over the face and
    // neck. Keep the directional lighting and highlights of the set.
    let skin=0,red=0,n=0;
    for(const eye of [points.leftEye,points.rightEye]){
      for(let r=0;r<9;r++)for(let c=0;c<11;c++){
        const xx=eye.x+(c-5)*a.u*.022,yy=eye.y+(.32+r*.02)*a.u;
        const L=intensity(raw,xx,yy);
        if(L<42||L>246)continue;
        const j=(clamp(Math.round(yy),0,H-1)*W+clamp(Math.round(xx),0,W-1))*4;
        n++;skin+=L;red+=raw[j]-L;
      }
    }
    const tone=n?Math.tanh((skin/n-160)/54)*13:0;
    const warmth=n?Math.tanh((red/n-18)/12)*3:0;
    const pos=[0,0,0,0],mouth=b.normal(base.mouth),nose=b.normal(base.nose);
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){
      warp(x,y,pos);
      const moved=pos[0]||pos[1];
      if(!moved&&y<b.y+b.unit*.90)continue;
      const tx=clamp(x+pos[0],0,W-1.001),ty=clamp(y+pos[1],0,H-1.001);
      const fx=tx-(tx|0),fy=ty-(ty|0);
      const j=4*(y*W+x),k=4*((ty|0)*W+(tx|0)),row=k+4*W;
      const X=((tx-b.x)*b.cos+(ty-b.y)*b.sin)/b.unit;
      const Y=((ty-b.y)*b.cos-(tx-b.x)*b.sin)/b.unit;
      const eye=Math.abs(X)-.5*b.u/b.unit;
      const weight=Math.max(.33*bell(X-mouth.x,Y-mouth.y,.49,.23),
        .34*bell(X-nose.x,Y-nose.y,.37,.36),
        (glasses?.055:.32)*bell(eye,Y,.32,.157),
        (glasses?0:.19)*bell(eye,Y+.30,.38,.167));
      let adjust=0;
      if(weight>.001){
        const input=band(raw,pos[2],pos[3],a.u*.075);
        const prior=band(sample,tx,ty,b.u*.075);
        const l=intensity(sample,tx,ty);
        // Preserve the original studio highlights, catchlights and shadows.
        adjust=weight*clamp(input-prior,-43,43)*ease((l-25)/60)*ease((238-l)/56);
      }
      const L=intensity(sample,tx,ty);
      const faceMask=1-ease((Math.hypot(X/1.34,(Y-.48)/1.60)-.71)/.29);
      const neckMask=ease((Y-1)/.55)*(1-ease((Math.abs(X)-.45)/.48));
      const skinMask=Math.max(faceMask,neckMask)*ease((L-42)/72)*ease((245-L)/68)
        *ease((sample[k]-sample[k+2]+6)/22);
      adjust+=tone*skinMask;
      for(let c=0;c<3;c++){
        const top=sample[k+c]+fx*(sample[k+c+4]-sample[k+c]);
        const bottom=sample[row+c]+fx*(sample[row+c+4]-sample[row+c]);
        pixels[j+c]=top+fy*(bottom-top)+adjust+warmth*(1-c)*skinMask;
      }
    }
    ctx.putImageData(frame,0,0);
    return photo;
  }
  // Register two independent local references to the selected portrait.
  // Work in eye-line coordinates; preserve negative space at the nose
  // bridge and stay away from the hair, nostrils and lower chin.
  function transplant(photo,base,other,alt,eyes,lips){
    const ctx=photo.getContext('2d',{willReadFrequently:true});
    const result=ctx.getImageData(0,0,W,H),dst=result.data;
    const src=other.getContext('2d',{willReadFrequently:true}).getImageData(0,0,W,H).data;
    const a=basis(base),b=basis(alt);
    function tone(data,p,m){
      const out=[[],[],[]];
      for(let y=0;y<11;y++)for(let x=0;x<13;x++){
        const j=4*(clamp(Math.round(m.x+(x-6)*.024*p.u),0,W-1)+
          W*clamp(Math.round(m.y+(.265+y*.018)*p.u),0,H-1));
        for(let c=0;c<3;c++)out[c].push(data[j+c]);
      }
      return out.map(v=>v.sort((x,y)=>x-y)[71]);
    }
    const corrections=['leftEye','rightEye'].map(id=>{
      const target=tone(dst,a,base[id]),from=tone(src,b,alt[id]);
      return target.map((v,k)=>clamp(v-from[k],-70,70));
    });
    function fit(id,ids){
      const eye=id!=='mouth',l=base[id],r=alt[id];
      const width=face=>Math.hypot(face.detail[ids[1]].x-face.detail[ids[0]].x,
        face.detail[ids[1]].y-face.detail[ids[0]].y);
      const wa=width(base),wb=width(alt);
      const scaleX=wb/wa,scaleY=(b.u/a.u)*.68+scaleX*.32;
      const radius=eye?.44*a.u:.68*a.u;
      const side=id==='leftEye'?0:1;
      const high=Math.abs(base.detail[1].y-l.y)/a.u;
      for(let y=Math.max(0,Math.floor(l.y-radius));y<Math.min(H,l.y+radius);y++)
        for(let x=Math.max(0,Math.floor(l.x-radius));x<Math.min(W,l.x+radius);x++){
          const dx=(x-l.x)*a.cos+(y-l.y)*a.sin,dy=(y-l.y)*a.cos-(x-l.x)*a.sin;
          const rel=dy/a.u,dist=Math.abs(dx)/wa;
          const weightX=1-ease((dist-(eye?.49:.48))/(eye?.28:.19));
          if(!weightX)continue;
          const up=eye?.16-.042*ease((dist-.22)/.38):clamp(high*.70,.196,.284);
          const edge=eye?.078:.145;
          const weightY=1-ease((Math.abs(rel)-edge)/((rel>0?(eye?.21:.282):up)-edge));
          let alpha=weightX*weightY;
          if(alpha<=.001)continue;
          const sx=r.x+dx*scaleX*b.cos-dy*scaleY*b.sin;
          const sy=r.y+dx*scaleX*b.sin+dy*scaleY*b.cos;
          if(sx<0||sy<0||sx>=W-1||sy>=H-1)continue;
          const j=(y*W+x)*4,k=((sy|0)*W+(sx|0))*4;
          const fx=sx-(sx|0),fy=sy-(sy|0),row=k+W*4;
          const light=(src[k]+src[k+1]*2+src[k+2])/4;
          const prior=(dst[j]+dst[j+1]*2+dst[j+2])/4;
          const blend=eye?side:ease(.5+dx/wa);
          // A strand of hair at the outer canthus should stay attached
          // to its own portrait. Catchlights and deep pupils keep contrast.
          if(eye&&dist>.46)alpha*=1-ease((dist-.46)/.17)*ease((103-Math.min(light,prior))/64);
          // Keep stray dark bang tips and heavy lower liner outside the
          // transferred eye. The centre retains full iris contrast.
          if(eye&&rel>.01&&dist>.23){
            alpha*=1-ease((dist-.23)/.24)*ease((rel-.01)/.095)*ease((prior-light-18)/42);
          }
          if(eye&&rel<-.075)alpha*=1-ease((-rel-.075)/.062)*ease((Math.abs(light-prior)-30)/50);
          const lift=ease(light/145)*ease((260-light)/48);
          for(let c=0;c<3;c++){
            const top=src[k+c]+fx*(src[k+c+4]-src[k+c]);
            const bottom=src[row+c]+fx*(src[row+c+4]-src[row+c]);
            const delta=corrections[0][c]*(1-blend)+corrections[1][c]*blend;
            const target=top+fy*(bottom-top)+delta*lift;
            dst[j+c]+=alpha*(target-dst[j+c]);
          }
        }
    }
    if(eyes){fit('leftEye',[33,133]);fit('rightEye',[362,263]);}
    if(lips)fit('mouth',[61,291]);
    ctx.putImageData(result,0,0);
  }
  async function personalise(index,slot,points,photo,base,detector,alive,landmarks){
    const reference=PortraitCast.profile(base);
    const eyeRef=reference[5]<.103?slot:PortraitCast.rank(index,points,'eyes')[0];
    // Facial hair needs to stay attached to its own chin.
    const locked=lockedLips[index-6];
    const lipRef=reference[10]>.90||locked.includes(slot)?slot:
      PortraitCast.rank(index,points,'lips').find(i=>!locked.includes(i))??slot;
    const source=paper(W,H);
    let changed=false;
    try{
      for(const id of new Set([eyeRef,lipRef])){
        if(!alive())return;
        if(id===slot)continue;
        await draw(index,source,id);
        if(!alive())return;
        const faces=await detector.detect(source);
        if(!alive())return;
        if(faces.length!==1)continue;
        const alt=landmarks(faces[0]);
        // Eye aperture and mouth curvature must agree with the cheek
        // muscles and existing smile lines, even after colour matching.
        const shape=PortraitCast.profile(alt);
        const eyes=id===eyeRef&&Math.abs(shape[5]-reference[5])<.055
          &&!(shape[5]<.105&&shape[13]>.05&&reference[13]<.025);
        const lips=id===lipRef&&Math.abs(shape[13]-reference[13])<.048
          &&Math.abs(Math.log(reference[10]/shape[10]))<.185
          &&(reference[13]<.045||shape[13]>.018);
        if(!eyes&&!lips)continue;
        transplant(photo,base,source,alt,eyes,lips);
        changed=true;
        await new Promise(resolve=>setTimeout(resolve,1));
      }
      if(!alive()||!changed)return base;
      const updated=await detector.detect(photo);
      if(!alive())return;
      if(updated.length===1){
        const fit=landmarks(updated[0]);
        if(!PhotoModel.invalid(fit))return fit;
      }
      await draw(index,photo,slot);
      return base;
    }finally{source.width=source.height=1;}
  }
  async function make(index,input,points,detector,alive,progress,landmarks,selection){
    const photo=paper(W,H);
    // A manual selection must generate exactly the preview that was tapped.
    const order=selection===undefined?PortraitCast.rank(index,points):[selection];
    let slot,found;
    for(const candidate of order){
      if(!alive())return;
      await draw(index,photo,candidate);
      if(!alive())return;
      const faces=await detector.detect(photo);
      if(!alive())return;
      if(faces.length===1&&!PhotoModel.invalid(landmarks(faces[0]))){slot=candidate;found=faces;break;}
    }
    if(!found)throw Error('写真底片未能定位');
    progress('匹配眼型和唇形，校准肤色');
    const target=await personalise(index,slot,points,photo,landmarks(found[0]),detector,alive,landmarks);
    if(!alive())return;
    progress('微调眼距、鼻唇与下颌轮廓');
    await new Promise(resolve=>setTimeout(resolve,18));
    if(!alive())return;
    combine(input,points,photo,target);
    progress('检查五官与表情');
    const actual=await detector.detect(photo);
    if(!alive())return;
    if(actual.length!==1)throw Error('写真合成失败');
    const shape=landmarks(actual[0]);
    if(PhotoModel.invalid(shape))throw Error('写真五官位置异常');
    return {source:photo,points:shape,index,slot,name:names[index-6],studio:true};
  }
  return {names,make,draw,release:()=>tiles.clear()};
})();
