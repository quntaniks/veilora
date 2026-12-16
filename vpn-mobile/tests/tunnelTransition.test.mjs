import assert from "node:assert/strict";
import test from "node:test";
import { refreshSelection, waitForState } from "../services/tunnelTransition.ts";

test("refresh replaces outdated profiles, keeps custom profiles and prefers the same country", () => {
  const old = { id: "a", countryShort: "JP", profile: "stale" };
  const fresh = { ...old, profile: "fresh" };
  const next = { ...fresh, id: "b" };
  const other = { ...fresh, id: "c", countryShort: "CA" };
  assert.equal(refreshSelection(old, [other, fresh]), fresh);
  assert.equal(refreshSelection(old, [other, next]), next);
  assert.equal(refreshSelection({ ...old, custom: true }, [fresh]).profile, "stale");
});

test("switch waits for confirmed shutdown and rejects timeout or native failure", async () => {
  const states = ["connected", "connected", "disconnected"];
  const done = s => s === "disconnected";
  assert.equal(await waitForState(async () => states.shift(), done), "disconnected");
  await assert.rejects(waitForState(async () => "connected", done, 0), /did not confirm/);
  await assert.rejects(waitForState(() => new Promise(() => {}), done, 25), /did not confirm/);
  await assert.rejects(waitForState(async () => { throw Error("native"); }, done), /native/);
});
