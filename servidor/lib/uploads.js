const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const { error, asyncH } = require('./helpers');
const { soloAdmin } = require('./auth');

const router = express.Router();

const BUCKET = 'product-images';
const MAX_BYTES = 3 * 1024 * 1024;
const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || '';

const subir = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BYTES, files: 1 } });

// No se confía en lo que diga la app: se mira el contenido real del archivo.
function tipoImagen(b) {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (b.length > 12 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

const cabeceras = (extra = {}) => ({ Authorization: `Bearer ${SERVICE_KEY}`, apikey: SERVICE_KEY, ...extra });

// Crea el bucket público la primera vez (si ya existe, no pasa nada).
let bucketListo = false;
async function asegurarBucket() {
  if (bucketListo) return;
  const r = await fetch(`${SUPABASE_URL}/storage/v1/bucket`, {
    method: 'POST',
    headers: cabeceras({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      id: BUCKET, name: BUCKET, public: true,
      file_size_limit: MAX_BYTES, allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp'],
    }),
  });
  if (r.ok) { bucketListo = true; return; }
  const texto = await r.text();
  if (r.status === 409 || /already exists|duplicate/i.test(texto)) { bucketListo = true; return; }
  throw new Error(`No se pudo preparar el bucket (${r.status}): ${texto}`);
}

router.post('/admin/uploads', soloAdmin, (req, res, next) => {
  subir.single('image')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return error(res, 413, 'La imagen es demasiado grande (máximo 3 MB).');
    return error(res, 400, 'No se pudo leer la imagen enviada.');
  });
}, asyncH(async (req, res) => {
  if (!SUPABASE_URL || !SERVICE_KEY) return error(res, 503, 'La subida de imágenes no está configurada en el servidor.');
  if (!req.file) return error(res, 400, 'Falta la imagen (campo "image").');

  const tipo = tipoImagen(req.file.buffer);
  if (!tipo) return error(res, 415, 'Solo se aceptan imágenes JPG, PNG o WEBP.');

  await asegurarBucket();
  const nombre = `${crypto.randomUUID()}.${tipo.ext}`;
  const r = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${nombre}`, {
    method: 'POST',
    headers: cabeceras({ 'Content-Type': tipo.mime, 'cache-control': 'max-age=31536000' }),
    body: req.file.buffer,
  });
  if (!r.ok) throw new Error(`Supabase Storage respondió ${r.status}: ${await r.text()}`);

  res.status(201).json({ imageUrl: `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${nombre}` });
}));

module.exports = router;
