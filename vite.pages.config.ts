import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';
import { defineConfig } from 'vite';

// Build pod GitHub Pages: frontend + backend (server.ts) w jednej stronie, bez serwera.
export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'pages-index',
      closeBundle() {
        const out = path.resolve('docs');
        fs.renameSync(path.join(out, 'pages.html'), path.join(out, 'index.html'));
        fs.writeFileSync(path.join(out, '.nojekyll'), '');
      },
    },
  ],
  resolve: {
    alias: {
      '@': path.resolve('.'),
      express: path.resolve('pages/shims/express.ts'),
      http: path.resolve('pages/shims/http.ts'),
      dotenv: path.resolve('pages/shims/dotenv.ts'),
      fs: path.resolve('pages/shims/fs.ts'),
      path: path.resolve('pages/shims/path.ts'),
    },
  },
  build: { outDir: 'docs', emptyOutDir: true, rollupOptions: { input: path.resolve('pages.html') } },
});
