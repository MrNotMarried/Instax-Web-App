// WebGL renderer: one uber-shader renders both the live viewfinder and the full-resolution capture.

const LENS_CODE = {
  standard: 0, vignette: 1, soft: 2, fisheye: 3, kaleido: 4, mirror: 5,
  'partial-red': 6, 'partial-yellow': 6, 'partial-green': 6, 'partial-blue': 6,
  leak: 7, zoomblur: 8, tunnel: 9, closeup: 10,
};

const VERT = `
attribute vec2 a_pos;
uniform float u_flipY;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  if (u_flipY > 0.5) v_uv.y = 1.0 - v_uv.y;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform sampler2D u_src;
uniform sampler2D u_srcB;
uniform vec4 u_crop;
uniform vec4 u_cropB;
uniform float u_mirror;
uniform float u_mirrorB;
uniform float u_double;
uniform float u_ghost;
uniform float u_lens;
uniform vec2 u_res;
uniform float u_seed;
uniform float u_exposure;
uniform float u_contrast;
uniform float u_saturation;
uniform float u_temp;
uniform float u_tint;
uniform float u_fade;
uniform float u_sepia;
uniform float u_mono;
uniform float u_grain;
uniform float u_vignette;
uniform float u_split;
uniform vec3 u_shadowCol;
uniform vec3 u_highCol;
uniform float u_partialHue;
uniform float u_flash;
uniform vec3 u_gel;
uniform float u_leak;

const float PI = 3.14159265;

float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

vec3 rgb2hsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  float e = 1.0e-10;
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
}

vec3 softLight(vec3 a, vec3 b) {
  return (1.0 - 2.0 * b) * a * a + 2.0 * b * a;
}

vec3 screenB(vec3 a, vec3 b) { return 1.0 - (1.0 - a) * (1.0 - b); }

bool isLens(float n) { return abs(u_lens - n) < 0.5; }

// Sampling may reach outside the crop (fisheye shows a wider view) but stays inside the texture.
vec3 srcAt(vec2 uv) {
  vec2 ua = uv;
  if (u_mirror > 0.5) ua.x = 1.0 - ua.x;
  vec3 a = texture2D(u_src, clamp(u_crop.xy + ua * u_crop.zw, 0.001, 0.999)).rgb;
  if (u_double > 0.5) {
    vec2 ub = uv;
    if (u_mirrorB > 0.5) ub.x = 1.0 - ub.x;
    vec3 b = texture2D(u_srcB, clamp(u_cropB.xy + ub * u_cropB.zw, 0.001, 0.999)).rgb;
    // The live preview shows the first exposure as a ghost; the capture screen-blends both.
    vec3 blended = screenB(a * 0.82, b * 0.82);
    a = mix(a, blended, u_ghost);
  }
  return a;
}

void main() {
  vec2 uv = v_uv;
  float aspect = u_res.x / u_res.y;
  vec2 c = (uv - 0.5) * vec2(aspect, 1.0);
  float rMax = length(vec2(aspect, 1.0)) * 0.5;
  float r = length(c);
  float rn = r / rMax;           // 0 at centre, 1 at the corners
  float lensShade = 1.0;

  // ---- Lens geometry ----
  if (isLens(3.0)) {             // fisheye: magnify the centre, compress the edges
    float sr = pow(rn, 1.45) * 1.3;
    vec2 dir = r > 0.0 ? c / r : vec2(0.0);
    vec2 cc = dir * sr * rMax;
    uv = cc / vec2(aspect, 1.0) + 0.5;
    float circ = min(aspect, 1.0) * 0.5 / rMax;
    lensShade = 1.0 - smoothstep(circ * 0.92, circ * 1.18, rn);
  } else if (isLens(4.0)) {      // kaleidoscope (6 segments)
    float seg = PI / 3.0;
    float ang = atan(c.y, c.x) + PI / 2.0;
    ang = mod(ang, seg);
    ang = abs(ang - seg * 0.5);
    vec2 cc = vec2(cos(ang), sin(ang)) * r * 0.85;
    uv = cc / vec2(aspect, 1.0) + 0.5;
  } else if (isLens(5.0)) {      // mirror: left half reflected
    if (uv.x > 0.5) uv.x = 1.0 - uv.x;
  } else if (isLens(9.0)) {      // tunnel: nested repeats
    float ref = rMax;
    float lr = log2(max(r, 1.0e-4) / ref);
    float f = fract(lr * 1.15);
    float sr = ref * exp2(f - 1.0) * 1.6;
    vec2 dir = r > 0.0 ? c / r : vec2(0.0);
    uv = (dir * sr) / vec2(aspect, 1.0) + 0.5;
    lensShade = 0.7 + 0.3 * f;
  }

  // ---- Sampling with blur kernels ----
  vec3 col = srcAt(uv);
  if (isLens(2.0)) {             // soft focus glow (Orton-style)
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 12; i++) {
      float a = float(i) / 12.0 * 2.0 * PI;
      vec2 o = vec2(cos(a), sin(a) * aspect) * 0.014;
      acc += srcAt(uv + o) + srcAt(uv + o * 2.1);
    }
    acc /= 24.0;
    col = mix(col, screenB(col, acc * 0.85), 0.55);
    col = mix(col, acc, 0.25);
  } else if (isLens(8.0)) {      // radial zoom blur
    vec3 acc = vec3(0.0);
    vec2 toC = vec2(0.5) - uv;
    for (int i = 0; i < 14; i++) {
      float t = float(i) / 13.0;
      acc += srcAt(uv + toC * t * 0.16 * rn);
    }
    col = acc / 14.0;
  } else if (isLens(10.0)) {     // close-up lens: soft edges
    float amt = smoothstep(0.35, 0.95, rn);
    if (amt > 0.001) {
      vec3 acc = col;
      for (int i = 0; i < 12; i++) {
        float a = float(i) / 12.0 * 2.0 * PI;
        vec2 o = vec2(cos(a), sin(a) * aspect) * 0.018 * amt;
        acc += srcAt(uv + o);
      }
      col = acc / 13.0;
    }
  }

  // ---- Colour pipeline ----
  col *= exp2(u_exposure);
  col.r *= 1.0 + u_temp * 0.22 + u_tint * 0.05;
  col.b *= 1.0 - u_temp * 0.22 + u_tint * 0.05;
  col.g *= 1.0 - u_tint * 0.16;

  // Flash: bright, flat centre with falloff toward the edges; a coloured gel tints the lit area.
  if (u_flash > 0.0) {
    float fall = 1.0 - smoothstep(0.0, 1.05, rn);
    col = col * (1.0 + u_flash * 0.55 * fall) + u_flash * 0.05 * fall;
    col *= 1.0 - u_flash * 0.22 * (1.0 - fall);
    col = mix(col, col * u_gel * 1.25 + u_gel * 0.06, u_flash * (0.35 + 0.45 * fall) * step(0.01, 3.0 - (u_gel.r + u_gel.g + u_gel.b)));
  }

  // Soft highlight shoulder.
  col = col / (1.0 + max(col - 0.85, 0.0) * 1.6);
  col = clamp(col, 0.0, 1.0);

  // Contrast (S-curve blended with linear).
  vec3 lin = (col - 0.5) * u_contrast + 0.5;
  vec3 s = col * col * (3.0 - 2.0 * col);
  col = mix(lin, mix(col, s, clamp(u_contrast - 1.0, 0.0, 1.0)), 0.5);
  col = clamp(col, 0.0, 1.0);

  float l = luma(col);
  col = mix(vec3(l), col, u_saturation);
  col = clamp(col, 0.0, 1.0);

  // Partial colour: keep one hue, desaturate the rest.
  if (isLens(6.0)) {
    vec3 hsv = rgb2hsv(col);
    float d = abs(hsv.x - u_partialHue);
    d = min(d, 1.0 - d);
    float keep = (1.0 - smoothstep(0.045, 0.1, d)) * smoothstep(0.12, 0.3, hsv.y);
    l = luma(col);
    vec3 boosted = mix(vec3(l), col, 1.35);
    col = mix(vec3(l), boosted, keep);
  }

  // Split toning.
  if (u_split > 0.0) {
    l = luma(col);
    vec3 tone = mix(u_shadowCol, u_highCol, smoothstep(0.1, 0.9, l));
    col = mix(col, softLight(col, tone), u_split);
  }

  // Fade (lifted blacks, softened whites).
  col = mix(vec3(u_fade), vec3(1.0 - u_fade * 0.35), col);

  // Sepia and mono.
  vec3 sep = vec3(dot(col, vec3(0.393, 0.769, 0.189)), dot(col, vec3(0.349, 0.686, 0.168)), dot(col, vec3(0.272, 0.534, 0.131)));
  col = mix(col, min(sep, 1.0), u_sepia);
  col = mix(col, vec3(luma(col)), u_mono);

  // Light leak.
  if (u_leak > 0.0) {
    float s1 = fract(u_seed * 7.13);
    float s2 = fract(u_seed * 3.71);
    vec2 p1 = vec2(-0.05, 0.15 + 0.6 * s1);
    vec2 p2 = vec2(1.08, 0.2 + 0.6 * s2);
    float d1 = length((uv - p1) * vec2(aspect, 1.0));
    float d2 = length((uv - p2) * vec2(aspect, 1.0));
    vec3 leak = vec3(1.0, 0.42, 0.12) * exp(-d1 * 3.2) * 1.1 + vec3(1.0, 0.25, 0.45) * exp(-d2 * 4.5) * 0.7;
    float streak = exp(-abs(v_uv.y - (0.2 + 0.6 * s2)) * 14.0) * 0.25;
    leak += vec3(1.0, 0.75, 0.4) * streak;
    col = screenB(col, leak * u_leak);
  }

  // Vignette.
  col *= 1.0 - clamp(u_vignette, 0.0, 1.0) * smoothstep(0.35, 1.1, rn);
  col *= lensShade;

  // Grain.
  float n = hash(floor(v_uv * u_res) + u_seed * 101.0) - 0.5;
  col += n * u_grain * (1.0 - luma(col) * 0.5);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error('Shader compile failed: ' + log);
  }
  return sh;
}

function makeTexture(gl) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  return t;
}

// Cover-fit crop of a source (sw×sh) into the target aspect, then zoom about the centre.
export function cropFor(sw, sh, targetAspect, zoom = 1) {
  if (!sw || !sh) return [0, 0, 1, 1];
  const sa = sw / sh;
  let sx = 1, sy = 1;
  if (sa > targetAspect) sx = targetAspect / sa; else sy = sa / targetAspect;
  sx /= zoom; sy /= zoom;
  return [(1 - sx) / 2, (1 - sy) / 2, sx, sy];
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const opts = { alpha: false, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: false };
    const gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
    if (!gl) throw new Error('WebGL is not available on this device.');
    this.gl = gl;
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('Shader link failed: ' + gl.getProgramInfoLog(prog));
    this.prog = prog;
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    this.u = {};
    const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(prog, i);
      this.u[info.name] = gl.getUniformLocation(prog, info.name);
    }
    this.texA = makeTexture(gl);
    this.texB = makeTexture(gl);
    gl.uniform1i(this.u.u_src, 0);
    gl.uniform1i(this.u.u_srcB, 1);
    this.maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }

  // Upload the current source (video, image or canvas) into texture A.
  uploadSource(src) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texA);
    try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); return true; }
    catch (e) { return false; }
  }

  uploadSecond(src) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.texB);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.activeTexture(gl.TEXTURE0);
  }

  _setUniforms(p, w, h, flipY) {
    const gl = this.gl, u = this.u;
    gl.uniform1f(u.u_flipY, flipY ? 1 : 0);
    gl.uniform4fv(u.u_crop, p.crop);
    gl.uniform4fv(u.u_cropB, p.cropB || [0, 0, 1, 1]);
    gl.uniform1f(u.u_mirror, p.mirror ? 1 : 0);
    gl.uniform1f(u.u_mirrorB, p.mirrorB ? 1 : 0);
    gl.uniform1f(u.u_double, p.double ? 1 : 0);
    gl.uniform1f(u.u_ghost, p.ghost ?? 1);
    gl.uniform1f(u.u_lens, LENS_CODE[p.lens] ?? 0);
    gl.uniform2f(u.u_res, w, h);
    gl.uniform1f(u.u_seed, p.seed || 0.5);
    gl.uniform1f(u.u_exposure, p.exposure);
    gl.uniform1f(u.u_contrast, p.contrast);
    gl.uniform1f(u.u_saturation, p.saturation);
    gl.uniform1f(u.u_temp, p.temp);
    gl.uniform1f(u.u_tint, p.tint);
    gl.uniform1f(u.u_fade, p.fade);
    gl.uniform1f(u.u_sepia, p.sepia);
    gl.uniform1f(u.u_mono, p.mono);
    gl.uniform1f(u.u_grain, p.grain);
    gl.uniform1f(u.u_vignette, p.vignette);
    gl.uniform1f(u.u_split, p.split);
    gl.uniform3fv(u.u_shadowCol, p.shadow);
    gl.uniform3fv(u.u_highCol, p.highlight);
    gl.uniform1f(u.u_partialHue, p.partialHue || 0);
    gl.uniform1f(u.u_flash, p.flash || 0);
    gl.uniform3fv(u.u_gel, p.gel || [1, 1, 1]);
    gl.uniform1f(u.u_leak, p.leak || 0);
  }

  // Draw to the visible canvas.
  draw(p) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this._setUniforms(p, this.canvas.width, this.canvas.height, true);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  // Render offscreen at (w×h) and return a 2D canvas holding the result.
  capture(p, w, h) {
    const gl = this.gl;
    const scale = Math.min(1, this.maxSize / Math.max(w, h));
    w = Math.round(w * scale); h = Math.round(h * scale);
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.viewport(0, 0, w, h);
    this._setUniforms(p, w, h, false);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    const px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    gl.deleteTexture(tex);
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    out.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px.buffer), w, h), 0, 0);
    return out;
  }
}
