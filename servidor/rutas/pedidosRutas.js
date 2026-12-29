const express = require('express');
const {
  soloCliente,
  personal,
  cajeroAdmin,
  salon,
  soloAdmin,
} = require('../middlewares/autenticacion');
const { limitador } = require('../middlewares/limitador');
const { asyncH } = require('../utilidades/respuestas');
const pedidosCliente = require('../controladores/pedidosClienteControlador');
const pedidos = require('../controladores/pedidosControlador');
const cuentaMesa = require('../controladores/cuentaMesaControlador');
const pedidosSalon = require('../controladores/pedidosSalonControlador');
const historial = require('../controladores/historialControlador');

const router = express.Router();

const limitePedidos = limitador(
  40,
  10 * 60 * 1000,
  'Demasiados pedidos seguidos. Espera unos minutos.',
);

// Cliente: crear pedido y ver su estado (sin contraseña)
router.post('/orders', soloCliente, limitePedidos, asyncH(pedidosCliente.crearPedido));
router.get('/orders/:id/status', asyncH(pedidosCliente.verEstado));

// Cocina y administrador
router.get('/orders', personal, asyncH(pedidos.listarPedidos));
router.get('/orders/news', personal, asyncH(pedidos.novedades));
router.get('/orders/:id', personal, asyncH(pedidos.verPedido));
router.patch('/orders/:id/status', personal, asyncH(pedidos.avanzarEstado));
router.post('/orders/:id/dispatch', cajeroAdmin, asyncH(pedidos.despachar));
router.post('/orders/:id/pay', cajeroAdmin, asyncH(pedidos.confirmarPago));

// Cliente: mis pedidos
router.get('/cuentas/me/orders', soloCliente, asyncH(pedidosCliente.misPedidos));

// Cuenta de una mesa
router.get('/tables/:numero/account', salon, asyncH(cuentaMesa.verCuenta));
router.post('/tables/:numero/orders', salon, asyncH(cuentaMesa.agregarPedido));

// Pedidos para llevar y a domicilio que toma el personal, y cambios a un pedido que sigue en cocina
router.post('/salon/orders', salon, asyncH(pedidosSalon.tomarPedido));
router.put('/salon/orders/:id', salon, asyncH(pedidosSalon.corregirPedido));
router.patch('/orders/:id/notes', salon, asyncH(pedidosSalon.cambiarObservaciones));
router.post('/orders/:id/addons', salon, asyncH(pedidosSalon.cambiarAdiciones));
router.post('/orders/:id/remove-items', salon, asyncH(pedidosSalon.quitarProductos));

// Cobrar una mesa
router.post('/tables/:numero/bill', salon, asyncH(cuentaMesa.facturar));
router.post('/tables/:numero/prepay', salon, asyncH(cuentaMesa.cobrarAntesDeServir));
router.post('/orders/:id/served', salon, asyncH(pedidos.marcarServido));

// Cajero y administrador
router.post('/orders/:id/cancel', cajeroAdmin, asyncH(pedidos.cancelarPedido));
router.post('/tables/:numero/move', salon, asyncH(cuentaMesa.cambiarDeMesa));
router.patch('/orders/:id/table', cajeroAdmin, asyncH(pedidos.cambiarMesaDelPedido));
router.patch('/orders/:id/payment', cajeroAdmin, asyncH(pedidos.corregirMetodoPago));

// Administrador: historial
router.get('/admin/jornadas/:id/detail', soloAdmin, asyncH(historial.detalleDeJornada));
router.get('/admin/orders/history', soloAdmin, asyncH(historial.historialDePedidos));

module.exports = router;
