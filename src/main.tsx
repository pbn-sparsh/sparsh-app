import React, { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/anek-gujarati';
import './styles.css';
import App from './App';
import PassPage from './PassPage';
import { requestPersistence } from './kv';
import { watchInstall } from './install';
import { loadPass, passUrl } from './myPass';

const Admin = lazy(() => import('./admin/Admin'));
const path = location.pathname.replace(/\/$/, '');
const isAdmin = path === '/admin';
requestPersistence();
watchInstall();
// opened from the Home Screen icon: go straight to the pass saved on this phone
if (location.search === '?app') loadPass().then((p) => p && location.replace(passUrl(p.code))).catch(() => {});

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isAdmin ? (
      <Suspense fallback={<p className="boot">Loading…</p>}>
        <Admin />
      </Suspense>
    ) : path === '/pass' ? (
      <PassPage />
    ) : (
      <App />
    )}
  </React.StrictMode>
);
