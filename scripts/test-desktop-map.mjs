import test from 'node:test';
import assert from 'node:assert/strict';
import { geo, project, unproject, flight, anchorZoom } from '../frontend/src/components/orbit.ts';
import { COUNTRY_PIN_COORDS as pins } from '../vpn-mobile/constants/worldSvg.ts';

const points = Object.values(pins).map(geo);
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + ' != ' + b);

test('country coordinates round trip and hidden hemisphere has negative depth', () => {
  assert.equal(points.length, 217);
  for (const p of points) {
    const view = { lon: p.lon + 0.2, lat: p.lat / 2 };
    const { x, y, z } = project(p, view);
    assert.ok(z > 0);
    close(project(unproject(x,y,view),p).z, 1);
    close(project(p,{lon:p.lon+Math.PI,lat:-p.lat}).z, -1);
    for (const zoom of [1.2, 2, 3]) {
      const q = project(p, anchorZoom(p, x/zoom,y/zoom));
      close(q.x * zoom,x);
      close(q.y * zoom,y);
    }
  }
});

test('every pair frames both endpoints on the visible hemisphere', () => {
  for (const a of points) for (const b of points) {
    const path = flight(a,b);
    close(project(path(0),a).z,1);
    close(project(path(1),b).z,1);
    const mid = path(0.5);
    assert.ok(project(a,mid).z >= -1e-7 && project(b,mid).z >= -1e-7);
  }
});

test('short date line crossing, antipodes and India to Japan', () => {
  const d = Math.PI/180;
  close(Math.abs(flight({lon:179*d,lat:0},{lon:-179*d,lat:0})(0.5).lon), Math.PI);
  close(flight({lon:0,lat:0},{lon:Math.PI,lat:0})(0.5).lon,Math.PI/2);
  const route = flight(geo(pins.IN),geo(pins.JP));
  assert.ok(route(0.5).lon > 100*d && route(0.5).lon < 120*d);
});
