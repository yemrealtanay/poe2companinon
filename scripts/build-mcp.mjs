// Builds the Claude Desktop extension: bundles src/mcp into one file with
// esbuild, writes manifest.json and packs out/poe2-companion.mcpb with mcpb.
// Run after `npm ci`; CI runs it before electron-builder (see package.json "build").
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const extDir = join(root, 'out', 'mcp-ext');
const outFile = join(root, 'out', 'poe2-companion.mcpb');
const define = { __APP_VERSION__: JSON.stringify(pkg.version) };

rmSync(extDir, { recursive: true, force: true });
mkdirSync(join(extDir, 'server'), { recursive: true });

await build({
  entryPoints: [join(root, 'src', 'mcp', 'main.ts')],
  outfile: join(extDir, 'server', 'index.js'),
  bundle: true,
  platform: 'node',
  target: 'node18',
  format: 'cjs',
  define,
  legalComments: 'none',
  logLevel: 'warning',
});

// The manifest comes from src/mcp/manifest.ts so tool names and prompt text stay in one place.
const tmp = join(root, 'out', 'mcp-manifest.tmp.mjs');
await build({ entryPoints: [join(root, 'src', 'mcp', 'manifest.ts')], outfile: tmp, bundle: true, platform: 'node', format: 'esm', define, logLevel: 'warning' });
const { buildManifest } = await import(pathToFileURL(tmp).href);
rmSync(tmp, { force: true });
writeFileSync(join(extDir, 'manifest.json'), JSON.stringify(buildManifest(pkg.version), null, 2));
copyFileSync(join(root, 'resources', 'icon.png'), join(extDir, 'icon.png'));

const mcpbDir = join(root, 'node_modules', '@anthropic-ai', 'mcpb');
const mcpbBin = join(mcpbDir, JSON.parse(readFileSync(join(mcpbDir, 'package.json'), 'utf8')).bin);
execFileSync(process.execPath, [mcpbBin, 'validate', join(extDir, 'manifest.json')], { stdio: 'inherit' });
rmSync(outFile, { force: true });
execFileSync(process.execPath, [mcpbBin, 'pack', extDir, outFile], { stdio: 'inherit' });
console.log(`built ${outFile}`);
