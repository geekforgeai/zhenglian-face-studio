// Editing only. Keep the puzzle meshes, raw slider values and undo records
// independent from the extra deformation field.
function linkedInput(input, amount) {
  // Limit *combined* secondary motion. A nearby feature may move at most
  // 16% of this slider's range. Fade it out smoothly near either endpoint.
  // At zero the manual slope is exactly one in both directions. Even at
  // full travel it is >= 1 - 4 * .16 = .36, without a dead zone or a clip.
  return input + .16*Math.tanh(amount/.16)*(1-sq(sq(input)));
}

function refineLinks(form, values) {
  // naturalForm protects a region by sharing a single travel budget. In a
  // busy region that also attenuates earlier, deliberate edits. Return part
  // of their travel without amplifying the induced motion of nearby tissue.
  const {v, load} = form;
  if (!load) return form;
  for (const {id,key,group} of channels) {
    if (!values[id] || !v[key] || group==='hair' || !(load[group]>1.7)) continue;
    const scale = Math.sqrt(load[group]/1.7);
    // Bounded, continuous, never greater than the single-channel response.
    v[key] *= 1 + .70 * Math.min(.36, scale-1) * smooth(Math.abs(values[id])/.22);
  }
  return form;
}

// Add local forces once, when building the two meshes. No additional pixel
// pass on a drag. The model's positive y axis runs from forehead to chin.
function detailLinks(p,side,x,y,z,emit) {
  if (side) {
    // In profile the front of the mandible and the chin share a wide
    // support. Keep the jaw strongest under the lower lip and along the
    // ramus. Let chin projection control the local rounded tip instead.
    if (y>100 && z>30) {
      const tip=gauss((z-p.lipZ+22)/78)*gauss((y-266)/52);
      const jaw=gauss((y-230)/119)*smooth((y-95)/122)*smooth((z+18)/155);
      const chin=gauss(x/143)*gauss((y-269)/85)*smooth((z-30)/150);
      emit('lowerJaw',0,0,0,-17*jaw*tip);
      emit('chinZ',0,0,0,28*chin*(tip-1));
    }
    return;
  }
  if (y<0 || y>365 || z<=-45) return;
  const X=Math.abs(x), nose=y-p.front[4], lip=y-p.front[5];
  const mid=smooth((z-165)/82);
  if (mid && X<125) {
    // Alar width changes the wings. Bulb size keeps its centre, moving the
    // lower outline as well as the tip to separate it from alar width.
    if (Math.abs(nose)<90) {
      const wing=gauss((X-42)/21)*gauss((nose-7)/27)*mid;
      const tip=gauss(x/31)*gauss(nose/29)*mid;
      const s=x<0?-1:1;
      emit('noseW',s,4*s*wing-.36*x*tip,0,0);
      emit('ball',0,-s*3.7*wing,(nose*.19+2.8)*tip,0);
      // Rotation lifts the tip relative to the alae. Translating the
      // entire nose carries both wings and the lower bridge together.
      emit('up',0,s*2.5*wing,4.5*wing,0);
      emit('noseY',0,0,4*wing+5*gauss(x/45)*gauss((nose+39)/27)*mid,0);
    }
    // Stretch the central column between nose and Cupid's bow. Corners
    // move much less than they do with the full-lip vertical control.
    const center=gauss(x/35)*mid;
    const corner=gauss((X-54)/27)*gauss(lip/41)*mid;
    const column=(gauss((lip+21)/25)-gauss((nose-13)/22))*center;
    emit('philtrum',0,0,6*column-7.6*corner,0);
    // Separate the paired peaks from the surrounding upper lip.
    const curve=gauss((lip+14)/15)*mid;
    emit('bow',0,0,(5*gauss(x/10)+3.5*gauss((X-37)/18))*curve,0);
  }
  if (y>165 && X<176) {
    const pad=gauss(x/102)*gauss((y-260)/56)*smooth((z+45)/235);
    // Width affects the lateral walls. Roundness rounds the two lower
    // corners and flattens the tip without widening the entire jaw.
    const bottom=gauss((y-271)/42);
    emit('chinRound',0,-.21*x*pad,
      (11*gauss((X-56)/30)-8*gauss(x/28))*pad*bottom,0);
  }
}
