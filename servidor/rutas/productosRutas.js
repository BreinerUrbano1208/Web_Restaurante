const express = require('express');
const { soloAdmin } = require('../middlewares/autenticacion');
const { asyncH } = require('../utilidades/respuestas');
const productos = require('../controladores/productosControlador');

const router = express.Router();

// Productos
router.get('/products', asyncH(productos.listarProductos));
router.get('/admin/products', soloAdmin, asyncH(productos.listarTodosLosProductos));
router.get('/products/:id', asyncH(productos.verProducto));
router.post('/products', soloAdmin, asyncH(productos.crearProducto));
router.put('/products/:id', soloAdmin, asyncH(productos.editarProducto));
router.patch('/products/:id', soloAdmin, asyncH(productos.cambiarDisponibilidad));
router.delete('/products/:id', soloAdmin, asyncH(productos.eliminarProducto));

module.exports = router;
