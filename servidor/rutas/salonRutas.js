const express = require('express');
const {
  soloAdmin,
  soloCliente,
  salon,
  cocinaAdmin,
  personal,
} = require('../middlewares/autenticacion');
const { limitador } = require('../middlewares/limitador');
const { asyncH } = require('../utilidades/respuestas');
const negocio = require('../controladores/negocioControlador');
const llamados = require('../controladores/llamadosControlador');
const salonControlador = require('../controladores/salonControlador');
const reservas = require('../controladores/reservasControlador');

const router = express.Router();

const limiteLlamados = limitador(20, 10 * 60 * 1000, 'Ya avisamos al mesero. Espera un momento.');

// Datos públicos del negocio
router.get('/business', asyncH(negocio.verNegocio));

// Administrador: configuración completa
router.get('/admin/business', soloAdmin, asyncH(negocio.verConfiguracion));
router.put('/admin/business', soloAdmin, asyncH(negocio.guardarConfiguracion));

// Cliente: llamar mesero / pedir cuenta
router.post('/table-calls', soloCliente, limiteLlamados, asyncH(llamados.llamarMesero));
router.get('/table-calls', soloCliente, asyncH(llamados.verMisLlamados));

// Salón: panel "Mi salón"
router.get('/salon', salon, asyncH(salonControlador.verSalon));
router.post('/calls/:id/attend', salon, asyncH(llamados.atenderLlamado));

// Reservas
router.get('/reservations', salon, asyncH(reservas.listarReservas));
router.post('/reservations', salon, asyncH(reservas.crearReserva));
router.put('/reservations/:id', salon, asyncH(reservas.editarReserva));

// Cocina: timbre para llamar al mesero
router.post('/kitchen-calls', cocinaAdmin, asyncH(llamados.tocarTimbre));
router.get('/kitchen-calls', personal, asyncH(llamados.verTimbres));

// Administrador: avisos (se calculan al consultar)
router.get('/admin/alerts', soloAdmin, asyncH(salonControlador.verAlertas));

module.exports = router;
