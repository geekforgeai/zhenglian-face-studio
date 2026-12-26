// Pick a photographic base for a style. The supplied measurements belong
// only to the fictional cast. Player measurements stay in the photo session.
const PortraitCast=(()=>{
  const library=/*CAST_PROFILES*/[];
  // Baseline proportions and robust scales from frontal test portraits.
  // Distances are expressed in eye spacings, with head roll removed.
  const mid=[2.123,1.779,1.697,.393,.405,.130,.041,.344,.504,.642,.739,.279,1.126,-.005,.038,.083,.705,.407];
  const spread=[.092,.092,.108,.027,.021,.021,.02,.043,.041,.065,.073,.043,.064,.03,.015,.006,.013,.030];
  function profile(p){
    // Style selection stays fixed while users nudge alignment pins. Those
    // pins still drive the actual fitting, so fine adjustments stay visible.
    const d=p.detail;
    const mean=(...ids)=>({x:ids.reduce((s,i)=>s+d[i].x,0)/ids.length,y:ids.reduce((s,i)=>s+d[i].y,0)/ids.length});
    const l=mean(33,133,159,145),r=mean(263,362,386,374),x=(l.x+r.x)/2,y=(l.y+r.y)/2;
    const u=r.x-l.x,v=r.y-l.y,den=Math.max(1,u*u+v*v);
    const X=a=>((a.x-x)*u+(a.y-y)*v)/den,Y=a=>((a.y-y)*u-(a.x-x)*v)/den;
    const mouth=mean(13,14);
    const w=(a,b)=>X(d[b])-X(d[a]),h=(a,b)=>Y(d[b])-Y(d[a]);
    return [
      w(234,454),Y(d[152]),w(172,397),w(148,377),
      (w(33,133)+w(362,263))/2,(h(159,145)+h(386,374))/2,(h(33,133)+h(263,362))/2,
      (h(105,159)+h(334,386))/2,w(98,327),Y(d[1]),w(61,291),
      h(0,17),Y(mouth),Y(mouth)-(Y(d[61])+Y(d[291]))*.5,
      (h(105,107)+h(334,336))*.5,(h(105,52)+h(334,282))*.5,
      w(150,379)/Math.max(.1,w(172,397)),h(0,13)/Math.max(.08,h(0,17)-h(13,14))
    ];
  }
  const focus={
    face:[.68,1.16,1.08,.50,.44,.38,.58,.86,1.22,1.13,.74,1.06,.80,1.02,.39,.18,.47,.40],
    eyes:[0,0,0,0,.92,1.35,1.13,.61,.05,0,0,0,0,.4,.28,.1,0,0],
    lips:[0,.16,.12,0,0,0,0,0,.36,.22,1.28,1.18,.5,.85,0,0,0,.44]
  };
  function scored(index,points,area='face'){
    const weight=focus[area];
    const items=library[index-6],raw=profile(points),n=items.length;
    const average=mid.map((_,j)=>items.reduce((s,row)=>s+row[j],0)/n);
    const std=average.map((m,j)=>Math.max(spread[j]*.60,
      Math.sqrt(items.reduce((s,row)=>s+(row[j]-m)**2,0)/n)));
    const normal=x=>1.65*Math.tanh(x/1.65);
    // Style-relative centering avoids systematically sending wider or
    // narrower faces to one extreme. No classification of the player.
    const offset=[.08,.04,.28,.24,0,-.23,0,-.13,.28,0,.14,0,0,0,0,0,0,0];
    const user=mid.map((m,j)=>normal((raw[j]-m)/spread[j]-(index>=9?1:-1)*offset[j]));
    // Centre each style separately: preserve high-fashion proportions
    // while distinguishing e.g. the softer and squarer jaws within it.
    const results=items.map((row,slot)=>{
      let inner=0,length=0,energy=0,gap=0;
      for(let i=0;i<mid.length;i++){
        const z=normal((row[i]-average[i])/std[i]);
        const w=weight[i];
        gap+=w*Math.abs(z-user[i]);
        inner+=w*user[i]*z;length+=w*z*z;energy+=w*user[i]*user[i];
      }
      // An expressive, dimpled smile cannot plausibly be turned into
      // pursed lips by moving the corners. Prefer a compatible pose.
      const conflict=area==='face'&&((row[10]>.90&&row[13]>.045)||(row[10]>.98&&row[13]>.02))?
        Math.min(.68,Math.max(0,(-raw[13]-.012)*15)+Math.max(0,(.705-raw[10])*3)):0;
      const affinity=inner/Math.sqrt((length+1.1)*(energy+1.1));
      // When the original has balanced proportions, avoid magnifying
      // weak similarities into an extreme jaw, smile or very narrow face.
      const calm=Math.max(0,1-energy/8);
      // The expanded cast has several balanced candidates. Prefer a
      // compatible magnitude of deviations instead of a fixed default face.
      const restraint=area==='face'?-calm*(Math.abs(Math.sqrt(energy)-Math.sqrt(length))*.078+gap*.085):0;
      const mismatch=area==='face'&&row[2]>1.92?
        Math.min(.46,Math.max(0,(1.79-raw[2])*5.5)):0;
      const heightGap=area==='face'&&row[1]>1.92?
        Math.min(.56,Math.max(0,(1.76-raw[1])*5)):0;
      const taperGap=area==='face'&&row[2]<1.60?
        Math.min(.32,Math.max(0,(raw[2]-1.62)*6)):0;
      const fit=affinity+restraint-conflict-mismatch-heightGap-taperGap;
      return {slot,fit};
    });
    return results.sort((a,b)=>b.fit-a.fit||a.slot-b.slot);
  }
  function rank(index,points,area='face'){
    return scored(index,points,area).map(r=>r.slot);
  }
  // Compare brow and side lighting with the cheek, relative to exposure.
  // Only a small patch around known landmarks is needed for the comparison.
  function contrast(input,points){
    const d=points.detail,ctx=input.getContext('2d',{willReadFrequently:true});
    const unit=Math.hypot(d[263].x-d[33].x,d[263].y-d[33].y)/1.4;
    function patch(a,b,dx,dy,offset=0){
      const w=Math.max(1,Math.round(unit*dx)),h=Math.max(1,Math.round(unit*dy));
      const x=Math.round((d[a].x+d[b].x-w)*.5+offset*unit),y=Math.round((d[a].y+d[b].y-h)*.5);
      if(x<0||y<0||x+w>input.width||y+h>input.height)return NaN;
      const p=ctx.getImageData(x,y,w,h).data;
      let sum=0;
      for(let k=0;k<p.length;k+=4)sum+=p[k]+2*p[k+1]+p[k+2];
      return sum/p.length;
    }
    const left=patch(105,52,.18,.085),right=patch(334,282,.18,.085);
    const skin=patch(50,101,.14,.105)+patch(280,330,.14,.105);
    const tone=1-(left+right)/skin;
    const frame=(patch(172,150,.18,.36,-.39)+patch(397,379,.18,.36,.39))/skin;
    return [Number.isFinite(tone)&&skin>90?tone:.42,Number.isFinite(frame)&&skin>90?frame:.8];
  }
  function shortlist(input,points){
    const raw=profile(points),[brow,frame]=contrast(input,points);
    const z=i=>Math.tanh((raw[i]-mid[i])/spread[i]);
    // Compare the softer and more angular styling of the two collections.
    // This chooses a photographic treatment, never a label for the player.
    const taper=Math.tanh((raw[3]/Math.max(1,raw[2])-.233)/.008);
    const contour=.61*z(16)+.39*z(3)+.30*z(8)-.12*z(7)-.12*z(5)+.56*taper;
    const light=.62*Math.tanh((brow-.44)/.16)+.39*Math.tanh((frame-.64)/.28);
    const contrastFit=Math.tanh((contour+light)*2.6);
    // Each style gets its own best base. Use lighting and expression to
    // break close matches. Keep the runners-up in case an image fails.
    const smile=z(13),tilt=z(6),opening=z(5);
    const mood=[tilt*.6+z(11)*.4,smile*.75+opening*.25,-smile*.7-tilt*.3];
    return library.map((_,i)=>{
      const index=i+6,choices=scored(index,points);
      const fit=choices[0].fit*.78+(choices[1].fit+choices[2].fit)*.11;
      const score=fit+(i<3?-1:1)*.74*contrastFit+.13*mood[i%3];
      return {index,slot:choices[0].slot,score};
    }).sort((a,b)=>b.score-a.score||a.index-b.index);
  }

  // Each tile is independently addressable. Flipping through the
  // suggestions should never have to decode the entire studio library.
  function source(index,slot){return (index-6)+'-'+slot;}
  function tile(index,slot,img,canvas){
    const ctx=canvas.getContext('2d',{willReadFrequently:canvas.width===900});
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    return canvas;
  }
  return {rank,profile,source,tile,shortlist};
})();
