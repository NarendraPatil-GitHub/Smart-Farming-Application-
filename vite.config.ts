import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {buildSync} from 'esbuild';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets and migrations into dist/ and bundles the backend bootstrap
      // into dist/server-bootstrap.mjs & dist-server/bootstrap.mjs so Cloud Run deployments
      // are 100% self-contained. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const rootDir = import.meta.dirname || __dirname;
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          const srcMigrations = path.resolve(rootDir, 'migrations');
          const distMigrations = path.resolve(distDir, 'migrations');
          if (fs.existsSync(distDir) && fs.existsSync(srcMigrations)) {
            fs.cpSync(srcMigrations, distMigrations, {
              recursive: true,
              force: true,
            });
          }
          const bootstrapEntry = path.resolve(
            rootDir,
            'src/backend/foundation/bootstrap.ts',
          );
          if (fs.existsSync(bootstrapEntry)) {
            const distBootstrapOut = path.resolve(
              distDir,
              'server-bootstrap.mjs',
            );
            const distServerOut = path.resolve(
              rootDir,
              'dist-server/bootstrap.mjs',
            );
            buildSync({
              entryPoints: [bootstrapEntry],
              bundle: true,
              platform: 'node',
              format: 'esm',
              packages: 'external',
              outfile: distBootstrapOut,
            });
            fs.mkdirSync(path.dirname(distServerOut), {recursive: true});
            fs.cpSync(distBootstrapOut, distServerOut, {force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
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
