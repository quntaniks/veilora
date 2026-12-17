import { EARTH_DAY_URI, EARTH_NIGHT_URI } from '@/constants/earthTextures';
import { COUNTRY_PIN_COORDS } from '@/constants/worldSvg';

const PIN_COORDS_JSON = JSON.stringify(COUNTRY_PIN_COORDS);

export function buildOrbitalGlobeHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<style>
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: radial-gradient(circle at 50% 50%, #091322 0%, #05080f 70%, #03050a 100%);
    font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
    user-select: none;
    -webkit-user-select: none;
    touch-action: none;
  }
  .stars {
    position: fixed;
    inset: 0;
    pointer-events: none;
    opacity: 0.35;
    background-image:
      radial-gradient(1px 1px at 14% 22%, #bfeaff 100%, transparent),
      radial-gradient(1px 1px at 31% 74%, #9ad9ff 100%, transparent),
      radial-gradient(1.5px 1.5px at 78% 18%, #ffffff 100%, transparent),
      radial-gradient(1px 1px at 85% 63%, #bfeaff 100%, transparent),
      radial-gradient(1px 1px at 56% 12%, #d8f3ff 100%, transparent),
      radial-gradient(1px 1px at 22% 48%, #ffffff 100%, transparent),
      radial-gradient(1.2px 1.2px at 66% 84%, #9ad9ff 100%, transparent),
      radial-gradient(1px 1px at 91% 38%, #ffffff 100%, transparent),
      radial-gradient(1px 1px at 8% 82%, #bfeaff 100%, transparent);
  }
  .orbit {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
    touch-action: none;
  }
  .orbit-earth {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    border-radius: 50%;
    box-shadow:
      0 0 2px 1px #93efff,
      0 0 12px 2px #0eb4ff80,
      0 0 42px 5px #0281c84d;
  }
  .orbit-earth canvas,
  .orbit > canvas {
    display: block;
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  .orbit-earth canvas {
    border-radius: 50%;
  }
  .orbit-pin:not([style]),
  .orbit-pin[hidden] {
    visibility: hidden;
    pointer-events: none;
  }
  .orbit-pin {
    padding: 0;
    position: absolute;
    top: 0;
    left: 0;
    width: 28px;
    height: 28px;
    background: transparent;
    border: none;
    border-radius: 50%;
    color: #afe9ff;
    cursor: pointer;
    z-index: 1;
  }
  .orbit-pin::before,
  .orbit-pin::after {
    content: '';
    position: absolute;
    border-radius: 50%;
    inset: 10px;
    background: currentColor;
    box-shadow: 0 0 0 2px #061a2e, 0 0 9px #36bfff;
  }
  .orbit-pin::after {
    inset: 6px;
    box-shadow: none;
    background: transparent;
    border: 1px solid currentColor;
    opacity: 0.34;
  }
  .orbit-pin.start,
  .orbit-pin.destination {
    z-index: 2;
    color: #48ffcf;
  }
  .orbit-pin.pending {
    color: #ffd274;
  }
  .orbit-pin.start::before,
  .orbit-pin.destination::before {
    inset: 8px;
    box-shadow: 0 0 0 2px #082330, 0 0 14px 4px currentColor;
  }
  .orbit-pin span {
    display: none;
    pointer-events: none;
    position: absolute;
    left: 50%;
    bottom: 32px;
    transform: translateX(-50%);
    font-size: 11px;
    font-weight: 600;
    line-height: 16px;
    color: #f0faff;
    background: #071420ed;
    padding: 4px 9px;
    border: 1px solid #95dfff40;
    white-space: nowrap;
    border-radius: 8px;
    max-width: 132px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .orbit-pin.start span,
  .orbit-pin.destination span {
    display: block;
  }
  .orbit-pin.label-left span {
    left: auto;
    right: 0;
    transform: none;
  }
  .orbit-pin.label-below span {
    bottom: auto;
    top: 32px;
  }
  .orbit-pin.start:not(.label-below) span {
    top: 32px;
    bottom: auto;
  }
  @keyframes orbital-pulse {
    0% { transform: scale(1); opacity: 0.65; }
    100% { transform: scale(2.4); opacity: 0; }
  }
  .animate .orbit-pin.start::after,
  .animate .orbit-pin.destination::after {
    animation: orbital-pulse 2.4s ease-out infinite;
  }
  .animate .orbit-pin.pending::after {
    animation-duration: 1.1s;
  }
  .edge-top, .edge-bottom {
    position: fixed;
    left: 0;
    right: 0;
    height: 22px;
    pointer-events: none;
    z-index: 4;
  }
  .edge-top { top: 0; background: linear-gradient(to bottom, var(--edge, #121316), transparent); }
  .edge-bottom { bottom: 0; background: linear-gradient(to top, var(--edge, #121316), transparent); }
</style>
</head>
<body class="animate">
  <div class="stars"></div>
  <div class="orbit" id="stage">
    <div class="orbit-earth" id="earth"></div>
    <canvas id="overlay"></canvas>
    <div id="pins"></div>
  </div>
  <div class="edge-top"></div>
  <div class="edge-bottom"></div>
<script>
(() => {
  const RAW_COORDS = ${PIN_COORDS_JSON};
  const DAY_URI = ${JSON.stringify(EARTH_DAY_URI)};
  const NIGHT_URI = ${JSON.stringify(EARTH_NIGHT_URI)};

  const pi = Math.PI;
  const clamp = (n, low, high) => Math.max(low, Math.min(n, high));
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const geo = (p) => ({ lon: (p.x / 1538.434 - 0.5) * 2 * pi, lat: (0.5 - p.y / 700) * pi });
  const points = Object.fromEntries(Object.entries(RAW_COORDS).map(([code, p]) => [code, geo(p)]));
  const names = typeof Intl !== 'undefined' && Intl.DisplayNames ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;

  function project(p, view) {
    const cos = Math.cos(p.lat), delta = p.lon - view.lon;
    const north = Math.sin(p.lat), front = cos * Math.cos(delta);
    return {
      x: cos * Math.sin(delta),
      y: front * Math.sin(view.lat) - north * Math.cos(view.lat),
      z: front * Math.cos(view.lat) + north * Math.sin(view.lat),
    };
  }
  function unproject(x, y, view) {
    const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
    return {
      lon: wrap(view.lon + Math.atan2(x, z * Math.cos(view.lat) + y * Math.sin(view.lat))),
      lat: Math.asin(clamp(z * Math.sin(view.lat) - y * Math.cos(view.lat), -1, 1)),
    };
  }
  function anchorZoom(point, x, y) {
    const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
    const lat = clamp(Math.asin(clamp(Math.sin(point.lat) / Math.hypot(y, z), -1, 1)) + Math.atan2(y, z), -1.55, 1.55);
    return { lat, lon: wrap(point.lon - Math.atan2(x, z * Math.cos(lat) + y * Math.sin(lat))) };
  }
  function flight(a, b) {
    const delta = wrap(b.lon - a.lon);
    const east = Math.sin(delta) * Math.cos(b.lat);
    const north = Math.cos(a.lat) * Math.sin(b.lat) - Math.sin(a.lat) * Math.cos(b.lat) * Math.cos(delta);
    const angle = Math.atan2(Math.hypot(east, north), project(b, a).z);
    const heading = Math.atan2(east, north);
    return (t) => {
      const d = angle * t;
      const lat = Math.asin(clamp(Math.sin(a.lat) * Math.cos(d) + Math.cos(a.lat) * Math.sin(d) * Math.cos(heading), -1, 1));
      return {
        lat,
        lon: wrap(a.lon + Math.atan2(Math.sin(heading) * Math.sin(d) * Math.cos(a.lat), Math.cos(d) - Math.sin(a.lat) * Math.sin(lat))),
      };
    };
  }

  const fragment = \`
    precision highp float;
    uniform sampler2D sunlight, darkness;
    uniform vec2 center;
    uniform float size;
    void main(){
      vec2 p=2.*gl_FragCoord.xy/size-1.;
      float r=length(p);
      if(r>1.) {gl_FragColor=vec4(0.);return;}
      float z=sqrt(max(0.,1.-r*r));
      float c=cos(center.y),s=sin(center.y);
      vec2 uv=vec2(.5+(center.x+atan(p.x,z*c-p.y*s))/6.2831853,.5-asin(clamp(z*s+p.y*c,-1.,1.))/3.14159265);
      vec3 land=texture2D(sunlight,uv).rgb;
      vec3 night=texture2D(darkness,uv).rgb;
      vec3 n=vec3(p,z);
      float light=smoothstep(-.32,.75,dot(n,normalize(vec3(-.65,.85,.16))));
      vec3 lit=land*vec3(.82,.98,1.08)+vec3(.0,.035,.07);
      vec3 dark=night*vec3(.86,.90,1.)+land*.13+vec3(.005,.024,.047);
      vec3 color=mix(dark,lit,light);
      float rim=pow(1.-z,3.);
      color+=vec3(.08,.6,1.)*rim*(.56+light)+vec3(.35,.86,1.)*pow(1.-z,12.);
      gl_FragColor=vec4(color,1.-smoothstep(1.-2./size,1.,r));
    }\`;

  function hardware(gl, images) {
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, 'attribute vec2 v; void main(){gl_Position=vec4(v,0.,1.);}'],
      [gl.FRAGMENT_SHADER, fragment],
    ]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      throw new Error('shader');
    }
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, 'v');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    images.forEach((image, i) => {
      const texture = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.uniform1i(gl.getUniformLocation(program, i ? 'darkness' : 'sunlight'), i);
    });
    const center = gl.getUniformLocation(program, 'center');
    const size = gl.getUniformLocation(program, 'size');
    return {
      accelerated: true,
      draw(view, width) {
        if (gl.canvas.width !== width) gl.canvas.width = gl.canvas.height = width;
        gl.viewport(0, 0, width, width);
        gl.uniform2f(center, view.lon, view.lat);
        gl.uniform1f(size, width);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
  }

  function software(canvas, image) {
    const source = document.createElement('canvas');
    source.width = 1024;
    source.height = 512;
    const context = source.getContext('2d');
    context.drawImage(image, 0, 0, 1024, 512);
    const pixels = new Uint32Array(context.getImageData(0, 0, 1024, 512).data.buffer);
    const side = 320;
    canvas.width = canvas.height = side;
    const ctx = canvas.getContext('2d');
    const frame = ctx.createImageData(side, side);
    const output = new Uint32Array(frame.data.buffer);
    let rendered = '';
    return {
      accelerated: false,
      draw(view) {
        const key = view.lon.toFixed(2) + ',' + view.lat.toFixed(2);
        if (key === rendered) return;
        rendered = key;
        const c = Math.cos(view.lat), s = Math.sin(view.lat), half = side / 2;
        for (let y = 0; y < side; y++) {
          const ny = 1 - y / half;
          for (let x = 0; x < side; x++) {
            const nx = x / half - 1;
            const r2 = nx * nx + ny * ny;
            if (r2 > 1) { output[y * side + x] = 0; continue; }
            const nz = Math.sqrt(1 - r2);
            const lon = wrap(view.lon + Math.atan2(nx, nz * c - ny * s));
            const lat = Math.asin(clamp(nz * s + ny * c, -1, 1));
            const u = Math.min(1023, Math.floor((0.5 + lon / (2 * pi)) * 1024));
            const v = Math.min(511, Math.floor((0.5 - lat / pi) * 512));
            const sample = pixels[v * 1024 + u];
            const shade = 0.25 + 0.75 * clamp((nz * 0.4 + ny * 0.5 - nx * 0.5 + 0.35) / 1.1, 0, 1);
            const glow = Math.pow(1 - nz, 3);
            const red = Math.min(255, Math.round((sample & 255) * shade + 24 * glow));
            const green = Math.min(255, Math.round(((sample >> 8) & 255) * shade + 140 * glow));
            const blue = Math.min(255, Math.round(((sample >> 16) & 255) * shade + 245 * glow));
            output[y * side + x] = (255 << 24) | (blue << 16) | (green << 8) | red;
          }
        }
        ctx.putImageData(frame, 0, 0);
      },
    };
  }

  function earthSurface(container, images) {
    const canvas = document.createElement('canvas');
    container.replaceChildren(canvas);
    try {
      const gl = canvas.getContext('webgl', { alpha: true, antialias: true });
      if (gl) return hardware(gl, images);
    } catch {}
    return software(canvas, images[0]);
  }

  const host = document.getElementById('stage');
  const planet = document.getElementById('earth');
  const canvas = document.getElementById('overlay');
  const pinsRoot = document.getElementById('pins');
  const ctx = canvas.getContext('2d');

  let path = null;
  let home = { lon: 1.83, lat: 0.48 };
  let view = { lon: 1.23, lat: 0.24 };
  let target = { ...home };
  let samples = [];
  let mode = 'preview';
  let hasEndpoint = false;
  let reducedMotion = false;
  let surface = null;
  let raf = 0;
  let previous = 0;
  let elapsed = 0;
  let dirty = true;
  let width = 1;
  let height = 1;
  let radius = 1;
  let zoom = 1;
  let desiredZoom = 1;
  let manual = false;
  let lastPair = '';
  let markers = [];

  function screen(p, altitude = 1) {
    const n = project(p, view);
    return {
      x: width / 2 + radius * n.x * altitude,
      y: height / 2 + radius * n.y * altitude,
      visible: n.z >= 0 || (1 - n.z * n.z) * altitude * altitude > 1,
    };
  }

  function drawRoute() {
    ctx.clearRect(0, 0, width, height);
    if (!path) return;
    const live = mode === 'live', preview = mode === 'preview';
    const color = live ? '#50ffd3' : preview ? '#9ae6ff' : '#ffd077';
    const position = (p, t) => screen(p, 1 + 0.115 * Math.sin(pi * t));
    ctx.beginPath();
    let pen = false;
    const progress = reducedMotion ? 1 : Math.min(1, elapsed / 820);
    for (let i = 0; i <= 80 * progress; i++) {
      const p = position(samples[i], i / 80);
      if (p.visible) {
        if (pen) ctx.lineTo(p.x, p.y);
        else ctx.moveTo(p.x, p.y);
      }
      pen = p.visible;
    }
    ctx.setLineDash(preview ? [5, 6] : []);
    ctx.lineDashOffset = reducedMotion ? 0 : -elapsed / 64;
    ctx.lineCap = 'round';
    ctx.strokeStyle = color + '33';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();
    if (preview || reducedMotion) return;
    for (const phase of [0, 0.5]) {
      const t = (elapsed / (live ? 3300 : 2100) + phase) % 1;
      const p = position(path(t), t);
      if (!p.visible || t > progress) continue;
      for (const r of [11, 6, 2.7]) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, pi * 2);
        ctx.fillStyle = r < 3 ? 'white' : color + (r > 6 ? '29' : '88');
        ctx.fill();
      }
    }
  }

  function wake() {
    if (!raf && surface) raf = requestAnimationFrame(tick);
  }

  let dragActive = false;
  function tick(now) {
    raf = 0;
    if (!surface) return;
    const dt = previous ? Math.min(65, now - previous) : 16;
    if (!dirty && dt < 28) { wake(); return; }
    previous = now;
    elapsed += dt;
    const still = reducedMotion || !surface.accelerated;
    const idle = !manual && !still && !hasEndpoint;
    if (idle) target.lon = wrap(target.lon + dt * 0.000037);
    const delta = wrap(target.lon - view.lon);
    const moving = Math.abs(delta) + Math.abs(target.lat - view.lat) + Math.abs(zoom - desiredZoom) > 0.00008;
    if (moving || dirty) {
      const blend = still || dragActive ? 1 : 1 - Math.exp(-dt / 155);
      view.lon = wrap(view.lon + delta * blend);
      view.lat += (target.lat - view.lat) * blend;
      zoom += (desiredZoom - zoom) * blend;
      radius = Math.min(width, height) * 0.44 * zoom;
      const diameter = radius * 2;
      planet.style.width = planet.style.height = diameter + 'px';
      surface.draw(view, Math.min(960, Math.max(128, 128 * Math.ceil((diameter * Math.min(devicePixelRatio || 1, 1.5)) / 128))));
      for (const marker of markers) {
        const geoPoint = points[marker.dataset.country || ''];
        if (!geoPoint) continue;
        const p = screen(geoPoint);
        marker.hidden = !p.visible || p.x < 0 || p.x > width || p.y < 0 || p.y > height;
        if (!marker.hidden) {
          marker.style.transform = 'translate3d(' + (p.x - 14) + 'px,' + (p.y - 14) + 'px,0)';
          marker.classList.toggle('label-left', p.x > width - 130);
          marker.classList.toggle('label-below', p.y < 46);
        }
      }
      dirty = false;
    }
    if (path) drawRoute();
    if (!reducedMotion && (idle || path || (moving && !still))) wake();
  }

  function resize() {
    width = host.clientWidth || 1;
    height = host.clientHeight || 1;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    dirty = true;
    wake();
  }

  function reset() {
    manual = false;
    target = { ...home };
    desiredZoom = 1;
    dirty = true;
    wake();
  }

  // Touch drag, pinch zoom, and double-tap reset
  let touchMode = null;
  let lastTap = 0;
  host.addEventListener('touchstart', (e) => {
    if (e.target.closest && e.target.closest('button')) return;
    if (e.touches.length === 1) {
      const now = Date.now();
      if (now - lastTap < 280) {
        lastTap = 0;
        reset();
        return;
      }
      lastTap = now;
      dragActive = true;
      manual = true;
      target = { ...view };
      touchMode = { type: 'drag', x: e.touches[0].clientX, y: e.touches[0].clientY };
    } else if (e.touches.length === 2) {
      dragActive = true;
      manual = true;
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      touchMode = { type: 'pinch', dist: Math.hypot(dx, dy) || 1, zoom: desiredZoom };
    }
  }, { passive: true });

  host.addEventListener('touchmove', (e) => {
    if (!touchMode) return;
    if (touchMode.type === 'drag' && e.touches.length === 1) {
      const t = e.touches[0];
      target.lon = wrap(target.lon - (t.clientX - touchMode.x) / radius);
      target.lat = clamp(target.lat + (t.clientY - touchMode.y) / radius, -1.55, 1.55);
      touchMode.x = t.clientX;
      touchMode.y = t.clientY;
      dirty = true;
      wake();
    } else if (touchMode.type === 'pinch' && e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy) || 1;
      desiredZoom = clamp(touchMode.zoom * (dist / touchMode.dist), 1, 3);
      dirty = true;
      wake();
    }
  }, { passive: true });

  host.addEventListener('touchend', (e) => {
    if (e.touches.length === 0) {
      dragActive = false;
      touchMode = null;
    } else if (e.touches.length === 1) {
      touchMode = { type: 'drag', x: e.touches[0].clientX, y: e.touches[0].clientY };
    }
  }, { passive: true });

  function renderPins(codes, origin, destination) {
    const frag = document.createDocumentFragment();
    for (const code of codes) {
      if (!points[code]) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.country = code;
      const selected = code === destination;
      const isOrigin = code === origin;
      btn.className = 'orbit-pin' + (selected ? ' destination ' + mode : isOrigin ? ' start' : '');
      const span = document.createElement('span');
      const label = (names && names.of(code)) || code;
      span.textContent = isOrigin && !selected ? 'You · ' + label : label;
      btn.appendChild(span);
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'pick', code }));
        }
      });
      frag.appendChild(btn);
    }
    pinsRoot.replaceChildren(frag);
    markers = Array.from(pinsRoot.querySelectorAll('[data-country]'));
  }

  window.__updateGlobe = (payload) => {
    const { origin = '', destination = '', state = 'preview', codes = [], reduced = false, edgeBg = '#121316' } = payload || {};
    document.documentElement.style.setProperty('--edge', edgeBg);
    reducedMotion = !!reduced;
    document.body.classList.toggle('animate', !reducedMotion);
    mode = state;
    const start = points[origin];
    const end = points[destination];
    hasEndpoint = !!(start || end);
    path = start && end && start !== end ? flight(start, end) : null;
    home = path ? path(0.5) : (end || start || { lon: 1.83, lat: 0.48 });
    samples = path ? Array.from({ length: 81 }, (_, i) => path(i / 80)) : [];
    const pairKey = origin + '-' + destination;
    if (lastPair !== pairKey) {
      reset();
      lastPair = pairKey;
    }
    elapsed = 0;
    ctx.clearRect(0, 0, width, height);
    const set = new Set(codes);
    if (points[origin]) set.add(origin);
    if (points[destination]) set.add(destination);
    renderPins(Array.from(set), origin, destination);
    dirty = true;
    wake();
  };

  const loadImage = (src) => new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = src;
  });

  window.addEventListener('resize', resize);
  Promise.all([loadImage(DAY_URI), loadImage(NIGHT_URI)]).then((images) => {
    surface = earthSurface(planet, images);
    resize();
  });
})();
</script>
</body>
</html>`;
}
