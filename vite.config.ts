import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ and duplicates index.html as 404.html for GitHub Pages.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          const indexHtml = path.resolve(distDir, 'index.html');
          const notFoundHtml = path.resolve(distDir, '404.html');
          if (fs.existsSync(indexHtml)) {
            fs.copyFileSync(indexHtml, notFoundHtml);
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vendor-jspdf',
                test: /[\\/]node_modules[\\/]jspdf[\\/]/,
                priority: 30,
              },
              {
                name: 'vendor-html2canvas',
                test: /[\\/]node_modules[\\/](html2canvas|canvg|dompurify)[\\/]/,
                priority: 30,
              },
              {
                name: 'vendor-pdf-deps',
                test: /[\\/]node_modules[\\/](fflate|pako|raf|rgbcolor|stackblur-canvas|svg-pathdata|core-js)[\\/]/,
                priority: 25,
              },
              {
                name: 'vendor-firebase-shared',
                test: /[\\/]node_modules[\\/]@firebase[\\/](app|component|logger|util|webchannel-wrapper)/,
                priority: 35,
              },
              {
                name: 'vendor-firestore',
                test: /[\\/]node_modules[\\/](firebase|@firebase)[\\/]firestore/,
                priority: 30,
              },
              {
                name: 'vendor-auth',
                test: /[\\/]node_modules[\\/](firebase|@firebase)[\\/]auth/,
                priority: 30,
              },
              {
                name: 'vendor-firebase-core',
                test: /[\\/]node_modules[\\/](firebase|@firebase)[\\/]/,
                priority: 20,
              },
              {
                name: 'vendor-motion',
                test: /[\\/]node_modules[\\/](motion|framer-motion)[\\/]/,
                priority: 20,
              },
              {
                name: 'vendor-icons',
                test: /[\\/]node_modules[\\/]lucide-react[\\/]/,
                priority: 20,
              },
              {
                name: 'vendor-redux',
                test: /[\\/]node_modules[\\/](@reduxjs[\\/]toolkit|react-redux|redux|immer)[\\/]/,
                priority: 20,
              },
              {
                name: 'vendor-qr',
                test: /[\\/]node_modules[\\/](qrcode|jsqr)[\\/]/,
                priority: 20,
              },
              {
                name: 'vendor-react',
                test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                priority: 20,
              },
            ],
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
