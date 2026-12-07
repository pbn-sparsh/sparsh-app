import React, { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/anek-gujarati';
import './styles.css';
import App from './App';
import PassPage from './PassPage';
import { requestPersistence } from './kv';
import { watchInstall } from './install';
import Sparkles from './Sparkles';
import { buzzOnTap } from './motion';

const Admin = lazy(() => import('./admin/Admin'));
const path = location.pathname.replace(/\/$/, '');
const isAdmin = path === '/admin';
requestPersistence();
watchInstall();
// the movement is for guests; the desk stays plain and fast
if (!isAdmin) {
  document.documentElement.classList.add('guest');
  buzzOnTap();
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isAdmin ? (
      <Suspense fallback={<p className="boot">Loading…</p>}>
        <Admin />
      </Suspense>
    ) : path === '/pass' ? (
      <>
        <Sparkles />
        <PassPage />
      </>
    ) : (
      <>
        <Sparkles />
        <App />
      </>
    )}
  </React.StrictMode>
);
