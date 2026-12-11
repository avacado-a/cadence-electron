import path from 'node:path';
import { createCadenceApiApp } from './server/apiApp';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production' || process.argv.includes('--prod');

async function startServer() {
  const app = createCadenceApiApp(
    IS_PROD ? { staticDistDir: path.resolve(process.cwd(), 'dist') } : {},
  );

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cadence Desktop Server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
