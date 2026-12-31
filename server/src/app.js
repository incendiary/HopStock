import express from 'express';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { UPLOADS_DIR } from './config.js';
import equipmentRouter from './routes/equipment.js';
import photosRouter from './routes/photos.js';
import maintenanceRouter from './routes/maintenance.js';
import routinesRouter from './routes/routines.js';
import tagsRouter from './routes/tags.js';
import scanRouter from './routes/scan.js';
import metaRouter from './routes/meta.js';
import exportRouter from './routes/export.js';
import importRouter from './routes/import.js';
import locationsRouter from './routes/locations.js';
import loansRouter from './routes/loans.js';
import { triggerBackupNow } from './backup.js';
import { authRouter, requireAuth, rateLimit, sameOrigin, loopbackHost } from './auth.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

const app = express();

// Behind a reverse proxy, TRUST_PROXY is the number of proxies (or an Express trust proxy value),
// so that rate limits apply to each client rather than to the proxy
const { TRUST_PROXY } = process.env;
if (TRUST_PROXY) {
  app.set('trust proxy', /^\d+$/.test(TRUST_PROXY) ? Number(TRUST_PROXY) : TRUST_PROXY);
}

app.use(loopbackHost);
app.use(express.json());
app.use(sameOrigin);

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', project: 'hopstock' });
});

// Optional shared-token auth: everything below needs it when HOPSTOCK_TOKEN is set
app.use('/api/auth', authRouter);
app.use(['/api', '/uploads'], requireAuth);

// Serve uploaded photos
app.use(
  '/uploads',
  express.static(UPLOADS_DIR, {
    setHeaders: (res) => {
      res.set('X-Content-Type-Options', 'nosniff');
      res.set('Content-Security-Policy', "default-src 'none'; img-src 'self'; sandbox");
    },
  }),
);

app.use('/api/equipment', equipmentRouter);
app.use('/api/equipment/:equipmentId/photos', photosRouter);
app.use('/api/equipment/:equipmentId/maintenance', maintenanceRouter);
app.use('/api/equipment/:equipmentId/loans', loansRouter);
app.use('/api/routines', routinesRouter);
app.use('/api/tags', tagsRouter);
// Receipt scans spend the owner's Anthropic credit: 20 per hour per IP, token or not
app.post('/api/scan-receipt', rateLimit(20, 60 * 60 * 1000));
app.use('/api/scan-receipt', scanRouter);
app.use('/api/export', exportRouter);
app.use('/api/import', importRouter);
app.use('/api/locations', locationsRouter);
app.use('/api', metaRouter);

// On-demand backup endpoint
app.post('/api/backup/now', async (_req, res) => {
  try {
    await triggerBackupNow();
    res.json({ success: true });
  } catch {
    // Details are in the server log
    res.status(500).json({ error: 'Backup failed' });
  }
});

// Missing uploads and unknown API paths are real 404s, not the SPA shell
app.use(['/uploads', '/api'], (_req, res) => res.status(404).json({ error: 'Not found' }));

// SPA fallback — serves built Vue client in production
app.use(express.static(join(__dirname, '../public')));
app.get('*', (_req, res) => {
  const indexPath = join(__dirname, '../public/index.html');
  res.sendFile(indexPath, (err) => {
    if (err) res.status(404).json({ error: 'Not found' });
  });
});

// Final error handler: JSON only, never the stack
app.use((err, _req, res, _next) => {
  if (err.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
    return res.status(400).json({ error: 'Referenced record does not exist' });
  }
  const status =
    err.status ?? (err.code === 'LIMIT_FILE_SIZE' ? 413 : err.name === 'MulterError' ? 400 : 500);
  if (status >= 500) console.error(err.stack ?? err);
  res.status(status).json({ error: status >= 500 ? 'Internal server error' : err.message });
});

export default app;
