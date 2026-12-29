const express = require('express');
const { salon, soloAdmin } = require('../middlewares/autenticacion');
const { asyncH } = require('../utilidades/respuestas');
const mesas = require('../controladores/mesasControlador');

const router = express.Router();

// Público: mesas que el cliente puede elegir
router.get('/tables', asyncH(mesas.listarMesasDisponibles));

// Salón y administrador
router.get('/admin/tables', salon, asyncH(mesas.listarMesas));
router.post('/admin/tables', soloAdmin, asyncH(mesas.crearMesa));
router.put('/admin/tables/:id', soloAdmin, asyncH(mesas.editarMesa));
router.delete('/admin/tables/:id', soloAdmin, asyncH(mesas.eliminarMesa));

module.exports = router;
