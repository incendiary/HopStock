import { fileURLToPath } from 'url';
import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig(({ mode }) => {
  // The server reads PORT from the environment or the root .env, so the proxy must too
  const { PORT } = loadEnv(mode, fileURLToPath(new URL('..', import.meta.url)), 'PORT');
  const api = `http://127.0.0.1:${PORT || 3000}`;

  return {
    plugins: [vue()],
    build: {
      outDir: '../server/public',
      emptyOutDir: true,
    },
    server: {
      port: 5173,
      proxy: {
        '/api': api,
        '/uploads': api,
      },
    },
    test: {
      environment: 'jsdom',
      globals: true,
    },
  };
});
