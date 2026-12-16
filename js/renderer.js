// WebGL renderer: one uber-shader renders both the live viewfinder and the full-resolution capture.
// Every lens effect scales with a "degree" (0..1), like a degree-control ring around the lens.

const LENS_CODE = {
  normal: 0, vignette: 1, soft: 2, fisheye: 3, kaleido: 4, mirror: 5,
  'partial-red': 6, 'partial-yellow': 6, 'partial-green': 6, 'partial-blue': 6,
  leak: 7, zoomblur: 8, tunnel: 9, closeup: 10, glow: 11, blur: 12, monoblur: 13,
  colorshift: 14, gradient: 15, prism: 16, flare: 17, half: 18, double: 0,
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
uniform float u_two;      // 0 none, 1 double exposure, 2 half-frame
uniform float u_hasB;     // first exposure captured
uniform float u_ghost;
uniform float u_lens;
uniform float u_deg;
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
uniform float u_profile, u_halation;
uniform vec4 u_curve;
uniform vec3 u_hues, u_shadows, u_lights, u_weights;
uniform float u_vignette;
uniform float u_split;
uniform float u_canvas;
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
vec3 hsv2rgb(vec3 c) {
  vec3 p = abs(fract(c.xxx + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);
  return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
}
vec3 softLight(vec3 a, vec3 b) { return (1.0 - 2.0 * b) * a * a + 2.0 * b * a; }
vec3 screenB(vec3 a, vec3 b) { return 1.0 - (1.0 - a) * (1.0 - b); }
bool isLens(float n) { return abs(u_lens - n) < 0.5; }

vec3 sampA(vec2 uv) {
  if (u_mirror > 0.5) uv.x = 1.0 - uv.x;
  return texture2D(u_src, clamp(u_crop.xy + uv * u_crop.zw, 0.001, 0.999)).rgb;
}
vec3 sampB(vec2 uv) {
  if (u_mirrorB > 0.5) uv.x = 1.0 - uv.x;
  return texture2D(u_srcB, clamp(u_cropB.xy + uv * u_cropB.zw, 0.001, 0.999)).rgb;
}
vec3 srcAt(vec2 uv) {
  vec3 a = sampA(uv);
  if (u_two > 0.5 && u_two < 1.5 && u_hasB > 0.5) {
    vec3 b = sampB(uv);
    float w = 0.55 + 0.45 * u_deg;          // degree = weight of the first exposure
    vec3 blended = screenB(a * 0.8, b * 0.8 * w);
    a = mix(a, blended, u_ghost);
  }
  return a;
}

void main() {
  vec2 uv = v_uv;
  float d = u_deg;
  float aspect = u_res.x / u_res.y;
  vec2 c = (uv - 0.5) * vec2(aspect, 1.0);
  float rMax = length(vec2(aspect, 1.0)) * 0.5;
  float r = length(c);
  float rn = r / rMax;              // 0 at centre, 1 at the corners
  float lensShade = 1.0;
  float monoMask = 0.0;
  float s1 = fract(u_seed * 7.13);
  float s2 = fract(u_seed * 3.71);

  // ---- Lens geometry ----
  if (isLens(3.0)) {                // fisheye
    float k = 1.0 + 0.6 * d;
    float sr = pow(rn, k) * (1.0 + 0.35 * d);
    vec2 dir = r > 0.0 ? c / r : vec2(0.0);
    uv = dir * sr * rMax / vec2(aspect, 1.0) + 0.5;
    float circ = min(aspect, 1.0) * 0.5 / rMax;
    lensShade = mix(1.0, 1.0 - smoothstep(circ * 0.92, circ * 1.18, rn), d);
  } else if (isLens(4.0)) {         // kaleidoscope: degree sets the number of segments
    float segs = floor(3.0 + d * 7.0) * 2.0;
    float seg = 2.0 * PI / segs;
    float ang = mod(atan(c.y, c.x) + PI / 2.0, seg);
    ang = abs(ang - seg * 0.5);
    uv = vec2(cos(ang), sin(ang)) * r * 0.85 / vec2(aspect, 1.0) + 0.5;
  } else if (isLens(5.0)) {         // mirror
    if (uv.x > 0.5) uv.x = 1.0 - uv.x;
  } else if (isLens(9.0)) {         // tunnel
    float lr = log2(max(r, 1.0e-4) / rMax);
    float f = fract(lr * (0.6 + 1.2 * d));
    float sr = rMax * exp2(f - 1.0) * 1.6;
    vec2 dir = r > 0.0 ? c / r : vec2(0.0);
    uv = (dir * sr) / vec2(aspect, 1.0) + 0.5;
    lensShade = 0.7 + 0.3 * f;
  }

  // ---- Sampling ----
  vec3 col;
  if (isLens(18.0)) {
    // UVs start at the top left in both the finder and the saved image.
    vec2 halfUV = vec2(uv.x, fract(uv.y * 2.0));
    col = (uv.y < 0.5 && u_hasB > 0.5) ? sampB(halfUV) : sampA(halfUV);
    float gap = 0.004 + 0.006 * d;
    if (abs(uv.y - 0.5) < gap) col = vec3(0.06);
  } else {
    col = srcAt(uv);
  }

  if (isLens(2.0) || isLens(11.0)) {   // soft focus / soft glow
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 12; i++) {
      float a = float(i) / 12.0 * 2.0 * PI;
      vec2 o = vec2(cos(a), sin(a) * aspect) * (0.01 + 0.012 * d);
      acc += srcAt(uv + o) + srcAt(uv + o * 2.2);
    }
    acc /= 24.0;
    if (isLens(2.0)) {
      float k = clamp(d * 1.3, 0.0, 1.0);
      col = mix(col, screenB(col, acc * 0.85), 0.55 * k);
      col = mix(col, acc, 0.3 * k);
    } else {
      vec3 hl = max(acc - 0.5, 0.0) * 2.4;
      col = screenB(col, (hl * vec3(1.0, 0.92, 0.84) + acc * 0.18) * (0.4 + 0.9 * d));
      col = mix(col, acc, 0.12 * d);
    }
  } else if (isLens(12.0) || isLens(13.0)) {   // blur / mono blur: sharp centre, soft edges
    float amt = smoothstep(0.12, 0.85, rn) * (0.3 + 0.9 * d);
    if (amt > 0.001) {
      vec3 acc = col;
      for (int i = 0; i < 12; i++) {
        float a = float(i) / 12.0 * 2.0 * PI;
        vec2 o = vec2(cos(a), sin(a) * aspect) * 0.03 * amt;
        acc += srcAt(uv + o) + srcAt(uv + o * 0.5);
      }
      col = acc / 25.0;
    }
    if (isLens(13.0)) monoMask = smoothstep(0.18, 0.6, rn) * clamp(0.4 + d, 0.0, 1.0);
  } else if (isLens(8.0)) {         // radial zoom blur
    vec3 acc = vec3(0.0);
    vec2 toC = vec2(0.5) - uv;
    for (int i = 0; i < 14; i++) acc += srcAt(uv + toC * (float(i) / 13.0) * 0.26 * d * rn);
    col = acc / 14.0;
  } else if (isLens(10.0)) {        // close-up: soft edges
    float amt = smoothstep(0.35, 0.95, rn) * d;
    if (amt > 0.001) {
      vec3 acc = col;
      for (int i = 0; i < 12; i++) {
        float a = float(i) / 12.0 * 2.0 * PI;
        acc += srcAt(uv + vec2(cos(a), sin(a) * aspect) * 0.024 * amt);
      }
      col = acc / 13.0;
    }
  } else if (isLens(14.0)) {        // colour shift: RGB channels pull apart
    vec2 off = (uv - 0.5) * 0.04 * d + vec2(0.006 * d, 0.0);
    col = vec3(srcAt(uv + off).r, col.g, srcAt(uv - off).b);
  } else if (isLens(16.0)) {        // light prism: a refracted ghost of the scene
    vec3 g1 = srcAt(uv + vec2(0.07, 0.025) * d);
    vec3 g2 = srcAt(uv - vec2(0.05, 0.02) * d);
    col = screenB(col, (g1 * vec3(1.0, 0.35, 0.6) + g2 * vec3(0.3, 0.7, 1.0)) * 0.22 * d);
  }

  // Red scatter around bright sources on tungsten stock.
  if (u_halation > .5) {
    float glow = 0.0;
    for (int i=0; i<12; i++) {
      float a = float(i)*2.4;
      vec2 delta = vec2(cos(a),sin(a)*aspect)*(.003+.0016*float(i));
      glow += smoothstep(.79,.99,luma(srcAt(uv+delta)));
    }
    col += vec3(.40,.051,.019)*(glow/12.0)*(1.0-smoothstep(.55,.94,luma(col)));
  }
  // ---- Colour pipeline ----
  col *= exp2(u_exposure);
  col.r *= 1.0 + u_temp * 0.22 + u_tint * 0.05;
  col.b *= 1.0 - u_temp * 0.22 + u_tint * 0.05;
  col.g *= 1.0 - u_tint * 0.16;

  if (u_flash > 0.0) {
    float fall = 1.0 - smoothstep(0.0, 1.05, rn);
    col = col * (1.0 + u_flash * 0.55 * fall) + u_flash * 0.05 * fall;
    col *= 1.0 - u_flash * 0.22 * (1.0 - fall);
    col = mix(col, col * u_gel * 1.25 + u_gel * 0.06, u_flash * (0.35 + 0.45 * fall) * step(0.01, 3.0 - (u_gel.r + u_gel.g + u_gel.b)));
  }

  // Compress the brightest channels smoothly without reversing their values.
  vec3 excess = max(col - 0.82, 0.0);
  col = min(col, 0.82) + 0.18 * (1.0 - exp(-excess / 0.18));
  col = clamp(col, 0.0, 1.0);

  vec3 lin = (col - 0.5) * u_contrast + 0.5;
  vec3 sc = col * col * (3.0 - 2.0 * col);
  col = clamp(mix(lin, mix(col, sc, clamp(u_contrast - 1.0, 0.0, 1.0)), 0.5), 0.0, 1.0);

  float l = luma(col);
  if (u_profile > 0.5) {
    // Separate dye response for warm skin, foliage and blue skies.
    vec3 h = rgb2hsv(col);
    float green = 1.0 - smoothstep(.0,.20,abs(h.x-.315));
    float blue = 1.0 - smoothstep(.0,.165,abs(h.x-.586));
    float skin = (1.0-smoothstep(.018,.095,abs(h.x-.075))) * smoothstep(.16,.51,h.z);
    h.x = fract(h.x + dot(vec2(green,blue),u_hues.xy)/360.0);
    col = hsv2rgb(h);
    float y = u_mono > .5 ? dot(col,u_weights) : luma(col);
    float t = 2.0*y-1.0;
    float mid = max(0.0,1.0-t*t);
    float low = mid*max(-t,0.0)*2.6;
    float high = mid*max(t,0.0)*2.6;
    float value = y + dot(u_curve,vec4(low,mid*mid,high,(1.0-y)*(1.0-y)));
    float sat = u_saturation + skin*u_hues.z;
    vec3 tint = u_shadows*low + u_lights*high;
    col = vec3(value) + (col-vec3(y))*sat + tint;
    if (u_mono > .5) col = vec3(value);
    col = clamp(col,0.0,1.0);
  }
  else col = clamp(mix(vec3(l), col, u_saturation), 0.0, 1.0);

  if (isLens(6.0)) {                // partial colour
    vec3 hsv = rgb2hsv(col);
    float dd = abs(hsv.x - u_partialHue);
    dd = min(dd, 1.0 - dd);
    float keep = (1.0 - smoothstep(0.03 + 0.05 * d, 0.06 + 0.09 * d, dd)) * smoothstep(0.12, 0.3, hsv.y);
    l = luma(col);
    col = mix(vec3(l), mix(vec3(l), col, 1.35), keep);
  }

  if (u_split > 0.0) {
    l = luma(col);
    vec3 tone = mix(u_shadowCol, u_highCol, smoothstep(0.1, 0.9, l));
    col = mix(col, softLight(col, tone), u_split);
  }

  col = mix(vec3(u_fade), vec3(1.0 - u_fade * 0.35), col);

  vec3 sep = vec3(dot(col, vec3(0.393, 0.769, 0.189)), dot(col, vec3(0.349, 0.686, 0.168)), dot(col, vec3(0.272, 0.534, 0.131)));
  col = mix(col, min(sep, 1.0), u_sepia);
  col = mix(col, vec3(luma(col)), max(u_mono, monoMask));

  // ---- Light effects ----
  if (u_leak > 0.0) {
    vec2 p1 = vec2(-0.05, 0.15 + 0.6 * s1);
    vec2 p2 = vec2(1.08, 0.2 + 0.6 * s2);
    float d1 = length((uv - p1) * vec2(aspect, 1.0));
    float d2 = length((uv - p2) * vec2(aspect, 1.0));
    vec3 leak = vec3(1.0, 0.42, 0.12) * exp(-d1 * 3.2) * 1.1 + vec3(1.0, 0.25, 0.45) * exp(-d2 * 4.5) * 0.7;
    leak += vec3(1.0, 0.75, 0.4) * exp(-abs(v_uv.y - (0.2 + 0.6 * s2)) * 14.0) * 0.25;
    col = screenB(col, leak * u_leak);
  }
  if (isLens(15.0)) {               // colour gradient wash
    vec3 g0 = hsv2rgb(vec3(fract(0.9 + s1 * 0.3), 0.55, 1.0));
    vec3 g1 = hsv2rgb(vec3(fract(0.55 + s2 * 0.3), 0.55, 1.0));
    vec3 grad = mix(g0, g1, clamp(v_uv.y * 0.75 + v_uv.x * 0.25, 0.0, 1.0));
    col = mix(col, softLight(col, grad), 0.85 * d);
    col = mix(col, screenB(col, grad * 0.35), 0.6 * d);
  }
  if (isLens(16.0)) {               // light prism: rainbow refraction band
    vec2 dir = normalize(vec2(1.0, 0.55));
    float t = dot((v_uv - 0.5) * vec2(aspect, 1.0), dir) - (s1 - 0.5) * 0.5;
    float band = exp(-pow(t / (0.07 + 0.05 * d), 2.0));
    vec3 rainbow = hsv2rgb(vec3(fract(t * 3.0 + 0.1), 0.75, 1.0));
    col = screenB(col, rainbow * band * 0.6 * d);
  }
  if (isLens(17.0)) {               // beam flare: anamorphic streak, glow and ghosts
    vec2 p0 = vec2(0.22 + 0.56 * s1, 0.16 + 0.12 * s2);
    vec2 q = (v_uv - p0) * vec2(aspect, 1.0);
    float core = exp(-length(q) * 9.0);
    float streak = exp(-abs(q.y) * 70.0) * exp(-abs(q.x) * 1.4);
    vec2 bd = normalize(vec2(0.5, 1.0));
    float perp = abs(q.x * bd.y - q.y * bd.x);
    float along = dot(q, bd);
    float beam = exp(-perp * 9.0) * smoothstep(-0.05, 0.12, along) * exp(-along * 1.1) * 0.4;
    vec3 fl = vec3(1.0, 0.93, 0.82) * core * 1.3 + vec3(0.55, 0.75, 1.0) * streak * 0.9;
    for (int i = 1; i < 5; i++) {
      vec2 pos = mix(p0, vec2(1.0) - p0, float(i) / 4.0);
      float dist = length((v_uv - pos) * vec2(aspect, 1.0));
      float rad = 0.02 + 0.018 * float(i);
      fl += vec3(0.45, 0.4, 1.0) * (1.0 - smoothstep(rad * 0.7, rad, dist)) * 0.12;
    }
    fl += vec3(1.0, 0.85, 0.6) * beam;
    col = screenB(col, fl * (0.35 + 0.8 * d));
  }

  col *= 1.0 - clamp(u_vignette, 0.0, 1.2) * smoothstep(0.35, 1.1, rn);
  // Reflective film has a finite black point and a paper-limited white.
  // Keep monochrome neutral, with a faint cyan toe on colour stock.
  float density = 1.0 - smoothstep(0.0, 0.46, luma(col));
  float colour = 1.0 - max(u_mono, monoMask);
  col = 0.038 + 0.95 * col;
  col += (1.0-u_profile) * colour * density * vec3(-0.009, 0.018, 0.022);
  col *= lensShade;

  // Canvas film: woven texture.
  if (u_canvas > 0.0) {
    vec2 tp = v_uv * vec2(aspect, 1.0) * 150.0 * PI;
    float weave = sin(tp.x) * sin(tp.y + sin(tp.x * 0.5) * 0.8);
    col *= 1.0 - u_canvas * 0.07 * (0.5 + 0.5 * weave);
    col += u_canvas * 0.025 * hash(floor(v_uv * u_res * 0.5));
  }

  // Mix fine and clustered grain, tapering towards the ends of the scale.
  vec2 grainPos = v_uv * u_res + u_seed * 101.0;
  float n = hash(floor(grainPos)) - 0.5;
  n += 0.45 * (hash(floor(grainPos * 0.46)) - 0.5);
  float tone = clamp(luma(col), 0.0, 1.0);
  col += n * u_grain * (0.42 + 2.1 * tone * (1.0 - tone));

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
    const f1 = (name, v) => { if (u[name]) gl.uniform1f(u[name], v); };
    f1('u_flipY', flipY ? 1 : 0);
    gl.uniform4fv(u.u_crop, p.crop);
    if (u.u_cropB) gl.uniform4fv(u.u_cropB, p.cropB || [0, 0, 1, 1]);
    f1('u_mirror', p.mirror ? 1 : 0);
    f1('u_mirrorB', p.mirrorB ? 1 : 0);
    f1('u_two', p.two || 0);
    f1('u_hasB', p.hasB ? 1 : 0);
    f1('u_ghost', p.ghost ?? 1);
    f1('u_lens', LENS_CODE[p.lens] ?? 0);
    f1('u_deg', p.deg ?? 0.75);
    if (u.u_res) gl.uniform2f(u.u_res, w, h);
    f1('u_seed', p.seed || 0.5);
    f1('u_exposure', p.exposure);
    f1('u_contrast', p.contrast);
    f1('u_saturation', p.saturation);
    f1('u_temp', p.temp);
    f1('u_tint', p.tint);
    f1('u_fade', p.fade);
    f1('u_sepia', p.sepia);
    f1('u_mono', p.mono);
    f1('u_grain', p.grain);
    f1('u_profile', p.curve ? 1 : 0);
    f1('u_halation', p.halation || 0);
    if (p.curve) {
      gl.uniform4fv(u.u_curve,p.curve);
      gl.uniform3fv(u.u_hues,p.hues);
      gl.uniform3fv(u.u_shadows,p.shadows);
      gl.uniform3fv(u.u_lights,p.lights);
      if (p.weights) gl.uniform3fv(u.u_weights,p.weights);
    }
    f1('u_vignette', p.vignette);
    f1('u_split', p.split);
    f1('u_canvas', p.canvas || 0);
    if (u.u_shadowCol) gl.uniform3fv(u.u_shadowCol, p.shadow);
    if (u.u_highCol) gl.uniform3fv(u.u_highCol, p.highlight);
    f1('u_partialHue', p.partialHue || 0);
    f1('u_flash', p.flash || 0);
    if (u.u_gel) gl.uniform3fv(u.u_gel, p.gel || [1, 1, 1]);
    f1('u_leak', p.leak || 0);
  }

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
