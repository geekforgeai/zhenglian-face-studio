// The photo is upright. All distances below are in units of the pupil
// separation. This keeps drag strength consistent across different crops.
const PhotoWarp=(()=>{
  const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
  function ramp(x,a,b){
    const t=clamp((x-a)/(b-a),0,1);
    return t*t*(3-2*t);
  }
  // A soft plateau lets the inside of an eye or lip move as one piece.
  const fade=(x,a,b)=>1-ramp(Math.abs(x),a,b);
  const finite=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y);

  function build(width,height,points){
    const anchors=['leftEye','rightEye','nose','mouth','chin',
      'leftCheek','rightCheek','leftLip','rightLip'];
    if(![width,height].every(n=>Number.isFinite(n)&&n>0)||
       !anchors.every(k=>finite(points?.[k]))||points.rightEye.x<=points.leftEye.x)
      throw new RangeError('请校准双眼和五官位置');
    const unit=points.rightEye.x-points.leftEye.x;
    const cx=(points.leftEye.x+points.rightEye.x)/2;
    const cy=(points.leftEye.y+points.rightEye.y)/2;
    const local=p=>({x:(p.x-cx)/unit,y:(p.y-cy)/unit});
    const [left,right,nose,mouth,chin,lc,rc,ll,rl]=anchors.map(k=>local(points[k]));
    // Optional dense landmarks refine the extent of each feature. The
    // nine adjustable anchors are always authoritative for its position.
    function span(a,b,lo,hi,fallback){
      const p=points.detail?.[a],q=points.detail?.[b];
      const size=finite(p)&&finite(q)?(q.x-p.x)/(2*unit):0;
      return size>=lo&&size<=hi?size:fallback;
    }
    function side(sign,eye,cheek,lip,eyeRadius,browIndex,jawIndex){
      const brow=points.detail?.[browIndex],jaw=points.detail?.[jawIndex];
      const arch=finite(brow)?eye.y-local(brow).y:0;
      const angle=finite(jaw)?local(jaw):null;
      const lower=angle&&angle.x*sign>.48&&angle.x*sign<1.3&&
        angle.y>.48*chin.y&&angle.y<.92*chin.y ? angle :
        {x:cheek.x*.76+chin.x*.24,y:chin.y*.69};
      const ridge=points.detail?.[sign<0?70:300],start=points.detail?.[sign<0?107:336];
      const slope=finite(ridge)&&finite(start)?clamp((ridge.y-start.y)/unit,-.095,.095):0;
      const peak=finite(brow)?clamp((local(brow).x-eye.x)*sign,.025,.17):.075;
      const temple=points.detail?.[sign<0?127:356];
      const top=finite(temple)?local(temple):null;
      const templeX=top&&Math.abs(top.x-cheek.x)<.22?top.x:cheek.x*.966;
      return {sign,eye,cheek,lip,angle:lower,eyeRadius,slope,peak,templeX,
        label:sign<0?'L':'R',browHeight:arch>.16&&arch<.48?arch:.28};
    }
    const halves=[
      side(-1,left,lc,ll,span(33,133,.16,.33,.232),105,172),
      side(1,right,rc,rl,span(362,263,.16,.33,.232),334,397)
    ];
    const wing=span(98,327,.15,.34,.23);
    const lipRadius=clamp((rl.x-ll.x)*.5,.24,.55);
    const faceHeight=clamp(chin.y,1.25,2.4);
    const apex=points.detail?.[10];
    const foreheadY=finite(apex)?clamp(local(apex).y,-1.10,-.55):-.86;
    // Measure the lip edges relative to the manually movable centre line.
    function lipDepth(index,dir){
      const p=points.detail?.[index];
      return finite(p)?clamp(dir*(local(p).y-mouth.y),.064,.155):.104;
    }
    const upper=lipDepth(0,-1),lower=lipDepth(17,1);
    const bridgeY=clamp(nose.y*.43,.10,.47);
    const nx=clamp(Math.ceil(34*width/unit),80,168);
    const ny=clamp(Math.ceil(34*height/unit),88,180);
    const stride=nx+1,count=stride*(ny+1);
    const verts=new Float32Array(count*6),indices=new Uint16Array(nx*ny*6);
    const fields=Object.create(null);
    // Store only the affected vertices for each slider. Velocities are
    // expressed in grid cells, ready to integrate without more allocations.
    const sx=nx*unit/width,sy=ny*unit/height;
    let vertex=0,cursor=0,edge=0;
    function add(key,dx,dy){
      if(dx||dy)(fields[key]??=[]).push(vertex*2,dx*edge*sx,dy*edge*sy);
    }
    for(let row=0;row<=ny;row++)for(let col=0;col<=nx;col++,vertex++){
      const u=col/nx,v=row/ny,t=6*vertex;
      verts[t]=verts[t+3]=u; verts[t+1]=verts[t+4]=v; verts[t+5]=1;
      if(row&&col){
        indices[cursor++]=vertex-stride-1; indices[cursor++]=vertex-stride; indices[cursor++]=vertex;
        indices[cursor++]=vertex-stride-1; indices[cursor++]=vertex; indices[cursor++]=vertex-1;
      }
      edge=ramp(Math.min(col/sx,(nx-col)/sx,row/sy,(ny-row)/sy),0,.45);
      if(!edge)continue;
      const x=(u*width-cx)/unit,y=(v*height-cy)/unit;
      if(Math.abs(x)>2.25||y< -1.35||y>chin.y+.85)continue;

      // The cheek and jaw move primarily at the silhouette. A small part
      // of the motion reaches the sockets, keeping the temples continuous.
      for(const {sign,eye,cheek,angle,lip,eyeRadius,browHeight,slope,peak,templeX,label} of halves){
        const cheekBand=fade(x-cheek.x,.082,.673)*fade(y-cheek.y,.20,faceHeight*.70);
        add('width',sign*.101*cheekBand,0);
        const jawBand=fade(x-angle.x,.10,.59)*fade(y-angle.y,.14,faceHeight*.43);
        add('jaw',sign*.103*jawBand,0);
        add('jawY',0,.102*jawBand);
        const zygoma=fade(x-cheek.x*.944,.105,.46)*fade(y-cheek.y,.095,.49);
        add('cheekbone',sign*.074*zygoma,0);
        add('cheekY',0,.081*zygoma);
        add('temple',sign*.086*fade(x-templeX,.095,.42)*fade(y-eye.y+.215,.088,.49),0);

        const dx=x-eye.x,dy=y-eye.y,outer=dx*sign/eyeRadius;
        const socket=fade(outer,1.02,2.1)*fade(dy,.078,dy<0?browHeight:.32);
        const brow=fade(dx-sign*.044,.275,.62)*fade(dy+browHeight,.065,browHeight+.04);
        // Preserve the round pupil. Taper horizontal stretch towards the
        // corners and rotate the outer lid around the centre of the eye.
        const sizeX=dx*(.225-.085*ramp(Math.abs(outer),.34,1))*socket,sizeY=dy*.225*socket;
        add('eyeSize',sizeX,sizeY);
        add('eyeSize'+label,sizeX,sizeY);
        add('gap',sign*.068*(socket+.36*brow),0);
        const turn=.215*socket*ramp(outer,-.48,.64);
        add('tilt',sign*dy*turn,-sign*dx*turn);
        add('brow',0,-.078*brow);
        add('brow'+label,0,-.078*brow);

        // Stretch the eyelids more than the centre of the iris.
        add('eyeW',dx*.213*socket*ramp(Math.abs(outer),.12,.91),0);
        add('eyeH',0,dy*.37*socket*ramp(Math.abs(dy),.008,.059));
        const height=.062*(socket+.22*brow);
        add('eyeY',0,height);
        add('eyeY'+label,0,height);
        add('innerEye',-sign*.054*socket*ramp(-outer,.13,.93),0);
        add('eyeTail',sign*.063*socket*ramp(outer,.19,1.01),0);

        const bx=sign*dx;
        const by=dy+browHeight-.03-.085*(bx-peak)**2-slope*(bx-peak)/.68;
        const browStrip=fade(by,.058,.216)*fade(bx-.05,.272,.54);
        add('browGap',sign*.059*browStrip,0);
        add('browTilt',0,-.076*ramp(bx,-.15,.32)*browStrip);
        add('browArch',0,-.067*fade(bx-peak,.025,.28)*browStrip);
        add('browThick',0,by*.57*browStrip);

        const corner=fade(x-lip.x,.035,lipRadius*1.22)*fade(y-lip.y,.07,.34);
        add('smile',sign*.041*corner,-.072*corner);
        add('smile'+label,sign*.041*corner,-.072*corner);
      }
      add('forehead',0,-.122*fade(x,.49,1.14)*fade(y-foreheadY,.085,.53));
      const chinBand=fade(x-chin.x,.24,.96)*fade(y-chin.y,.095,.62);
      add('chin',0,.14*chinBand);
      add('chinW',(x-chin.x)*.186*chinBand,0);
      add('chinX',.091*chinBand,0);
      const dx=x-nose.x,dy=y-nose.y;
      const tip=fade(dx,wing*.94,wing+.30);
      add('noseW',dx*.239*tip*fade(dy-.05,.084,.37),0);
      add('noseY',0,.088*tip*fade(dy,.114,dy<0?.62:.47));
      const axis=x-nose.x*clamp(y/Math.max(.20,nose.y),0,1);
      const ridge=fade(axis,.095,.326)*fade(y-bridgeY,.075,.359);
      add('bridgeW',axis*.29*ridge,0);
      add('noseRoot',0,-.067*fade(axis,.10,.33)*fade(y-.046,.092,.42));
      add('tipW',dx*.375*fade(dx,.091,wing*.97)*fade(dy,.07,.232),0);
      add('noseX',.079*tip*fade(dy,.09,dy<0?.69:.34),0);
      const lipBand=fade(x-mouth.x,lipRadius,lipRadius+.39)*
        fade(y-mouth.y,.145,y<mouth.y?.425:.56);
      add('lipW',(x-mouth.x)*.201*lipBand,0);
      add('lipY',0,.082*lipBand);
      const lx=x-mouth.x;
      const ly=y-mouth.y-clamp(lx/lipRadius,-1,1)*(lx<0?mouth.y-ll.y:rl.y-mouth.y);
      const lipCore=fade(lx/lipRadius,.34,1.14);
      const depth=ly<0?upper:lower;
      add(ly<0?'upperLip':'lowerLip',0,ly*.435*lipCore*fade(ly,depth*.94,depth+.14));
      add('lipPeak',0,-.044*fade(Math.abs(lx)-lipRadius*.214,.012,lipRadius*.32)*
        fade(ly+upper,.032,.176)*ramp(-ly,.002,upper*.91));
      add('lipX',.076*lipBand,0);
      add('lipTilt',.13*(y-mouth.y)*lipBand,-.13*lx*lipBand);
    }
    const layers=Object.entries(fields).map(([id,items])=>[id,new Float32Array(items)]);
    const motion=new Float32Array(count*2),temp=new Float32Array(count*2);

    // Square the quarter-step field twice, sampling it at the moved
    // position. This gives simultaneous edits a continuous flow instead of
    // stacking large offsets in the narrow gaps between adjacent features.
    function compose(src,dst){
      let j=0;
      for(let row=0;row<=ny;row++)for(let col=0;col<=nx;col++,j+=2){
        const dx=src[j],dy=src[j+1];
        if(!dx&&!dy){dst[j]=dst[j+1]=0;continue;}
        const x=clamp(col+dx,0,nx),y=clamp(row+dy,0,ny);
        const i=Math.min(nx-1,x|0),k=Math.min(ny-1,y|0);
        const fx=x-i,fy=y-k,a=(k*stride+i)*2,b=a+stride*2;
        for(let d=0;d<2;d++){
          const top=src[a+d]*(1-fx)+src[a+d+2]*fx;
          const bot=src[b+d]*(1-fx)+src[b+d+2]*fx;
          dst[j+d]=src[j+d]+top*(1-fy)+bot*fy;
        }
      }
    }
    // Saturated combinations can compress a small triangle near a lip
    // or lid. Find the largest safe fraction of the motion in grid units.
    function safeScale(){
      let scale=1;
      const limit=(x,y,u,v)=>{
        const trace=x+v,det=x*v-y*u;
        if(1+scale*(trace+scale*det)>=.10){
          if(!(det>0&&trace<0&&trace+2*scale*det>0&&trace*trace>3.6*det))return;
        }
        const root=Math.sqrt(Math.max(0,trace*trace-3.6*det));
        scale=Math.min(scale,1.8/(root-trace));
      };
      for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
        const a=2*(x+y*stride),b=a+2,d=a+2*stride,c=d+2;
        limit(motion[b]-motion[a],motion[b+1]-motion[a+1],motion[c]-motion[b],motion[c+1]-motion[b+1]);
        limit(motion[c]-motion[d],motion[c+1]-motion[d+1],motion[d]-motion[a],motion[d+1]-motion[a+1]);
      }
      return scale;
    }
    function project(values={}){
      motion.fill(0);
      let changed=false;
      for(const [id,layer] of layers){
        const v=values[id];
        if(!Number.isFinite(v)||!v)continue;
        changed=true;
        const a=clamp(v,-1,1)*.25;
        for(let i=0;i<layer.length;i+=3){
          const j=layer[i];
          motion[j]+=layer[i+1]*a; motion[j+1]+=layer[i+2]*a;
        }
      }
      if(changed){compose(motion,temp);compose(temp,motion);}
      const scale=changed?safeScale():1;
      for(let t=0,j=0;t<verts.length;t+=6,j+=2){
        verts[t]=verts[t+3]+scale*motion[j]/nx;
        verts[t+1]=verts[t+4]+scale*motion[j+1]/ny;
      }
      return verts;
    }
    // Map the detector coordinates through the very triangles drawn on
    // screen, including the final safety scale on unusually strong edits.
    function landmark(p){
      const gx=clamp(p.x*nx/width,0,nx),gy=clamp(p.y*ny/height,0,ny);
      const col=Math.min(nx-1,Math.floor(gx)),row=Math.min(ny-1,Math.floor(gy));
      const fx=gx-col,fy=gy-row,base=(row*stride+col)*6;
      const opposite=base+6*(stride+1),side=base+6*(fx>fy?1:stride);
      const a=1-Math.max(fx,fy),b=Math.abs(fx-fy),c=Math.min(fx,fy);
      return {x:width*(a*verts[base]+b*verts[side]+c*verts[opposite]),
        y:height*(a*verts[base+1]+b*verts[side+1]+c*verts[opposite+1])};
    }
    return {indices,project,landmark};
  }
  return {build};
})();
