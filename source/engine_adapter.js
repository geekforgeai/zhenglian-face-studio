// Inlined by engine.py inside the private V2.8 geometry closure.
// Share one rendering context across the cast. Every opened row owns its
// own source canvases and meshes, so switching rows cannot reuse a stale face.
let target, renderer;

function initTarget(software) {
  target = document.createElement('canvas');
  renderer = createRenderer(target, software);
}

// In V3.21 these 12 controls moved the visible mesh less than 3 CSS px at
// +20 on a 390 x 844 viewport (median of ten portraits). Lift small strokes
// without changing neutral, either endpoint, or larger-travel controls.
const detailResponse = {
  thick: 1.8, lid: 1.5, bow: 1.1, ball: .86,
  inner: .54, upper: .49, root: .4, arc: .35,
  tail: .30, lower: .27, browW: .25, eyeW: .14
};
function editingPose(values, precise) {
  // values is a fresh, per-draw copy. Drafts and saved ticks stay linear.
  // f(x) = x * (1 + k * (1 - |x|)^2) has minimum slope 1 - k/3 >= .4.
  if (precise) for (const id of Object.keys(values)) {
    const k = detailResponse[id];
    if (k) {
      const x = values[id];
      values[id] = x * (1 + k * sq(1 - Math.abs(x)));
    }
  }
  return precise ? refineLinks(pose(values, linkedInput), values) : pose(values);
}

function deform(surface, values, precise) {
  const vertices = surface.project(editingPose(values, precise));
  const {material, indices} = surface;
  function render() {
    if (target.width !== material.width) target.width = material.width;
    if (target.height !== material.height) target.height = material.height;
    renderer.draw(material, vertices, indices);
  }
  try {
    if (!renderer) initTarget(false);
    render();
  } catch (error) {
    if (renderer?.cpu) throw error;
    initTarget(true);
    render();
  }
  return target;
}

// Calibrated challenge boards opt out; the editor and its previews share
// the same response across both angles, saved works, and exported posters.
function open(img, female, row, precise = true, face) {
  const w = img.naturalWidth, h = img.naturalHeight;
  if (!w || !h) throw new Error('请先加载完整的人像图集');
  if (row?.length !== 9 || !row.every(Number.isFinite)) {
    throw new TypeError('人像校准需提供九个数值');
  }
  const [start, end, cx, eyes, half, nose, lips, tx, ty] = row;
  const top = Math.round(start), bottom = Math.round(end), height = bottom - top;
  const split = Math.floor(w / 2);
  if (top < 0 || bottom > h || height <= 0 || !split || half <= 0 || lips <= eyes) {
    throw new RangeError('人像校准范围无效');
  }
  // All landmarks are tile-local. The new portraits fill more of a square
  // than the V2.8 catalogue, so use measured pupil-to-mouth distance to scale
  // the same 300-unit model. The profile camera is aligned on the nose tip.
  const sex = female ? 'woman' : 'man';
  const unit = split / 512;
  const k = clip((lips - eyes) / 184, .46 * unit, 1.05 * unit);
  const kh = .98 * k;
  // Legacy preview callers may still supply a row without a face.
  if (precise && !face && typeof records !== 'undefined') {
    face = records.find(f => f.row === row);
  }
  const p = {
    ...subjects[sex], style: sex, exposed: true, precise, size: [w, h],
    cut: precise ? {
      id: face?.id, kind: cutFor(face), disabled: hairRules(face), fringe: fringes[face?.id],
      lock: cheekLocks[face?.id],
      plait: plaitSide[face?.id], patch: rootPatches[face?.id],
    } : null,
    frames: [[0, top, split, height], [split, top, w - split, height]],
    front: [cx, top + eyes, k, clip(half / k, 60, 105),
      clip((nose - eyes) / k, 80, 135), clip((lips - eyes) / k, 150, 224)],
    profile: [split + tx - kh * (female ? 370 : 349),
      top + ty - kh * (female ? 100 : 98), kh],
  };

  const tiles = [], surfaces = [], originals = [], building = [];
  const projected = [false,false];
  // Undo the display crop, then pick a rest-space landmark on the current
  // mesh. Neutral draws bypass the mesh, including after undo and compare.
  function pick(u,v,side) {
    const view=Number(!!side), px=2+u*(split-4), py=2+v*(height-4);
    const hit=projected[view] && surfaces[view].pick(px/p.frames[view][2], py/height);
    // The background mask lives in the source portrait. A feature pulled
    // outside its neutral contour should still be touchable on the next drag.
    if(hit){
      u=((side?tx+(hit.z-(female?370:349))*kh:cx+hit.x*k)-2)/(split-4);
      v=((side?ty+(hit.y-(female?100:98))*kh:eyes+hit.y*k)-2)/(height-4);
    }
    if(side) {
      // In a profile, x grows from the nose towards the back of the head.
      const depth=female?370:349, eyeLine=female?100:98;
      return {u,v,x:hit?depth-hit.z:(tx-px)/kh,y:hit?hit.y:(py-ty)/kh+eyeLine};
    }
    return {u,v,x:hit?hit.x:(px-cx)/k,y:hit?hit.y:(py-eyes)/k,
      pupil:half/k,nose:(nose-eyes)/k,mouth:(lips-eyes)/k};
  }
  function isolate(view) {
    const [left, y, width, height] = p.frames[view];
    const tile = document.createElement('canvas');
    tile.width = width;
    tile.height = height;
    // Copy at native scale first. Bilinear sampling on the isolated tile is
    // clamped to its own edges, even when scaling up the unedited preview.
    tile.getContext('2d').drawImage(img, -left, -y);
    return tile;
  }

  function surfaceFor(view, until) {
    if (surfaces[view]) return surfaces[view];
    const tile = tiles[view] ??= isolate(view);
    const rows = building[view] ??= buildSurface(p, !!view, tile);
    do {
      const step = rows.next();
      if (step.done) {
        building[view] = null;
        return surfaces[view] = step.value;
      }
    } while (!until || performance.now() < until);
    return null;
  }

  // Only the active editor asks for idle work. Never change the neutral
  // image, the last visible mesh used for picking, or a saved parameter.
  function warm(side, budget) {
    const view = Number(!!side);
    if (surfaces[view]) {
      if (!renderer && !projected[view]) deform(surfaces[view], {cheekZ: 0}, precise);
      return true;
    }
    return !!surfaceFor(view, performance.now() + budget) && !!renderer;
  }

  function draw(ctx, {x, y, w, h}, side, ticks = {}) {
    if (!(w > 0 && h > 0)) return false;
    const view = Number(!!side);
    // Presence of cheekZ enables the same secondary motion as free editing.
    const values = {cheekZ: 0};
    let changed = false;
    for (const id of keys) {
      const n = ticks[id];
      if (Number.isFinite(n) && n !== 0) {
        // Unsupported ticks may still exist in a V3.22 draft. Ignore them
        // here too, including on a poster or a saved-work preview.
        if (precise && (p.cut.disabled[id] || (side
          ? id==='hairPart'||id==='hairVolume'
          : hairSide(face,id)))) continue;
        values[id] = clip(n / 100);
        changed = true;
      }
    }
    // Sample each unmodified angle once. Canvas readback can change Chrome's
    // resampling path after the first hardware-accelerated edit.
    if (!changed) {
      let photo = originals[view];
      if (!photo || photo.width!==w || photo.height!==h) {
        photo = originals[view] = document.createElement('canvas');
        photo.width=w;
        photo.height=h;
        const c = photo.getContext('2d');
        c.imageSmoothingQuality='high';
        c.drawImage(img, (view?split:0)+2, top+2, split-4, height-4, 0,0,w,h);
      }
      ctx.drawImage(photo, x, y);
      projected[view]=false;
      return true;
    }
    const surface = surfaceFor(view);
    const image = deform(surface, values, precise);
    // Contact-sheet seams vary by a pixel or two. Match the unedited gallery.
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(image, 2, 2, split-4, height-4, x, y, w, h);
    projected[view]=true;
    return true;
  }
  return {draw,pick,warm};
}

window.CastingRenderer = Object.freeze({open, hairKind, hairRules, hairSide, hairFocus, hairRootFocus, isFringe, fringeFocus, hairHit, frontLockHit,
  keys: Object.freeze(keys.slice())});
