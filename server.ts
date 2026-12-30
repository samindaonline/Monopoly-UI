import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { createBoardRouter } from './server/boardRouter.ts';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

async function bootstrap() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/time', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, serverNowMs: Date.now() });
  });

  app.use('/api/board', createBoardRouter());

  const server = http.createServer(app);

  if (!IS_PROD) {
    const hmrDisabled =
      process.env.DISABLE_HMR === 'true' ||
      Boolean(process.env.APP_URL?.includes('run.app'));

    const disableHmrClientConnectPlugin = {
      name: 'disable-hmr-client-connect',
      enforce: 'post' as const,
      transform(code: string, id: string) {
        if (!id.includes('vite/dist/client/client.mjs')) return null;
        if (!code.includes('transport.connect(createHMRHandler(handleMessage));')) {
          return null;
        }
        return code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          '/* HMR WebSocket connection disabled in this environment */'
        );
      },
    };

    const vite = await createViteServer({
      plugins: hmrDisabled ? [disableHmrClientConnectPlugin] : [],
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : true,
        ws: hmrDisabled ? false : { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Monivo by Lazarus server listening on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start Monivo by Lazarus server:', err);
  process.exit(1);
});
