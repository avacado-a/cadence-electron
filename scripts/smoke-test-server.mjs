import * as esbuild from 'esbuild';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const tmpBundle = path.join(os.tmpdir(), `cadence-api-smoke-${process.pid}.cjs`);

try {
  await esbuild.build({
    entryPoints: ['server/apiApp.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: tmpBundle,
    logLevel: 'warning',
  });

  const { createCadenceApiApp } = require(tmpBundle);
  const distDir = path.resolve(process.cwd(), 'dist');
  const app = createCadenceApiApp({ staticDistDir: distDir });

  await new Promise((resolve, reject) => {
    const server = app.listen(0, '127.0.0.1', async () => {
      try {
        const addr = server.address();
        if (!addr || typeof addr === 'string') {
          throw new Error('Failed to bind smoke test server');
        }
        const base = `http://127.0.0.1:${addr.port}`;

        const healthRes = await fetch(`${base}/api/health`);
        if (!healthRes.ok) throw new Error(`/api/health returned ${healthRes.status}`);
        const health = await healthRes.json();
        if (!health?.ok) throw new Error(`/api/health payload invalid: ${JSON.stringify(health)}`);

        const indexRes = await fetch(`${base}/`);
        if (!indexRes.ok) throw new Error(`/ returned ${indexRes.status}`);
        const html = await indexRes.text();
        if (!html.includes('id="root"')) {
          throw new Error('Built dist/index.html did not contain #root');
        }

        console.log(`Embedded server smoke test passed on ${base}`);
        resolve();
      } catch (err) {
        reject(err);
      } finally {
        server.close();
      }
    });
    server.on('error', reject);
  });
} finally {
  fs.rmSync(tmpBundle, { force: true });
}
