// Bundles the match server and the game rules it shares with the app into one file: server-dist/index.mjs.
// The deployed container then needs no node_modules, only this file and web-dist/.
import { build } from 'esbuild';

await build({
  entryPoints: ['server/index.ts'],
  outfile: 'server-dist/index.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  // `ws` is CommonJS; this lets the bundled copy still load Node's own modules.
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  external: ['bufferutil', 'utf-8-validate'],
  logLevel: 'info',
});
