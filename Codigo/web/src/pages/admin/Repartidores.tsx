import { useState, type FormEvent } from 'react';
import { admin } from '../../api/endpoints';
import type { Repartidor } from '../../api/types';
import { avisar, useConfirmar } from '../../components/Avisos';
import Icono from '../../components/Icono';
import { Aviso, Campo, Cargando, Encabezado, Hoja, Vacio } from '../../components/ui';
import { useAccion, useDatos } from '../../lib/hooks';

export default function Repartidores() {
  const confirmar = useConfirmar();
  const { datos, error, cargando, recargar } = useDatos(admin.repartidores);
  const { ocupado, ejecutar } = useAccion();
  const [editando, setEditando] = useState<Partial<Repartidor> | null>(null);

  return (
    <>
      <Encabezado titulo="Repartidores" sub="El cajero los elige al despachar un domicilio.">
        <button className="btn btn-primario" onClick={() => setEditando({})}><Icono n="mas" size={18} /> Nuevo repartidor</button>
      </Encabezado>
      {error && <Aviso>{error}</Aviso>}
      {cargando && !datos ? <Cargando /> : !datos?.length ? <Vacio>No hay repartidores registrados.</Vacio> : (
        <div className="tabla-envoltura">
          <table>
            <thead><tr><th>Código</th><th>Nombre</th><th>Teléfono</th><th>Estado</th><th></th></tr></thead>
            <tbody>
              {datos.map((r) => (
                <tr key={r.id} style={{ opacity: r.active ? 1 : 0.55 }}>
                  <td><strong>{r.code}</strong></td><td>{r.name}</td><td>{r.phone}</td>
                  <td>{r.active ? 'Activo' : 'Inactivo'}</td>
                  <td className="acciones">
                    <button className="btn btn-suave btn-chico" onClick={() => setEditando(r)}><Icono n="editar" size={15} /> Editar</button>
                    <button className="btn btn-texto btn-chico" disabled={ocupado}
                      onClick={() => ejecutar(async () => { await admin.editarRepartidor(r.id, { active: !r.active }); await recargar(); })}>
                      {r.active ? 'Desactivar' : 'Activar'}
                    </button>
                    <button className="btn btn-texto btn-chico" style={{ color: 'var(--error)' }} disabled={ocupado}
                      onClick={async () => (await confirmar({ titulo: `¿Eliminar a ${r.name}?`, peligro: true, icono: 'basura', boton: 'Eliminar' })) && ejecutar(async () => { await admin.borrarRepartidor(r.id); await recargar(); })}><Icono n="basura" size={15} /> Eliminar</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editando && <Editar r={editando} cerrar={() => setEditando(null)} listo={() => { setEditando(null); recargar(); avisar('Cambios guardados'); }} />}
    </>
  );
}

function Editar({ r, cerrar, listo }: { r: Partial<Repartidor>; cerrar: () => void; listo: () => void }) {
  const [f, setF] = useState({ code: r.code ?? '', name: r.name ?? '', phone: r.phone ?? '' });
  const [error, setError] = useState<string | null>(null);
  const { ocupado, ejecutar } = useAccion();
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    ejecutar(async () => { if (r.id) await admin.editarRepartidor(r.id, f); else await admin.crearRepartidor(f); listo(); }, setError);
  };
  return (
    <Hoja titulo={r.id ? 'Editar repartidor' : 'Nuevo repartidor'} icono="moto" cerrar={cerrar}>
      <form className="form" onSubmit={enviar}>
        <div className="fila">
          <Campo label="Código"><input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} required placeholder="R-07" maxLength={10} /></Campo>
          <Campo label="Teléfono"><input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required inputMode="tel" /></Campo>
        </div>
        <Campo label="Nombre"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} /></Campo>
        {error && <Aviso>{error}</Aviso>}
        <button className="btn btn-primario" disabled={ocupado}>Guardar</button>
      </form>
    </Hoja>
  );
}
