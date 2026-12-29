const express = require('express');
const { cajeroAdmin, soloAdmin } = require('../middlewares/autenticacion');
const { asyncH } = require('../utilidades/respuestas');
const repartidores = require('../controladores/repartidoresControlador');

const router = express.Router();

router.get('/couriers', cajeroAdmin, asyncH(repartidores.buscarRepartidores));
router.get('/admin/couriers', soloAdmin, asyncH(repartidores.listarRepartidores));
router.post('/admin/couriers', soloAdmin, asyncH(repartidores.crearRepartidor));
router.put('/admin/couriers/:id', soloAdmin, asyncH(repartidores.editarRepartidor));
router.delete('/admin/couriers/:id', soloAdmin, asyncH(repartidores.eliminarRepartidor));

module.exports = router;
