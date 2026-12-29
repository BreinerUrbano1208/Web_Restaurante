import { useEffect, useState } from 'react';
import {
  activarAvisos,
  estadoAvisos,
  type EstadoAvisos,
} from '../../../controlador/navegador/avisosWeb';
import { useSesion } from '../../../controlador/estado/sesion';
import { avisar } from './Avisos';
import Icono from './Icono';

const CLAVE = 'restapp.avisos.despues';
const SIETE_DIAS = 7 * 24 * 3600e3;

/** Invita a activar las notificaciones del navegador. Si ya están permitidas, conecta este navegador con la cuenta en silencio. */
export default function ActivarAvisos() {
  const { sesion } = useSesion();
  const [estado, setEstado] = useState<EstadoAvisos | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [oculto, setOculto] = useState(() => Number(localStorage.getItem(CLAVE) || 0) > Date.now());
  const uid = sesion?.user?.id;

  useEffect(() => {
    if (!uid) return;
    let vivo = true;

    estadoAvisos().then((e) => {
      if (!vivo) return;
      setEstado(e);
      // Ya tenía permiso: deja este navegador ligado a la cuenta con la que entró.
      if (e === 'activo') activarAvisos().catch(() => {});
    });

    return () => {
      vivo = false;
    };
  }, [uid]);

  if (!uid || estado !== 'pedir' || oculto) return null;
  const cliente = sesion?.role === 'cliente';

  const activar = async () => {
    setOcupado(true);

    try {
      const e = await activarAvisos();
      setEstado(e);

      if (e === 'activo') avisar('Listo: te avisaremos aquí');
      else if (e === 'bloqueado')
        avisar(
          'El navegador bloqueó las notificaciones. Puedes permitirlas desde el candado junto a la dirección.',
          'info',
        );
    } catch {
      avisar('No se pudieron activar las notificaciones en este navegador.', 'error');
    } finally {
      setOcupado(false);
    }
  };

  const despues = () => {
    localStorage.setItem(CLAVE, String(Date.now() + SIETE_DIAS));
    setOculto(true);
  };

  return (
    <div className="activar-avisos" role="region" aria-label="Notificaciones">
      <span className="aa-ico">
        <Icono n="campana" size={20} />
      </span>
      <div className="aa-texto">
        <strong>
          <b className="aa-largo">
            {cliente
              ? '¿Te avisamos cuando tu pedido esté listo?'
              : 'Entérate de cada pedido al instante'}
          </b>
          <b className="aa-corto">
            {cliente ? 'Avísame cuando esté listo' : 'Activa las notificaciones'}
          </b>
        </strong>
        <span>
          {cliente
            ? 'Activa las notificaciones y te contamos cuando lo estén preparando, esté listo o salga a domicilio.'
            : 'Activa las notificaciones para saber de pedidos nuevos, platos listos y mesas que llaman, aunque tengas otra pestaña abierta.'}
        </span>
      </div>
      <div className="aa-acciones">
        <button className="btn btn-texto btn-chico" onClick={despues}>
          Ahora no
        </button>
        <button className="btn btn-primario btn-chico" disabled={ocupado} onClick={activar}>
          <Icono n="campana" size={15} /> Activar
        </button>
      </div>
    </div>
  );
}
