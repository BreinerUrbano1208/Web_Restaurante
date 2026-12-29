import type { Negocio } from '../../../modelo/api/types';
import IconoMaterial from '../../componentes/comunes/IconoMaterial';
import { enlaceGoogleMaps } from '../../componentes/comunes/SeleccionarEnMapa';
import { dinero, hora12, PAGO } from '../../../modelo/reglas/format';

// La semana de lunes a domingo; en los datos 0 es domingo.
const SEMANA = [
  { i: 1, nombre: 'Lunes' },
  { i: 2, nombre: 'Martes' },
  { i: 3, nombre: 'Miércoles' },
  { i: 4, nombre: 'Jueves' },
  { i: 5, nombre: 'Viernes' },
  { i: 6, nombre: 'Sábado' },
  { i: 0, nombre: 'Domingo' },
];

/** Datos del restaurante para el cliente. Todo sale de Configuración (lo cambia el administrador). */
export default function ElLocal({ negocio }: { negocio: Negocio }) {
  const hoy = new Date().getDay();
  const tel = negocio.whatsapp ? negocio.whatsapp.replace(/^57/, '') : '';
  const telBonito = tel ? `${tel.slice(0, 3)} ${tel.slice(3, 6)} ${tel.slice(6)}` : '';
  const lugar = [negocio.address, negocio.city].filter(Boolean).join(', ');

  const mapa = negocio.location
    ? enlaceGoogleMaps(negocio.location)
    : lugar
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${negocio.name}, ${lugar}`)}`
      : '';

  const tipos = [
    { k: 'mesa', texto: 'En el local', on: true },
    { k: 'recoger', texto: 'Para recoger', on: negocio.orderTypes?.recoger !== false },
    { k: 'domicilio', texto: 'A domicilio', on: negocio.orderTypes?.domicilio !== false },
  ];
  const d = negocio.delivery;

  return (
    <div className="local">
      <section className="local-cab tarjeta-blanca">
        <img src="/logo-chimba.png" alt="" width={72} height={72} />
        <div>
          <h2>{negocio.name}</h2>
          <p className="muted">{negocio.city || 'Comidas rápidas'}</p>
          <span className={`local-estado ${negocio.online ? 'abierto' : 'cerrado'}`}>
            {negocio.online ? 'Abierto ahora' : 'Cerrado ahora'}
          </span>
          {negocio.hours && <span className="local-hoy">{negocio.hours}</span>}
        </div>
      </section>

      <div className="local-rejilla">
        <section className="tarjeta-blanca local-bloque">
          <h3>
            <IconoMaterial n="horario" size={22} /> Horario
          </h3>
          {negocio.schedule ? (
            <ul className="local-semana">
              {SEMANA.map(({ i, nombre }) => {
                const x = negocio.schedule![i];

                return (
                  <li key={i} className={i === hoy ? 'hoy' : ''}>
                    <span>
                      {nombre}
                      {i === hoy && <small> · hoy</small>}
                    </span>
                    <b>{x.activo ? `${hora12(x.abre)} – ${hora12(x.cierra)}` : 'Cerrado'}</b>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="muted">
              {negocio.hours || 'Recibimos pedidos mientras el local está abierto.'}
            </p>
          )}
        </section>

        <section className="tarjeta-blanca local-bloque">
          <h3>
            <IconoMaterial n="lugar" size={22} /> Dónde estamos
          </h3>
          {lugar ? (
            <p className="local-dato">
              {mapa ? (
                <a href={mapa} target="_blank" rel="noopener noreferrer">
                  {lugar}
                </a>
              ) : (
                lugar
              )}
            </p>
          ) : (
            <p className="muted">Pronto publicamos la dirección.</p>
          )}
          <div className="local-botones">
            {mapa && (
              <a className="btn btn-borde" href={mapa} target="_blank" rel="noopener noreferrer">
                <IconoMaterial n="lugar" size={18} /> Cómo llegar
              </a>
            )}
            {tel && (
              <a
                className="btn btn-whatsapp"
                href={`https://wa.me/${negocio.whatsapp}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <IconoMaterial n="chat" size={18} /> WhatsApp
              </a>
            )}
            {tel && (
              <a className="btn btn-borde" href={`tel:+57${tel}`}>
                <IconoMaterial n="llamar" size={18} /> Llamar
              </a>
            )}
          </div>
          {telBonito && <p className="muted chico">WhatsApp y teléfono: {telBonito}</p>}
        </section>

        <section className="tarjeta-blanca local-bloque">
          <h3>
            <IconoMaterial n="servicio" size={22} /> Cómo puedes pedir
          </h3>
          <ul className="local-lista">
            {tipos.map((t) => (
              <li key={t.k} className={t.on ? '' : 'no'}>
                <span aria-hidden>{t.on ? '✓' : '×'}</span>
                {t.texto}
                {!t.on && <small> · hoy no</small>}
              </li>
            ))}
          </ul>
        </section>

        {negocio.orderTypes?.domicilio !== false && (
          <section className="tarjeta-blanca local-bloque">
            <h3>
              <IconoMaterial n="moto" size={22} /> Domicilios
            </h3>
            <ul className="local-lista sin-marca">
              {!!d?.minutes && (
                <li>
                  Llega en unos <b>{d.minutes} minutos</b>
                </li>
              )}
              {!!d?.fee && (
                <li>
                  Valor del domicilio desde <b>{dinero(d.fee)}</b>
                </li>
              )}
              <li>
                {d?.minimum ? (
                  <>
                    Pedido mínimo <b>{dinero(d.minimum)}</b>
                  </>
                ) : (
                  'Sin pedido mínimo'
                )}
              </li>
            </ul>
            <p className="muted chico">
              El valor exacto del domicilio te lo confirma el restaurante.
            </p>
          </section>
        )}

        <section className="tarjeta-blanca local-bloque">
          <h3>
            <IconoMaterial n="pagos" size={22} /> Formas de pago
          </h3>
          <div className="local-pagos">
            {negocio.paymentMethods.map((m) => (
              <span key={m}>{PAGO[m]}</span>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
