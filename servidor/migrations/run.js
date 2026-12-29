// Uso:  npm run migrate     (lee DATABASE_URL del archivo .env)
// Aplica en orden los archivos .sql de esta carpeta y anota cuáles ya se aplicaron
// (tabla schema_migrations), así una migración nunca se repite.
require('dotenv').config();

const fs = require('fs');
const path = require('path');

(async () => {
  if (!process.env.DATABASE_URL) {
    console.error(
      'Falta DATABASE_URL: revisa que el archivo se llame exactamente .env (no .env.txt) y esté en la carpeta servidor.',
    );
    process.exitCode = 1;
    return;
  }

  // Muestra a qué servidor se conecta (sin la contraseña) para detectar enlaces mal copiados.
  try {
    const u = new URL(process.env.DATABASE_URL);

    console.log(
      'Conectando a',
      `${u.hostname}:${u.port || 5432}`,
      'como',
      decodeURIComponent(u.username),
    );
  } catch {
    console.error(
      'DATABASE_URL no es un enlace válido. Si tu contraseña tiene símbolos como @ # / ? %, cámbiala por una solo con letras y números.',
    );
    process.exitCode = 1;
    return;
  }

  const pool = require('../config/db');

  const archivos = fs
    .readdirSync(__dirname)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  let actual = '(la conexión)';

  try {
    await pool.query(
      'create table if not exists schema_migrations (nombre text primary key, aplicada_en timestamptz not null default now())',
    );

    const hechas = new Set(
      (await pool.query('select nombre from schema_migrations')).rows.map((r) => r.nombre),
    );

    for (const nombre of archivos) {
      actual = nombre;

      if (hechas.has(nombre)) {
        console.log('Ya aplicada:', nombre);
        continue;
      }

      await pool.query(fs.readFileSync(path.join(__dirname, nombre), 'utf8'));
      await pool.query('insert into schema_migrations (nombre) values ($1)', [nombre]);
      console.log('Aplicada:', nombre);
    }

    console.log('Migración aplicada correctamente.');
  } catch (e) {
    const partes = [
      e.code,
      e.message,
      ...(e.errors || []).map((x) => `${x.code || ''} ${x.message || ''}`.trim()),
    ];

    console.error(
      'La migración falló en',
      actual,
      '(ese archivo no cambió nada):',
      partes.filter(Boolean).join(' | ') || String(e),
    );
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
