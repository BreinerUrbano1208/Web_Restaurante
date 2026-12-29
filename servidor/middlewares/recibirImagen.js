// Recibe la imagen de un formulario y la deja en req.file.
const multer = require('multer');
const { MAX_BYTES } = require('../servicios/almacenamiento');
const { error } = require('../utilidades/respuestas');

const subir = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1 },
});

function recibirImagen(req, res, next) {
  subir.single('image')(req, res, (err) => {
    if (!err) return next();

    if (err.code === 'LIMIT_FILE_SIZE')
      return error(res, 413, 'La imagen es demasiado grande (máximo 3 MB).');

    return error(res, 400, 'No se pudo leer la imagen enviada.');
  });
}

module.exports = { recibirImagen };
