export type Position = { lon: number; lat: number };
const pi = Math.PI;
export const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(n, high));
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

// Invert the linear coordinates used by the shared Natural Earth pin dataset.
export function geo(p: { x: number; y: number }): Position {
  return { lon: (p.x / 1538.434 - 0.5) * 2 * pi, lat: (0.5 - p.y / 700) * pi };
}

export function project(p: Position, view: Position) {
  const cos = Math.cos(p.lat),
    delta = p.lon - view.lon;
  const north = Math.sin(p.lat),
    front = cos * Math.cos(delta);
  return {
    x: cos * Math.sin(delta),
    y: front * Math.sin(view.lat) - north * Math.cos(view.lat),
    z: front * Math.cos(view.lat) + north * Math.sin(view.lat),
  };
}

export function unproject(x: number, y: number, view: Position): Position {
  const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
  return {
    lon: wrap(view.lon + Math.atan2(x, z * Math.cos(view.lat) + y * Math.sin(view.lat))),
    lat: Math.asin(clamp(z * Math.sin(view.lat) - y * Math.cos(view.lat), -1, 1)),
  };
}

// Solve for the camera that keeps a geographic point under the cursor.
export function anchorZoom(point: Position, x: number, y: number): Position {
  const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
  const lat = clamp(Math.asin(clamp(Math.sin(point.lat) / Math.hypot(y, z), -1, 1)) + Math.atan2(y, z), -1.55, 1.55);
  return { lat, lon: wrap(point.lon - Math.atan2(x, z * Math.cos(lat) + y * Math.sin(lat))) };
}

// Orthonormal basis on the shortest great circle, including antipodal endpoints.
export function flight(a: Position, b: Position) {
  const delta = wrap(b.lon - a.lon);
  const east = Math.sin(delta) * Math.cos(b.lat);
  const north = Math.cos(a.lat) * Math.sin(b.lat) - Math.sin(a.lat) * Math.cos(b.lat) * Math.cos(delta);
  const angle = Math.atan2(Math.hypot(east, north), project(b, a).z);
  const heading = Math.atan2(east, north);
  return (t: number): Position => {
    const d = angle * t;
    const lat = Math.asin(
      clamp(Math.sin(a.lat) * Math.cos(d) + Math.cos(a.lat) * Math.sin(d) * Math.cos(heading), -1, 1),
    );
    return {
      lat,
      lon: wrap(
        a.lon +
          Math.atan2(Math.sin(heading) * Math.sin(d) * Math.cos(a.lat), Math.cos(d) - Math.sin(a.lat) * Math.sin(lat)),
      ),
    };
  };
}
