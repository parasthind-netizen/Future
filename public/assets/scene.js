// The moving 3D sunset behind the site: silk folds drifting across a purple sky,
// a low sun, and ridges that slide at different speeds so they read as depth.
// It is one small WebGL shader, drawn at half resolution. Colours come from the
// theme's stylesheet, so a new theme repaints it. Without WebGL the page keeps
// its plain gradient; people who ask for less motion get a still picture.

const VERTEX = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }';

const FRAGMENT = `
precision highp float;
uniform vec2 R;
uniform float T;
uniform vec3 cTop, cMid, cLow, cSun, cDeep;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; }
  return v;
}
// Long diagonal folds of silk, turning slowly.
float silk(vec2 p, float t) {
  p = mat2(0.84, -0.54, 0.54, 0.84) * p;
  float h = sin(p.x * 1.5 + 1.8 * sin(p.y * 0.8 + t * 0.10) + t * 0.06);
  h += 0.55 * sin(p.x * 2.6 - 1.2 * sin(p.y * 1.3 - t * 0.08) - t * 0.05);
  h += 0.25 * sin(p.y * 2.2 + p.x * 0.5 + t * 0.07);
  return h;
}

void main() {
  vec2 uv = gl_FragCoord.xy / R;
  float ar = R.x / R.y;
  vec2 p = vec2((uv.x - 0.5) * ar, uv.y);
  float t = T;
  float hz = 0.22;

  // Sky: warm at the horizon, purple above, deep at the top.
  vec3 col = mix(cLow, cMid, smoothstep(hz - 0.05, hz + 0.32, uv.y));
  col = mix(col, cTop, smoothstep(hz + 0.12, 1.0, uv.y));

  // Silk folds across the sky, lit by the low sun.
  vec2 sp = p * 2.2;
  float e = 0.01;
  float h0 = silk(sp, t);
  vec2 g = vec2(silk(sp + vec2(e, 0.0), t) - h0, silk(sp + vec2(0.0, e), t) - h0) / e;
  vec3 n = normalize(vec3(-g * 0.48, 1.0));
  vec3 L = normalize(vec3(0.0, -0.8, 0.6));
  float diff = clamp(dot(n, L), 0.0, 1.0);
  float spec = pow(clamp(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0, 1.0), 14.0);
  float up = smoothstep(hz + 0.02, hz + 0.26, uv.y);
  col *= mix(1.0, 0.42 + 0.95 * diff, up);
  col += mix(cLow, cSun, 0.4) * spec * 0.32 * up;

  // The sun, low and soft.
  float d = length(p - vec2(0.0, hz + 0.03));
  col += cSun * (0.5 * exp(-d * 7.5) + 0.14 * exp(-d * 2.6));
  col = mix(col, mix(cSun, vec3(1.0, 0.95, 0.88), 0.6), smoothstep(0.065, 0.058, d));

  // Ridges, far to near, drifting at different speeds.
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float far = 1.0 - fi / 3.0;
    float y0 = hz - 0.015 - fi * 0.065;
    float amp = 0.05 + fi * 0.045;
    float x = p.x * (1.3 + fi * 0.55) + t * (0.006 + fi * 0.012) + fi * 7.31;
    float ridge = y0 + amp * (fbm(vec2(x, fi * 3.7)) - 0.3);
    float m = smoothstep(ridge + 0.002, ridge - 0.002, uv.y);
    vec3 rc = mix(cDeep, mix(cMid, cLow, 0.5), 0.2 + 0.6 * far);
    rc = mix(rc, cLow, 0.35 * far * smoothstep(ridge - 0.12, ridge, uv.y));
    float rim = exp(-abs(ridge - uv.y) * 260.0) * (0.15 + 0.4 * far) * exp(-abs(p.x) * 1.2);
    col = mix(col, rc, m);
    col += cSun * rim * m;
  }

  col *= 1.0 - 0.22 * length(vec2((uv.x - 0.5) * 1.2, uv.y - 0.55));
  col += (hash(gl_FragCoord.xy + fract(t) * 37.0) - 0.5) * 0.02;
  gl_FragColor = vec4(col, 1.0);
}`;

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const SCALE = 0.5;

const hexToRgb = (value) => {
  const m = /^#([0-9a-f]{6})$/i.exec(value.trim());
  const n = m ? parseInt(m[1], 16) : 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
};
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

export const scene = (() => {
  let canvas = null;
  let gl = null;
  let u = null;
  let raf = 0;
  let frame = 0;
  let broken = false;
  const born = performance.now();

  function colours() {
    const css = getComputedStyle(document.documentElement);
    const v = (name) => hexToRgb(css.getPropertyValue(name));
    const bg = v('--ivory');
    const sun = v('--gold');
    const black = [0, 0, 0];
    return { cTop: mix(bg, black, 0.15), cMid: mix(bg, v('--violet'), 0.42), cLow: mix(v('--pink'), sun, 0.3), cSun: sun, cDeep: mix(bg, black, 0.35) };
  }

  function build() {
    canvas = document.createElement('canvas');
    canvas.id = 'scene';
    canvas.setAttribute('aria-hidden', 'true');
    gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
    if (!gl) throw new Error('No WebGL');
    const shader = (type, source) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    u = Object.fromEntries(['R', 'T', 'cTop', 'cMid', 'cLow', 'cSun', 'cDeep'].map((k) => [k, gl.getUniformLocation(program, k)]));
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); broken = true; stop(); canvas.remove(); canvas = null; });
    document.body.prepend(canvas);
    addEventListener('resize', size);
  }

  function size() {
    if (!canvas) return;
    canvas.width = Math.max(1, Math.round(innerWidth * SCALE));
    canvas.height = Math.max(1, Math.round(innerHeight * SCALE));
    gl.viewport(0, 0, canvas.width, canvas.height);
    if (!raf) draw(performance.now());
  }

  function draw(now) {
    gl.uniform2f(u.R, canvas.width, canvas.height);
    // Still pictures (less motion) show the same moment every time.
    gl.uniform1f(u.T, reduced.matches ? 40 : 30 + (now - born) / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function tick(now) {
    raf = requestAnimationFrame(tick);
    // Full speed on the landing pages; behind forms it is dimmed, so a third of the frames will do.
    if (!document.body.classList.contains('at-home') && frame++ % 3) return;
    draw(now);
  }

  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
  }

  function update() {
    const on = document.body.dataset.scene === 'on' && !broken;
    stop();
    if (!on) {
      canvas?.remove();
      canvas = null;
      return;
    }
    try {
      if (!canvas) build();
    } catch {
      broken = true;
      canvas?.remove();
      canvas = null;
      return;
    }
    const c = colours();
    for (const [k, v] of Object.entries(c)) gl.uniform3fv(u[k], v);
    size();
    draw(performance.now());
    if (!reduced.matches && !document.hidden) raf = requestAnimationFrame(tick);
  }

  document.addEventListener('visibilitychange', update);
  reduced.addEventListener('change', update);
  return { update };
})();
