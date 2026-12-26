// The atlas crop loses many hair tips. Choose the visible, movable locks
// from both photographs, independently of gender, colour or portrait tags.
// Columns: label, crown height, lateral fullness, rear fullness, root sweep.
// Distances are expressed in the renderer's model units before slider gain.
const cutProfiles = {
  none:  ['光头',       0,  0,  0,  0],
  buzz:  ['短寸',       8, 10,  7,  0],
  crop:  ['利落短发',  17, 13, 15,  0],
  knot:  ['盘发',      23, 19, 24, 36],
  tie:   ['马尾',      26, 20, 22, 39],
  braid: ['编发',      24, 20, 23, 40],
  pixie: ['精灵短发',  29, 25, 27, 46],
  bob:   ['齐颌短发',  30, 33, 34, 45],
  flow:  ['中长发',    32, 34, 35, 47],
  long:  ['长直发',    28, 30, 30, 49],
  wave:  ['短卷发',    34, 29, 31, 38],
  slick: ['梳背短发',  28, 19, 23, 41],
  loose: ['长卷发',    35, 37, 36, 49],
  short: ['层次短发',  30, 24, 28, 45]
};
const cutIndex = Object.create(null);
for (const [kind,ids] of Object.entries({
  none: 'M40',
  buzz: 'F39 F97 M05 M26 M35 M50 M70 M73 M92 M96 M97 M119',
  crop: 'M14 M20 M37 M44 M46 M58 M62 M68 M80 M83 M88 M99 M103 M108 M115',
  knot: 'F01 F08 F14 F18 F30 F40 F57 F67 F72 F76 F84 F86 F90 F99 F103 F108 F115 F123 F128 F134 F141 F151 F154 M11 M24 M29 M77 M128 M150',
  tie: 'F10 F13 F16 F22 F26 F32 F49 F55 F63 F71 F80 F87 F105 F113 F129 F145 M121',
  braid: 'F19 F29 F31 F34 F42 F73 F82 F96 F101 F124 F126 F136 F147 M124',
  pixie: 'F06 F20 F33 F46 F52 F61 F68 F74 F81 F88 F91 F104 F110 F138 F142 F143',
  bob: 'F04 F07 F15 F27 F28 F35 F37 F43 F51 F54 F59 F64 F70 F78 F92 F95 F98 F107 F117 F120 F125 F131 F132 F135 F146 F148',
  flow: 'F45 F111 F130 F140 M08 M17 M25 M31 M34 M38 M41 M45 M51 M52 M55 M64 M69 M74 M85 M91 M93 M98 M105 M109 M116 M127 M130 M131 M132 M133 M135 M141 M142 M144 M145 M148',
  long: 'F11 F12 F21 F23 F36 F44 F47 F48 F50 F56 F58 F66 F77 F93 F106 F112 F114 F121 F122 F137 F139 F144 F149 F153 M30 M42 M82 M104 M125',
  wave: 'M02 M04 M06 M10 M12 M22 M23 M27 M39 M48 M54 M59 M63 M67 M76 M79 M81 M87 M89 M94 M95 M117 M134 M140 M146 M149',
  slick: 'M07 M09 M18 M19 M21 M28 M32 M36 M47 M53 M60 M65 M72 M78 M84 M86 M90 M100 M106 M110 M114 M118 M122 M123 M126 M129 M138 M139 M143 M147 M152 M154',
  loose: 'F02 F03 F05 F09 F17 F24 F25 F38 F41 F53 F60 F62 F65 F69 F75 F79 F83 F85 F89 F94 F100 F102 F109 F116 F118 F119 F127 F133 F150 F152',
  short: 'M01 M03 M13 M15 M16 M33 M43 M49 M56 M57 M61 M66 M71 M75 M101 M102 M107 M111 M112 M113 M120 M136 M137 M151 M153'
})) {
  for (const id of ids.split(' ')) cutIndex[id]=kind;
}
// Position of the visible tips in the same rest space as model.pick().
// [centre Y, half width, vertical travel]. Shorter travel near the eyelids
// keeps a low fringe from stretching a visible eyebrow or touching an iris.
const fringes={
  F33: [-116,138,29], F37:[-102,139,29], F120:[-55,85,19],
  F135:[-136,139,29], F139:[-32,84,15], M33:[-79,118,22], M137:[-39,71,14]
};
// A thin or swept fringe can coexist with a part. Trace only the covered
// patch across the forehead (alternating x and y in front mesh units).
// Low strands stop moving above the brow, even when pulled down fully.
const wisps={
  F45:[-120,-90,-4,-78,24,-132],
  F52:[-142,-89,-70,-92,0,-85,34,-138],
  F104:[-46,-128,18,-91,124,-84],
  F110:[-122,-104,-35,-95,52,-125,149,-92],
  F131:[-82,-120,-46,-94,24,-110,103,-96],
  F142:[-136,-90,-48,-96,37,-89,135,-92],
  M06:[-137,-96,-49,-110,-16,-79,11,-105,54,-146,86,-83,137,-88],
  M23:[-143,-88,0,-80,71,-127],
  M27:[-72,-113,0,-87,116,-79],
  M39:[-129,-96,-45,-103,0,-151,51,-93,120,-94],
  M51:[-123,-95,-39,-81,34,-95],
  M54:[19,-94,54,-118,101,-85,136,-91],
  M63:[-135,-89,-6,-81,125,-100],
  M102:[-67,-125,-32,-91,130,-85],
  M112:[-92,-111,-17,-89,120,-85],
  M134:[-135,-107,4,-104,121,-104],
  M140:[-5,-141,48,-92,117,-98],
  M149:[-110,-106,-22,-93,55,-107,124,-99],
  M153:[-136,-103,-48,-85,-18,-126]
};
function fringeEdge(path,x){
  for(let i=2;i<path.length;i+=2){
    if(x<=path[i]){
      const alpha=smooth((x-path[i-2])/(path[i]-path[i-2]));
      return path[i-1]+alpha*(path[i+1]-path[i-1]);
    }
  }
  return path[path.length-1];
}
// A narrow falling curl needs a centreline, not a rectangular hit zone
// across the brow. In these paths the first coordinate is Y and the
// second X. The last few pixels select the strand but stay pinned so a
// downward pull can't bend a visible brow or push a curl into the eye.
const curlPaths={
  F04:[[-155,-21,-119,-32,-75,-40],[-159,3,-107,15,-61,26,-39,32]],
  F47:[[-166,-64,-126,-77,-77,-86],[-165,40,-121,56,-74,65]],
  M06:[[-99,-58,-65,-53,-46,-34,-38,-16]],
  M15:[[-168,-27,-126,-44,-79,-51,-38,-38]],
  M23:[[-116,-19,-73,-32,-46,-45],[-116,5,-72,9,-37,-12,-29,-29]],
  M43:[[-155,-101,-121,-87,-91,-91,-61,-101]],
  M54:[[-165,76,-123,61,-86,39,-68,21]],
  M153:[[-160,-41,-97,-18,-53,-7,-34,-5]],
  M154:[[-169,41,-126,53,-91,49,-58,31,-33,16]]
};
function curlHit(path,x,y){
  return y>=path[0]&&y<=path[path.length-2]+6&&Math.abs(x-fringeEdge(path,y))<15;
}
// F139 has a second, cheek-length lock in front of the ear. The existing
// long-hair field moves the back layer only. Values in profile Z,Y units.
const cheekLocks={F139:[143,190,78,57]};
const tiedRoots = new Set(('F10 F14 F18 F22 F26 F30 F32 F34 F49 F55 F63 F67 F71 F73 F76 F80 F82 '+
  'F87 F90 F96 F99 F103 F105 F113 F115 F124 F128 F129 M11 M24 M29 M32 M77 M121 M128 M129 M150').split(' '));
// A single plait drapes over a specific shoulder. Never apply a matching
// stretch to the empty shoulder. Some are visible only in the profile.
const plaitSide={F19:-1,F29:1,F42:-1,F101:1,F136:-1,F147:1};
// Paired plaits have unequal offsets from the chin. Left and right are
// sampled separately, in the same space as picking and strand motion.
// [inner edge, outer edge, centre of the lower strand] for each shoulder.
const twinPlaits={
  F31:[[139,237,188],[128,225,171]],
  F34:[[128,184,160],[121,174,150]],
  F126:[[147,237,198],[127,222,170]]
};
// The visible tips on these photos lie behind the cheek or the ear.
// Calibrated once by comparing both signs on each rendered angle, so there
// is no extra decoding, canvas readback or camera switching during a drag.
const rearEnds=new Set((
  'F12 F21 F23 F36 F73 F82 F96 F119 F124 F135 F137 F149 '+
  'M25 M38 M41 M51 M55 M109 M116 M125 M130 M142 M144 M148'
).split(' '));
const hairKeys = ['hairLength','hairVolume','hairTop','hairPart','hairLine','hairBack'];
function cutFor(face) {
  return cutIndex[face?.id] || 'short';
}
function hairKind(face) {
  return cutProfiles[cutFor(face)][0];
}
function isFringe(face) {
  return !!(fringes[face?.id]||wisps[face?.id]||curlPaths[face?.id]);
}
function fringeFocus(face) {
  const cut=fringes[face?.id];
  const path=wisps[face?.id];
  if(cut)return cut[0]/184;
  if(path)return fringeEdge(path,0)/184;
  return curlPaths[face?.id]?-.64:-1.04;
}
// Calibrated silhouette of jaw-length and flared ends. Coordinates are in
// frontal mesh space [inner X, outer X, tip Y, travel]. Above the ends the
// visible jaw flares outwards, so the lower bound follows that contour.
const frontLocks={
  F04:[134,269,246,30], F95:[126,262,245,30],
  F27:[153,249,248,31], F37:[148,230,158,18], F45:[153,239,307,29],
  F59:[155,240,216,31],
  F70:[155,344,255,34], F92:[154,272,253,30], F98:[160,295,254,31],
  F111:[157,269,226,27], F125:[154,239,239,30], F142:[152,276,216,27],
  F146:[157,314,263,31]
};
function jawEdge(lock,y){
  if(lock===frontLocks.F37)return lock[0]+12*smooth((149-y)/42);
  return lock[0]+32*smooth((231-y)/94);
}
function frontLockHit(face,x,y){
  const pair=twinPlaits[face?.id],plait=plaitSide[face?.id];
  if(pair){
    const [lo,hi]=pair[x<0?0:1],d=Math.abs(x);
    return y>154&&y<385&&d>lo+39*smooth((241-y)/100)&&d<hi;
  }
  if(plait){
    const d=x*plait;
    return y>145&&y<395&&d>141+39*smooth((248-y)/103)&&d<244;
  }
  const lock=frontLocks[face?.id];
  if(!lock)return false;
  if(lock===frontLocks.F37&&y<115)return false;
  const [,outer,end]=lock;
  const distance=Math.abs(x);
  return distance>jawEdge(lock,y)&&distance<outer-19&&y>end-67&&y<end+10;
}
// Profile Z rises towards the nose. Only F37 has an exposed, pale, blunt
// edge tucked under the earlobe. Its front tip is above the visible neck.
// Values are [rear Z, front Z, tip Y, travel] relative to the same mesh.
const profileEnds={
  F27:[-202,-20,292,34], F33:[-186,-23,224,21], F37:[-170,54,184,24],
  F59:[-203,-20,253,31], F68:[-192,-24,213,24], F70:[-232,-12,290,34],
  F92:[-207,-20,290,31], F98:[-246,-20,274,32], F110:[-184,-22,201,19],
  F125:[-197,-20,281,29], F135:[-194,-20,232,29], F138:[-185,-24,201,20],
  F142:[-257,-21,239,28], F146:[-225,-21,297,31],
  M33:[-171,-26,198,19], M51:[-197,-30,237,25]
};
function hairHit(face,x,y,side) {
  if(side){
    const ends=profileEnds[face?.id];
    if(ends){
      const depth=(face.id[0]==='F'?370:349)-x;
      return depth>ends[0]+34&&depth<ends[1]-11&&y>Math.max(133,ends[2]-61)&&y<ends[2]+7;
    }
    const lock=cheekLocks[face?.id];
    if(!lock)return false;
    const [z,level,rx,ry]=lock;
    return Math.abs(370-x-z)<rx && Math.abs(y-level)<ry;
  }
  const curls=curlPaths[face?.id];
  if(curls&&curls.some(path=>curlHit(path,x,y)))return true;
  const path=wisps[face?.id];
  if(path)return x>=path[0]&&x<=path[path.length-2]&&
    y>=-169&&y<=Math.min(-72,fringeEdge(path,x)+14);
  const cut=fringes[face?.id];
  if(!cut)return false;
  const [end,radius]=cut,dist=Math.abs(x);
  // Keep the upper part of the fringe draggable as well. At the lower
  // corners give way to the eyebrows on each side of a tapered fringe.
  const sideFade=smooth((dist-radius*.52)/(radius*.48));
  return y>=Math.min(-164,end-41)&&y<=Math.min(-24,end+14-20*sideFade)&&
    dist<radius+smooth((end-y-10)/38)*(139-radius);
}
// In these crops pale hair or a narrow strip of scalp connects the part
// to the studio background. Each ellipse was checked against the photo,
// strictly inside the hair silhouette, leaving the top crop undisturbed.
// Centre and radii in fractions of the complete front tile.
const rootPatches={
  F98:[.509,.125,.148,.116],
  F101:[.506,.103,.164,.096],
  M16:[.50,.125,.155,.11],
  M149:[.498,.119,.144,.108]
};
function rootMask(p,tile,w,h,cols,rows) {
  const mask=portraitInterior(tile,0,0,w,h,cols,rows);
  if(!p.cut.patch)return mask;
  const [cx,cy,rx,ry]=p.cut.patch;
  const unit=Math.min(rx*(cols-1),ry*(rows-1));
  return (x,y)=>{
    const d=Math.hypot((x/(cols-1)-cx)/rx,(y/(rows-1)-cy)/ry);
    return Math.max(mask(x,y),unit*(1-d));
  };
}
function hairRootFocus(face) {
  const patch=rootPatches[face?.id];
  if(!patch)return [0,-1.18];
  const [top,bottom,,eyes,,,lips]=face.row;
  return [0,(patch[1]*(bottom-top)-eyes)/(lips-eyes)];
}
// The camera follows the same lock that the mesh moves. Coordinates are
// normalised by the measured pupil-to-mouth distance on the atlas row.
function hairFocus(face,side){
  const kind=cutFor(face), plait=plaitSide[face?.id];
  const pair=twinPlaits[face?.id];
  if(!side&&pair)return [(pair[0][2]+pair[1][2])/368,245/184,true];
  const lock=cheekLocks[face?.id];
  if(side&&lock)return [(lock[0]-370)*.98/184,(lock[1]-100)*.98/184,false];
  const ends=side?profileEnds[face?.id]:frontLocks[face?.id];
  if(ends){
    const mid=(ends[0]+ends[1])/2;
    if(!side)return [mid/184,ends[2]/184,true];
    const female=face.id[0]==='F';
    return [(mid-(female?370:349))*.98/184,(ends[2]-(female?100:98))*.98/184,false];
  }
  if(['pixie','short','wave'].includes(kind)){
    return side?[-.67,-1.26,false]:[0,isFringe(face)?fringeFocus(face):-.74,false];
  }
  const end=kind==='bob'?.99:kind==='flow'?.72:1.19;
  return side?[-2.84,end-.54,false]:[(plait||1)*1.12,end,!plait];
}
function hairRules(face) {
  const kind=cutFor(face), disabled={};
  if(kind==='none')return Object.fromEntries(hairKeys.map(k=>[k,'光头无发束']));
  if(kind==='buzz'||kind==='crop'){
    disabled.hairPart='短发无分缝';
    disabled.hairLength='无可见发尾';
  }else if(fringes[face?.id]){
    disabled.hairPart='齐刘海无分缝';
  }else if(tiedRoots.has(face?.id)){
    disabled.hairPart='发根已束起';
  }
  if(kind==='knot')disabled.hairLength='盘发无发尾';
  if(kind==='slick')disabled.hairLength='发尾已梳起';
  return disabled;
}
function hairSide(face,key) {
  return key==='hairBack'||(key==='hairLength'&&(cutFor(face)==='tie'||rearEnds.has(face?.id)));
}

// Add a sparse field at mesh construction, never during a pointer move.
// The root moves only inside the frontal silhouette. Every other force has
// its own anchor so a side part never drags the head, even in a mixed pose.
function sculptHair(p,side,x,y,z,add,edge) {
  const {id,kind,disabled,fringe,plait}=p.cut;
  if(kind==='none')return;
  const path=!side&&wisps[id], ends=side?profileEnds[id]:frontLocks[id];
  const [,top,volume,back,part]=cutProfiles[kind];
  const X=Math.abs(x),sign=x<0?-1:1;
  const short=kind==='pixie'||kind==='short'||kind==='wave';
  const cropped=kind==='buzz'||kind==='crop';
  const length=kind==='bob'||kind==='flow'||kind==='long'||kind==='loose';
  const tied=kind==='tie'||kind==='braid';
  const inside=side?1:smooth((edge-4)/11);
  // Pale bangs can match the studio backdrop (F37, M149). Within the
  // forehead only, allow a geometric fallback for the lower fringe.
  // The parting itself must always respect the photographic boundary.
  const forehead=side?1:Math.max(inside,smooth((173-X)/72)*smooth((y+282)/71));
  if(y < -86){
    // Lift the crown vertically while anchoring the start of the forehead.
    const crown=gauss((y+(kind==='buzz'?238:263))/96)*smooth((-y-121)/114);
    if(crown)add('hairTop',0,-top*crown,0);
    if(!side && !disabled.hairPart){
      // Distance to the edge attenuates motion smoothly even in the
      // hand-calibrated patches. Do not use the forehead fallback here.
      // Spread the bend along the sweep, stopping inside the silhouette.
      // On a straight part or a single falling curl the root must travel
      // less than on fluffy hair, or the ends form a hook at full travel.
      const rootFade=smooth((edge-4)/(id==='F101'?8:p.cut.patch?11:14));
      const straight=kind==='long'||id==='M16'||id==='F98';
      const sweep=id==='M154' ? .59 : straight ? .78 : .92;
      const roots=rootFade*smooth((164-X)/122)*smooth((-y-110)/122)*gauss((y+225)/168);
      if(roots)add('hairPart',part*sweep*roots,0,0);
    }
    // Profile and uncovered foreheads retain their usual hairline.
    const temple=side?smooth((275-z)/129):smooth((X-34)/109);
    const band=fringe?-125:-196+temple*44;
    const border=side?smooth((z-62)/101):smooth((193-X)/63)*forehead;
    const line=gauss((y-band)/(fringe?48:53))*smooth((-y-86)/41)*border;
    const travel=fringe?29:(cropped?26:34);
    if(line&&!path&&(side||!fringe))add('hairLine',side||fringe?0:sign*16*temple*line,
      -travel*line*(fringe?1:.65+.48*temple),side?-9*line:0);
  }
  // Fall off along each curl rather than moving a rectangular area of
  // exposed forehead. The narrow ends are selectable but stay anchored
  // above the brows. Broad swept bangs already carry their own field.
  const curls=!side&&curlPaths[id];
  if(curls&&(!path||id==='M153'||id==='M23')&&y> -181&&y< -73){
    const fade=smooth((y+181)/61)*smooth((-y-73)/44);
    const lift=id==='M154'?23:path?6:17;
    let sweep=0,pull=0;
    for(const guide of curls){
      const offset=fringeEdge(guide,y);
      const curl=gauss((x-offset)/34)*fade;
      sweep+=guide[1]<0?-curl:curl;
      pull=Math.max(pull,curl);
    }
    if(pull>.001)add('hairLine',4*sweep,-lift*pull,0);
  }
  if(path&&y< -73){
    const span=smooth((x-path[0]+22)/42)*smooth((path[path.length-2]+22-x)/42);
    if(span){
      const tip=fringeEdge(path,x);
      const line=span*gauss((y-tip+12)/56)*smooth((-73-y)/32);
      if(short&&!ends){
        // Anchor the hairline above the tips. Translating the same edge in
        // opposite directions used to make a length + line edit disappear.
        const base=span*gauss((y-tip+78)/58)*forehead;
        if(base+line>.001)add('hairLine',0,-20*base-8*line,0);
        if(line>.001)add('hairLength',4*line*x/132,(id==='M149'?22:16)*line,0);
      }else if(line>.001)add('hairLine',0,-24*line,0);
    }
  }
  if(fringe&&!side&&y< -23){
    const [end,radius,travel]=fringe;
    // Taper to zero in the space between the photographed tips and eyes.
    // Keep movement strongest just above the tips for a natural pull.
    const fall=Math.min(39,-end-23);
    const span=smooth((radius-X)/(radius*.44));
    const line=gauss((y-end+6)/43)*smooth((end+fall-y)/(fall+5))*span;
    if(short){
      const base=span*gauss((y-end+74)/59)*forehead;
      if(base+line>.001)add('hairLine',0,-travel*(.72*base+.62*line),0);
      if(line)add('hairLength',4*x/radius*line,travel*.48*line,0);
    }else if(line)add('hairLine',0,-travel*line,0);
  }
  // Protect the ear, jaw and nape even for loose hair over the shoulders.
  // Outside the guided portrait area all fields return smoothly to zero.
  const ear=Math.hypot((side?z-p.earZ:X-p.earX)/52,(y-49)/82);
  const guard=smooth((ear-1.02)/.86);
  if(ends&&y>107){
    // Carry the whole lower edge at a similar speed. A bell centred on the
    // back of a bob would leave the cut slanted, particularly below an ear.
    const [lo,hi,end,travel]=ends;
    const underEar=ends===frontLocks.F37;
    const rim=side?smooth((z-lo)/49)*smooth((hi-z)/(id==='F70'?19:32)):
      smooth((X-Math.max(150,jawEdge(ends,y)))/(underEar?24:29))*smooth((hi-X)/42);
    const earFade=underEar?smooth((y-110)/43):smooth((y-(side?119:117))/55);
    const tail=rim*earFade*gauss((y-end)/108)*smooth((end+68-y)/55);
    if(tail>.001)add('hairLength',0,travel*tail,0);
  }
  if(side&&p.cut.lock) {
    const [centre,end,rx,ry]=p.cut.lock;
    const strand=smooth((rx-Math.abs(z-centre))/24)*gauss((y-end)/ry)*guard*
      smooth((y-105)/48)*smooth((256-y)/42);
    if(strand>.001)add('hairLength',0,30*strand,0);
  }
  const pair=!side&&twinPlaits[id];
  if(pair&&y>105&&X>150){
    const [lo,hi,center]=pair[x<0?0:1];
    const width=(hi-lo)*.68;
    const strand=guard*gauss((X-center)/width)*smooth((X-150)/24);
    const tail=strand*gauss((y-265)/140)*smooth((395-y)/88)*smooth((y-105)/78);
    if(tail>.001)add('hairLength',-sign*5*tail,29*tail,0);
  }
  const root=side?smooth((-z-32)/112):smooth((X-152)/72);
  const veil=guard*root*smooth(((side?394:353)-(side?-z:X))/93);
  if(veil){
    if(side){
      const rear=gauss((y+59)/185)*smooth((147-y)/117)*veil;
      if(rear)add('hairBack',0,0,-back*rear);
    }else{
      const width=gauss((y+136)/(length?273:159))*smooth(((length?258:4)-y)/123)*veil;
      if(width)add('hairVolume',sign*volume*width,0,0);
    }
    if(tied&&!side){
      if(!pair&&(!plait||sign===plait)){
        const strand=guard*gauss((X-190)/68)*smooth((X-152)/(plait?23:35));
        const fall=plait?gauss((y-245)/136)*smooth((393-y)/101):
          gauss((y-215)/92)*smooth((289-y)/74);
        const tail=strand*fall*smooth((y-66)/114);
        if(tail)add('hairLength',-sign*6*tail,29*tail,0);
      }
    }else if(!ends&&(length||tied)){
      const end=kind==='bob'?182:kind==='flow'?132:230;
      const depth=kind==='bob'?38:kind==='flow'?31:tied?25:29;
      const tail=veil*gauss((y-end)/113)*smooth((y-5)/95)*smooth((328-y)/86);
      // A little arc at the ends keeps vertical, low-contrast
      // strands from sliding along themselves. The ear guard and crop
      // taper apply equally to length and to this secondary movement.
      const bend=kind==='bob'||kind==='flow'?2.5:tied?7:side?-6:8;
      if(tail)add('hairLength',side?0:sign*bend*tail,depth*tail,side?-bend*tail:0);
    }
  }
  if(short && !ends && !path && y < -78 && (side||!fringe)){
    // The only loose tips on a pixie cut sit at the front of the face.
    // Lengthen the fringe locally instead of stretching a bare neck.
    const tips=side?smooth((z-153)/107):smooth((164-X)/93)*forehead;
    const lock=tips*smooth((-y-78)/39)*gauss((y+137)/54);
    if(lock)add('hairLength',0,(fringe?15:24)*lock,0);
  }
}
