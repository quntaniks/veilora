import test from "node:test";
import assert from "node:assert/strict";
import { loadDirectories, loadPreferredDirectory, parseDirectory, restoreIndependently } from "../services/relayDirectory.ts";
import { refreshSelection } from "../services/tunnelTransition.ts";

const row = 'relay,192.0.2.1,3,10,9000000,India,IN,2,0,0,0,none,"Name, Inc","He said ""hello""\nagain",YWJj';
test("preferred directory avoids duplicate downloads and falls back on outages", async () => {
  let calls = 0;
  const results = [];
  for (const primary of [async () => row, async () => "bad", async () => { throw Error(); }, undefined]) {
    await loadPreferredDirectory(primary, () => {
      calls++;
      return [Promise.resolve(row)];
    }, rows => results.push(rows.length));
  }
  assert.deepEqual(results, [1,1,1,1]);
  assert.equal(calls, 3);
});

test("quoted commas and multiline text preserve the profile column", () => {
  const list = parseDirectory("*vpn_servers\r\n" + row + "\r\n*");
  assert.equal(list.length, 1);
  assert.equal(list[0].operator, "Name, Inc");
  assert.equal(list[0].ovpnConfigBase64, "YWJj");
  assert.equal(parseDirectory("broken\n" + row.replace("YWJj", "no !")).length, 0);
});

test("early mirror results render before primary and duplicates favor primary", async () => {
  const primary = Promise.withResolvers();
  const first = Promise.withResolvers();
  const seen = [];
  const done = loadDirectories([primary.promise, Promise.resolve(row)], rows => {
    seen.push(rows);
    first.resolve();
  });
  await first.promise;
  assert.equal(seen[0][0].hostName, "relay");
  primary.resolve(row.replace("relay", "primary") + "\n" + row.replace(".1,", ".2,"));
  await done;
  assert.equal(seen[1].length, 2);
  assert.equal(seen[1][0].hostName, "primary");
});

test("one failed provider does not suppress a valid directory", async () => {
  let count = 0;
  await loadDirectories([Promise.reject(Error("offline")), Promise.resolve(row)], rows => count += rows.length);
  assert.equal(count, 1);
});

test("a missing country needs an explicit new selection", () => {
  const india = parseDirectory(row)[0];
  const other = { ...india, countryShort: "JP" };
  assert.equal(refreshSelection(india, [other]), null);
  assert.equal(refreshSelection(null, [other]), other);
});

test("broken saved settings do not suppress native state or saved profiles", async () => {
  const restored = [];
  const errors = await restoreIndependently({
    settings: async () => JSON.parse("{"),
    profiles: async () => restored.push("profiles"),
    tunnel: async () => restored.push("tunnel"),
  });
  assert.deepEqual(errors, ["settings"]);
  assert.deepEqual(restored, ["profiles","tunnel"]);
});
