import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Guide } from './Guide';
import './styles.css';

const base = import.meta.env.BASE_URL;

createRoot(document.getElementById('root')!).render(
  <BrowserRouter basename={base}>
    <Guide />
  </BrowserRouter>,
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${base}sw.js`, { scope: base }).catch((error) => {
      console.warn('No se pudo registrar la PWA de Acogida.', error);
    });
  });
}
