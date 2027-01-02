import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
import { makeTestDb } from './helpers.js';

process.env.TRUST_PROXY = '1';
process.env.HOPSTOCK_TOKEN = 'correct-horse-battery';
const testDb = makeTestDb();
vi.mock('../db/index.js', () => ({ default: testDb }));

const { default: app } = await import('../app.js');
const request = (await import('supertest')).default;
const dockerfile = readFileSync(new URL('../../../Dockerfile', import.meta.url), 'utf8');

describe('TRUST_PROXY', () => {
  it('limits each client behind the proxy separately', async () => {
    const login = (client) =>
      request(app).post('/api/auth/login').set('X-Forwarded-For', client).send({ token: 'bad' });
    for (let i = 0; i < 10; i++) expect((await login('203.0.113.1')).status).toBe(401);
    expect((await login('203.0.113.1')).status).toBe(429);
    expect((await login('203.0.113.2')).status).toBe(401);
  });
});

describe('Dockerfile', () => {
  it('health check follows PORT', () => {
    expect(dockerfile).toMatch(/HEALTHCHECK[^\n]*\\\n\s*CMD .*\$\{PORT/);
  });

  it('removes build tools in the layer that adds them', () => {
    const runtime = dockerfile.slice(dockerfile.indexOf('AS runtime')).replace(/\\\n/g, ' ');
    const added = runtime.split('\n').filter((l) => l.includes('apk add'));
    expect(added.length).toBeGreaterThan(0);
    for (const line of added) expect(line).toContain('apk del');
  });
});

describe('minimum Node version', () => {
  const json = (path) => JSON.parse(readFileSync(new URL(`../../../${path}`, import.meta.url)));

  // .npmrc has engine-strict, so a stated minimum below a dependency's fails the install
  it('is no lower than the locked jsdom needs, in package.json and the README', () => {
    const needed = json('package-lock.json').packages['node_modules/jsdom'].engines.node;
    const floors = needed.split(' || ').filter((r) => r.startsWith('^'));
    const readme = readFileSync(new URL('../../../README.md', import.meta.url), 'utf8');
    for (const path of ['package.json', 'client/package.json']) {
      expect(json(path).engines.node.split(' || ')).toEqual(expect.arrayContaining(floors));
      expect(json(path).engines.node).not.toContain('>=22');
    }
    for (const floor of floors) expect(readme).toContain(floor.slice(1));
  });
});

describe('publishing an image', () => {
  const workflow = (name) =>
    readFileSync(new URL(`../../../.github/workflows/${name}`, import.meta.url), 'utf8');

  it('waits for the whole CI workflow to pass on the tagged commit', () => {
    expect(workflow('ci.yml')).toMatch(/^ {2}workflow_call:/m);
    const publish = workflow('docker-publish.yml');
    expect(publish).toMatch(/^ {2}ci:\n(?: {4}.*\n)*? {4}uses: \.\/\.github\/workflows\/ci\.yml$/m);
    expect(publish).toMatch(/^ {2}build-and-push:\n(?: {4}.*\n)*? {4}needs: ci$/m);
  });
});
