// Both paths take top-left screen and texture coordinates. Larger Z wins.
function createRenderer(canvas) {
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
      const source = (canvas.ownerDocument || document).createElement('canvas');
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
        frame = ctx.createImageData(w, h);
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

  let gl;
  try {
    gl = canvas.getContext('webgl', {
      antialias: false, depth: true, alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true
    });
  } catch (_) {}
  if (!gl) return { draw: software(), cpu: true };
  let draw = gpu(gl);
  canvas.addEventListener('webglcontextlost', event => event.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => { draw = gpu(gl); });
  return { draw: (image, verts, indices) => draw(image, verts, indices), cpu: false };
}
