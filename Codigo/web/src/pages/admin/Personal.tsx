import { useState, type FormEvent } from 'react';
import { admin } from '../../api/endpoints';
import type { Rol } from '../../api/types';
import { avisar, useConfirmar } from '../../components/Avisos';
import Icono from '../../components/Icono';
import { Aviso, Campo, Cargando, ClavesNuevas, clavesListas, Encabezado, Vacio, Hoja } from '../../components/ui';
import { ROL } from '../../lib/format';
import { useAccion, useDatos } from '../../lib/hooks';

const ROLES: Rol[] = ['mesero', 'cajero', 'cocina', 'admin'];

// Cuentas del personal. Cada persona entra con su correo y su contraseña.
export default function Personal() {
  const confirmar = useConfirmar();
  const { datos, error, cargando, recargar } = useDatos(admin.personal);
  const { ocupado, ejecutar } = useAccion();
  const [nuevo, setNuevo] = useState(false);

  return (
    <>
      <Encabezado titulo="Personal" sub="Meseros, cajeros, cocina y administradores. Tu propia cuenta no aparece aquí.">
        <button className="btn btn-primario" onClick={() => setNuevo(true)}><Icono n="mas" size={18} /> Nueva cuenta</button>
      </Encabezado>
      {error && <Aviso>{error}</Aviso>}
      {cargando && !datos ? <Cargando /> : !datos?.length ? <Vacio>Aún no hay cuentas del personal.</Vacio> : (
        <div className="tabla-envoltura">
          <table>
            <thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Estado</th><th></th></tr></thead>
            <tbody>
              {datos.map((u) => (
                <tr key={u.id} style={{ opacity: u.active ? 1 : 0.55 }}>
                  <td><strong>{u.name}</strong></td>
                  <td>{u.email}</td>
                  <td><span className="etiqueta">{ROL[u.role]}</span></td>
                  <td>{u.active ? 'Activa' : 'Desactivada'}</td>
                  <td className="acciones">
                    <button className="btn btn-suave btn-chico" disabled={ocupado}
                      onClick={() => ejecutar(async () => { await admin.activarPersonal(u.id, !u.active); await recargar(); })}>
                      {u.active ? 'Desactivar' : 'Activar'}
                    </button>
                    {u.role !== 'admin' && (
                      <button className="btn btn-texto btn-chico" style={{ color: 'var(--error)' }} disabled={ocupado}
                        onClick={async () => (await confirmar({ titulo: `¿Eliminar la cuenta de ${u.name}?`, peligro: true, icono: 'basura', boton: 'Eliminar' })) && ejecutar(async () => { await admin.borrarPersonal(u.id); await recargar(); }, (m) => { avisar(m, 'error'); recargar(); })}><Icono n="basura" size={15} /> Eliminar</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {nuevo && <NuevaCuenta cerrar={() => setNuevo(false)} listo={() => { setNuevo(false); recargar(); }} />}
    </>
  );
}

function NuevaCuenta({ cerrar, listo }: { cerrar: () => void; listo: () => void }) {
  const [f, setF] = useState({ name: '', email: '', password: '', role: 'mesero' as Rol });
  const [repetir, setRepetir] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { ocupado, ejecutar } = useAccion();
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (f.password !== repetir) { setError('Las contraseñas no coinciden.'); return; }
    ejecutar(async () => { await admin.crearPersonal(f); listo(); }, setError);
  };

  return (
    <Hoja titulo="Nueva cuenta del personal" icono="personas" cerrar={cerrar}>
      <form className="form" onSubmit={enviar}>
        <Campo label="Nombre"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} /></Campo>
        <Campo label="Correo"><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></Campo>
        <ClavesNuevas clave={f.password} repetir={repetir} cambiar={(v) => setF({ ...f, password: v })} cambiarRepetir={setRepetir}
          ayuda="Mínimo 8 caracteres. Entrégasela a la persona." />
        <Campo label="Rol">
          <div className="segmentos">
            {ROLES.map((r) => <button type="button" key={r} className={f.role === r ? 'sel' : ''} onClick={() => setF({ ...f, role: r })}>{ROL[r]}</button>)}
          </div>
        </Campo>
        {error && <Aviso>{error}</Aviso>}
        <button className="btn btn-primario" disabled={ocupado || !clavesListas(f.password, repetir)}>Crear cuenta</button>
      </form>
    </Hoja>
  );
}
