const express = require('express');
const { cualquiera } = require('../middlewares/autenticacion');
const { asyncH } = require('../utilidades/respuestas');
const avisosWeb = require('../controladores/avisosWebControlador');

const router = express.Router();

router.get('/push/key', avisosWeb.verLlavePublica);
router.post('/push/subscribe', cualquiera, asyncH(avisosWeb.suscribir));
router.post('/push/unsubscribe', cualquiera, asyncH(avisosWeb.quitarSuscripcion));

module.exports = router;
