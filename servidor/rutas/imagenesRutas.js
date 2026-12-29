const express = require('express');
const { soloAdmin } = require('../middlewares/autenticacion');
const { recibirImagen } = require('../middlewares/recibirImagen');
const { asyncH } = require('../utilidades/respuestas');
const imagenes = require('../controladores/imagenesControlador');

const router = express.Router();

router.post('/admin/uploads', soloAdmin, recibirImagen, asyncH(imagenes.subirImagen));

module.exports = router;
