import { describe, it, expect, afterAll } from 'vitest';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readdirSync,
  chmodSync,
  rmSync,
  existsSync,
} from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { execFileSync } from 'child_process';
import Database from 'better-sqlite3';

const root = mkdtempSync(join(tmpdir(), 'hopstock-backup-test-'));
process.env.DB_PATH = join(root, 'hopstock.db');
process.env.UPLOADS_DIR = join(root, 'uploads');
process.env.BACKUP_DIR = join(root, 'backups');
process.env.BACKUP_KEEP = '2';

mkdirSync(process.env.UPLOADS_DIR);
writeFileSync(join(process.env.UPLOADS_DIR, 'a.txt'), 'photo');
mkdirSync(process.env.BACKUP_DIR);
const old = [1, 2, 3, 4, 5].map((n) => `hopstock-backup-2020-01-0${n}T00-00-00.tar.gz`);
for (const f of old) writeFileSync(join(process.env.BACKUP_DIR, f), 'x');

const { default: db } = await import('../db/index.js');
const { triggerBackupNow } = await import('../backup.js');
const { default: app } = await import('../app.js');
const request = (await import('supertest')).default;

describe('backup', () => {
  it('prunes to the newest BACKUP_KEEP files and archives db + uploads', async () => {
    await triggerBackupNow();

    const files = readdirSync(process.env.BACKUP_DIR).sort();
    expect(files).toHaveLength(2);
    expect(files[0]).toBe(old[4]);
    const archive = join(process.env.BACKUP_DIR, files[1]);

    const out = join(root, 'restore');
    mkdirSync(out);
    execFileSync('tar', ['-xzf', archive, '-C', out]);
    expect(readdirSync(out).sort()).toEqual(['hopstock.db', 'uploads']);

    const restored = new Database(join(out, 'hopstock.db'), { readonly: true });
    expect(restored.pragma('integrity_check', { simple: true })).toBe('ok');
    restored.close();
  });

  // BusyBox tar (the Docker image) keeps only one -C directory. This shim does the same.
  it('archives the database snapshot when tar honours only the last -C', async () => {
    db.prepare("INSERT INTO equipment (name, category) VALUES ('Kettle', 'kettle')").run();
    const bin = join(root, 'bin');
    mkdirSync(bin);
    writeFileSync(
      join(bin, 'tar'),
      `#!/usr/bin/env node
const { spawnSync } = require('child_process');
const args = process.argv.slice(2);
const rest = [];
let dir;
for (let i = 0; i < args.length; i++) args[i] === '-C' ? (dir = args[++i]) : rest.push(args[i]);
const env = { ...process.env, PATH: ${JSON.stringify(process.env.PATH)} };
process.exit(spawnSync('tar', [rest[0], rest[1], '-C', dir, ...rest.slice(2)], { env, stdio: 'inherit' }).status);
`,
      { mode: 0o755 },
    );
    const path = process.env.PATH;
    process.env.PATH = `${bin}:${path}`;
    rmSync(process.env.BACKUP_DIR, { recursive: true });
    try {
      await triggerBackupNow();
    } finally {
      process.env.PATH = path;
    }

    const [name] = readdirSync(process.env.BACKUP_DIR);
    const out = join(root, 'restore-busybox');
    mkdirSync(out);
    execFileSync('tar', ['-xzf', join(process.env.BACKUP_DIR, name), '-C', out]);
    const restored = new Database(join(out, 'hopstock.db'), { readonly: true });
    expect(restored.prepare('SELECT name FROM equipment').pluck().all()).toEqual(['Kettle']);
    restored.close();
    expect(existsSync(join(out, 'uploads', 'a.txt'))).toBe(true);
    // Staging the archive must not touch the real uploads
    expect(existsSync(join(process.env.UPLOADS_DIR, 'a.txt'))).toBe(true);
  });

  // root can read anything, so the failure cannot be provoked there
  it.skipIf(process.getuid() === 0)('reports failure and leaves no partial archive', async () => {
    const locked = join(process.env.UPLOADS_DIR, 'locked.txt');
    writeFileSync(locked, 'x', { mode: 0o000 });
    rmSync(process.env.BACKUP_DIR, { recursive: true, force: true });
    try {
      const res = await request(app).post('/api/backup/now');
      expect(res.status).toBe(500);
      expect(res.body).toEqual({ error: 'Backup failed' });
      expect(readdirSync(process.env.BACKUP_DIR)).toEqual([]);
    } finally {
      chmodSync(locked, 0o600);
    }
  });
});

afterAll(() => db.close());
