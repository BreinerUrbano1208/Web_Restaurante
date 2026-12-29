import { useState, type FormEvent } from 'react';
import { admin } from '../../../modelo/api/endpoints';
import type { Mesa } from '../../../modelo/api/types';
import { avisar, useConfirmar } from '../../componentes/comunes/Avisos';
import Icono from '../../componentes/comunes/Icono';
import {
  Aviso,
  Campo,
  Cargando,
  Encabezado,
  Hoja,
  Interruptor,
  Vacio,
} from '../../componentes/comunes/ui';
import { useAccion, useDatos } from '../../../controlador/hooks/hooks';

const TIPOS: Record<string, string> = { mesa: 'Mesa', barra: 'Barra', sofa: 'Sofá', vip: 'VIP' };

export default function Mesas() {
  const confirmar = useConfirmar();
  const { datos, error, cargando, recargar } = useDatos(admin.mesas);

  const meseros = useDatos(async () =>
    (await admin.personal()).filter((u) => u.role === 'mesero' && u.active !== false),
  );
  const { ocupado, ejecutar } = useAccion();
  const [editando, setEditando] = useState<Partial<Mesa> | null>(null);

  return (
    <>
      <Encabezado titulo="Configurar mesas" sub={`${datos?.length ?? 0} mesas registradas`}>
        <button
          className="btn btn-primario"
          onClick={() =>
            setEditando({
              number: (datos?.reduce((m, t) => Math.max(m, t.number), 0) ?? 0) + 1,
              capacity: 4,
              type: 'mesa',
              zone: 'Salón',
            })
          }
        >
          <Icono n="mas" size={18} /> Nueva mesa
        </button>
      </Encabezado>
      {error && <Aviso>{error}</Aviso>}
      {cargando && !datos ? (
        <Cargando />
      ) : !datos?.length ? (
        <Vacio>No hay mesas. Crea la primera.</Vacio>
      ) : (
        <div className="tabla-envoltura">
          <table>
            <thead>
              <tr>
                <th>Mesa</th>
                <th>Zona</th>
                <th>Tipo</th>
                <th>Capacidad</th>
                <th>Mesero</th>
                <th>Estado</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {datos.map((m) => (
                <tr key={m.id} style={{ opacity: m.active ? 1 : 0.55 }}>
                  <td>
                    <strong>{m.number}</strong>
                  </td>
                  <td>{m.zone ?? '—'}</td>
                  <td>{TIPOS[m.type] ?? m.type}</td>
                  <td>{m.capacity}</td>
                  <td>{m.waiterName ?? '—'}</td>
                  <td>
                    {!m.active
                      ? 'Desactivada'
                      : m.occupied
                        ? `Ocupada (${m.activeOrders})`
                        : 'Libre'}
                  </td>
                  <td className="acciones">
                    <button className="btn btn-suave btn-chico" onClick={() => setEditando(m)}>
                      <Icono n="editar" size={15} /> Editar
                    </button>
                    <button
                      className="btn btn-texto btn-chico"
                      style={{ color: 'var(--error)' }}
                      disabled={ocupado || m.occupied}
                      onClick={async () =>
                        (await confirmar({
                          titulo: `¿Eliminar la mesa ${m.number}?`,
                          peligro: true,
                          icono: 'basura',
                          boton: 'Eliminar',
                        })) &&
                        ejecutar(async () => {
                          await admin.borrarMesa(m.id);
                          await recargar();
                        })
                      }
                    >
                      <Icono n="basura" size={15} /> Eliminar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editando && (
        <EditarMesa
          m={editando}
          meseros={meseros.datos ?? []}
          cerrar={() => setEditando(null)}
          listo={() => {
            setEditando(null);
            recargar();
            avisar('Cambios guardados');
          }}
        />
      )}
    </>
  );
}

function EditarMesa({
  m,
  meseros,
  cerrar,
  listo,
}: {
  m: Partial<Mesa>;
  meseros: { id: number; name: string }[];
  cerrar: () => void;
  listo: () => void;
}) {
  const [f, setF] = useState({
    number: String(m.number ?? ''),
    capacity: String(m.capacity ?? 4),
    zone: m.zone ?? '',
    type: m.type ?? 'mesa',
    waiterId: m.waiterId ? String(m.waiterId) : '',
    active: m.active ?? true,
    acceptsReservations: m.acceptsReservations ?? true,
    suggestTip: m.suggestTip ?? true,
  });
  const [error, setError] = useState<string | null>(null);
  const { ocupado, ejecutar } = useAccion();

  const enviar = (e: FormEvent) => {
    e.preventDefault();

    const d: Partial<Mesa> = {
      number: Number(f.number),
      capacity: Number(f.capacity),
      zone: f.zone,
      type: f.type,
      waiterId: f.waiterId ? Number(f.waiterId) : null,
      active: f.active,
      acceptsReservations: f.acceptsReservations,
      suggestTip: f.suggestTip,
    };

    ejecutar(async () => {
      if (m.id) await admin.editarMesa(m.id, d);
      else await admin.crearMesa(d);

      listo();
    }, setError);
  };

  return (
    <Hoja titulo={m.id ? `Editar mesa ${m.number}` : 'Nueva mesa'} icono="mesa" cerrar={cerrar}>
      <form className="form" onSubmit={enviar}>
        <div className="fila">
          <Campo label="Número">
            <input
              type="number"
              min={1}
              max={200}
              value={f.number}
              onChange={(e) => setF({ ...f, number: e.target.value })}
              required
            />
          </Campo>
          <Campo label="Capacidad">
            <input
              type="number"
              min={1}
              max={50}
              value={f.capacity}
              onChange={(e) => setF({ ...f, capacity: e.target.value })}
              required
            />
          </Campo>
        </div>
        <div className="fila">
          <Campo label="Zona">
            <input
              value={f.zone}
              onChange={(e) => setF({ ...f, zone: e.target.value })}
              required
              placeholder="Salón, Terraza…"
            />
          </Campo>
          <Campo label="Tipo">
            <select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
              {Object.entries(TIPOS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Campo>
        </div>
        <Campo label="Mesero asignado">
          <select value={f.waiterId} onChange={(e) => setF({ ...f, waiterId: e.target.value })}>
            <option value="">Sin mesero</option>
            {meseros.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </Campo>
        <Interruptor on={f.active} label={'Activa'} cambiar={(v) => setF({ ...f, active: v })} />
        <Interruptor
          on={f.acceptsReservations}
          label={'Acepta reservas'}
          cambiar={(v) => setF({ ...f, acceptsReservations: v })}
        />
        <Interruptor
          on={f.suggestTip}
          label={'Sugerir propina'}
          cambiar={(v) => setF({ ...f, suggestTip: v })}
        />
        {error && <Aviso>{error}</Aviso>}
        <button className="btn btn-primario" disabled={ocupado}>
          Guardar
        </button>
      </form>
    </Hoja>
  );
}
