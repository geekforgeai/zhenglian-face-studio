// Only built-in fictional portraits are available as style references.
// The editor and the rating engine re-detect the finished composite.
const PhotoRemake=(()=>{
  const looks=[['F114','冷艳红唇'],['F75','甜美酒窝'],['F108','清透知性'],
    ['M11','剑眉英气'],['M152','暖系初恋'],['M110','清冷凌厉']];
  const {W,H}=PhotoModel;
  const clip=(n,a=0,b=1)=>Math.max(a,Math.min(n,b));
  const ramp=n=>{n=clip(n);return n*n*(3-2*n);};
  const canvas=(width,height)=>Object.assign(document.createElement('canvas'),{width,height});
  async function drawReference(index,c){
    const f=faces[looks[index][0]],img=await load(f.sheet);
    const [top,bottom]=f.row,ctx=c.getContext('2d');
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(img,2,top+2,Math.floor(img.naturalWidth/2)-4,bottom-top-4,0,0,c.width,c.height);
    return c;
  }
  function landmarks(raw){
    const detail=raw.map(p=>({x:p.x*W,y:p.y*H}));
    const mean=(...ids)=>({x:ids.reduce((v,i)=>v+detail[i].x,0)/ids.length,
      y:ids.reduce((v,i)=>v+detail[i].y,0)/ids.length});
    return {detail,leftEye:mean(33,133,159,145),rightEye:mean(263,362,386,374),
      nose:detail[1],mouth:mean(13,14),chin:detail[152],leftCheek:detail[234],
      rightCheek:detail[454],leftLip:detail[61],rightLip:detail[291]};
  }
  const oval=[10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,
    152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109];
  const bins=1440,scale=bins/(2*Math.PI);
  function model(p){
    const x=(p.leftEye.x+p.rightEye.x)*.5,y=(p.leftEye.y+p.rightEye.y)*.5;
    const u=p.rightEye.x-p.leftEye.x;
    const w=p.rightCheek.x-p.leftCheek.x,h=p.chin.y-y;
    const mid=y+.43*u;
    const ring=oval.map(i=>{
      const dx=p.detail[i].x-x,dy=p.detail[i].y-mid;
      return [Math.atan2(dy,dx)*scale+bins/2,Math.hypot(dx,dy)];
    }).sort((a,b)=>a[0]-b[0]);
    const [first,last]=[ring[0],ring[ring.length-1]];
    ring.unshift([last[0]-bins,last[1]]);ring.push([first[0]+bins,first[1]]);
    const radius=new Float32Array(bins+1);
    for(let i=0,k=1;i<=bins;i++){
      while(k<ring.length-1&&i>ring[k][0])k++;
      const [a,ra]=ring[k-1],[b,rb]=ring[k];
      radius[i]=ra+(rb-ra)*clip((i-a)/Math.max(.001,b-a));
    }
    return {x,y,u,w,h,mid,radius};
  }
  // Match the original left/right cheek lighting separately. Use a median
  // so small dark spots, highlights and strands of hair don't shift the tint.
  function colour(data,m,side){
    const sample=[[],[],[]];
    for(let i=-6;i<=6;i++)for(let j=-6;j<=6;j++){
      const x=clip(Math.round(m.x+m.u*(.53*side+i*.022)),0,W-1);
      const y=clip(Math.round(m.y+m.u*(.434+j*.019)),0,H-1);
      for(let k=0;k<3;k++)sample[k].push(data[4*(y*W+x)+k]);
    }
    return sample.map(a=>a.sort((x,y)=>x-y)[84]);
  }
  function sample(data,x,y,out,sharp){
    x=clip(x,1,W-2.001);y=clip(y,1,H-2.001);
    const i=x|0,j=y|0,a=x-i,b=y-j,s=4*W,t=s*j+i*4;
    for(let c=0;c<3;c++){
      const k=t+c;
      const value=(data[k]*(1-a)+data[k+4]*a)*(1-b)+(data[k+s]*(1-a)+data[k+s+4]*a)*b;
      out[c]=sharp?value+clip((value-(data[k-4]+data[k+8]+data[k-s]+data[k+s*2])*.25)*.52,-11,11):value;
    }
  }
  function compose(input,points,reference){
    const a=model(points),b=model(reference.points);
    const layer=PhotoRetouch.create(input,points);
    const glasses=layer.glasses;
    let dst;
    try{
      dst=layer.render({smooth:57,glow:11,shadows:8,highlights:-7,rosy:2}).getContext('2d').getImageData(0,0,W,H);
    }finally{layer.dispose();}
    const original=dst.data,src=reference.canvas.getContext('2d').getImageData(0,0,W,H).data;
    const shift=[-1,1].map(side=>{
      const base=colour(original,a,side),style=colour(src,b,side);
      return base.map((v,c)=>clip(v-style[c],-105,76));
    });
    const out=canvas(W,H),ctx=out.getContext('2d',{willReadFrequently:true});
    const frame=ctx.createImageData(W,H),data=frame.data;
    data.set(original);
    // Keep the donor's orbital shape and expression intact. Fit the jaw to
    // the two measured ovals and ease all displacement to zero outside them.
    const size=clip(.48*a.w/b.w+.38*a.h/b.h+.14*a.u/b.u,.91*a.u/b.u,1.12*a.u/b.u);
    const cx=a.x,cy=a.y+.43*size*b.u+(glasses?0:.20)*(a.h-size*b.h);
    const eyeLine=cy-.43*size*b.u;
    const bg=[0,0,0],fg=[0,0,0],extent=Math.ceil(a.u*2.13);
    for(let y=Math.max(0,Math.floor(cy-extent));y<Math.min(H,cy+extent);y++){
      const dy=y-cy;
      for(let x=Math.max(0,Math.floor(cx-extent));x<Math.min(W,cx+extent);x++){
        const dx=x-cx,t=Math.round(Math.atan2(dy,dx)*scale+bins/2);
        const r=Math.hypot(dx,dy),br=b.radius[t]*size,ar=a.radius[t];
        const lower=ramp((dy/a.u+.53)/1.12);
        const match=glasses?ramp((dy/a.u-.02)/.64):1;
        const goal=ar+clip((br-ar)*(.29+.50*lower)*match,-.16*a.u,.10*a.u);
        const f=r/goal;
        if(f>=1.52)continue;
        // Attenuate the warp sooner along high-contrast background edges.
        const follow=ramp((1.34-f)/.34);
        const warp=1+(ar/goal-1)*follow;
        const ox=cx+dx*warp,oy=cy+dy*warp+(a.mid-cy)*follow*match;
        sample(original,ox,oy,bg,false);
        const j=(y*W+x)*4;
        const eyeY=(y-eyeLine)/a.u;
        const sideX=Math.abs(dx)/a.u;
        const forehead=ramp((-eyeY-.46)/.28);
        const end=.998-.033*forehead;
        let alpha=ramp((end-f)/(.24+.05*lower));
        let orbital=0;
        if(glasses){
          // Keep the original frames, bridge, and reflections as one surface.
          // Aim the new eyes through the existing lens centres. Never cross
          // the inner/outer frame to replace part of an arm or brow.
          orbital=ramp((1-((sideX-.5)/.36)**2-(eyeY/.185)**2)/.59);
          const below=ramp((eyeY-.47)/.23);
          const nose=ramp((eyeY-.22)/.22)*ramp((.32-sideX)/.19);
          alpha*=Math.max(orbital,below,nose);
        }
        if(alpha>0){
          const fit=(1+(br/goal-1)*ramp((f-.61)/.39))/size;
          const align=orbital?(dx<0?-1:1)*(b.u-a.u/size)*.5:0;
          sample(src,b.x+dx*fit+align,b.mid+dy*fit,fg,true);
          const side=ramp(.5+dx/a.u*.66);
          const edge=ramp((f-.58)/.4);
          // Retain highlights and deep blacks instead of adding a flat
          // offset to irises, teeth and brows. Protect bangs at the hairline.
          const light=(fg[0]+2*fg[1]+fg[2])*.25;
          const lift=(.78+.22*edge)*ramp(light/148);
          const dark=(bg[0]+2*bg[1]+bg[2])*.25;
          if(!glasses&&dy<0)alpha*=1-ramp((f-.74)/.20)*ramp((90-dark)/55)*Math.max(forehead,ramp((sideX-.80)/.15));
          if(orbital)alpha*=.92;
          for(let k=0;k<3;k++){
            const correction=shift[0][k]+(shift[1][k]-shift[0][k])*side;
            const rgb=fg[k]+correction*lift;
            data[j+k]=bg[k]+(rgb-bg[k])*alpha;
          }
        }else for(let k=0;k<3;k++)data[j+k]=bg[k];
      }
    }
    ctx.putImageData(frame,0,0);
    return out;
  }
  async function make(index,input,points,detector,alive,progress,selection){
    if(index>=6)return PhotoPortrait.make(index,input,points,detector,alive,progress,landmarks,selection);
    const raw=await drawReference(index,canvas(620,620));
    if(!alive())return;
    const found=await detector.detect(raw);
    if(!alive())return;
    if(found.length!==1)throw Error('参考人像定位失败');
    const ref=PhotoModel.frame(raw,found[0]);
    progress('融合眉眼、鼻唇与下颌线');
    await new Promise(resolve=>setTimeout(resolve,20));
    if(!alive())return;
    const photo=compose(input,points,ref);
    if(!alive())return;
    progress('重新定位五官，校准光影');
    const result=await detector.detect(photo);
    if(!alive())return;
    if(result.length!==1)throw Error('请换一张正脸清晰、无遮挡的照片');
    const shape=landmarks(result[0]);
    if(PhotoModel.invalid(shape))throw Error('请换一张正脸清晰、无遮挡的照片');
    return {source:photo,points:shape,index,name:looks[index][1]};
  }
  return {looks,drawReference,make};
})();
