import test from "node:test";
import assert from "node:assert/strict";
import { COUNTRY_PIN_COORDS as pins } from "../constants/worldSvg.ts";
import { frameRoute, atProgress, WORLD_WIDTH } from "../services/mapRoute.ts";

test("all endpoints stay on the map and the light follows the arc", () => {
  for (const [w, h] of [
    [320, 240],
    [412, 340],
    [820, 370],
  ]) {
    for (const a of Object.values(pins))
      for (const b of Object.values(pins)) {
        const { start, end, control, viewBox, wrap } = frameRoute(w, h, a, b);
        const [x, y, span] = viewBox.split(" ").map(Number);
        const scale = w / span;
        for (const [pin, screen] of [
          [a, start],
          [b, end],
        ]) {
          const offset = screen.x / scale + x - pin.x;
          assert.ok(
            Math.abs(offset) < 0.001 || Math.abs(offset - wrap) < 0.001,
          );
          assert.ok(Math.abs((pin.y - y) * scale - screen.y) < 0.001);
          assert.ok(
            screen.x >= 53 &&
              screen.x <= w - 53 &&
              screen.y >= 52 &&
              screen.y <= h - 47,
          );
        }
        for (let n = 0; n <= 10; n++) {
          const p = atProgress(start, control, end, n / 10);
          assert.ok(p.x > 8 && p.x < w - 8 && p.y > 8 && p.y < h - 8);
        }
      }
  }
});

test("Pacific routes wrap and unknown endpoints never produce an invented path", () => {
  assert.equal(frameRoute(360, 300, pins.US, pins.JP).wrap, -WORLD_WIDTH);
  assert.equal(frameRoute(360, 300, pins.JP, pins.US).wrap, WORLD_WIDTH);
  for (const pair of [
    [],
    [pins.IN],
    [undefined, pins.JP],
    [pins.IN, pins.IN],
  ]) {
    assert.equal(frameRoute(360, 300, ...pair).route, false);
  }
});
