import { mkdirSync } from 'fs';
import { UPLOADS_DIR } from './config.js';
import app from './app.js';
import { startBackupScheduler } from './backup.js';

// Ensure uploads directory exists (self-healing on fresh clone)
mkdirSync(UPLOADS_DIR, { recursive: true });

const PORT = process.env.PORT || 3000;

// Without a token anyone who can connect has full access, so stay on this machine
const HOST = process.env.HOST || (process.env.HOPSTOCK_TOKEN ? undefined : '127.0.0.1');

const server = app.listen(PORT, HOST, () => {
  const { address, port } = server.address();
  console.log(`[hopstock] listening on ${address} port ${port}: http://localhost:${port}`);
  if (!process.env.HOPSTOCK_TOKEN && !process.env.HOST) {
    console.log('[hopstock] this machine only. Set HOPSTOCK_TOKEN to allow other machines');
  }
  startBackupScheduler();
});
