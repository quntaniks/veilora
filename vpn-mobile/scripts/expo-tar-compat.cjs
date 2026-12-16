// Expo SDK 54 expects a writable extractor. Keep tar 8 and pass it the
// pipeline's async iterable instead. Remove once both CLIs support tar 8.
const fs = require('node:fs');
const path = require('node:path');

const roots = [process.cwd(), path.dirname(require.resolve('expo/package.json'))];
const manifests = new Set(roots.map(root =>
  require.resolve('@expo/cli/package.json', { paths: [root] })
));

for (const manifest of manifests) {
  const file = path.join(path.dirname(manifest), 'build/src/utils/npm.js');
  const source = fs.readFileSync(file, 'utf8');
  const legacy = 'await pipeline(stream, transformStream, (0, _tar().extract)({';
  const updated = 'await pipeline(stream, transformStream, async (input) => (0, _tar().extract)({ input,';
  if (source.includes(updated)) continue;
  if (!source.includes(legacy)) {
    throw new Error(`Review Expo tar compatibility after CLI change in ${file}`);
  }
  fs.writeFileSync(file, source.replace(legacy, updated));
}
