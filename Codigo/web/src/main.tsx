import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { vigilarTeclado } from './controlador/navegador/teclado';
import './vista/estilos/index.css';
import './vista/estilos/flujos.css';
import './vista/estilos/tienda.css';
import './vista/estilos/marca.css';
import './vista/estilos/caja.css';

vigilarTeclado();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
