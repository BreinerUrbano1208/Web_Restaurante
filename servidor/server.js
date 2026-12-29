require('dotenv').config();

const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');

// ---------- Configuración ----------
// lee variables en render
const { DATABASE_URL, ADMIN_PASSWORD, JWT_SECRET, PORT = 3000 } = process.env;

if (!DATABASE_URL || !ADMIN_PASSWORD || !JWT_SECRET) {
  console.error('Faltan datos de configuración (DATABASE_URL, ADMIN_PASSWORD, JWT_SECRET).');
  process.exit(1);
}

if (!process.env.STAFF_PASSWORD) {
  console.warn(
    'Aviso: falta STAFF_PASSWORD. Cocina no podrá iniciar sesión hasta que la configures.',
  );
}

const { error } = require('./utilidades/respuestas');
const { asegurarAdmin } = require('./modelos/usuario');

const WEB = process.env.WEB_DIST || path.join(__dirname, '..', 'Codigo', 'web', 'dist');
const hayWeb = fs.existsSync(path.join(WEB, 'index.html'));

// ---------- Aplicación ----------
const app = express();

// Render pone un proxy delante: sin esto, todos los usuarios parecerían tener la misma IP
// y el bloqueo por intentos fallidos afectaría a todos a la vez.
app.set('trust proxy', 1);
app.use(cors());
app.use(express.json({ limit: '300kb' }));

// ---------- Estado del servidor ----------
// Si el servidor también entrega la web, "/" muestra la página; /api/health sirve para revisar que esté vivo.
// version = commit publicado (lo pone Render), para confirmar que un despliegue ya quedó.
app.get('/api/health', (req, res) =>
  res.json({ ok: true, version: (process.env.RENDER_GIT_COMMIT || 'local').slice(0, 7) }),
);

app.get('/', (req, res, next) => (hayWeb ? next() : res.json({ ok: true })));

// ---------- API ----------
app.use('/api', require('./rutas'));

// ---------- Página web (opcional) ----------
// Si existe la carpeta ../Codigo/web/dist (después de "npm run build" en Codigo/web), el mismo servidor entrega la página.
// Así la web y la API viven en un solo servicio de Render, sin problemas de CORS.
if (hayWeb) {
  app.use(express.static(WEB, { index: false, maxAge: '1h' }));
  app.get(/^\/(?!api(\/|$)).*/, (req, res) => res.sendFile(path.join(WEB, 'index.html')));
  console.log(`Sirviendo la página web desde ${WEB}`);
}

// ---------- Errores ----------
app.use((req, res) => error(res, 404, 'Ruta no encontrada.'));

app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return error(res, 400, 'JSON no válido.');
  console.error(err);
  error(res, 500, 'Error interno del servidor.');
});

// ---------- Arranque ----------
app.listen(PORT, '0.0.0.0', () => console.log(`Servidor listo en el puerto ${PORT}`));

// Crea/actualiza la cuenta del administrador (ADMIN_EMAIL). Si la tabla aún no existe, solo avisa.
asegurarAdmin().catch((e) =>
  console.error('No se pudo preparar la cuenta del administrador:', e.message),
);
