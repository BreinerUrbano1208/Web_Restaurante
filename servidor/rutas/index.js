// Todas las rutas de la API. El orden importa: gana la primera que coincide.
const express = require('express');

const router = express.Router();

router.use(require('./autenticacionRutas'));
router.use(require('./productosRutas'));
router.use(require('./cuentasRutas'));
router.use(require('./pedidosRutas'));
router.use(require('./mesasRutas'));
router.use(require('./repartidoresRutas'));
router.use(require('./salonRutas'));
router.use(require('./jornadasRutas'));
router.use(require('./imagenesRutas'));
router.use(require('./avisosWebRutas'));

module.exports = router;
