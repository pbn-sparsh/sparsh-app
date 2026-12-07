import React, { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource/noto-sans-gujarati/400.css';
import '@fontsource/noto-sans-gujarati/700.css';
import './styles.css';
import App from './App';
import { requestPersistence } from './kv';
import { watchInstall } from './install';

const Admin = lazy(() => import('./admin/Admin'));
const isAdmin = location.pathname.replace(/\/$/, '') === '/admin';
requestPersistence();
watchInstall();
// Set before the browser judges installability, so installing from /admin gives the desk app, not the guest form.
if (isAdmin) document.querySelector('link[rel="manifest"]')?.setAttribute('href', '/admin.webmanifest');

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isAdmin ? (
      <Suspense fallback={<p className="boot">Loading…</p>}>
        <Admin />
      </Suspense>
    ) : (
      <App />
    )}
  </React.StrictMode>
);
