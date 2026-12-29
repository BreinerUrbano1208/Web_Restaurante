import { useMemo, useState, type FormEvent } from 'react';
import { salon } from '../../../modelo/api/endpoints';
import type { Reserva } from '../../../modelo/api/types';
import { avisar, useConfirmar } from '../../componentes/comunes/Avisos';
import Icono from '../../componentes/comunes/Icono';
import { Aviso, Campo, Hoja, Vacio } from '../../componentes/comunes/ui';
import { hoyISO } from '../../../modelo/reglas/format';
import { useAccion, useDatos } from '../../../controlador/hooks/hooks';

const ESTADOS: Record<Reserva['status'], string> = {
  SIN_CONFIRMAR: 'Sin confirmar',
  CONFIRMADA: 'Confirmada',
  CANCELADA: 'Cancelada',
};

const CLASE: Record<Reserva['status'], string> = {
  SIN_CONFIRMAR: 'estado-EN_PREPARACION',
  CONFIRMADA: 'estado-LISTO',
  CANCELADA: 'estado-CANCELADO',
};

function nombreDia(iso: string) {
  const hoy = hoyISO();
  const d = new Date(`${iso}T12:00:00`);
  const man = new Date();
  man.setDate(man.getDate() + 1);
  const z = (n: number) => String(n).padStart(2, '0');
  if (iso === hoy) return 'Hoy';
  if (iso === `${man.getFullYear()}-${z(man.getMonth() + 1)}-${z(man.getDate())}`) return 'Mañana';
  return d.toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
}

export default function Reservas() {
  const [dia, setDia] = useState('');

  const { datos, error, cargando, recargar } = useDatos(
    () => salon.reservas(dia || undefined),
    30_000,
    [dia],
  );
  const { ocupado, ejecutar } = useAccion();
  const confirmar = useConfirmar();
  const [nueva, setNueva] = useState(false);

  const porDia = useMemo(() => {
    const m = new Map<string, Reserva[]>();

    for (const r of [...(datos ?? [])].sort((a, b) =>
      `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`),
    ))
      m.set(r.date, [...(m.get(r.date) ?? []), r]);

    return [...m.entries()];
  }, [datos]);

  const cambiar = (r: Reserva, status: Reserva['status'], msg: string) =>
    ejecutar(async () => {
      await salon.editarReserva(r.id, { status });
      await recargar();
      avisar(msg);
    });

  const cancelar = async (r: Reserva) => {
    if (
      await confirmar({
        titulo: '¿Cancelar la reserva?',
        texto: `${r.name} · ${r.people} personas · ${nombreDia(r.date)} ${r.time}`,
        peligro: true,
        icono: 'calendario',
        boton: 'Cancelar reserva',
      })
    ) {
      cambiar(r, 'CANCELADA', 'Reserva cancelada');
    }
  };

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Reservas</h1>
          <p className="sub">{dia ? nombreDia(dia) : 'Próximas reservas'}</p>
        </div>
        <div className="encabezado-acciones">
          <input
            type="date"
            value={dia}
            onChange={(e) => setDia(e.target.value)}
            style={{ width: 170 }}
            aria-label="Filtrar por día"
          />
          {dia && (
            <button className="btn btn-texto" onClick={() => setDia('')}>
              Ver todas
            </button>
          )}
          <button className="btn btn-primario" onClick={() => setNueva(true)}>
            <Icono n="mas" size={18} /> Nueva reserva
          </button>
        </div>
      </div>
      {error && <Aviso>{error}</Aviso>}
      {cargando && !datos && (
        <div className="pila">
          {[0, 1, 2].map((i) => (
            <div key={i} className="esqueleto" style={{ height: 76 }} />
          ))}
        </div>
      )}
      {datos && !datos.length && (
        <Vacio icono="calendario">
          <strong>No hay reservas</strong>
          <button className="btn btn-suave" onClick={() => setNueva(true)}>
            Crear una reserva
          </button>
        </Vacio>
      )}

      {porDia.map(([fecha, rs]) => (
        <section key={fecha} className="dia-reservas">
          <h2 style={{ textTransform: 'capitalize' }}>
            <Icono n="calendario" size={18} /> {nombreDia(fecha)}{' '}
            <span className="cuenta" style={{ fontSize: '.8rem' }}>
              {rs.length}
            </span>
          </h2>
          {rs.map((r, i) => (
            <div
              key={r.id}
              className={`reserva ${r.status}`}
              style={{ animationDelay: `${i * 40}ms` }}
            >
              <span className="hora">{r.time.slice(0, 5)}</span>
              <div className="info">
                <strong>{r.name}</strong>{' '}
                <span className={`badge ${CLASE[r.status]}`} style={{ marginLeft: 6 }}>
                  {ESTADOS[r.status]}
                </span>
                <div
                  className="muted chico"
                  style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 3 }}
                >
                  <span>
                    <Icono n="personas" size={14} /> {r.people} personas
                  </span>
                  {r.tables?.length ? (
                    <span>
                      <Icono n="mesa" size={14} /> Mesa {r.tables.join(', ')}
                    </span>
                  ) : null}
                  {r.phone && (
                    <a href={`tel:${r.phone}`}>
                      <Icono n="celular" size={14} /> {r.phone}
                    </a>
                  )}
                </div>
                {r.note && (
                  <div className="muted chico" style={{ marginTop: 2 }}>
                    {r.note}
                  </div>
                )}
              </div>
              {r.status !== 'CANCELADA' && (
                <div className="acciones">
                  {r.status === 'SIN_CONFIRMAR' && (
                    <button
                      className="btn btn-suave btn-chico"
                      disabled={ocupado}
                      onClick={() => cambiar(r, 'CONFIRMADA', `Reserva de ${r.name} confirmada`)}
                    >
                      <Icono n="check" size={16} /> Confirmar
                    </button>
                  )}
                  <button
                    className="btn-icono"
                    disabled={ocupado}
                    onClick={() => cancelar(r)}
                    aria-label="Cancelar reserva"
                    title="Cancelar"
                  >
                    <Icono n="cerrar" size={18} />
                  </button>
                </div>
              )}
            </div>
          ))}
        </section>
      ))}
      {nueva && (
        <NuevaReserva
          cerrar={() => setNueva(false)}
          listo={() => {
            setNueva(false);
            recargar();
            avisar('Reserva guardada');
          }}
        />
      )}
    </>
  );
}

function NuevaReserva({ cerrar, listo }: { cerrar: () => void; listo: () => void }) {
  const [f, setF] = useState({
    name: '',
    phone: '',
    people: 2,
    date: hoyISO(),
    time: '19:00',
    tables: '',
    note: '',
  });
  const [error, setError] = useState<string | null>(null);
  const { ocupado, ejecutar } = useAccion();

  const c = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const tables = f.tables.split(/[ ,]+/).filter(Boolean).map(Number);

    ejecutar(async () => {
      await salon.crearReserva({
        name: f.name,
        phone: f.phone,
        people: f.people,
        date: f.date,
        time: f.time,
        tables,
        note: f.note,
      });
      listo();
    }, setError);
  };

  return (
    <Hoja
      titulo="Nueva reserva"
      icono="calendario"
      cerrar={cerrar}
      pie={
        <button form="form-reserva" className="btn btn-primario btn-grande" disabled={ocupado}>
          <Icono n="check" size={18} /> Guardar reserva
        </button>
      }
    >
      <form id="form-reserva" className="form" onSubmit={enviar}>
        <div className="fila">
          <Campo label="Nombre">
            <input value={f.name} onChange={c('name')} required minLength={2} autoFocus />
          </Campo>
          <Campo label="Celular">
            <input value={f.phone} onChange={c('phone')} inputMode="tel" />
          </Campo>
        </div>
        <div>
          <span className="campo-label">¿Cuántas personas?</span>
          <div className="chips-propina" style={{ marginTop: 8 }}>
            {[2, 3, 4, 5, 6, 8].map((n) => (
              <button
                key={n}
                type="button"
                className={f.people === n ? 'sel' : ''}
                onClick={() => setF({ ...f, people: n })}
              >
                {n}
              </button>
            ))}
            <input
              type="number"
              min={1}
              max={100}
              value={f.people}
              onChange={(e) => setF({ ...f, people: Number(e.target.value) || 1 })}
              style={{ width: 80 }}
              aria-label="Otro número"
            />
          </div>
        </div>
        <div className="fila">
          <Campo label="Fecha">
            <input type="date" value={f.date} onChange={c('date')} required />
          </Campo>
          <Campo label="Hora">
            <input type="time" value={f.time} onChange={c('time')} required />
          </Campo>
        </div>
        <Campo label="Mesas (opcional)" ayuda="Números separados por coma, ej. 3, 4">
          <input value={f.tables} onChange={c('tables')} />
        </Campo>
        <Campo label="Nota">
          <input
            value={f.note}
            onChange={c('note')}
            maxLength={200}
            placeholder="Cumpleaños, silla para bebé…"
          />
        </Campo>
        {error && <Aviso>{error}</Aviso>}
      </form>
    </Hoja>
  );
}
