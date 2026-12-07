import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Netlify sets URL to the site's main address, so the preview links follow a new domain after a deploy.
const SITE_URL = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.URL || 'https://sparsh-app.netlify.app';

export default defineConfig({
  plugins: [
    react(),
    { name: 'site-url', transformIndexHtml: (html: string) => html.replaceAll('%SITE_URL%', SITE_URL) },
    VitePWA({
      registerType: 'autoUpdate',
      manifest: false, // public/manifest.webmanifest and public/admin.webmanifest, linked by index.html
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,png,jpg,svg,webmanifest}'],
        globIgnores: ['images/og-sparsh.jpg'], // only link previews use it
        navigateFallback: '/index.html',
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  server: { port: 8080 },
});
