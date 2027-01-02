// @vitest-environment node
import { describe, it, expect, afterEach, vi } from 'vitest';
import config from '../../vite.config.js';

afterEach(() => vi.unstubAllEnvs());

describe('dev proxy', () => {
  it('follows PORT, as the server does', () => {
    vi.stubEnv('PORT', '4100');
    const { proxy } = config({ mode: 'test' }).server;
    expect(proxy).toEqual({
      '/api': 'http://127.0.0.1:4100',
      '/uploads': 'http://127.0.0.1:4100',
    });
  });
});
