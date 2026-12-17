import { useEffect, useRef, useState } from 'react';

import { COUNTRY_PIN_COORDS } from '../../../vpn-mobile/constants/worldSvg';

import { earthSurface, required } from './earthSurface';
import { anchorZoom, clamp, flight, geo, project, unproject, wrap, type Position } from './orbit';

const points = Object.fromEntries(Object.entries(COUNTRY_PIN_COORDS).map(([code, p]) => [code, geo(p)]));
const names = new Intl.DisplayNames(['en'], { type: 'region' });
const readImage = async (name: string) => {
  const image = new Image();
  image.src = '/earth/' + name + '.webp';
  await image.decode();
  return image;
};

interface Props {
  origin: string;
  destination: string;
  state: 'live' | 'pending' | 'preview';
  nodes: { code: string; name: string; servers: unknown[] }[];
  pick: (code: string) => void;
}

export function OrbitalGlobe({ origin, destination, state, nodes, pick }: Props) {
  const stage = useRef<HTMLDivElement>(null);
  const earth = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const sync = useRef<() => void>(() => {});
  const change = useRef<(a: string, b: string, s: Props['state']) => void>(() => {});
  const view = useRef<Position>({ lon: 1.23, lat: 0.24 });
  useEffect(() => {
    const host = required(stage.current),
      planet = required(earth.current),
      canvas = required(overlay.current);
    const ctx = required(canvas.getContext('2d'));
    let path: ReturnType<typeof flight> | null = null;
    let home = { lon: 1.83, lat: 0.48 };
    let samples: Position[] = [];
    let state: Props['state'] = 'preview';
    let hasEndpoint = false;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let surface: ReturnType<typeof earthSurface> | undefined;
    let stopped = false,
      visible = true,
      raf = 0,
      previous = 0,
      elapsed = 0,
      dirty = true;
    let width = 1,
      height = 1,
      radius = 1,
      zoom = 1,
      desiredZoom = 1;
    let target = { ...home };
    let drag: { id: number; x: number; y: number } | undefined;
    let manual = false;
    let markers: HTMLElement[] = [];
    const setMarkers = () => {
      markers = Array.from(host.querySelectorAll<HTMLElement>('[data-country]'));
      dirty = true;
      wake();
    };
    sync.current = setMarkers;
    const screen = (p: Position, altitude = 1) => {
      const n = project(p, view.current);
      return {
        x: width / 2 + radius * n.x * altitude,
        y: height / 2 + radius * n.y * altitude,
        visible: n.z >= 0 || (1 - n.z * n.z) * altitude * altitude > 1,
      };
    };
    function drawRoute() {
      ctx.clearRect(0, 0, width, height);
      if (!path) return;
      const live = state === 'live',
        preview = state === 'preview';
      const color = live ? '#50ffd3' : preview ? '#9ae6ff' : '#ffd077';
      const position = (p: Position, t: number) => screen(p, 1 + 0.115 * Math.sin(Math.PI * t));
      ctx.beginPath();
      let pen = false;
      const progress = motion.matches ? 1 : Math.min(1, elapsed / 820);
      for (let i = 0; i <= 80 * progress; i++) {
        const p = position(samples[i], i / 80);
        if (p.visible) {
          if (pen) ctx.lineTo(p.x, p.y);
          else ctx.moveTo(p.x, p.y);
        }
        pen = p.visible;
      }
      ctx.setLineDash(preview ? [5, 6] : []);
      ctx.lineDashOffset = motion.matches ? 0 : -elapsed / 64;
      ctx.lineCap = 'round';
      ctx.strokeStyle = color + '33';
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.stroke();
      if (preview || motion.matches) return;
      for (const phase of [0, 0.5]) {
        const t = (elapsed / (live ? 3300 : 2100) + phase) % 1;
        const p = position(path(t), t);
        if (!p.visible || t > progress) continue;
        for (const r of [11, 6, 2.7]) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fillStyle = r < 3 ? 'white' : color + (r > 6 ? '29' : '88');
          ctx.fill();
        }
      }
    }
    function wake() {
      if (!stopped && visible && !document.hidden && !raf && surface) raf = requestAnimationFrame(tick);
    }
    function tick(now: number) {
      raf = 0;
      if (stopped || !visible || document.hidden || !surface) return;
      const dt = Math.min(65, now - previous);
      if (!dirty && dt < 32) {
        wake();
        return;
      }
      previous = now;
      elapsed += dt;
      const still = motion.matches || !surface.accelerated;
      const camera = view.current;
      const idle = !manual && !still && !hasEndpoint && !host.matches(':hover,:focus-within');
      if (idle) target.lon = wrap(target.lon + dt * 0.000037);
      const delta = wrap(target.lon - camera.lon);
      const moving = Math.abs(delta) + Math.abs(target.lat - camera.lat) + Math.abs(zoom - desiredZoom) > 0.00008;
      if (moving || dirty) {
        const blend = still || drag ? 1 : 1 - Math.exp(-dt / 155);
        camera.lon = wrap(camera.lon + delta * blend);
        camera.lat += (target.lat - camera.lat) * blend;
        zoom += (desiredZoom - zoom) * blend;
        radius = Math.min(width, height) * 0.454 * zoom;
        const diameter = radius * 2;
        planet.style.width = planet.style.height = diameter + 'px';
        surface.draw(
          camera,
          Math.min(1080, Math.max(128, 128 * Math.ceil((diameter * Math.min(devicePixelRatio, 1.4)) / 128))),
        );
        for (const marker of markers) {
          const geoPoint = points[marker.dataset.country ?? ''];
          if (!geoPoint) continue;
          const p = screen(geoPoint);
          marker.hidden = !p.visible || p.x < 0 || p.x > width || p.y < 0 || p.y > height;
          if (!marker.hidden) {
            marker.style.transform = `translate3d(${p.x - 13}px,${p.y - 13}px,0)`;
            marker.classList.toggle('label-left', p.x > width - 138);
            marker.classList.toggle('label-below', p.y < 50);
          }
        }
        dirty = false;
      }
      if (path) drawRoute();
      if (!motion.matches && (idle || path || (moving && !still))) wake();
    }
    function resize() {
      width = host.clientWidth;
      height = host.clientHeight;
      const ratio = Math.min(devicePixelRatio, 1.5, 1500 / Math.max(width, height, 1));
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      dirty = true;
      wake();
    }
    const wheel = (e: WheelEvent) => {
      if (drag || e.ctrlKey || e.metaKey || !e.deltaY) return;
      const next = clamp(desiredZoom * Math.exp(-clamp(e.deltaY * (e.deltaMode ? 16 : 1), -150, 150) * 0.0016), 1, 3);
      if (next === desiredZoom) return;
      e.preventDefault();
      const bounds = host.getBoundingClientRect();
      const x = (e.clientX - bounds.left - width / 2) / radius,
        y = (e.clientY - bounds.top - height / 2) / radius;
      if (Math.hypot(x, y) * Math.max(1, zoom / next) < 0.97) {
        const a = unproject(x, y, view.current);
        target = anchorZoom(a, (x * zoom) / next, (y * zoom) / next);
      }
      manual = true;
      desiredZoom = next;
      dirty = true;
      wake();
    };
    function down(e: PointerEvent) {
      if (e.button !== 0 || !e.isPrimary || (e.target as Element).closest('button')) return;
      host.setPointerCapture(e.pointerId);
      manual = true;
      target = { ...view.current };
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    }
    function move(e: PointerEvent) {
      if (!drag || drag.id !== e.pointerId) return;
      target.lon = wrap(target.lon - (e.clientX - drag.x) / radius);
      target.lat = clamp(target.lat + (e.clientY - drag.y) / radius, -1.55, 1.55);
      drag.x = e.clientX;
      drag.y = e.clientY;
      dirty = true;
      wake();
    }
    function up() {
      drag = undefined;
    }
    function reset() {
      manual = false;
      target = { ...home };
      desiredZoom = 1;
      dirty = true;
      wake();
    }
    function key(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey) return;
      if (e.key === '0') {
        reset();
        return;
      }
      const step = 0.28 / desiredZoom;
      switch (e.key) {
        case 'ArrowRight':
          target.lon += step;
          break;
        case 'ArrowLeft':
          target.lon -= step;
          break;
        case 'ArrowUp':
          target.lat = Math.min(1.55, target.lat + step);
          break;
        case 'ArrowDown':
          target.lat = Math.max(-1.55, target.lat - step);
          break;
        case '+':
        case '=':
          desiredZoom = Math.min(3, desiredZoom * 1.25);
          break;
        case '-':
          desiredZoom = Math.max(1, desiredZoom / 1.25);
          break;
        default:
          return;
      }
      e.preventDefault();
      manual = true;
      dirty = true;
      wake();
    }
    function refresh() {
      dirty = true;
      wake();
    }
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(host);
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      refresh();
    });
    intersection.observe(host);
    const controller = new AbortController();
    const options = { signal: controller.signal };
    host.addEventListener('wheel', wheel, { ...options, passive: false });
    host.addEventListener('pointerdown', down, options);
    host.addEventListener('pointermove', move, options);
    host.addEventListener('lostpointercapture', up, options);
    host.addEventListener('pointerleave', wake, options);
    host.addEventListener('focusout', wake, options);
    host.addEventListener('keydown', key, options);
    host.addEventListener(
      'dblclick',
      (e) => {
        if (!(e.target as Element).closest('button')) reset();
      },
      options,
    );
    document.addEventListener('visibilitychange', refresh, options);
    motion.addEventListener('change', refresh, options);
    let lastPair = '';
    change.current = (a, b, mode) => {
      const start = points[a],
        end = points[b];
      state = mode;
      hasEndpoint = !!(start || end);
      path = start && end && start !== end ? flight(start, end) : null;
      home = path ? path(0.5) : (end ?? start ?? { lon: 1.83, lat: 0.48 });
      const journey = path;
      samples = journey ? Array.from({ length: 81 }, (_, i) => journey(i / 80)) : [];
      if (lastPair !== a + '-' + b) {
        reset();
        lastPair = a + '-' + b;
      }
      elapsed = 0;
      ctx.clearRect(0, 0, width, height);
      setMarkers();
    };
    setMarkers();
    Promise.all([readImage('day'), readImage('night')])
      .then((images) => {
        if (stopped) return;
        surface = earthSurface(planet, images);
        setFailed(false);
        resize();
      })
      .catch(() => {
        if (!stopped) setFailed(true);
      });
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      controller.abort();
      resizeObserver.disconnect();
      intersection.disconnect();
      surface?.dispose();
      sync.current = () => {};
    };
  }, []);
  useEffect(() => change.current(origin, destination, state), [origin, destination, state]);
  useEffect(() => sync.current(), [nodes]);
  const codes = new Set(nodes.map((n) => n.code));
  if (points[origin]) codes.add(origin);
  if (points[destination]) codes.add(destination);
  return (
    <div
      ref={stage}
      className="orbit"
      role="group"
      tabIndex={0}
      aria-label="Earth. Drag or use arrow keys to rotate, scroll to zoom, double-click or press zero to reset."
    >
      <div className="orbit-earth" ref={earth} />
      <canvas ref={overlay} aria-hidden="true" />
      {failed && <span role="status">Globe unavailable. Choose a server from Locations.</span>}
      {[...codes].map((code) => {
        const node = nodes.find((n) => n.code === code);
        const name = names.of(code) || code;
        const selected = code === destination,
          home = code === origin;
        return (
          <button
            type="button"
            data-country={code}
            key={code}
            disabled={!node}
            aria-label={name + (home ? ', origin' : '') + (selected ? ', destination' : '')}
            className={'orbit-pin ' + (selected ? 'destination ' + state : home ? 'start' : '')}
            onClick={() => pick(code)}
          >
            <span>{name}</span>
          </button>
        );
      })}
    </div>
  );
}
