const express = require('express');
const { cajeroAdmin, soloAdmin } = require('../middlewares/autenticacion');
const { limitador } = require('../middlewares/limitador');
const { asyncH } = require('../utilidades/respuestas');
const jornadas = require('../controladores/jornadasControlador');

const router = express.Router();

const limiteCierre = limitador(
  8,
  10 * 60 * 1000,
  'Demasiados intentos de cierre. Espera unos minutos.',
);

const limiteApertura = limitador(
  8,
  10 * 60 * 1000,
  'Demasiados intentos de apertura. Espera unos minutos.',
);

// Público: ¿el restaurante está abierto?
router.get('/jornada/status', asyncH(jornadas.verEstadoJornada));

// Cajero: abrir el sistema (empieza la jornada)
router.post('/jornada/open', cajeroAdmin, limiteApertura, asyncH(jornadas.abrirJornada));

// Cajero y administrador: resumen en vivo de la jornada abierta
router.get('/jornada/summary', cajeroAdmin, asyncH(jornadas.verResumen));

// Cerrar la jornada (cierre de caja)
router.post('/jornada/close', cajeroAdmin, limiteCierre, asyncH(jornadas.cerrarJornada));

// Administrador: pedidos de una jornada (evidencia del cierre)
router.get('/admin/jornadas/:id/orders', soloAdmin, asyncH(jornadas.pedidosDeJornada));

// Administrador: historial de jornadas
router.get('/admin/jornadas', soloAdmin, asyncH(jornadas.listarJornadas));

module.exports = router;
