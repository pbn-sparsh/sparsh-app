import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Netlify sets URL to the site's main address, so the preview links follow a new domain after a deploy.
const SITE_URL = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.URL || 'https://sparsh-app.netlify.app';

// Link previews read the plain HTML and run no scripts, so the desk needs a page of its own:
// the same app as index.html with different preview text (public/_redirects serves it at /admin).
const DESK_TITLE = 'Sparsh 2027 · Team Desk';
const DESK_TEXT = 'For the Sparsh organising team. Sign in to manage guests and gate entry.';
const deskPage = {
  name: 'desk-page',
  enforce: 'post' as const,
  generateBundle(this: { emitFile(f: { type: 'asset'; fileName: string; source: string }): void }, _: unknown, bundle: Record<string, unknown>) {
    const index = bundle['index.html'] as { source: string | Uint8Array } | undefined;
    if (!index) return;
    const html = String(index.source)
      .replace(/<title>[^<]*<\/title>/, `<title>${DESK_TITLE}</title>\n    <meta name="robots" content="noindex" />`)
      .replace(/(property="og:title" content=")[^"]*/, `$1${DESK_TITLE}`)
      .replace(/((?:name="description"|property="og:description") content=")[^"]*/g, `$1${DESK_TEXT}`)
      .replace(/(property="og:url" content="[^"]*)\/"/, '$1/admin"');
    this.emitFile({ type: 'asset', fileName: 'admin.html', source: html });
  },
};

export default defineConfig({
  plugins: [
    react(),
    { name: 'site-url', transformIndexHtml: (html: string) => html.replaceAll('%SITE_URL%', SITE_URL) },
    deskPage,
    VitePWA({
      registerType: 'autoUpdate',
      manifest: false, // public/manifest.webmanifest and public/admin.webmanifest, linked by index.html
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,png,jpg,svg,webmanifest}'],
        globIgnores: ['images/og-sparsh.jpg', 'admin.html'], // only link previews use these
        navigateFallback: '/index.html',
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  server: { port: 8080 },
});
