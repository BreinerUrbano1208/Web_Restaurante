import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ApiError, mensajeDe } from '../../modelo/api/client';
import { cuentas } from '../../modelo/api/endpoints';
import type { Sesion } from '../../modelo/api/types';
import Icono from '../componentes/comunes/Icono';
import Pato from '../componentes/comunes/Pato';
import { Aviso, Campo, Clave, ClavesNuevas, clavesListas } from '../componentes/comunes/ui';

import { useNegocio } from '../../controlador/estado/negocio';
import { inicioDe, useSesion } from '../../controlador/estado/sesion';

type Paso = 'entrar' | 'registro' | 'verificar' | 'olvide' | 'restablecer';

// Igual que AuthScreen.kt: un solo login por correo para clientes y personal (el rol lo decide la base de datos).
export default function Entrar() {
  const { entrar } = useSesion();
  const { negocio } = useNegocio();
  const nombreNegocio = negocio?.name || "Chimba e' Parche";
  const ir = useNavigate();
  const volverA = (useLocation().state as { desde?: string } | null)?.desde;

  const [paso, setPaso] = useState<Paso>('entrar');
  const [email, setEmail] = useState('');
  const [clave, setClave] = useState('');
  const [repetir, setRepetir] = useState('');
  const nuevaClave = paso === 'registro' || paso === 'restablecer';
  const [nombre, setNombre] = useState('');
  const [celular, setCelular] = useState('');
  const [acepta, setAcepta] = useState(false);
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const listo = (s: Sesion) => {
    entrar(s);
    ir(s.role === 'cliente' && volverA ? volverA : inicioDe(s.role), { replace: true });
  };

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (nuevaClave && clave !== repetir) {
      setError('Las contraseñas no coinciden.');
      return;
    }

    setOcupado(true);

    try {
      if (paso === 'entrar') {
        listo(await cuentas.login(email, clave));
      } else if (paso === 'registro') {
        const r = await cuentas.registrar({
          name: nombre,
          email,
          phone: celular,
          password: clave,
          acceptData: acepta,
        });

        if ('needsVerification' in r) {
          setPaso('verificar');
          setInfo(`Te enviamos un código de 6 dígitos a ${r.email}.`);
        } else listo(r);
      } else if (paso === 'verificar') {
        listo(await cuentas.verificar(email, codigo));
      } else if (paso === 'olvide') {
        await cuentas.olvide(email);
        setPaso('restablecer');
        setInfo('Si el correo tiene cuenta, te llegó un código para cambiar la contraseña.');
      } else if (paso === 'restablecer') {
        await cuentas.restablecer(email, codigo, clave);
        setPaso('entrar');
        setCodigo('');
        setInfo('Listo, ya puedes entrar con tu nueva contraseña.');
      }
    } catch (err) {
      if (err instanceof ApiError && err.data?.needsVerification) {
        setPaso('verificar');
        setInfo(err.message);
      } else setError(mensajeDe(err));
    } finally {
      setOcupado(false);
    }
  };

  const titulo = {
    entrar: '¡Hola de nuevo!',
    registro: 'Crear cuenta',
    verificar: 'Verifica tu correo',
    olvide: 'Recuperar contraseña',
    restablecer: 'Nueva contraseña',
  }[paso];

  return (
    <div className="acceso-doble">
      <div className="acceso-arte">
        <div className="acceso-titulos">
          <span className="antetitulo">Comidas rápidas · Hechas al momento</span>
          <h2>{nombreNegocio}</h2>
          <p>
            Salchipapas, perros, hamburguesas y alitas con todo el sabor del parche. Pide para
            recoger, a domicilio o desde tu mesa, y sigue tu pedido en vivo.
          </p>
        </div>
        <div className="acceso-escena" aria-hidden>
          <span className="burbuja-dicho">
            ¡Quiubo, parcero!
            <br />
            ¿Le provoca una salchipapa?
          </span>
          <Pato tipo="escena" />
        </div>
        <div className="acceso-chips">
          <span>
            <Icono n="moto" size={16} /> Domicilio
          </span>
          <span>
            <Icono n="bolsa" size={16} /> Para recoger
          </span>
          <span>
            <Icono n="mesa" size={16} /> En la mesa
          </span>
        </div>
      </div>
      <div className="acceso-form">
        <h1>{titulo}</h1>
        <p className="muted">
          {paso === 'entrar' && 'Clientes y personal del restaurante entran con su correo.'}
          {paso === 'registro' &&
            'Crea tu cuenta para pedir a domicilio, para recoger o desde tu mesa.'}
          {paso === 'verificar' && 'Escribe el código que te llegó al correo.'}
        </p>

        {(paso === 'entrar' || paso === 'registro') && (
          <div className="tabs" role="tablist">
            <button
              type="button"
              className={paso === 'entrar' ? 'sel' : ''}
              onClick={() => setPaso('entrar')}
            >
              Entrar
            </button>
            <button
              type="button"
              className={paso === 'registro' ? 'sel' : ''}
              onClick={() => setPaso('registro')}
            >
              Crear cuenta
            </button>
          </div>
        )}

        {error && <Aviso>{error}</Aviso>}
        {info && <Aviso tipo="info">{info}</Aviso>}

        <form className="form" onSubmit={enviar}>
          {paso === 'registro' && (
            <>
              <Campo label="Nombre">
                <input
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  required
                  minLength={2}
                  maxLength={60}
                  autoComplete="given-name"
                />
              </Campo>
              <Campo label="Celular">
                <input
                  value={celular}
                  onChange={(e) => setCelular(e.target.value)}
                  required
                  inputMode="tel"
                  placeholder="300 123 4567"
                  autoComplete="tel"
                />
              </Campo>
            </>
          )}
          {paso !== 'verificar' || !email ? (
            <Campo label="Correo">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
              />
            </Campo>
          ) : null}
          {(paso === 'verificar' || paso === 'restablecer') && (
            <Campo label="Código de 6 dígitos">
              <input
                value={codigo}
                onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))}
                required
                inputMode="numeric"
                autoComplete="one-time-code"
              />
            </Campo>
          )}
          {paso === 'entrar' && (
            <Campo label="Contraseña">
              <Clave valor={clave} cambiar={setClave} nueva={false} />
            </Campo>
          )}
          {nuevaClave && (
            <ClavesNuevas
              clave={clave}
              repetir={repetir}
              cambiar={setClave}
              cambiarRepetir={setRepetir}
              etiqueta={paso === 'restablecer' ? 'Nueva contraseña' : 'Contraseña'}
            />
          )}
          {paso === 'registro' && (
            <label className="check">
              <input
                type="checkbox"
                checked={acepta}
                onChange={(e) => setAcepta(e.target.checked)}
              />
              <span>
                Autorizo el tratamiento de mis datos personales (Ley 1581 de 2012) para gestionar
                mis pedidos.
              </span>
            </label>
          )}
          <button
            className="btn btn-primario btn-ancho"
            disabled={
              ocupado ||
              (paso === 'registro' && !acepta) ||
              (nuevaClave && !clavesListas(clave, repetir))
            }
          >
            {ocupado
              ? 'Un momento…'
              : {
                  entrar: 'Entrar',
                  registro: 'Crear cuenta',
                  verificar: 'Verificar',
                  olvide: 'Enviar código',
                  restablecer: 'Cambiar contraseña',
                }[paso]}
          </button>
        </form>

        <div className="pila" style={{ marginTop: 16, alignItems: 'center' }}>
          {paso === 'entrar' && (
            <button
              className="btn btn-texto"
              onClick={() => {
                setPaso('olvide');
                setError(null);
                setInfo(null);
              }}
            >
              ¿Olvidaste tu contraseña?
            </button>
          )}
          {paso === 'verificar' && (
            <button
              className="btn btn-texto"
              onClick={async () => {
                try {
                  await cuentas.reenviar(email);
                  setInfo('Te enviamos un código nuevo.');
                } catch (e) {
                  setError(mensajeDe(e));
                }
              }}
            >
              Reenviar código
            </button>
          )}
          {paso !== 'entrar' && paso !== 'registro' && (
            <button className="btn btn-texto" onClick={() => setPaso('entrar')}>
              Volver a entrar
            </button>
          )}
          <Link to="/menu" className="muted">
            Ver el menú sin entrar
          </Link>
        </div>
      </div>
    </div>
  );
}
