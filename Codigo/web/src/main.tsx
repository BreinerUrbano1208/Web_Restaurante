import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { vigilarTeclado } from './lib/teclado';
import './index.css';
import './flujos.css';
import './tienda.css';
import './marca.css';
import './caja.css';

vigilarTeclado();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
