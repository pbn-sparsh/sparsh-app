import React, { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource/noto-sans-gujarati/400.css';
import '@fontsource/noto-sans-gujarati/700.css';
import './styles.css';
import App from './App';
import PassPage from './PassPage';
import { requestPersistence } from './kv';
import { watchInstall } from './install';

const Admin = lazy(() => import('./admin/Admin'));
const path = location.pathname.replace(/\/$/, '');
const isAdmin = path === '/admin';
requestPersistence();
watchInstall();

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
