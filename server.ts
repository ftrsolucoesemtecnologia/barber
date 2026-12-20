import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function createApp() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Baseline security headers (HTTPS HSTS when served behind TLS proxy, without blocking AI Studio iframe)
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-XSS-Protection', '0');
    const proto = String(req.headers['x-forwarded-proto'] || '');
    if (req.secure || proto.includes('https')) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Live health check endpoint for load balancers, Docker, and uptime monitoring
  app.get('/api/health', (_req: Request, res: Response) => {
    res.status(200).json({
      ok: true,
      status: 'healthy',
      service: 'fsena-barber-app',
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV || 'development',
      databaseConfigured: Boolean(process.env.DATABASE_URL),
    });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    app.get('/', (req: Request, res: Response) => {
      const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
      res.redirect(302, `/barberapp/${qs}`);
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtmlPath = path.join(distDir, 'index.html');

    app.get('/', (req: Request, res: Response) => {
      const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
      res.redirect(302, `/barberapp/${qs}`);
    });

    app.use('/barberapp', express.static(distDir, { index: 'index.html' }));

    app.get('/barberapp/*', (_req: Request, res: Response) => {
      if (fs.existsSync(indexHtmlPath)) {
        res.sendFile(indexHtmlPath);
      } else {
        res.status(503).json({ ok: false, error: 'Frontend bundle not built.' });
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`FSena Barber server running on http://0.0.0.0:${port} (env=${process.env.NODE_ENV || 'development'})`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
