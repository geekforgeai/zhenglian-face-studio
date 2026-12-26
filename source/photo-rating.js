// An entertainment score for this portrait. Measure the displayed geometry
// and the tonal image; the preset, slider intensity and history aren't inputs.
const PhotoRating=(()=>{
  const clamp=x=>Math.min(1,Math.max(0,x));
  const average=a=>a.reduce((v,n)=>v+n,0)/a.length;
  // The radius is the half-credit distance for a single measurement.
  const near=(value,center,radius)=>1/(1+((value-center)/radius)**2);
  const rounded=x=>Math.round(x*10)/10;
  const labels=['五官比例','面部轮廓','左右协调','画面光影'];
  const caps=[35,20,25,20];
  function shape(d,mesh){
    const point=i=>mesh?mesh.landmark(d[i]):d[i];
    const middle=(...ids)=>{
      const ps=ids.map(point);
      return {x:average(ps.map(p=>p.x)),y:average(ps.map(p=>p.y))};
    };
    const l=middle(33,133,159,145),r=middle(263,362,386,374);
    const m=middle(13,14),n=point(1),c=point(152);
    const u=Math.max(1,r.x-l.x),x=(l.x+r.x)/2,y=(l.y+r.y)/2;
    const dx=(a,b)=>(point(b).x-point(a).x)/u;
    const dy=(a,b)=>(point(b).y-point(a).y)/u;
    const leftW=dx(33,133),rightW=dx(362,263);
    const leftH=dy(159,145),rightH=dy(386,374);
    const opening=(leftH+rightH)/2,eyes=(leftW+rightW)/2;
    const jaw=dx(172,397),width=dx(234,454);
    const eyebrowL=dy(105,159),eyebrowR=dy(334,386);
    const cornerLift=(m.y-middle(61,291).y)/u;
    // Broad, fixed bands around the game's two portrait styles. Distances
    // are relative to eye spacing. Outside each band the score declines.
    const features=[
      [near(opening,.164,.034),'眼睛高度'],[near(eyes,.444,.053),'眼睛长度'],
      [near(dx(133,362),.545,.068),'眼距'],[near((eyebrowL+eyebrowR)/2,.276,.072),'眉毛高度'],
      [near(dx(98,327),.451,.068),'鼻翼宽度'],[near((n.y-y)/u,.707,.089),'鼻尖位置'],
      [near((m.y-n.y)/u,.413,.073),'鼻唇间距'],[near(dx(61,291),.77,.105),'嘴唇宽度'],
      [near(cornerLift,.055,.048),'嘴角上扬'],[near(dy(0,17),.28,.074),'唇厚']
    ];
    const outline=[
      [near(width,2.029,.173),'脸宽'],[near(jaw,1.532,.183),'下颌宽度'],
      [near((c.y-y)/u,1.748,.148),'下巴长度'],[near((c.y-m.y)/u,.648,.079),'下巴长度'],
      [near((y-point(10).y)/u,.84,.112),'额头高度']
    ];
    const balance=[
      [near(leftW-rightW,0,.041),'左右眼大小'],[near(leftH-rightH,0,.020),'左右眼大小'],
      [near(eyebrowL-eyebrowR,0,.041),'左右眉高度'],[near((r.y-l.y)/u,0,.04),'左右眼位置'],
      [near(dy(61,291),0,.038),'左右嘴角'],[near((m.x-x)/u,0,.044),'嘴唇偏移'],
      [near((c.x-x)/u,0,.060),'下巴偏移'],[near((n.x-x)/u,0,.049),'鼻尖偏移']
    ];
    return [features,outline,balance];
  }
  function create(points,source){
    if(!points?.detail||points.detail.length<468)return null;
    // Measure small regions in the unwarped texture, so the lighting
    // component is independent of the separate shape/symmetry components.
    const c=document.createElement('canvas');
    c.width=180;c.height=196;
    const ctx=c.getContext('2d',{willReadFrequently:true});
    // Avoid a second resample after GPU canvas readback changes its backing store.
    let last=null,light,sourceLight;
    function lighting(pixels){
      if(pixels===source&&sourceLight)return sourceLight;
      if(last===pixels)return light;
      ctx.drawImage(pixels,0,0,c.width,c.height);
      const {leftEye:l,rightEye:r}=points;
      const data=ctx.getImageData(0,0,c.width,c.height).data;
      const u=(r.x-l.x)/5;
      const lum=j=>(54*data[j]+183*data[j+1]+19*data[j+2])/256;
      function patch(p,yBias,halfW,halfH){
        const x0=Math.round(p.x/5),y0=Math.round(p.y/5+yBias*u);
        const rx=Math.max(1,Math.round(halfW*u)),ry=Math.max(1,Math.round(halfH*u));
        let sum=0,total=0,clipped=0,edge=0;
        for(let y=Math.max(1,y0-ry);y<=Math.min(c.height-2,y0+ry);y++){
          for(let x=Math.max(1,x0-rx);x<=Math.min(c.width-2,x0+rx);x++){
            const j=4*(y*c.width+x),L=lum(j);
            sum+=L;total++;if(L<9||L>246)clipped++;
            edge+=Math.abs(L-lum(j+4))+Math.abs(L-lum(j+4*c.width));
          }
        }
        const count=Math.max(total,1);
        return {mean:sum/count,clip:clipped/count,edge:edge/(2*count)};
      }
      const left=patch(l,.36,.17,.122),right=patch(r,.36,.17,.122);
      const eyeL=patch(l,0,.23,.094),eyeR=patch(r,0,.23,.094);
      const cheeks=(left.mean+right.mean)/2;
      const edge=(eyeL.edge+eyeR.edge)/2;
      const contrast=(cheeks-(eyeL.mean+eyeR.mean)/2)/Math.max(50,cheeks);
      const gain=edge/(2+(left.edge+right.edge)/2);
      const texture=(left.edge+right.edge)/Math.max(48,left.mean+right.mean);
      last=pixels;
      light=[
        [near((left.mean-right.mean)/Math.max(50,cheeks),0,.213),'两侧补光'],
        [1-clamp((left.clip+right.clip)*2),'高光和阴影'],
        [near(contrast,.371,.165),'眉眼明暗'],
        [clamp(edge/15),'清晰度'],[near(gain,4.4,2.4),'皮肤与眉眼细节'],
        [near(texture,.012,.016),'皮肤纹理']
      ];
      if(pixels===source)sourceLight=light;
      return light;
    }
    function measure(pixels,mesh){
      const groups=[...shape(points.detail,mesh),lighting(pixels)];
      const parts=groups.map((items,i)=>{
        const worst=items.reduce((a,b)=>a[0]<b[0]?a:b);
        return {label:labels[i],max:caps[i],value:rounded(average(items.map(v=>v[0]))*caps[i]),hint:worst[1]};
      });
      const score=rounded(parts.reduce((sum,p)=>sum+p.value,0));
      if(!Number.isFinite(score))return null;
      return {score,parts};
    }
    const original=measure(source,null);
    if(!original){c.width=c.height=1;return null;}
    return {original,measure,dispose(){last=null;sourceLight=light=null;c.width=c.height=1;}};
  }
  return {create};
})();
