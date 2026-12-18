import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { build } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const tmpOutDir = path.resolve(rootDir, '.tmp-singlefile-dist');
const publicDir = path.resolve(rootDir, 'public');
const outputFile = path.resolve(publicDir, 'PodsyPro Top Movies Poster.html');

async function buildSingleFile() {
  if (fs.existsSync(tmpOutDir)) {
    fs.rmSync(tmpOutDir, { recursive: true, force: true });
  }

  let usedIife = true;
  try {
    await build({
      root: rootDir,
      configFile: false,
      publicDir: false,
      plugins: [react(), tailwindcss()],
      resolve: {
        dedupe: ['react', 'react-dom'],
        alias: {
          '@': rootDir,
        },
      },
      build: {
        outDir: tmpOutDir,
        emptyOutDir: true,
        assetsInlineLimit: 100 * 1024 * 1024,
        cssCodeSplit: false,
        chunkSizeWarningLimit: 50000,
        rollupOptions: {
          output: {
            format: 'iife',
            inlineDynamicImports: true,
          },
        },
      },
    });
  } catch (err) {
    console.warn('IIFE single-bundle fallback to ES module inline:', err?.message || err);
    usedIife = false;
    if (fs.existsSync(tmpOutDir)) {
      fs.rmSync(tmpOutDir, { recursive: true, force: true });
    }
    await build({
      root: rootDir,
      configFile: false,
      publicDir: false,
      plugins: [react(), tailwindcss()],
      resolve: {
        dedupe: ['react', 'react-dom'],
        alias: {
          '@': rootDir,
        },
      },
      build: {
        outDir: tmpOutDir,
        emptyOutDir: true,
        assetsInlineLimit: 100 * 1024 * 1024,
        cssCodeSplit: false,
        chunkSizeWarningLimit: 50000,
        rollupOptions: {
          output: {
            inlineDynamicImports: true,
          },
        },
      },
    });
  }

  const indexPath = path.resolve(tmpOutDir, 'index.html');
  let html = fs.readFileSync(indexPath, 'utf8');

  const assetsDir = path.resolve(tmpOutDir, 'assets');
  const assetFiles = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir) : [];

  const cssFiles = assetFiles.filter((f) => f.endsWith('.css'));
  const jsFiles = assetFiles.filter((f) => f.endsWith('.js'));

  const combinedCss = cssFiles
    .map((f) => fs.readFileSync(path.resolve(assetsDir, f), 'utf8'))
    .join('\n');

  const combinedJs = jsFiles
    .map((f) => fs.readFileSync(path.resolve(assetsDir, f), 'utf8'))
    .join('\n')
    .replace(/<\/script>/gi, '<\\/script>');

  // Remove external stylesheet link tags pointing to /assets/*.css and inject inline <style>
  html = html.replace(
    /<link[^>]+rel=["']stylesheet["'][^>]*href=["'][^"']*\/assets\/[^"']+\.css["'][^>]*>/gi,
    () => `<style>\n${combinedCss}\n</style>`
  );

  // If Vite didn't match the exact regex above, ensure style is still injected
  if (combinedCss && !html.includes('<style>')) {
    html = html.replace('</head>', () => `<style>\n${combinedCss}\n</style>\n</head>`);
  }

  // Remove external script tags pointing to /assets/*.js
  html = html.replace(
    /<script[^>]*src=["'][^"']*\/assets\/[^"']+\.js["'][^>]*>\s*<\/script>/gi,
    ''
  );

  // Remove any Vite modulepreload links that point to bundled chunks
  html = html.replace(
    /<link[^>]+rel=["']modulepreload["'][^>]*href=["'][^"']*\/assets\/[^"']+["'][^>]*>/gi,
    ''
  );

  const scriptTag = usedIife
    ? `<script>\n${combinedJs}\n</script>`
    : `<script type="module">\n${combinedJs}\n</script>`;

  html = html.replace('</body>', () => `${scriptTag}\n</body>`);

  if (!fs.existsSync(publicDir)) {
    fs.mkdirSync(publicDir, { recursive: true });
  }
  fs.writeFileSync(outputFile, html, 'utf8');

  if (fs.existsSync(tmpOutDir)) {
    fs.rmSync(tmpOutDir, { recursive: true, force: true });
  }

  const sizeMb = (fs.statSync(outputFile).size / (1024 * 1024)).toFixed(2);
  console.log(
    `Built standalone HTML (${usedIife ? 'IIFE' : 'ESM'}): ${outputFile} (${sizeMb} MB)`
  );
}

buildSingleFile().catch((err) => {
  console.error(err);
  process.exit(1);
});
