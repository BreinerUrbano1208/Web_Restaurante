// Uso:  npm run migrate     (lee DATABASE_URL del archivo .env)
// Aplica en orden los archivos .sql de esta carpeta y anota cuáles ya se aplicaron
// (tabla schema_migrations), así una migración nunca se repite.
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const pool = require('../lib/db');

(async () => {
  const archivos = fs.readdirSync(__dirname).filter((f) => f.endsWith('.sql')).sort();
  try {
    await pool.query('create table if not exists schema_migrations (nombre text primary key, aplicada_en timestamptz not null default now())');
    const hechas = new Set((await pool.query('select nombre from schema_migrations')).rows.map((r) => r.nombre));
    for (const nombre of archivos) {
      if (hechas.has(nombre)) { console.log('Ya aplicada:', nombre); continue; }
      await pool.query(fs.readFileSync(path.join(__dirname, nombre), 'utf8'));
      await pool.query('insert into schema_migrations (nombre) values ($1)', [nombre]);
      console.log('Aplicada:', nombre);
    }
    console.log('Migración aplicada correctamente.');
  } catch (e) {
    console.error('La migración falló (ese archivo no cambió nada):', e.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
