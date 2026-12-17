export const WORLD_WIDTH = 1538.434;
type Point = { x: number; y: number };

// Fit the shorter horizontal journey, including routes across the date line.
// Keep the path and marker overlays in the same screen coordinate space.
export function frameRoute(
  width: number,
  height: number,
  from?: Point,
  to?: Point,
) {
  const a = from ?? to ?? { x: WORLD_WIDTH / 2, y: 350 };
  const b = to ?? a;
  const dx = b.x - a.x - Math.round((b.x - a.x) / WORLD_WIDTH) * WORLD_WIDTH;
  const dy = b.y - a.y;
  const route = Boolean(from && to && Math.hypot(dx, dy) > 0.01);
  const scale =
    from || to
      ? Math.min(
          width / (route ? 40 : 150),
          height / (route ? 36 : 120),
          Math.max(1, width - 112) / Math.max(1, Math.abs(dx)),
          Math.max(1, height - 132) / Math.max(1, Math.abs(dy)),
        )
      : Math.min(width / WORLD_WIDTH, height / 700);
  const lift = route ? Math.min(52, Math.hypot(dx, dy) * scale * 0.36) : 0;
  const centerY = height / 2 + Math.min(18, lift / 2, Math.abs(dx * scale) / 8);
  const start = { x: (width - dx * scale) / 2, y: centerY - (dy * scale) / 2 };
  const end = { x: width - start.x, y: centerY + (dy * scale) / 2 };
  // Bend north-south journeys sideways so the light never doubles back.
  const length = Math.hypot(dx, dy) || 1;
  const control = {
    x: width / 2 + (dx < 0 ? -1 : 1) * (dy / length) * lift * 1.5,
    y: centerY - (Math.abs(dx) / length) * lift * 2,
  };
  const left = a.x - start.x / scale;
  const top = a.y - start.y / scale;
  const span = width / scale;
  return {
    start,
    end,
    control,
    route,
    viewBox: [left, top, span, height / scale].join(" "),
    wrap: left < 0 ? -WORLD_WIDTH : left + span > WORLD_WIDTH ? WORLD_WIDTH : 0,
    path: `M${start.x} ${start.y} Q${control.x} ${control.y} ${end.x} ${end.y}`,
  };
}

export function atProgress(a: Point, c: Point, b: Point, t: number) {
  "worklet";
  const u = 1 - t;
  return {
    x: u * u * a.x + 2 * u * t * c.x + t * t * b.x,
    y: u * u * a.y + 2 * u * t * c.y + t * t * b.y,
  };
}
