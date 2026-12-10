import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  optimizeDeps: { include: ['@kobalab/majiang-core', '@kobalab/majiang-ai'] },
  worker: { format: 'es' },
});
