// Extracted from the V2.8 project renderer. Keep the boundary markers for engine.make.

const clip=(x,a=-1,b=1)=>Math.min(b,Math.max(a,x));
const sq=x=>x*x, gauss=x=>Math.exp(-x*x), smooth=x=>(x=clip(x,0,1),x*x*(3-2*x));
function interpolate(xs,x){
  let i=0;
  while(i<xs.length-2&&x>xs[i+1][0])i++;
  const [a,b]=xs[i],[c,d]=xs[i+1];
  return b+(d-b)*clip((x-a)/(c-a),0,1);
}
const subjects={
  woman:{
    front:[467,395,.997,85,111,188], profile:[1292,391,.98],
    frames:[[83,0,768,838],[925,1,798,871]],size:[1774,887],
    width:[[-382,50],[-295,191],[-160,218],[-65,188],[47,188],[113,174],[170,152],[208,131],[250,94],[280,58],[299,14],[318,2]],
    depth:[[-380,80],[-265,266],[-193,285],[-133,315],[-62,327],[-42,326],[-17,320],[0,320],[21,328],[56,349],[86,368],[104,370],[116,364],[126,350],[132,331],[143,330],[165,334],[177,328],[187,317],[193,320],[207,321],[217,312],[226,300],[242,299],[259,300],[276,295],[288,286],[297,271],[300,249],[320,168]],
    eyeZ:285,lipZ:317,earX:214,earZ:5
  },
  man:{
    front:[405,392,1.0733,79,105,190],profile:[1100,386,1.02],
    frames:[[39,0,732,799],[780,1,750,819]],size:[1536,1024],
    width:[[-370,48],[-280,199],[-141,223],[-47,181],[36,177],[107,163],[170,151],[213,136],[250,108],[281,69],[300,22],[315,2]],
    depth:[[-366,76],[-290,231],[-186,248],[-122,281],[-70,302],[-46,304],[-20,297],[0,296],[19,302],[44,319],[80,344],[98,349],[108,345],[118,332],[125,311],[135,309],[154,311],[164,315],[177,307],[187,294],[194,299],[207,300],[215,291],[227,283],[243,286],[258,287],[274,284],[287,276],[297,261],[300,241],[325,150]],
    eyeZ:261,lipZ:295,earX:204,earZ:3
  }
};
const groups=[
  ['脸型','face','width 脸宽','length 脸长','temple 太阳穴','forehead 额头高度','foreDepth 额头饱满','cheek 颧骨宽度','cheekY 颧骨高度','hollow 脸颊饱满','mid 中庭长度','axis 面中立体度'],
  ['眼睛','eyes','eyeW 眼睛宽度','eyeH 眼睛大小','gap 眼距','eyeY 眼位高低','tilt 眼尾上扬','inner 内眼角','orbital 眼窝深度'],
  ['眉毛','brows','browY 眉毛高度','arc 眉峰弧度','thick 眉毛粗细','browW 眉毛长度','tail 眉尾上扬','browGap 眉间距','ridge 眉骨高度'],
  ['鼻子','nose','noseW 鼻翼宽度','noseY 鼻子长度','bridge 鼻梁高度','root 山根宽度','tip 鼻尖前突','up 鼻尖上翘','ball 鼻头大小','noseX 鼻子左右'],
  ['嘴唇','lips','lipW 嘴巴宽度','lipY 嘴巴高度','smile 嘴角上扬','upper 上唇厚度','lower 下唇厚度','bow 唇峰弧度','pout 嘴唇前突','lipX 嘴巴左右'],
  ['下颌','jaw','jaw 下颌宽度','angle 下颌角高低','chinW 下巴宽度','chinY 下巴长度','chinZ 下巴前突','chinX 下巴左右','ear 耳朵大小','earY 耳朵高度'],
  ['头发','hair','tuft 发束翘起','hairLength 发尾长短','hairVolume 两侧蓬松','hairTop 发顶高度','hairPart 偏分方向','hairLine 发际线','hairBack 后脑饱满'],
  ['骨相','bone','cheekZ 颧骨前突','lowerJaw 下颌前移','base 鼻基底','chinRound 下巴圆润'],
  ['细节','tissue','apple 苹果肌','lid 眼睑开合','philtrum 人中长度'],
  ['自由','brush']
];
const params={};
for(const [name,group,...items] of groups)for(const item of items){
  const [id,title]=item.split(' ');
  params[id]={title,group};
}
const paired=new Set('temple cheek cheekY hollow eyeW eyeH gap eyeY tilt inner orbital browY arc thick browW tail browGap ridge noseW smile jaw angle ear earY tuft'.split(' '));
const keys=Object.keys(params);
// Influence vectors for a single rest vertex. Each parameter contributes an
// actual spatial displacement, so nasal length and projection are independent.
function weights(p,x,y,z,emit,profile){
  const side=x<0?-1:1,X=Math.abs(x),e=p.front[3],n=p.front[4],m=p.front[5];
  const eyeX=X-e,lat=smooth(X/45);
  const g=(a,b,c,d)=>gauss(a/c)*gauss(b/d);
  const face=smooth((z+45)/235),mid=smooth((z-165)/82);
  const eye=gauss(sq(eyeX/73))*gauss(y/44)*mid;
  const brow=g(eyeX,y+46,83,30)*mid;
  const nose=g(x,y-n,54,48)*mid;
  const lip=g(x,y-m,86,47)*mid;
  const jaw=smooth(X/128)*gauss((y-184)/109)*smooth((z+95)/178);
  const chin=g(x,y-269,profile?143:127,profile?85:78)*smooth((z-30)/150);
  const ear=g(X-p.earX,y-49,57,90)*gauss((z-p.earZ)/74);
  const region=gauss((y-55)/256);
  const center=gauss(X/185)*face;
  function add(id,a,b,c){
    if(Math.abs(a)+Math.abs(b)+Math.abs(c)>.001)emit(id,paired.has(id)?side:0,a,b,c);
  }
  // Looking along X hides transverse edits. Couple width to cheek fullness,
  // the jawline, eye socket and lip corner in the profile photograph. These
  // are the same controls in both views; no additional answers or scores.
  const cheekDepth=profile?g(z-219,y-58,202,145):0;
  add('width',x*.187*region,0,profile?29*cheekDepth:-6*region*center);
  add('length',0,(y+32)*.145*gauss((y-62)/365),0);
  add('temple',side*29*g(X-171,y+63,68,102),0,0);
  if(!profile){
    const tuft=g(X-169,y+201,64,98);
    add('tuft',side*47*tuft,-42*tuft,0);
  }
  add('forehead',0,-42*gauss((y+192)/89)*face,0);
  add('foreDepth',0,0,33*gauss((y+121)/85)*center);
  add('cheek',side*36*g(X-168,y-67,75,86)*face,0,7*g(X-127,y-60,56,73)*face);
  add('cheekY',0,-37*g(X-146,y-83,62,88)*face,0);
  const full=g(X-149,y-145,63,67)*face;
  add('hollow',side*27*full,-6*full,18*full);
  add('mid',0,25*gauss((y-145)/94)*face,0);
  add('axis',0,0,29*center*gauss((y-83)/142));
  // The eye socket, lid, inner canthus and outer canthus have distinct supports.
  // Move lid corners more than the iris. Around the pupil the two axes
  // expand together, keeping the iris round even on a wider eye.
  const lid=smooth((Math.abs(eyeX)-8)/32);
  add('eyeW',side*eyeX*(.055+.355*lid)*eye*lat,y*.055*eye,0);
  const aperture=y*(.32+.21*smooth((Math.abs(y)-6)/19))*eye;
  const profileEye=profile ? .25*(z-p.eyeZ)*g(z-p.eyeZ,y,54,41) : 3*eye;
  add('eyeH',side*eyeX*(.32-.04*lid)*eye*lat,(profile?1.12:1)*aperture,profileEye);
  add('gap',side*25*(eye+.33*brow)*lat,0,profile?-26*g(z-p.eyeZ,y+7,53,44):-4*eye);
  add('eyeY',0,-24*(eye+.31*brow),0);
  add('tilt',0,-.435*(eyeX+6)*eye*(.35+.65*lid),0);
  add('inner',-side*12*g(eyeX+39,y-4,25,19)*mid,3*eye,0);
  add('orbital',0,0,-23*g(eyeX,y,64,42)*mid);
  add('browY',0,-31*(brow+.16*eye),0);
  add('arc',0,-17*brow*(1.1*gauss((eyeX-13)/38)-.34),0);
  add('thick',0,.64*(y+46)*brow,0);
  add('browW',side*eyeX*.37*brow*lat,0,0);
  add('tail',0,-.34*(eyeX+12)*brow,0);
  add('browGap',side*21*brow*lat,0,0);
  add('ridge',0,0,23*brow);
  add('noseW',x*.66*g(x,y-n,62,50)*mid,0,profile?25*g(z-p.lipZ-23,y-n,60,47):-4*nose);
  add('noseY',0,30*(nose+.21*lip),2*nose);
  // Ease the full profile ridge inward together so lowering the bridge
  // doesn't trigger the mesh fold guard before the end of the slider.
  add('bridge',x*.07*mid*gauss(x/22)*gauss((y-46)/68),0,(profile?39:34)*g(x,y-43,profile?74:32,64)*mid);
  add('root',x*.51*g(x,y-28,40,69)*mid,0,0);
  add('tip',0,-3*nose,(profile?49:45)*nose);
  add('up',0,-20*g(x,y-n-3,32,30)*mid,8*nose);
  const bulb=g(x,y-n,31,25)*mid;
  add('ball',x*.51*bulb,(y-n)*.4*bulb,10*bulb);
  add('noseX',31*g(x,y-n+14,65,68)*mid,0,0);
  add('lipW',x*.60*g(x,y-m,92,47)*mid,0,profile?-27*g(z-p.lipZ+39,y-m,52,40):-3*lip);
  add('lipY',0,-27*lip,0);
  add('smile',side*8*lip*lat,-(profile?24:22)*g(X-60,y-m,48,46)*mid-3*lip,0);
  add('upper',0,-13*g(x,y-m+18,55,16)*mid,4*lip);
  add('lower',0,15*g(x,y-m-19,60,18)*mid,5*lip);
  add('bow',0,-8*g(X-16,y-m+16,12,14)*mid,0);
  add('pout',0,0,35*lip);
  add('lipX',36*lip,0,0);
  add('jaw',side*39*jaw,0,profile?24*g(z-147,y-180,152,91)+8*cheekDepth:4*jaw);
  add('angle',side*6*jaw,34*jaw,0);
  add('chinW',x*.37*chin,0,0);
  add('chinY',0,41*chin,0);
  add('chinZ',0,0,46*chin);
  add('chinX',43*chin,0,0);
  add('ear',side*(X-p.earX)*.43*ear,(y-49)*.44*ear,3*ear);
  add('earY',0,-36*ear,0);
  // These soft supports wrap from the malar plane into the outer cheek.
  // For the profile use screen-space landmarks on the exposed side to
  // avoid pinching the rapidly curving silhouette at the tip of the nose.
  const malar=profile?g(z-p.eyeZ+40,y-69,84,78):g(X-121,y-67,72,70)*face;
  const pad=profile?g(z-p.eyeZ+12,y-88,67,56):g(X-97,y-82,55,54)*mid;
  add('cheekZ',side*10*malar,-6*malar,32*malar);
  add('apple',side*10*pad,-13*pad,21*pad);
  const mandible=gauss((y-230)/119)*smooth((y-95)/122)*smooth((z+18)/155);
  add('lowerJaw',side*10*mandible*smooth(X/85),6*mandible,34*mandible);
  const maxilla=profile?g(z-p.lipZ+7,y-n-28,79,60):g(x,y-n-31,87,60)*mid;
  add('base',x*.085*maxilla,8*maxilla,29*maxilla);
  const padChin=profile?g(z-p.lipZ+54,y-261,90,58):g(x,y-260,109,56)*face;
  add('chinRound',x*.43*padChin,(263-y)*.46*padChin,7*padChin);
  const lids=profile?g(z-p.eyeZ,y,51,29):g(eyeX,y,42,26)*mid;
  add('lid',0,(y-4)*.88*lids,3*lids);
  const upperLip=profile?g(z-p.lipZ,y-m+6,64,42):g(x,y-m+6,72,43)*mid;
  add('philtrum',0,17*upperLip-6*nose,-3*upperLip);
}

// Original atlas pixels:

const fullTravel=Math.tanh(1.42);
const limits={
  width:.39,length:.40,mid:.33,temple:.36,cheek:.38,cheekY:.34,
  eyeW:.34,eyeH:.44,eyeY:.33,tilt:.28,gap:.32,browY:.32,thick:.28,tail:.30,
  noseW:.40,noseY:.34,noseX:.18,ball:.31,up:.32,tip:.36,
  lipW:.36,lipX:.16,lipY:.30,smile:.30,upper:.30,lower:.30,bow:.27,
  jaw:.36,chinW:.42,chinX:.17,chinY:.35,chinZ:.36,angle:.37,
  tuft:.96,hairPart:.76,hairTop:.69,hairLength:.80,hairVolume:.70,hairBack:.75,hairLine:.54
};
const channels=keys.flatMap(id=>(paired.has(id)?[id+'L',id+'R']:[id])
  .map(key=>({key,id,group:params[id].group,weight:paired.has(id)?.5:1})));
function naturalForm(form){
  const v={},load={};
  for(const {key,group,weight} of channels){
    const amount=form.v[key];
    if(!amount)continue;
    v[key]=amount*fullTravel;
    load[group]=(load[group]||0)+sq(v[key])*weight;
  }
  for(const {key,id,group} of channels){
    if(!v[key])continue;
    const scale=group==='hair'?1:Math.sqrt(Math.max(1,load[group]/1.7));
    v[key]*=(limits[id]||.40)/scale;
  }
  return {...form,v};
}
// const profiles={};

function hairField(p,side,x,y,z,add){
  const X=Math.abs(x),s=x<0?-1:1,type=p.style;
  const isLong=type==='-long',bob=type==='-bob',flow=type==='-flow';
  const fall=isLong?408:bob?240:flow?183:type==='woman'?151:105;
  const height=bob?-86:flow?-122:-176;
  const frontLine=height+128*smooth((X-87)/107);
  const ear=p.exposed?gauss((side?z-p.earZ:X-p.earX)/57)*gauss((y-49)/95):0;
  const core=(side?smooth((150-z)/140):smooth((X-144)/62))*(1-.94*ear);
  const crown=side?smooth((height+61-y)/85):smooth((frontLine+41-y)/70);
  const extent=side?smooth((z+420)/116)*smooth((interpolate(p.depth,y)+60-z)/64):smooth((368-X)/92);
  const ends=core*smooth((fall+94-y)/136);
  const hair=Math.max(crown,ends)*extent;
  const mid=side?z-22:x;
  const volume=gauss((y+42)/245);
  const tail=gauss((y-fall+46)/(isLong?144:109));
  const line=gauss((y-height)/82)*(1-core);
  const back=smooth((36-z)/133);
  const multiplier=side?1:.9;
  add('hairTop',0,-39*gauss((y+235)/98)*Math.max(hair,.7*crown),0);
  add('hairLine',0,-34*line,0);
  add('hairPart',side?0:51*hair*gauss((y+195)/127),-16*clip(mid/150)*crown,side?21*crown:0);
  add('hairLength',s*7*tail*ends,tail*core*(isLong?69:bob?86:flow?72:42)*extent,0);
  add('hairVolume',s*44*core*volume*hair,0,side?-21*core*volume*hair:0);
  add('hairBack',0,0,-48*volume*back*hair*multiplier);
  return hair;
}

// Reconstruct a horizontal section from the frontal contour and the
// silhouette of the nose, lips and chin. World +z points towards the front
// camera, +x towards the right edge of its image. A second camera looks along +x.
function section(p,y){
  const width=interpolate(p.width,y),front=interpolate(p.depth,y);
  const edge=front*(.32+.32*smooth((y-120)/161));
  const ridge=11*gauss((y-9)/56)+45*gauss((y-p.front[4])/46)+13*gauss((y-p.front[5])/32);
  const support=Math.max(width,102*smooth((y-176)/104));
  function depth(x){
    const u=Math.abs(x)/support;
    if(u>=1)return Math.max(-42,edge-(u-1)*support*3.7);
    const round=1-Math.sqrt(1-u*u);
    return front-(front-edge-ridge)*round**1.28-ridge*(1-gauss(x/34))
      -10*gauss((Math.abs(x)-p.front[3])/50)*gauss(y/32);
  }
  function transverse(z){
    if(z>=front)return 0;
    if(z<edge)return -Math.max(0,support+(edge-z)/3.7-79*sq(Math.min(1,z/244)));
    let l=0,h=support;
    for(let j=0;j<11;j++){
      const u=(l+h)*.5;
      if(depth(u)>z)l=u;else h=u;
    }
    return -(l+h)*.5;
  }
  return {depth,transverse,front,width};
}
// A two-light portrait set.

function buildSurface(p,side,material){
  const [left,top,w,h]=p.frames[+side],[cx,cy,k]=side?p.profile:p.front;
  const cols=103,rows=113,count=cols*rows,points=new Float32Array(count*3);
  const verts=new Float32Array(count*6),indices=new Uint16Array((cols-1)*(rows-1)*6);
  const forces=Object.create(null),weightsAt=new Float32Array(count);
  // Light fields are expressed on the unedited mesh, so the highlights
  // travel with the malar pad, lid and nasal ridge as the form changes.
  const lightField=new Float32Array(count*6),irises=[];
  const eyeRow=clip(Math.round((cy-top)/h*(rows-1)),0,rows-1);
  const eyes=[-1,1].map(sign=>{
    const col=Math.round((cx+sign*p.front[3]*k-left)/w*(cols-1));
    return 3*(eyeRow*cols+col);
  });
  let index=0,i=0;
  for(let row=0;row<rows;row++){
    const fy=row/(rows-1),Y=(top+h*fy-cy)/k;
    const ring=section(p,Y);
    for(let col=0;col<cols;col++,i++){
      const fx=col/(cols-1),u=(left+w*fx-cx)/k;
      const X=side?ring.transverse(u):u,Z=side?u:ring.depth(u);
      const j=i*3,t=i*6;
      points[j]=X;points[j+1]=Y;points[j+2]=Z;
      verts[t+3]=material?fx:(left+w*fx)/p.size[0];
      verts[t+4]=material?fy:(top+h*fy)/p.size[1];
      if(row&&col){
        indices[index++]=i-cols-1;indices[index++]=i-cols;indices[index++]=i;
        indices[index++]=i-cols-1;indices[index++]=i;indices[index++]=i-1;
      }
      // The neutral photographic border extends the silhouette into the
      // background, fading to zero at the frame so large edits leave no holes.
      // The tip may be only 8% from the right edge. A linear taper here
      // avoids a steep pinch when several profile controls move forward.
      const rim=smooth(Math.min(fx,fy,1-fy)*8);
      const fade=Math.min(rim,side?(1-fx)*9.5:smooth((1-fx)*8));
      const spill=side?Math.max(0,Z-ring.front):Math.max(0,Math.abs(X)-ring.width-35);
      weightsAt[i]=fade*gauss(spill/97);
      if(!fade)continue;
      const eye=side?Z-p.eyeZ:Math.abs(X)-p.front[3];
      if(!side){
        const d=Math.hypot(eye,Y);
        if(d<42)irises.push([j,eyes[X<0?0:1],smooth((42-d)/27)]);
      }
      const lateral=side?p.eyeZ-Z+85:Math.abs(X),dz=side?Z-p.lipZ:X;
      const mask=(a,b,c,d)=>gauss(a/c)*gauss(b/d);
      lightField[t]=mask(eye,Y+8,54,32);
      lightField[t+1]=mask(eye,Y+48,64,15);
      lightField[t+2]=mask(lateral-115,Y-67,59,50);
      lightField[t+3]=mask(lateral-141,Y-135,53,58);
      lightField[t+4]=side?mask(dz-25,Y-45,29,55):mask(X,Y-43,15,65)-.46*mask(lateral-29,Y-40,12,59);
      lightField[t+5]=mask(dz,Y-p.front[5],59,22);
      if(p.style){
        const hair=hairField(p,side,X,Y,Z,(key,a,b,c)=>{
          (forces[key]??=[]).push(j,a,b,c);
        });
        weightsAt[i]=Math.max(weightsAt[i],hair*fade);
      }
      weights(p,X,Y,Z,(id,s,dx,dy,dz)=>{
        const key=id+(s<0?'L':s>0?'R':'');
        (forces[key]??=[]).push(j,dx,dy,dz);
      },side);
    }
  }
  for(const key in forces)forces[key]=new Float32Array(forces[key]);
  const delta=new Float32Array(count*3),scratch=new Float32Array(count*3);
  // Store the influence of a finished stroke on this mesh once. A brush
  // stroke is immutable, including when an undo brings it back.
  const brushCache=new WeakMap();
  function brush(stroke){
    let field=brushCache.get(stroke);
    if(!field){
      const list=[],rr=sq(stroke.r);
      for(const sign of stroke.mirror?[1,-1]:[1]){
        for(let j=0;j<points.length;j+=3){
          const d=sq(points[j]-sign*stroke.x)+sq(points[j+1]-stroke.y)+sq(points[j+2]-stroke.z);
          if(d>=rr)continue;
          const a=sq(1-d/rr);
          list.push(j,sign*stroke.dx*a,stroke.dy*a,stroke.dz*a);
        }
      }
      field=new Float32Array(list);brushCache.set(stroke,field);
    }
    for(let t=0;t<field.length;t+=4){
      const j=field[t];
      delta[j]+=field[t+1];delta[j+1]+=field[t+2];delta[j+2]+=field[t+3];
    }
  }
  function pick(u,v){
    let d=Infinity,best=0;
    for(let i=0;i<count;i++){
      const dist=sq(verts[6*i]-u)+sq((verts[6*i+1]-v)*h/w);
      if(dist<d){best=i;d=dist;}
    }
    if(weightsAt[best]<.17)return null;
    const j=best*3;
    return {x:points[j],y:points[j+1],z:points[j+2]};
  }
  function project(form,yaw=0){
    delta.fill(0);
    for(const key in form.v){
      const a=form.v[key],f=forces[key];
      if(!a||!f)continue;
      for(let t=0;t<f.length;t+=4){
        const j=f[t];
        delta[j]+=f[t+1]*a;delta[j+1]+=f[t+2]*a;delta[j+2]+=f[t+3]*a;
      }
    }
    const v=form.v;
    // Preserve the near-circular iris while allowing independent changes
    // to the upper lid, inner corner and outer corner. Free brush strokes
    // remain fully manual and are never clamped to a slider preset.
    if(form.studio&&!side){
      const expansion=.26*(v.eyeHR||0)+.055*(v.eyeWR||0)+.058*(v.lid||0);
      for(const [j,center,weight] of irises){
        for(let a=0;a<2;a++){
          const q=j+a;
          const target=delta[center+a]+(points[q]-points[center+a])*expansion;
          delta[q]+=(target-delta[q])*.75*weight;
        }
      }
    }
    if(form.strokes)for(const s of form.strokes)brush(s);
    for(let i=0;i<count;i++){
      const f=weightsAt[i],j=i*3;
      delta[j]*=f;delta[j+1]*=f;delta[j+2]*=f;
    }
    // The silhouette needs four extra smoothing passes so the nose and chin
    // can move as a unit. Even pass counts leave the result in delta.
    const stride=cols*3;
    for(let n=0;n<(side?6:2);n++){
      const src=n%2?scratch:delta,dst=n%2?delta:scratch;
      for(let j=stride;j<delta.length-stride;j++){
        dst[j]=src[j]*.4+(src[j-3]+src[j+3]+src[j-stride]+src[j+stride])*.15;
      }
    }
    const occlusion=-.116*(v.orbitalR||0)-.048*(v.ridgeR||0);
    const arch=-.21*(v.thickR||0)-.047*(v.ridgeR||0);
    const malar=.075*(v.cheekZ||0)+.076*(v.apple||0);
    const lower=.087*(v.hollowR||0)-.074*(v.cheekZ||0);
    const ridge=.102*(v.bridge||0)+.044*(v.axis||0);
    const lip=-.058*((v.upper||0)+(v.lower||0));
    const s=Math.sin(yaw),c=Math.cos(yaw);
    for(let i=0;i<count;i++){
      const j=i*3,t=i*6;
      const X=points[j]+delta[j],Y=points[j+1]+delta[j+1],Z=points[j+2]+delta[j+2];
      const a=side?Z:X,d=side?-X:Z;
      const u=a+((c-1)*a+s*(d-110))*weightsAt[i];
      verts[t]=(u*k+cx-left)/w;verts[t+1]=(Y*k+cy-top)/h;
      verts[t+2]=(d*c-a*s)/700;
      // Re-light the sculpted surface from upper left. Preserve the original
      // photographic lighting exactly when the displacement is zero.
      const q=j+(side?0:2),sign=side?-1:1;
      const gx=i%cols&&i%cols!==cols-1?(delta[q+3]-delta[q-3])*(cols-1)*k/(2*w):0;
      const gy=i>=cols&&i<count-cols?(delta[q+stride]-delta[q-stride])*(rows-1)*k/(2*h):0;
      const skin=side?smooth(Math.abs(points[j])/102):smooth((points[j+2]-45)/142);
      const ambient=form.studio?weightsAt[i]*(occlusion*lightField[t]+arch*lightField[t+1]+
        malar*lightField[t+2]+lower*lightField[t+3]+ridge*lightField[t+4]+lip*lightField[t+5]):0;
      verts[t+5]=1+clip(skin*sign*clip(.155*gx+.195*gy,-.16,.155)+ambient,-.24,.17);
    }
    // Smoothing can bleed into the outer columns. Pin the photo frame.
    const sx=1/(cols-1),sy=1/(rows-1),area=sx*sy;
    for(let i=0;i<count;i++){
      const x=i%cols;
      if(i<cols||i>=count-cols||x===0||x===cols-1){
        verts[6*i]=x*sx;verts[6*i+1]=(i-x)/cols*sy;
      }
    }
    // Measure both triangles of each cell. Reuse the displacement buffer
    // for the strongest local correction requested by incident triangles.
    const pull=delta,{min,max}=Math;
    for(let pass=0;pass<24;pass++){
      pull.fill(0,0,count);
      let safe=true;
      for(let t=0;t<indices.length;t+=3){
        const a=6*indices[t],b=6*indices[t+1],c=6*indices[t+2];
        const det=(verts[b]-verts[a])*(verts[c+1]-verts[a+1])-(verts[c]-verts[a])*(verts[b+1]-verts[a+1]);
        if(det>=area*.09)continue;
        safe=false;
        const gap=.13-det/area,amount=min(.5,gap/(1.25+gap));
        for(let j=t;j<t+3;j++)pull[indices[j]]=max(pull[indices[j]],amount);
      }
      if(safe)break;
      // Taper the pull in both directions so a fixed triangle doesn't
      // fold its neighbour. Widen the falloff only for persistent folds.
      const decay=pass<4?.84:.95;
      for(let y=1;y<rows-1;y++)for(let i=y*cols+1;i<(y+1)*cols-1;i++){
        pull[i]=max(pull[i],decay*max(pull[i-1],pull[i-cols]));
      }
      for(let y=rows-2;y>0;y--)for(let i=(y+1)*cols-2;i>y*cols;i--){
        const r=pull[i]=max(pull[i],decay*max(pull[i+1],pull[i+cols]));
        if(r<.001)continue;
        verts[6*i]+=(i%cols*sx-verts[6*i])*r;
        verts[6*i+1]+=(y*sy-verts[6*i+1])*r;
      }
    }
    return verts;
  }
  return {project,indices,material,pick};
}

// Both paths take top-left screen and texture coordinates. Larger Z wins.
function createRenderer(canvas,softwareOnly=false) {
  function gpu(gl) {
    const program = gl.createProgram();
    const precision = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT).precision
      ? 'highp' : 'mediump';
    function shader(type, code) {
      const s = gl.createShader(type);
      gl.shaderSource(s, code);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(program, s);
      gl.deleteShader(s);
    }
    shader(gl.VERTEX_SHADER, `
      attribute vec3 position, material;
      varying ${precision} vec3 uvShade;
      void main() {
        gl_Position = vec4(position.x*2.0-1.0, 1.0-position.y*2.0, -position.z, 1.0);
        uvShade = material;
      }`);
    shader(gl.FRAGMENT_SHADER, `
      precision ${precision} float;
      varying ${precision} vec3 uvShade;
      uniform sampler2D photo;
      void main() {
        vec4 color = texture2D(photo, uvShade.xy);
        gl_FragColor = vec4(color.rgb * uvShade.z, color.a);
      }`);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    for (const [name, offset] of [['position', 0], ['material', 12]]) {
      const location = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 24, offset);
    }
    const target = gl.TEXTURE_2D;
    gl.bindTexture(target, gl.createTexture());
    // Source row zero already corresponds to v=0. Only screen Y is inverted.
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(gl.getUniformLocation(program, 'photo'), 0);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.clearColor(0, 0, 0, 0);
    let cached;
    return function draw(image, verts, indices) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (image !== cached) {
        gl.texImage2D(target, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        cached = image;
      }
      gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.DYNAMIC_DRAW);
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
    };
  }

  function software() {
    const ctx = canvas.getContext('2d');
    let cached, tex, tw, th, frame, depth;
    function upload(image) {
      if(image.data){
        tw=image.width;th=image.height;tex=image.data;cached=image;
        return;
      }
      const source = document.createElement('canvas');
      tw = source.width = image.naturalWidth || image.width;
      th = source.height = image.naturalHeight || image.height;
      const scratch = source.getContext('2d', { willReadFrequently: true });
      scratch.drawImage(image, 0, 0);
      tex = scratch.getImageData(0, 0, tw, th).data;
      cached = image;
    }
    return function draw(image, verts, indices) {
      const w = canvas.width, h = canvas.height;
      if (!w || !h) return;
      if (image !== cached) upload(image);
      if (!frame || frame.width !== w || frame.height !== h) {
        // Use the same ImageData constructor as the fusion textures. Some
        // host 2D contexts only support getImageData and putImageData.
        frame = typeof ImageData==='function'
          ? new ImageData(new Uint8ClampedArray(w*h*4),w,h)
          : ctx.getImageData(0,0,w,h);
        depth = new Float32Array(w * h);
      }
      const pixels = frame.data, p = verts;
      pixels.fill(0);
      depth.fill(-Infinity);
      for (let i = 0; i < indices.length; i += 3) {
        let a = indices[i] * 6, b = indices[i + 1] * 6, c = indices[i + 2] * 6, swap;
        if (p[a+1] > p[b+1]) { swap = a; a = b; b = swap; }
        if (p[b+1] > p[c+1]) { swap = b; b = c; c = swap; }
        if (p[a+1] > p[b+1]) { swap = a; a = b; b = swap; }
        // Pixel centres are integers after the half-pixel shift. Visit the
        // upper and left edges only, so neighbouring faces share no pixels.
        const ay = p[a+1]*h-.5, by = p[b+1]*h-.5, cy = p[c+1]*h-.5;
        const top = Math.max(0, Math.ceil(ay)), bottom = Math.min(h, Math.ceil(cy));
        if (top >= bottom) continue;
        const ax = p[a]*w-.5, bx = p[b]*w-.5, cx = p[c]*w-.5;
        if (Math.max(ax, bx, cx) < 0 || Math.min(ax, bx, cx) >= w) continue;
        const dy = by-ay, major = (cx-ax)/(cy-ay), span = bx-ax-dy*major;
        if (Math.abs(span) < 1e-8) continue;
        const upper = dy ? (bx-ax)/dy : 0, lower = cy > by ? (cx-bx)/(cy-by) : 0;

        // Gradients along AC and across a row, with UV in texture pixels.
        const z0 = p[a+2], u0 = p[a+3]*tw-.5, v0 = p[a+4]*th-.5, s0 = p[a+5];
        const zy = (p[c+2]-z0)/(cy-ay), zx = (p[b+2]-z0-dy*zy)/span;
        const uy = (p[c+3]-p[a+3])*tw/(cy-ay), ux = ((p[b+3]-p[a+3])*tw-dy*uy)/span;
        const vy = (p[c+4]-p[a+4])*th/(cy-ay), vx = ((p[b+4]-p[a+4])*th-dy*vy)/span;
        const sy = (p[c+5]-s0)/(cy-ay), sx = (p[b+5]-s0-dy*sy)/span;
        for (let y = top; y < bottom; y++) {
          const yy = y-ay, long = ax+yy*major, short = y < by ? ax+yy*upper : bx+(y-by)*lower;
          const left = Math.max(0, Math.ceil(Math.min(long, short)));
          const right = Math.min(w, Math.ceil(Math.max(long, short)));
          const xx = left-long;
          let z = z0+yy*zy+xx*zx, u = u0+yy*uy+xx*ux;
          let v = v0+yy*vy+xx*vx, shade = s0+yy*sy+xx*sx;
          const end = y*w+right;
          for (let j = y*w+left; j < end; j++, z+=zx, u+=ux, v+=vx, shade+=sx) {
            const d = Math.fround(z);
            if (d < depth[j]) continue;
            depth[j] = d;
            const tx = Math.max(0, Math.min(tw-1, u)), ty = Math.max(0, Math.min(th-1, v));
            const x0 = tx|0, y0 = ty|0, fx = tx-x0, fy = ty-y0;
            const l = (y0*tw+x0)*4, r = x0 < tw-1 ? l+4 : l;
            const next = y0 < th-1 ? tw*4 : 0;
            const tl = (1-fx)*(1-fy), tr = fx*(1-fy), bl = (1-fx)*fy, br = fx*fy;
            for (let k = 0; k < 4; k++) {
              const value = tex[l+k]*tl + tex[r+k]*tr + tex[l+next+k]*bl + tex[r+next+k]*br;
              pixels[j*4+k] = k === 3 ? value : value*shade;
            }
          }
        }
      }
      ctx.putImageData(frame, 0, 0);
    };
  }

  if(softwareOnly)return {draw:software(),cpu:true};
  let gl;
  try {
    gl = canvas.getContext('webgl', {
      antialias: false, depth: true, alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true
    });
  } catch (_) {}
  if (!gl) return { draw: software(), cpu: true };
  let draw = gpu(gl);
  if (canvas.addEventListener) {
    canvas.addEventListener('webglcontextlost', e => { if(e.preventDefault)e.preventDefault(); });
    canvas.addEventListener('webglcontextrestored', () => { draw = gpu(gl); });
  }
  return {draw(image,verts,indices){
    if(gl.isContextLost && gl.isContextLost())throw Error('Lost portrait context');
    draw(image,verts,indices);
  },cpu:false};
}

// One entry per pose.

function pose(values){
  const v={};
  for(const key of Object.keys(values)){
    const raw=values[key];
    if(!Number.isFinite(raw)||!raw)continue;
    if(paired.has(key))v[key+'L']=v[key+'R']=clip(raw);
    else v[key]=clip(raw);
  }
  // Free editing exposes the bone channels even at zero. Keep the
  // calibrated puzzles independent: they must still project to their
  // original answer and hit areas. Derive secondary movement once from
  // the original positions, never from a previously coupled result.
  const studio='cheekZ' in values;
  if(studio){
    const get=k=>values[k]||0;
    const influence=(id,amount)=>{
      for(const key of paired.has(id)?[id+'L',id+'R']:[id]){
        const input=v[key]||0;
        // Secondary motion yields to a manual override at either end.
        // A constant residual would clip the last few steps of travel.
        v[key]=clip(input+amount*(1-Math.abs(input)));
      }
    };
    influence('temple',get('cheek')*.27+get('width')*.12);
    influence('cheekZ',get('cheekY')*.19+get('cheek')*.21);
    influence('apple',get('cheekZ')*.28+get('hollow')*.24+get('smile')*.23);
    influence('hollow',get('jaw')*.22+get('cheek')*.10-get('cheekY')*.16);
    influence('chinW',get('jaw')*.28+get('angle')*.16);
    influence('chinZ',get('jaw')*.08+get('chinY')*.13);
    influence('lipY',-get('chinY')*.16-get('length')*.08-get('lowerJaw')*.12);
    influence('pout',get('base')*.13+get('lowerJaw')*.1);
    influence('noseY',get('mid')*.21+get('length')*.10);
    influence('gap',get('width')*.25+get('temple')*.1);
    influence('eyeY',get('cheekY')*.16+get('mid')*.16);
    influence('browY',get('eyeY')*.34-get('ridge')*.15+get('cheekY')*.09);
    influence('browGap',get('gap')*.43+get('width')*.12);
    influence('tail',get('tilt')*.33);
    influence('bridge',get('axis')*.23+get('ridge')*.18);
    influence('orbital',get('ridge')*.18);
    influence('noseW',get('base')*.12+get('ball')*.16);
    influence('root',get('bridge')*.13+get('noseW')*.10);
    influence('bow',get('upper')*.14);
    influence('tip',get('bridge')*.16);
    influence('foreDepth',get('ridge')*.16);
  }
  const form=naturalForm({v});
  form.studio=studio;
  if(values.strokes?.length)form.strokes=values.strokes;
  for(const key of Object.keys(form.v)){
    const id=key.replace(/[LR]$/,'');
    const gain=['eyeH','tilt','tail','smile'].includes(id)?2.53:
      params[id].group==='hair'?1:2.17;
    const fine=studio?(id==='bow'?1.75:id==='thick'?1.19:1):1;
    form.v[key]*=gain*fine;
  }
  return form;
}
// Inverse of draw's
