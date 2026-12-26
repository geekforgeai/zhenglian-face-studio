// Offline portrait adjustments. Work from the original upright crop on every
// update: no cumulative filtering, even after several slider/undo cycles.
const PhotoRetouch=(()=>{
  const names=['smooth','glow','warmth','rosy','underEye','brightEye','lipTint','blush','browInk','exposure','contrast','saturation','shadows','highlights','clarity'];
  const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(x,hi));
  const ease=x=>{x=clamp(x);return x*x*(3-2*x)};
  function canvas(w,h){
    const c=document.createElement('canvas');c.width=w;c.height=h;return c;
  }
  // Separable box with constant-edge extension, also works on browsers that
  // lack canvas filter(). One shared scratch plane is used for all masks.
  function blur(src,tmp,w,h,r){
    const norm=1/(2*r+1),round=src.BYTES_PER_ELEMENT===1 ? .5 : 0;
    for(let y=0;y<h;y++){
      const a=y*w,b=a+w-1;
      let total=src[a]*(r+1);
      for(let i=1;i<=r;i++)total+=src[a+i];
      for(let i=a;i<=b;i++){
        tmp[i]=total*norm+round;
        total+=src[Math.min(b,i+r+1)]-src[Math.max(a,i-r)];
      }
    }
    for(let x=0;x<w;x++){
      const end=x+w*(h-1);
      let total=tmp[x]*(r+1);
      for(let i=1;i<=r;i++)total+=tmp[x+i*w];
      for(let i=x;i<=end;i+=w){
        src[i]=total*norm+round;
        total+=tmp[Math.min(end,i+(r+1)*w)]-tmp[Math.max(x,i-r*w)];
      }
    }
    return src;
  }
  function create(source,points){
    const {leftEye:l,rightEye:r,mouth:m,chin:c,nose:n,leftCheek:a,rightCheek:b,leftLip:ll,rightLip:lr,detail:d}=points;
    const w=source.width,h=source.height,u=r.x-l.x,N=w*h;
    const midX=(l.x+r.x)/2,midY=(l.y+r.y)/2;
    let image=source.getContext('2d').getImageData(0,0,w,h),raw=image.data;
    // Sample two cheeks rather than assuming one particular complexion.
    let mean=0,red=0,blue=0,weight=0;
    for(const eye of [l,r]){
      for(let y=-.115;y<=.115;y+=.018)for(let x=-.13;x<=.13;x+=.018){
        const px=Math.round(eye.x+u*x),py=Math.round(eye.y+u*(.36+y));
        if(px<0||px>=w||py<0||py>=h)continue;
        const j=4*(py*w+px);
        mean+=(raw[j]*54+raw[j+1]*183+raw[j+2]*19)/256;
        red+=raw[j];blue+=raw[j+2];weight++;
      }
    }
    mean/=weight||1;
    red=red/(weight||1)-mean;blue=blue/(weight||1)-mean;
    // The automatic recipe is deliberately restrained, especially on a
    // bright face. Do not force a uniform target skin tone across portraits.
    const low=clamp((174-mean)/110),high=clamp((mean-197)/50);
    const suggest={
      smooth:Math.round(42-8*high),glow:Math.round(18+12*low-16*high),
      warmth:Math.round(clamp((33-red+blue)*.22,-6,7)),
      rosy:Math.round(clamp(17-red*.31,3,17)),underEye:Math.round(31+8*low-9*high),
      brightEye:Math.round(21+7*low-5*high),lipTint:Math.round(clamp(17-red*.23,6,17)),
      blush:Math.round(clamp(11-red*.23,2,10)),browInk:9,
      exposure:Math.round(11*low-8*high),contrast:6,saturation:3,
      shadows:Math.round(6+14*low),highlights:Math.round(-5-15*high),clarity:7
    };
    // Relative measurements for the more pronounced looks. Estimate local
    // shadows and makeup separately so thin brows, dark circles and already
    // saturated lips do not all receive a fixed boost.
    function sample(centres,rx,ry,offset=0){
      let sum=0,rr=0,total=0,rough=0;
      const step=Math.max(2,Math.round(.013*u));
      for(const p of centres){
        const startY=Math.max(0,Math.round(p.y+(offset-ry)*u));
        const startX=Math.max(step,Math.round(p.x-rx*u));
        for(let y=startY;y<h&&y<=p.y+(offset+ry)*u;y+=step){
          for(let x=startX;x<w&&x<=p.x+rx*u;x+=step){
            const j=(y*w+x)*4;
            const L=(raw[j]*54+raw[j+1]*183+raw[j+2]*19)/256;
            sum+=L;rr+=raw[j]-L;total++;
            rough+=Math.abs(raw[j+1]-raw[j+1-step*4]);
          }
        }
      }
      return total?{L:sum/total,red:rr/total,rough:rough/total}:{L:mean,red,rough:0};
    }
    // Lens rims leave a narrow, often reflective ridge of opposite gradients
    // below both eyes. Require coherent paths, not isolated skin texture.
    function lensRim(eye){
      const rise=Math.max(2,Math.round(.024*u));
      const heights=[];
      for(let col=-10;col<=10;col++){
        const x=Math.round(eye.x+col*u*.023);
        if(x<1||x>=w-1)continue;
        let peak=0,row=0;
        const top=Math.max(rise,Math.round(eye.y+.18*u));
        for(let y=top;y<=Math.min(h-rise-1,eye.y+.65*u);y++){
          const i=(y*w+x)*4+1;
          const a=raw[i]-raw[i-w*4*rise],b=raw[i]-raw[i+w*4*rise];
          const contrast=Math.min(Math.abs(a),Math.abs(b));
          if(a*b>0&&contrast>peak){peak=contrast;row=y;}
        }
        if(peak>30)heights.push(row);
      }
      return heights.reduce((best,y)=>Math.max(best,heights.filter(v=>Math.abs(v-y)<.069*u).length),0);
    }
    const glasses=!!d&&lensRim(l)>=10&&lensRim(r)>=10;
    const cheeks=sample([l,r],.18,.115,.35);
    const circles=sample([l,r],.15,.039,.143);
    const brow=sample(d?[d[105],d[334]]:[l,r],.135,.044,d ? .036 : -.26);
    const lip=sample([m],.165,.035,.061);
    const eyes=sample([l,r],.168,.037);
    let scene=0,pixelCount=0,windows=0;
    for(let i=0;i<raw.length;i+=4*67){
      scene+=raw[i+1];pixelCount++;
      if(raw[i+1]>220)windows++;
    }
    const ambient=scene/pixelCount;
    const dim=clamp((140-ambient)/75);
    // A bright background can be smaller than the face. The whole-frame
    // mean alone misses a backlit subject surrounded by dark clothing.
    const backlit=Math.max(clamp((ambient-mean-18)/56),
      clamp((windows/pixelCount-.025)/.105)*clamp((146-mean)/45));
    const lipShade=clamp((lip.L-54)/81);
    const grain=clamp((cheeks.rough-2)/10);
    const fatigue=clamp((cheeks.L-circles.L)/52);
    const wispy=clamp((brow.L-mean*.36)/Math.max(35,.51*mean));
    const pale=clamp(1-(lip.red-red)/32);
    const muted=clamp(1-(red-blue)/74);
    const dull=clamp((mean-eyes.L)/145);
    const eyeLevel=clamp((eyes.L-67)/53);
    const deep=clamp((148-mean)/59)*(1-.75*backlit);
    function style(soft){
      const polish={
        smooth:(soft?62:49)+grain*22-5*high,
        glow:(soft?23:14)+low*3-high*(soft?19:14)-deep*9,
        warmth:clamp((37-red+blue)*.37,-17,13),
        rosy:clamp(((soft?26:17)-red)*.9,-13,15),
        underEye:14+fatigue*(soft?44:35)-9*high,
        brightEye:((soft?31:25)+dull*10+low*5-9*high)*(1-.55*eyeLevel),
        lipTint:(soft?15+22*pale:1+6*pale)*(.56+.44*lipShade),
        blush:clamp((soft?24:9)-red*.67,0,20),
        browInk:(soft?3:5)+wispy*(soft?39:35),
        exposure:(soft?5:3)+8*low+7*dim-13*high+16*backlit-4*deep,
        contrast:(soft?11:16)+3*muted-5*dim-9*backlit,
        saturation:(soft?21:16)*muted-9,
        shadows:(soft?5:3)+low*8+dim*8+backlit*23,
        highlights:-10-21*high+4*low-backlit*26,
        clarity:(soft?9:20)-4*grain
      };
      for(const k of names)polish[k]=Math.round(polish[k]);
      return polish;
    }
    const polish=style(true),sharp=style(false);
    // Build buffers only when a pixel adjustment is requested. Opening the
    // editor and using geometry alone incurs no mask/rasterization cost.
    let output,table,maps,buffers,active=0,last='',result=source,dead=false;
    function initialize(){
      const W=Math.ceil(w/2),H=Math.ceil(h/2),S=W*H;
      const layer=canvas(W,H),ctx=layer.getContext('2d',{willReadFrequently:true});
      ctx.scale(.5,.5);ctx.fillStyle='white';
      const scratch=new Uint8Array(N);
      function mask(feather,fn){
        ctx.clearRect(0,0,w,h);fn();
        const bytes=ctx.getImageData(0,0,W,H).data,alpha=new Uint8Array(S);
        for(let i=0;i<S;i++)alpha[i]=bytes[4*i+3];
        const rad=Math.max(1,Math.round(u*feather*.36));
        blur(alpha,scratch,W,H,rad);return blur(alpha,scratch,W,H,rad);
      }
      function oval(x,y,rx,ry,angle=0){
        ctx.beginPath();ctx.ellipse(x,y,rx,ry,angle,0,Math.PI*2);ctx.fill();
      }
      // Preserve a hand-corrected feature's centre. When it no longer lines
      // up with the detected polygon fall back to a local soft ellipse.
      function path(ids,anchor,center,fill=true){
        if(!d||!d[center]||Math.abs(d[center].x-anchor.x)>.28*u||Math.abs(d[center].y-anchor.y)>.27*u)return false;
        const dx=anchor.x-d[center].x,dy=anchor.y-d[center].y;
        if(!ids.every(i=>d[i]))return false;
        ctx.moveTo(d[ids[0]].x+dx,d[ids[0]].y+dy);
        for(const i of ids.slice(1))ctx.lineTo(d[i].x+dx,d[i].y+dy);
        ctx.closePath();if(fill)ctx.fill();return true;
      }
      const face=mask(.155,()=>{
        ctx.beginPath();
        if(d&&d[10]){
          // Extend the transition into the temples. Hair is excluded by the
          // chroma and luminance tests below, even for high foreheads.
          oval(midX,d[10].y+.22*u,.74*u,.41*u);ctx.beginPath();
        }
        if(!path([10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109],n,1))
          oval((a.x+b.x)*.5,(midY-u+c.y)*.5,(b.x-a.x)*.46,(c.y-midY+u)*.47);
      });
      const eyes=mask(.028,()=>{
        [l,r].forEach((p,i)=>{
          const ids=i?[362,398,384,385,386,387,388,466,263,249,390,373,374,380,381,382]:
            [33,246,161,160,159,158,157,173,133,155,154,153,145,144,163,7];
          ctx.beginPath();if(!path(ids,p,i?473:468))oval(p.x,p.y,.232*u,.082*u);
        });
      });
      const brows=mask(.048,()=>{
        [l,r].forEach((p,i)=>{
          const ids=i?[336,296,334,293,300,276,283,282,295,285]:[107,66,105,63,70,46,53,52,65,55];
          ctx.beginPath();if(!path(ids,p,i?473:468))oval(p.x+(i?1:-1)*.04*u,p.y-.26*u,.31*u,.067*u,i?.06:-.06);
        });
      });
      const lips=mask(.032,()=>{
        ctx.beginPath();
        if(path([61,185,40,39,37,0,267,269,270,409,291,375,321,405,314,17,84,181,91,146],m,13,false)){
          path([78,191,80,81,82,13,312,311,310,415,308,324,318,402,317,14,87,178,88,95],m,13,false);
          ctx.fill('evenodd');
        }else oval(m.x,m.y,(lr.x-ll.x)*.49,u*.115,Math.atan2(lr.y-ll.y,lr.x-ll.x));
      });
      const under=mask(.078,()=>{
        for(const p of [l,r])oval(p.x,p.y+u*.135,.245*u,.074*u);
      });
      const cheeks=mask(.168,()=>{
        for(const p of [l,r])oval(p.x+(p===l?-.086:.086)*u,p.y+.36*u,.23*u,.143*u,p===l?.2:-.2);
      });
      layer.width=layer.height=1;
      const lum=new Uint8Array(N),soft=new Uint8Array(N);
      for(let i=0,j=0;i<N;i++,j+=4)lum[i]=(54*raw[j]+183*raw[j+1]+19*raw[j+2]+128)>>8;
      soft.set(lum);blur(soft,scratch,w,h,Math.max(3,Math.round(u*.038)));
      // Reject hair and fabric by distance from the local cheek chroma,
      // dark edges by luminance. Keep highlights and eyes out of smoothing.
      const skin=new Uint8Array(S);
      for(let y=0;y<H;y++)for(let x=0;x<W;x++){
        const i=y*W+x;
        if(!face[i])continue;
        const p=2*(y*w+x),L=soft[p],j=p*4;
        const cr=raw[j]-lum[p]-red,cb=raw[j+2]-lum[p]-blue;
        const match=1-ease((cr*cr+cb*cb-260)/1760);
        const bright=ease((L-mean*.32)/Math.max(18,mean*.33));
        skin[i]=face[i]*match*bright;
      }
      blur(skin,scratch,W,H,Math.max(2,Math.round(u*.013)));
      if(glasses){
        const frame=new Uint8Array(S);
        for(let y=0;y<H;y++){
          const dy=(2*y-midY)/u;
          if(dy<-.39||dy>.72)continue;
          for(let x=0;x<W;x++){
            const p=2*(y*w+x);
            frame[y*W+x]=255*ease((Math.abs(lum[p]-soft[p])-12)/21);
          }
        }
        // Feather frame edges before reducing the skin opacity. Per-pixel
        // decisions on the half-resolution map would leave dotted contours.
        blur(frame,scratch,W,H,Math.max(1,Math.round(u*.006)));
        for(let i=0;i<S;i++)skin[i]*=1-.88*frame[i]/255;
      }
      for(let i=0;i<S;i++){
        const amount=(255-Math.max(eyes[i],brows[i],lips[i]))/255;
        skin[i]*=amount;under[i]*=skin[i]/255;cheeks[i]*=skin[i]/255;
      }
      // Frequency separation. Normalise the broader average by the local
      // skin coverage so brows and beard edges do not bleed into skin.
      const den=new Float32Array(S),tmp=new Float32Array(S),plane=new Float32Array(S);
      const radius=Math.max(3,Math.round(u*.041));
      function wide(data){
        blur(data,tmp,W,H,radius);blur(data,tmp,W,H,radius);
      }
      den.set(skin);wide(den);
      function chroma(channel){
        for(let y=0,i=0;y<H;y++)for(let x=0;x<W;x++,i++){
          const p=2*(y*w+x);
          plane[i]=skin[i]*(raw[4*p+channel]-lum[p]);
        }
        wide(plane);
        const out=new Int8Array(S);
        for(let i=0;i<S;i++)if(den[i]>20)
          out[i]=Math.round(clamp(plane[i]/den[i],-128,127));
        return out;
      }
      const redBase=chroma(0),blueBase=chroma(2);
      for(let y=0,i=0;y<H;y++)for(let x=0;x<W;x++,i++)
        plane[i]=skin[i]*soft[2*(y*w+x)];
      wide(plane);
      const even=new Int8Array(S),sculpt=new Int8Array(S);
      const texture=new Uint8Array(S);
      const bell=(x,y)=>{const t=Math.max(0,1-x*x-y*y);return t*t};
      for(let y=0,i=0;y<H;y++)for(let x=0;x<W;x++,i++){
        if(!skin[i]||den[i]<20)continue;
        const mid=soft[2*(y*w+x)],delta=plane[i]/den[i]-mid;
        // Preserve broad changes of plane across the jaw, nose and eye socket.
        even[i]=Math.round(delta*1.8/(1+delta*delta*.0019));
        const dy=(2*y-midY)/u,dx=(2*x-midX)/u;
        const noseX=(2*x-(midX+(n.x-midX)*clamp(dy*u/Math.max(1,n.y-midY))))/u;
        const cheek=Math.abs(dx);
        const lift=bell((cheek-.49)/.49,(dy-.34)/.34)+.5*bell(dx/.61,(dy+.53)/.36);
        const bridge=bell(noseX/.16,(dy-.31)/.55)-.8*bell((Math.abs(noseX)-.198)/.15,(dy-.3)/.49);
        const side=ease((cheek-.54)/.56)*bell((dy-.59)/1.17,0);
        const wing=bell(noseX/.408,(2*y-n.y-u*.065)/(.354*u));
        const socket=bell((cheek-.51)/.42,(dy+.03)/.19);
        const line=bell((Math.abs(noseX)-.21)/.124,(2*y-n.y-u*.04)/(.16*u));
        const chin=ease(((2*y-m.y)/u+.24)/.36);
        const stubble=chin*ease((mean*.93-mid)/Math.max(35,mean*.39));
        // Preserve the nose and beard transition when the cheek mask is
        // lit. This keeps the chin connected to the neck in dark lighting.
        skin[i]*=1-.37*stubble;
        texture[i]=Math.round(255*clamp(1.3*wing+.74*socket+.35*side+.85*stubble));
        sculpt[i]=Math.round(9*lift+19*bridge-32*side-15*line);
      }
      output=new ImageData(w,h);buffers=[canvas(w,h),canvas(w,h)];
      table=new Float32Array(256);maps={W,lum,soft,skin,eyes,brows,lips,under,cheeks,even,sculpt,redBase,blueBase,texture};
    }
    function render(values={}){
      if(dead)throw Error('照片已清除');
      const v=names.map(k=>Number.isFinite(values[k])?clamp(values[k],0,100)*.01-clamp(-values[k],0,100)*.01:0);
      const key=v.join(',');
      if(last===key)return result;
      if(!v.some(Boolean)){last=key;return result=source}
      if(!maps)initialize();
      const [smooth,glow,warmth,rosy,underEye,brightEye,lipTint,blush,browInk,exposure,contrast,saturation,shadows,highlights,clarity]=v;
      const {W,lum,soft,skin,eyes,brows,lips,under,cheeks,even,sculpt,redBase,blueBase,texture}=maps,bytes=output.data;
      // A single luminance transfer for all three channels avoids colour
      // shifts when the user adjusts only contrast or tonal balance.
      for(let i=0;i<256;i++){
        const t=i/255,s=t*(1-t);
        table[i]=exposure*(12+192*s)+contrast*(i-128)*(.13+s*1.8)+
          (shadows*(1-t)*(1-t)+highlights*t*t)*(360*s+12);
      }
      const warm=warmth*27,colour=saturation*.9;
      for(let y=0,p=0;y<h;y++){
        const row=(y>>1)*W;
        for(let x=0;x<w;x++,p++){
          const k=row+(x>>1),L=lum[p],j=p*4,R=raw[j],G=raw[j+1],B=raw[j+2];
          const detail=L-soft[p],m=skin[k]/255;
          let light=table[L]+clarity*detail*.88*(1-.89*m);
          let dr=warm,dg=warm*.15,db=-warm;
          if(m){
            const attenuation=1/(1+detail*detail*.00078);
            const local=texture[k]/255;
            const strength=m*smooth*attenuation*(1-.76*local);
            light+=m*(glow*(261-L)*.30*(1-.56*local)+contrast*sculpt[k]*attenuation)
                  +strength*(even[k]*.345-detail*.69);
            const rfix=strength*(redBase[k]-(R-L))*.78;
            const bfix=strength*(blueBase[k]-(B-L))*.78;
            dr+=rfix;db+=bfix;dg-=.295*rfix+.104*bfix;
            light+=underEye*under[k]/255*clamp((mean+30-L)*.55,0,56)*attenuation;
            const pink=rosy*m+blush*cheeks[k]/150;
            dr+=18*pink;dg-=13*pink;db-=4*pink;
          }
          if(eyes[k]){
            const clear=brightEye*eyes[k]/255;
            // Enhance reflections already present, preserving the dark iris
            // and limiting clipped whites in flash-lit portraits.
            const whites=ease((L-49)/96)*clamp((249-L)/92);
            light+=clear*(whites*(21+clamp(detail,-10,24)*.55));
            dr-=clear*whites*(R-L)*.28;db-=clear*whites*(B-L)*.28;
          }
          if(brows[k]){
            // Keep dark hairs and pale gaps separate. Existing dense brows
            // get a weaker boost; negative adjustments can still lighten.
            const density=browInk>0?clamp(L/105,.24,1):1;
            light-=browInk*brows[k]/255*(.16*L+10)*density;
          }
          if(lips[k]){
            // Retain lip creases, specular highlights and the mouth opening.
            const tint=lipTint*lips[k]/255*clamp((235-L)/72)*clamp((L-18)/59);
            dr+=31*tint;dg-=25*tint;db-=17*tint;
          }
          bytes[j]=R+light+dr+(R-L)*colour;
          bytes[j+1]=G+light+dg+(G-L)*colour;
          bytes[j+2]=B+light+db+(B-L)*colour;
          bytes[j+3]=raw[j+3];
        }
      }
      const target=buffers[active^=1];
      target.getContext('2d').putImageData(output,0,0);
      last=key;return result=target;
    }
    function dispose(){
      if(buffers)for(const c of buffers)c.width=c.height=1;
      dead=true;
      result=buffers=maps=output=table=image=raw=source=points=null;
    }
    return {suggest,polish,sharp,glasses,render,dispose};
  }
  return {create};
})();
