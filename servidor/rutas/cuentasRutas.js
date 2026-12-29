const express = require('express');
const { soloCliente, cualquiera, soloAdmin } = require('../middlewares/autenticacion');
const { limitador } = require('../middlewares/limitador');
const { asyncH } = require('../utilidades/respuestas');
const cuentas = require('../controladores/cuentasControlador');
const dispositivos = require('../controladores/dispositivosControlador');
const personal = require('../controladores/personalControlador');

const router = express.Router();

const limiteRegistro = limitador(10, 60 * 60 * 1000, 'Demasiados registros. Intenta más tarde.');
const limiteLogin = limitador(15, 10 * 60 * 1000, 'Demasiados intentos. Espera unos minutos.');
const limiteCodigo = limitador(12, 15 * 60 * 1000, 'Demasiados intentos. Espera unos minutos.');

// Registro, inicio de sesión y contraseña
router.post('/cuentas/register', limiteRegistro, asyncH(cuentas.registrar));
router.post('/cuentas/login', limiteLogin, asyncH(cuentas.iniciarSesion));
router.post('/cuentas/verificar', limiteCodigo, asyncH(cuentas.verificarCorreo));
router.post('/cuentas/reenviar', limiteCodigo, asyncH(cuentas.reenviarCodigo));
router.post('/cuentas/olvide', limiteCodigo, asyncH(cuentas.olvideContrasena));
router.post('/cuentas/restablecer', limiteCodigo, asyncH(cuentas.restablecerContrasena));

// Mi perfil
router.get('/cuentas/me', soloCliente, asyncH(cuentas.verPerfil));
router.patch('/cuentas/me', cualquiera, asyncH(cuentas.editarPerfil));

// Dispositivos para notificaciones push
router.post('/dispositivos', cualquiera, asyncH(dispositivos.registrarDispositivo));
router.post('/dispositivos/prueba', cualquiera, asyncH(dispositivos.probarDispositivo));
router.delete('/dispositivos', cualquiera, asyncH(dispositivos.quitarDispositivo));

// Administrador: personal (cajeros, cocina y otros administradores)
router.get('/admin/staff', soloAdmin, asyncH(personal.listarPersonal));
router.post('/admin/staff', soloAdmin, asyncH(personal.crearPersonal));
router.patch('/admin/staff/:id', soloAdmin, asyncH(personal.activarPersonal));
router.put('/admin/staff/:id', soloAdmin, asyncH(personal.editarPersonal));
router.delete('/admin/staff/:id', soloAdmin, asyncH(personal.eliminarPersonal));

// Eliminar mi cuenta
router.delete('/cuentas/me', soloCliente, asyncH(cuentas.eliminarMiCuenta));

module.exports = router;
