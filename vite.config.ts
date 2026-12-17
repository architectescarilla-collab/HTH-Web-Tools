import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Multi-page site: each HTH tool lives in its own folder with its own index.html.
// Add a new tool by creating <tool>/index.html and listing it here.
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        home: resolve(__dirname, 'index.html'),
        textureMaker: resolve(__dirname, 'texture-maker/index.html'),
      },
    },
  },
});
