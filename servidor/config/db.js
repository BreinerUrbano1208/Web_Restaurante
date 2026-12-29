const { Pool } = require('pg');

// lee la url de la base de datos para conectarse
const { DATABASE_URL } = process.env;

// Supabase exige SSL; una base local de pruebas no.
const esLocal = /@(localhost|127\.0\.0\.1)(:|\/)/.test(DATABASE_URL || '');

const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: esLocal ? false : { rejectUnauthorized: false },
});

// Sin este manejador, una conexión inactiva que se cae tumba todo el servidor.
pool.on('error', (e) =>
  console.error('Error en conexión inactiva de la base de datos:', e.message),
);

module.exports = pool;
