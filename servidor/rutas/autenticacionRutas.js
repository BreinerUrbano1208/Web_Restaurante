const express = require('express');
const autenticacion = require('../controladores/autenticacionControlador');

const router = express.Router();

router.post('/auth/login', autenticacion.login);

module.exports = router;
