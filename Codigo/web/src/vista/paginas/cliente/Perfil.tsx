import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { mensajeDe } from '../../../modelo/api/client';
import { cuentas } from '../../../modelo/api/endpoints';
import type { Usuario } from '../../../modelo/api/types';
import { avisar, useConfirmar } from '../../componentes/comunes/Avisos';
import Icono from '../../componentes/comunes/Icono';
import { Aviso, Campo, Cargando, Encabezado } from '../../componentes/comunes/ui';
import { useDatos } from '../../../controlador/hooks/hooks';
import { useNegocio } from '../../../controlador/estado/negocio';
import { useSesion } from '../../../controlador/estado/sesion';
import ElLocal from './ElLocal';
import SeleccionarEnMapa from '../../componentes/comunes/SeleccionarEnMapa';

const TIPOS_DOC = ['CC', 'CE', 'TI', 'PAS', 'PPT', 'NIT'];

export default function Perfil() {
  const { actualizarUsuario, salir } = useSesion();
  const ir = useNavigate();
  const { datos, error, cargando } = useDatos(cuentas.yo);
  const [f, setF] = useState<Usuario | null>(null);
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const confirmar = useConfirmar();
  // Dos pestañas: tus datos y los del restaurante (horario, dirección, WhatsApp…), que pone el administrador.
  const [params, setParams] = useSearchParams();
  const verLocal = params.get('ver') === 'local';
  const { negocio } = useNegocio();

  useEffect(() => {
    if (datos) setF(datos);
  }, [datos]);

  const cambiar = (k: keyof Usuario) => (e: { target: { value: string } }) =>
    setF((x) => (x ? { ...x, [k]: e.target.value } : x));

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    if (!f) return;
    setOcupado(true);
    setMsg(null);

    try {
      // El servidor recibe el perfil completo: lo vacío se borra.
      const u = await cuentas.editarPerfil({
        name: f.name,
        lastName: f.lastName || null,
        phone: f.phone,
        docType: f.docType || null,
        docNumber: f.docNumber || null,
        birthDate: f.birthDate || null,
        address: f.address || null,
        neighborhood: f.neighborhood || null,
        city: f.city || null,
        photo: f.photo,
      });
      setF(u);
      actualizarUsuario(u);
      avisar('Guardamos tus datos');
    } catch (err) {
      setMsg({ tipo: 'error', texto: mensajeDe(err) });
    } finally {
      setOcupado(false);
    }
  };

  const eliminar = async () => {
    const clave = await confirmar({
      titulo: '¿Eliminar tu cuenta?',
      peligro: true,
      icono: 'basura',
      boton: 'Eliminar definitivamente',
      texto:
        'Se borran tus datos personales. Tus pedidos se guardan sin tu nombre (soporte contable). No se puede deshacer.',
      campo: { label: 'Confirma con tu contraseña', tipo: 'password', requerido: true },
    });
    if (typeof clave !== 'string') return;

    try {
      await cuentas.eliminarCuenta(clave);
      salir();
      ir('/');
      avisar('Tu cuenta fue eliminada', 'info');
    } catch (err) {
      setMsg({ tipo: 'error', texto: mensajeDe(err) });
    }
  };

  if (error) return <Aviso>{error}</Aviso>;
  if (cargando || !f) return <Cargando />;

  return (
    <>
      <Encabezado titulo={`Hola, ${f.name}`} sub={f.email} />
      <div className="tabs perfil-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={!verLocal}
          className={verLocal ? '' : 'sel'}
          onClick={() => setParams({}, { replace: true })}
        >
          <Icono n="usuario" size={17} /> Mis datos
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={verLocal}
          className={verLocal ? 'sel' : ''}
          onClick={() => setParams({ ver: 'local' }, { replace: true })}
        >
          <Icono n="casa" size={17} /> {negocio?.name || "Chimba e' Parche"}
        </button>
      </div>
      {verLocal ? (
        negocio ? (
          <ElLocal negocio={negocio} />
        ) : (
          <Cargando />
        )
      ) : (
        <form
          className="tarjeta-blanca form"
          onSubmit={guardar}
          style={{ maxWidth: 760, padding: 28, borderRadius: 24 }}
        >
          <h2>Tus datos</h2>
          <p className="muted" style={{ marginTop: -10 }}>
            Los usamos para llenar tus pedidos más rápido.
          </p>
          <div className="fila">
            <Campo label="Nombre">
              <input
                value={f.name}
                onChange={cambiar('name')}
                required
                minLength={2}
                maxLength={60}
              />
            </Campo>
            <Campo label="Apellidos">
              <input value={f.lastName ?? ''} onChange={cambiar('lastName')} maxLength={60} />
            </Campo>
          </div>
          <div className="fila">
            <Campo label="Celular">
              <input value={f.phone ?? ''} onChange={cambiar('phone')} inputMode="tel" />
            </Campo>
            <Campo label="Fecha de nacimiento">
              <input type="date" value={f.birthDate ?? ''} onChange={cambiar('birthDate')} />
            </Campo>
          </div>
          <div className="fila">
            <Campo label="Tipo de documento">
              <select value={f.docType ?? ''} onChange={cambiar('docType')}>
                <option value="">—</option>
                {TIPOS_DOC.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </Campo>
            <Campo label="Número de documento">
              <input value={f.docNumber ?? ''} onChange={cambiar('docNumber')} maxLength={15} />
            </Campo>
          </div>
          <div className="campo">
            <Campo label="Dirección">
              <input value={f.address ?? ''} onChange={cambiar('address')} maxLength={120} />
            </Campo>
            <SeleccionarEnMapa
              ciudad={f.city || negocio?.city}
              titulo="¿Dónde vives?"
              boton="Vivo aquí"
              alElegir={(l) =>
                l &&
                setF((x) =>
                  x
                    ? {
                        ...x,
                        address: l.direccion || x.address,
                        neighborhood: l.barrio || x.neighborhood,
                      }
                    : x,
                )
              }
            />
          </div>
          <div className="fila">
            <Campo label="Barrio">
              <input
                value={f.neighborhood ?? ''}
                onChange={cambiar('neighborhood')}
                maxLength={80}
              />
            </Campo>
            <Campo label="Ciudad">
              <input value={f.city ?? ''} onChange={cambiar('city')} maxLength={60} />
            </Campo>
          </div>
          {msg && <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>}
          <div className="linea perfil-acciones">
            <button type="button" className="btn btn-peligro" onClick={eliminar}>
              <Icono n="basura" size={17} /> Eliminar mi cuenta
            </button>
            <button className="btn btn-primario" disabled={ocupado}>
              {ocupado ? 'Guardando…' : 'Guardar cambios'}
            </button>
          </div>
        </form>
      )}
    </>
  );
}
