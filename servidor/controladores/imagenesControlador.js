// Subida de imágenes de productos.
const crypto = require('crypto');
const {
  SUPABASE_URL,
  SERVICE_KEY,
  tipoImagen,
  asegurarBucket,
  BUCKET,
  cabeceras,
} = require('../servicios/almacenamiento');
const { error } = require('../utilidades/respuestas');

async function subirImagen(req, res) {
  if (!SUPABASE_URL || !SERVICE_KEY)
    return error(res, 503, 'La subida de imágenes no está configurada en el servidor.');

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

  res
    .status(201)
    .json({ imageUrl: `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${nombre}` });
}

module.exports = { subirImagen };
