// Pedidos que toma o corrige el personal.
const pool = require('../config/db');
const { ROLES } = require('../config/roles');
const { ADICION, revisarAdiciones } = require('../modelos/opciones');
const {
  prepararLineas,
  quienSoy,
  guardarLineas,
  obtenerPedido,
  catalogoAdiciones,
  ACTIVOS,
} = require('../modelos/pedido');
const push = require('../servicios/avisos');
const { error } = require('../utilidades/respuestas');
const { celularColombiano, METODOS_PAGO, parseId } = require('../utilidades/validaciones');

// El personal toma un pedido para llevar o a domicilio (cliente en el mostrador o por teléfono).
// Body: { type: 'recoger'|'domicilio', customerName, phone?, address?, neighborhood?, paymentMethod?, note?, items }
async function tomarPedido(req, res) {
  const b = req.body || {};

  if (!['recoger', 'domicilio'].includes(b.type))
    return error(res, 400, 'Elige si es para llevar o a domicilio.');

  const domicilio = b.type === 'domicilio';

  const nombre = typeof b.customerName === 'string' ? b.customerName.trim() : '';

  if (nombre.length < 2 || nombre.length > 60)
    return error(res, 400, 'Escribe el nombre del cliente (entre 2 y 60 letras).');

  // Para llevar, el celular es opcional: el cliente suele estar esperando en el local.
  const escrito = typeof b.phone === 'string' ? b.phone.trim() : '';
  const celular = escrito ? celularColombiano(escrito) : '';

  if (celular === null || (domicilio && !celular)) {
    return error(res, 400, 'Escribe un celular colombiano válido (10 números, empieza por 3).');
  }

  let direccion = null;
  let barrio = null;

  if (domicilio) {
    direccion = typeof b.address === 'string' ? b.address.trim() : '';
    barrio = typeof b.neighborhood === 'string' ? b.neighborhood.trim() : '';

    if (direccion.length < 5 || direccion.length > 120)
      return error(res, 400, 'Escribe la dirección de entrega (mínimo 5 letras).');

    if (barrio.length < 2 || barrio.length > 80)
      return error(res, 400, 'Escribe el barrio o conjunto.');
  }

  const metodo = String(b.paymentMethod || 'EFECTIVO').toUpperCase();
  if (!METODOS_PAGO.includes(metodo)) return error(res, 400, 'Elige un método de pago válido.');
  const nota = typeof b.note === 'string' ? b.note.trim() : '';

  if (nota.length > 300)
    return error(res, 400, 'Las observaciones son muy largas (máximo 300 caracteres).');

  const client = await pool.connect();

  try {
    await client.query('begin');
    const jor = await client.query('select id from jornadas where cerrada_en is null');

    if (!jor.rowCount) {
      await client.query('rollback');
      return error(res, 409, 'Primero abre la jornada.');
    }

    const prep = await prepararLineas(client, b.items, { notaBasta: true });

    if (prep.fallo) {
      await client.query('rollback');
      return error(res, prep.fallo[0], prep.fallo[1]);
    }

    const yo = await quienSoy(client, req);

    const ped = await client.query(
      `insert into pedidos (nombre_cliente, celular, tipo, direccion, barrio, observaciones, total, estado, metodo_pago, jornada_id,
                            tomado_por_nombre, tomado_por_rol)
       values ($1,$2,$3,$4,$5,$6,$7,'RECIBIDO',$8,$9,$10,$11) returning id`,
      [
        nombre,
        celular,
        b.type,
        direccion,
        barrio,
        nota,
        prep.total,
        metodo,
        jor.rows[0].id,
        yo.nombre,
        yo.rol,
      ],
    );
    const id = ped.rows[0].id;
    await guardarLineas(client, id, prep.lineas);
    await client.query('commit');
    res.status(201).json(await obtenerPedido(id));
    const etiqueta = domicilio ? 'a domicilio' : 'para llevar';

    push.avisarRoles([ROLES.COCINA], {
      titulo: 'Nuevo pedido en cocina',
      texto: `#${id} ${etiqueta}`,
      datos: { tipo: 'nuevo', pedidoId: id },
    });

    // Si lo tomó un mesero, caja debe enterarse porque es quien lo cobra.
    if (req.rol === ROLES.MESERO) {
      push.avisarRoles([ROLES.CAJERO], {
        titulo: `Nuevo pedido ${etiqueta}`,
        texto: `#${id} de ${nombre} · $${prep.total.toLocaleString('es-CO')}`,
        datos: { tipo: 'nuevo', pedidoId: id },
      });
    }
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

// El personal corrige un pedido para llevar o a domicilio (productos, datos del cliente, pago e indicaciones).
// Solo mientras no esté listo ni pagado, para no cambiar algo que ya salió de cocina o ya se cobró.
async function corregirPedido(req, res) {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const b = req.body || {};
  const actual = await pool.query('select tipo, estado, pagado from pedidos where id = $1', [id]);
  if (!actual.rowCount) return error(res, 404, 'Ese pedido no existe.');
  const ped = actual.rows[0];

  if (!['recoger', 'domicilio'].includes(ped.tipo))
    return error(res, 400, 'Solo se editan pedidos para llevar o a domicilio.');

  if (!['RECIBIDO', 'EN_PREPARACION'].includes(ped.estado))
    return error(res, 409, 'Este pedido ya salió de cocina: ya no se puede editar.');

  if (ped.pagado) return error(res, 409, 'Este pedido ya está pagado: ya no se puede editar.');
  const domicilio = ped.tipo === 'domicilio';

  const nombre = typeof b.customerName === 'string' ? b.customerName.trim() : '';

  if (nombre.length < 2 || nombre.length > 60)
    return error(res, 400, 'Escribe el nombre del cliente (entre 2 y 60 letras).');

  const escrito = typeof b.phone === 'string' ? b.phone.trim() : '';
  const celular = escrito ? celularColombiano(escrito) : '';

  if (celular === null || (domicilio && !celular)) {
    return error(res, 400, 'Escribe un celular colombiano válido (10 números, empieza por 3).');
  }

  let direccion = null;
  let barrio = null;

  if (domicilio) {
    direccion = typeof b.address === 'string' ? b.address.trim() : '';
    barrio = typeof b.neighborhood === 'string' ? b.neighborhood.trim() : '';

    if (direccion.length < 5 || direccion.length > 120)
      return error(res, 400, 'Escribe la dirección de entrega (mínimo 5 letras).');

    if (barrio.length < 2 || barrio.length > 80)
      return error(res, 400, 'Escribe el barrio o conjunto.');
  }

  const metodo = String(b.paymentMethod || 'EFECTIVO').toUpperCase();
  if (!METODOS_PAGO.includes(metodo)) return error(res, 400, 'Elige un método de pago válido.');
  const nota = typeof b.note === 'string' ? b.note.trim() : '';

  if (nota.length > 300)
    return error(res, 400, 'Las observaciones son muy largas (máximo 300 caracteres).');

  const client = await pool.connect();

  try {
    await client.query('begin');
    const prep = await prepararLineas(client, b.items, { notaBasta: true });

    if (prep.fallo) {
      await client.query('rollback');
      return error(res, prep.fallo[0], prep.fallo[1]);
    }

    // Se vuelve a revisar el estado dentro de la transacción por si cocina lo terminó o caja lo cobró mientras tanto.
    const r = await client.query(
      `update pedidos set nombre_cliente = $2, celular = $3, direccion = $4, barrio = $5, metodo_pago = $6,
              observaciones = $7, total = $8, actualizado_en = now()
        where id = $1 and estado in ('RECIBIDO', 'EN_PREPARACION') and pagado = false returning id`,
      [id, nombre, celular, direccion, barrio, metodo, nota, prep.total],
    );

    if (!r.rowCount) {
      await client.query('rollback');

      return error(
        res,
        409,
        'El pedido cambió mientras lo editabas (ya está listo o pagado). Revisa y vuelve a intentar.',
      );
    }

    await client.query('delete from detalle_pedido where pedido_id = $1', [id]);
    await guardarLineas(client, id, prep.lineas);
    await client.query('commit');
    res.json(await obtenerPedido(id));

    push.avisarRoles([ROLES.COCINA], {
      titulo: 'Pedido modificado',
      texto: `#${id} cambió: revisa la comanda`,
      datos: { tipo: 'nuevo', pedidoId: id },
    });
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

// Agrega o corrige solo las observaciones de un pedido (de cualquier tipo) que sigue en cocina o en la plancha.
// No toca productos ni precios: por eso también sirve si ya está pagado.
// Body: { note?, items?: [{ lineId, note }] } — lo que no se manda queda como estaba.
async function cambiarObservaciones(req, res) {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const b = req.body || {};
  const conNota = b.note !== undefined;
  if (conNota && typeof b.note !== 'string') return error(res, 400, 'La observación no es válida.');
  const nota = conNota ? b.note.trim() : '';

  if (nota.length > 300)
    return error(res, 400, 'Las observaciones son muy largas (máximo 300 caracteres).');

  const items = b.items === undefined ? [] : b.items;

  if (
    !Array.isArray(items) ||
    items.length > 50 ||
    items.some((i) => !parseId(i?.lineId) || typeof i.note !== 'string')
  ) {
    return error(res, 400, 'Las observaciones de los productos no son válidas.');
  }

  const cambios = items.map((i) => ({
    linea: Number(i.lineId),
    nota: i.note.replace(/\s+/g, ' ').trim(),
  }));

  if (cambios.some((c) => c.nota.length > 140))
    return error(res, 400, 'La observación de un producto es muy larga (máximo 140 caracteres).');

  if (!conNota && !cambios.length) return error(res, 400, 'No hay observaciones para guardar.');

  const client = await pool.connect();

  try {
    await client.query('begin');

    const { rows } = await client.query(
      'select tipo, numero_mesa, estado from pedidos where id = $1 for update',
      [id],
    );

    const fallar = async (codigo, texto) => {
      await client.query('rollback');
      return error(res, codigo, texto);
    };

    if (!rows.length) return await fallar(404, 'Ese pedido no existe.');

    if (!['RECIBIDO', 'EN_PREPARACION'].includes(rows[0].estado))
      return await fallar(
        409,
        'Este pedido ya salió de cocina: ya no se le pueden cambiar las observaciones.',
      );

    for (const c of cambios) {
      const l = await client.query(
        'select personalizacion from detalle_pedido where id = $1 and pedido_id = $2',
        [c.linea, id],
      );

      if (!l.rowCount)
        return await fallar(
          409,
          'El pedido cambió mientras escribías. Vuelve a abrirlo e intenta de nuevo.',
        );

      const { note: _antes, ...resto } = l.rows[0].personalizacion || {};
      const nueva = { remove: [], choices: [], ...resto, ...(c.nota ? { note: c.nota } : {}) };
      const vacia = !nueva.remove.length && !nueva.choices.length && !nueva.note;

      await client.query('update detalle_pedido set personalizacion = $2 where id = $1', [
        c.linea,
        vacia ? null : JSON.stringify(nueva),
      ]);
    }

    await client.query(
      'update pedidos set observaciones = case when $2 then $3 else observaciones end, actualizado_en = now() where id = $1',
      [id, conNota, nota],
    );
    await client.query('commit');
    res.json(await obtenerPedido(id));

    const donde =
      rows[0].tipo === 'mesa'
        ? `Mesa ${rows[0].numero_mesa}`
        : rows[0].tipo === 'domicilio'
          ? 'Domicilio'
          : 'Para llevar';

    push.avisarRoles([ROLES.COCINA], {
      titulo: 'Cambió una observación',
      texto: `#${id} (${donde}): revisa la comanda`,
      datos: { tipo: 'nuevo', pedidoId: id },
    });
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

// Pone o cambia las adiciones de un plato que ya se envió, mientras siga en cocina o en la plancha y no esté pagado.
// Si de ese plato hay varios (2× filete) y solo uno lleva la adición, ese se separa en su propia línea.
// Body: { items: [{ lineId, quantity, addons: ['Tocineta', 'Tocineta', 'Queso'] }] } — addons es la lista completa que queda.
async function cambiarAdiciones(req, res) {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const items = req.body?.items;

  if (
    !Array.isArray(items) ||
    !items.length ||
    items.length > 50 ||
    items.some(
      (i) =>
        !parseId(i?.lineId) ||
        !parseId(i.quantity) ||
        !Array.isArray(i.addons) ||
        i.addons.some((a) => typeof a !== 'string'),
    )
  ) {
    return error(res, 400, 'Elige qué adición quieres poner.');
  }

  const client = await pool.connect();

  try {
    await client.query('begin');

    const fallar = async (codigo, texto) => {
      await client.query('rollback');
      return error(res, codigo, texto);
    };

    const { rows } = await client.query(
      'select tipo, numero_mesa, estado, pagado from pedidos where id = $1 for update',
      [id],
    );
    if (!rows.length) return await fallar(404, 'Ese pedido no existe.');
    const ped = rows[0];

    if (!['RECIBIDO', 'EN_PREPARACION'].includes(ped.estado))
      return await fallar(
        409,
        'Este pedido ya salió de cocina: ya no se le pueden poner adiciones.',
      );

    if (ped.pagado)
      return await fallar(
        409,
        'Este pedido ya está pagado: pide la adición como un producto nuevo.',
      );

    const catalogo = await catalogoAdiciones(client);

    const { rows: lineas } = await client.query(
      'select id, producto_id, nombre_producto, cantidad, precio_unitario, personalizacion from detalle_pedido where pedido_id = $1',
      [id],
    );
    const platos = [];

    for (const it of items) {
      const l = lineas.find((x) => x.id === Number(it.lineId));
      const n = Number(it.quantity);

      if (!l || n > l.cantidad)
        return await fallar(
          409,
          'El pedido cambió mientras elegías. Vuelve a abrirlo e intenta de nuevo.',
        );

      const antes = l.personalizacion || {};
      const viejas = (antes.choices || []).filter((c) => c.group === ADICION);

      // Las que ya tenía conservan el precio con que se pidieron.
      const e = revisarAdiciones(
        it.addons,
        [...viejas.map((c) => ({ titulo: c.option, precio: c.price })), ...catalogo],
        l.nombre_producto,
      );
      if (e.fallo) return await fallar(400, e.fallo);

      const nueva = {
        remove: [],
        ...antes,
        choices: [...(antes.choices || []).filter((c) => c.group !== ADICION), ...e.choices],
      };
      const vacia = !nueva.remove.length && !nueva.choices.length && !nueva.note;
      const suma = (cs) => cs.reduce((s, c) => s + Math.round(Number(c.price) * 100), 0);

      const precio =
        (Math.round(Number(l.precio_unitario) * 100) - suma(viejas) + suma(e.choices)) / 100;
      const custom = vacia ? null : JSON.stringify(nueva);

      if (n === l.cantidad) {
        await client.query(
          'update detalle_pedido set personalizacion = $2, precio_unitario = $3 where id = $1',
          [l.id, custom, precio],
        );
        l.cantidad = 0; // esta línea ya quedó: no se vuelve a tocar en este cambio
      } else {
        await client.query('update detalle_pedido set cantidad = cantidad - $2 where id = $1', [
          l.id,
          n,
        ]);
        l.cantidad -= n;

        await client.query(
          `insert into detalle_pedido (pedido_id, producto_id, nombre_producto, cantidad, precio_unitario, personalizacion)
           values ($1, $2, $3, $4, $5, $6)`,
          [id, l.producto_id, l.nombre_producto, n, precio, custom],
        );
      }

      platos.push(l.nombre_producto);
    }

    await client.query(
      `update pedidos set total = (select sum(cantidad * precio_unitario) from detalle_pedido where pedido_id = $1), actualizado_en = now()
        where id = $1`,
      [id],
    );
    await client.query('commit');
    res.json(await obtenerPedido(id));

    const donde =
      ped.tipo === 'mesa'
        ? `Mesa ${ped.numero_mesa}`
        : ped.tipo === 'domicilio'
          ? 'Domicilio'
          : 'Para llevar';

    push.avisarRoles([ROLES.COCINA], {
      titulo: 'Cambió una adición',
      texto: `#${id} (${donde}): ${[...new Set(platos)].join(', ')}`,
      datos: { tipo: 'nuevo', pedidoId: id },
    });
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

// Quita productos de un pedido (de cualquier tipo) que sigue en cocina o en la plancha: el cliente ya no los quiere.
// El total se vuelve a calcular con lo que queda. No toca uno ya pagado.
// Si el pedido queda vacío: en una mesa que tiene otros pedidos abiertos, ese pedido se cancela solo; si no, se rechaza.
// Body: { items: [{ lineId, quantity }] } — quantity es cuántos se quitan.
async function quitarProductos(req, res) {
  const id = parseId(req.params.id);
  if (!id) return error(res, 400, 'Id no válido.');
  const items = req.body?.items;

  if (
    !Array.isArray(items) ||
    !items.length ||
    items.length > 50 ||
    items.some((i) => !parseId(i?.lineId) || !parseId(i.quantity)) ||
    new Set(items.map((i) => Number(i.lineId))).size !== items.length
  ) {
    return error(res, 400, 'Elige qué producto quieres eliminar.');
  }

  const client = await pool.connect();

  try {
    await client.query('begin');

    const fallar = async (codigo, texto) => {
      await client.query('rollback');
      return error(res, codigo, texto);
    };

    const { rows } = await client.query(
      'select tipo, numero_mesa, estado, pagado from pedidos where id = $1 for update',
      [id],
    );
    if (!rows.length) return await fallar(404, 'Ese pedido no existe.');
    const ped = rows[0];

    if (!['RECIBIDO', 'EN_PREPARACION'].includes(ped.estado))
      return await fallar(
        409,
        'Este pedido ya salió de cocina: ya no se le pueden quitar productos.',
      );

    if (ped.pagado)
      return await fallar(409, 'Este pedido ya está pagado: no se le pueden quitar productos.');

    const { rows: lineas } = await client.query(
      'select id, nombre_producto, cantidad from detalle_pedido where pedido_id = $1',
      [id],
    );
    const quitados = [];

    for (const it of items) {
      const l = lineas.find((x) => x.id === Number(it.lineId));
      const n = Number(it.quantity);

      if (!l || n > l.cantidad)
        return await fallar(
          409,
          'El pedido cambió mientras elegías. Vuelve a abrirlo e intenta de nuevo.',
        );

      l.cantidad -= n;
      quitados.push(`${n}× ${l.nombre_producto}`);
    }

    const avisarCocina = () => {
      const donde =
        ped.tipo === 'mesa'
          ? `Mesa ${ped.numero_mesa}`
          : ped.tipo === 'domicilio'
            ? 'Domicilio'
            : 'Para llevar';

      push.avisarRoles([ROLES.COCINA], {
        titulo: 'Quitaron un producto',
        texto: `#${id} (${donde}): ya no va ${quitados.join(', ')}`,
        datos: { tipo: 'nuevo', pedidoId: id },
      });
    };

    if (!lineas.some((l) => l.cantidad > 0)) {
      const otros =
        ped.tipo === 'mesa'
          ? await client.query(
              "select 1 from pedidos where tipo = 'mesa' and numero_mesa = $1 and id <> $2 and estado = any($3::text[]) limit 1",
              [ped.numero_mesa, id, ACTIVOS],
            )
          : null;

      if (!otros?.rowCount)
        return await fallar(
          409,
          'El pedido quedaría vacío. Si el cliente ya no quiere nada, cancélalo.',
        );

      await client.query(
        "update pedidos set estado = 'CANCELADO', motivo_cancelacion = 'Se quitó de la cuenta de la mesa', actualizado_en = now() where id = $1",
        [id],
      );
      await client.query('commit');
      res.json(await obtenerPedido(id));
      avisarCocina();
      return;
    }

    for (const it of items) {
      const l = lineas.find((x) => x.id === Number(it.lineId));

      if (l.cantidad === 0) await client.query('delete from detalle_pedido where id = $1', [l.id]);
      else
        await client.query('update detalle_pedido set cantidad = $2 where id = $1', [
          l.id,
          l.cantidad,
        ]);
    }

    await client.query(
      `update pedidos set total = (select sum(cantidad * precio_unitario) from detalle_pedido where pedido_id = $1), actualizado_en = now()
        where id = $1`,
      [id],
    );
    await client.query('commit');
    res.json(await obtenerPedido(id));
    avisarCocina();
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

module.exports = {
  tomarPedido,
  corregirPedido,
  cambiarObservaciones,
  cambiarAdiciones,
  quitarProductos,
};
