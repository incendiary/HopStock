import { describe, it, expect, afterEach } from 'vitest';
import { spawn } from 'child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { fileURLToPath } from 'url';

const entry = fileURLToPath(new URL('../index.js', import.meta.url));
const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url)));
// The flags `npm start` passes to node, without the script path
const flags = pkg.scripts.start.split(' ').slice(1, -1);

let child;
let root;
afterEach(() => {
  child?.kill();
  rmSync(root, { recursive: true, force: true });
});

/** Start the real entry point from <root>/server, with <root>/.env as given. */
function start(env = {}, dotenv) {
  root = mkdtempSync(join(tmpdir(), 'hopstock-index-'));
  const cwd = join(root, 'server');
  mkdirSync(cwd);
  if (dotenv) writeFileSync(join(root, '.env'), dotenv);
  const clean = { ...process.env };
  delete clean.HOPSTOCK_TOKEN;
  delete clean.HOST;
  child = spawn(process.execPath, [...flags, entry], {
    cwd,
    env: {
      ...clean,
      PORT: '0',
      DB_PATH: join(root, 'db.sqlite'),
      UPLOADS_DIR: join(root, 'uploads'),
      ...env,
    },
  });
  return new Promise((resolve, reject) => {
    let out = '';
    child.stdout.on('data', (d) => {
      out += d;
      const m = /listening on (\S+) port (\d+)/.exec(out);
      if (m) resolve({ address: m[1], port: m[2] });
    });
    child.on('exit', () => reject(new Error(`server exited: ${out}`)));
  });
}

describe('server start-up', () => {
  it('listens on loopback only when no token is set', async () => {
    expect((await start()).address).toBe('127.0.0.1');
  });

  it('honours HOST', async () => {
    expect((await start({ HOST: '0.0.0.0' })).address).toBe('0.0.0.0');
  });

  it('reads the token from .env and then listens on all interfaces', async () => {
    const { address, port } = await start({}, 'HOPSTOCK_TOKEN=from-dotenv-file\n');
    expect(['::', '0.0.0.0']).toContain(address);
    expect((await fetch(`http://127.0.0.1:${port}/api/equipment`)).status).toBe(401);
  });
});
