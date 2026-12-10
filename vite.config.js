import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [{
    name: 'embed-tile-faces',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        // Local SVG references are already painted when the first playable hand appears.
        const source = readFileSync(new URL('./public/tiles/faces.svg', import.meta.url), 'utf8');
        const atlas = source.replace('<svg ', '<svg id="tile-atlas" width="0" height="0" style="position:absolute;pointer-events:none" aria-hidden="true" focusable="false" ');
        return html.replace('<!-- tile-atlas -->', () => atlas);
      },
    },
  }],
  optimizeDeps: { include: ['@kobalab/majiang-core', '@kobalab/majiang-ai'] },
  worker: { format: 'es' },
});
