import { mkdirSync, chmodSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const HERE = dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = join(HERE, '..');
const DIST = join(PKG_ROOT, 'dist');
const outfile = join(DIST, 'server.js');

mkdirSync(DIST, { recursive: true });

await build({
  entryPoints: [join(HERE, 'server.ts')],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  banner: { js: '#!/usr/bin/env node' },
  external: ['@modelcontextprotocol/sdk/*', 'yaml', 'zod'],
  logLevel: 'info',
});

chmodSync(outfile, 0o755);
console.log(`MCP 服务已构建：${outfile}`);
