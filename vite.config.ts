import { defineConfig, type Plugin } from 'vite';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';

/**
 * Revit Material Library downloads. In production the original maps come from
 * Cloudflare R2 (VITE_LIBRARY_DOWNLOADS). In development this serves them from
 * disk instead: /library-assets/maps/* -> HTH\_BIM\Textures (override with
 * LIBRARY_TEXTURES_DIR). Thumbnails and previews are ordinary files in public/.
 */
function libraryAssets(): Plugin {
  const textures = resolve(process.env.LIBRARY_TEXTURES_DIR ?? join(__dirname, '../../../_BIM/Textures'));
  const types: Record<string, string> = {
    '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
    '.bmp': 'image/bmp', '.tif': 'image/tiff', '.tiff': 'image/tiff',
  };
  return {
    name: 'library-assets',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/library-assets', (req, res, next) => {
        const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
        if (!url.startsWith('/maps/')) return next();
        const root = textures;
        const file = normalize(join(root, url.slice(6)));
        if (!file.startsWith(root) || !existsSync(file) || !statSync(file).isFile()) return next();
        res.setHeader('Content-Type', types[extname(file).toLowerCase()] ?? 'application/octet-stream');
        res.setHeader('Cache-Control', 'no-cache');
        createReadStream(file).pipe(res);
      });
    },
  };
}

// Multi-page site: each HTH tool lives in its own folder with its own index.html.
// Add a new tool by creating <tool>/index.html and listing it here.
export default defineConfig({
  plugins: [libraryAssets()],
  build: {
    rollupOptions: {
      input: {
        home: resolve(__dirname, 'index.html'),
        textureMaker: resolve(__dirname, 'texture-maker/index.html'),
        revitMaterialLibrary: resolve(__dirname, 'revit-material-library/index.html'),
        packageTracker: resolve(__dirname, 'package-tracker/index.html'),
      },
    },
  },
});
