import { useState, type KeyboardEvent } from 'react';
import type { OpcionesProducto } from '../../../modelo/api/types';
import Icono from '../../componentes/comunes/Icono';
import { CampoDinero } from '../../componentes/comunes/ui';
import { ingredientes } from '../../../modelo/reglas/tienda';

// Editor de la personalización de un producto: qué se puede quitar y grupos de opciones
// (sabores obligatorios, adiciones con precio…).

type Modo = 'uno' | 'unoOpcional' | 'varios';

export interface GrupoEditor {
  name: string;
  modo: Modo;
  max: string;
  options: { name: string; price: string }[];
}

export interface OpcionesEditor {
  quitar: 'auto' | 'lista' | 'nada';
  lista: string[];
  grupos: GrupoEditor[];
}

const MODOS: { m: Modo; texto: string }[] = [
  { m: 'uno', texto: 'Elegir 1 (obligatorio)' },
  { m: 'unoOpcional', texto: 'Elegir 1 (opcional)' },
  { m: 'varios', texto: 'Elegir varios (opcional)' },
];

export function aEditor(o?: OpcionesProducto | null): OpcionesEditor {
  return {
    quitar: !o || o.removable === null ? 'auto' : o.removable.length ? 'lista' : 'nada',
    lista: o?.removable ?? [],
    grupos: (o?.groups ?? []).map((g) => ({
      name: g.name,
      modo: g.max === 1 ? (g.min === 1 ? 'uno' : 'unoOpcional') : 'varios',
      max: String(g.max),
      options: g.options.map((x) => ({ name: x.name, price: x.price ? String(x.price) : '' })),
    })),
  };
}

/** Lo que se manda al servidor (null = sin personalización). */
export function deEditor(e: OpcionesEditor): OpcionesProducto | null {
  const groups = e.grupos
    .map((g) => {
      const options = g.options
        .filter((x) => x.name.trim())
        .map((x) => ({ name: x.name.trim(), price: Number(x.price || 0) }));

      const max =
        g.modo === 'varios'
          ? Math.min(options.length, Math.max(1, Number(g.max) || options.length))
          : 1;
      return { name: g.name.trim(), min: g.modo === 'uno' ? 1 : 0, max, options };
    })
    .filter((g) => g.name || g.options.length);
  const removable = e.quitar === 'auto' ? null : e.quitar === 'nada' ? [] : e.lista;
  if (removable === null && !groups.length) return null;
  return { removable, groups };
}

const PLANTILLAS: { texto: string; grupo: GrupoEditor }[] = [
  {
    texto: 'Sabores',
    grupo: {
      name: 'Sabor',
      modo: 'uno',
      max: '1',
      options: [
        { name: '', price: '' },
        { name: '', price: '' },
      ],
    },
  },
  {
    texto: 'Adiciones',
    grupo: { name: 'Adiciones', modo: 'varios', max: '3', options: [{ name: '', price: '' }] },
  },
  {
    texto: 'Salsas',
    grupo: { name: 'Salsas', modo: 'varios', max: '3', options: [{ name: '', price: '' }] },
  },
];

export default function EditorOpciones({
  valor,
  cambiar,
  descripcion,
}: {
  valor: OpcionesEditor;
  cambiar: (v: OpcionesEditor) => void;
  descripcion: string;
}) {
  const [nuevo, setNuevo] = useState('');
  const auto = ingredientes({ description: descripcion } as never);

  const ponerGrupo = (i: number, g: Partial<GrupoEditor>) =>
    cambiar({ ...valor, grupos: valor.grupos.map((x, k) => (k === i ? { ...x, ...g } : x)) });

  const ponerOpcion = (i: number, j: number, o: Partial<{ name: string; price: string }>) =>
    ponerGrupo(i, {
      options: valor.grupos[i].options.map((x, k) => (k === j ? { ...x, ...o } : x)),
    });

  const agregarIngrediente = () => {
    const t = nuevo.trim();

    if (t && !valor.lista.some((x) => x.toLowerCase() === t.toLowerCase()))
      cambiar({ ...valor, lista: [...valor.lista, t].slice(0, 15) });

    setNuevo('');
  };

  const alEnter = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      agregarIngrediente();
    }
  };

  const n = valor.grupos.length + (valor.quitar === 'auto' ? 0 : 1);

  return (
    <details className="editor-opciones" open={valor.grupos.length > 0}>
      <summary>
        <span className="opcion-ico tono-4" style={{ width: 34, height: 34, borderRadius: 11 }}>
          <Icono n="ajustes" size={17} />
        </span>
        <span>
          <strong>Personalización</strong>
          <small>Sabores, adiciones con precio e ingredientes que se pueden quitar</small>
        </span>
        {n > 0 && <span className="cuenta">{n}</span>}
        <Icono n="abajo" size={18} />
      </summary>

      <div className="eo-bloque">
        <span className="campo-label">¿Qué le pueden quitar?</span>
        <div className="segmentos" role="radiogroup">
          {(
            [
              ['auto', 'Lo de la descripción'],
              ['lista', 'Elegir la lista'],
              ['nada', 'Nada'],
            ] as const
          ).map(([m, t]) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={valor.quitar === m}
              className={valor.quitar === m ? 'sel' : ''}
              onClick={() =>
                cambiar({
                  ...valor,
                  quitar: m,
                  lista: m === 'lista' && !valor.lista.length ? auto.slice(0, 15) : valor.lista,
                })
              }
            >
              {t}
            </button>
          ))}
        </div>
        {valor.quitar === 'auto' && (
          <p className="muted chico">
            {auto.length > 1 ? (
              <>El cliente podrá quitar: {auto.join(', ')}.</>
            ) : (
              'La descripción no trae ingredientes separados por comas, así que no se podrá quitar nada.'
            )}
          </p>
        )}
        {valor.quitar === 'lista' && (
          <div className="eo-chips">
            {valor.lista.map((x) => (
              <span key={x} className="eo-chip">
                {x}
                <button
                  type="button"
                  aria-label={`Quitar ${x}`}
                  onClick={() => cambiar({ ...valor, lista: valor.lista.filter((y) => y !== x) })}
                >
                  <Icono n="cerrar" size={12} />
                </button>
              </span>
            ))}
            <input
              value={nuevo}
              onChange={(e) => setNuevo(e.target.value)}
              onKeyDown={alEnter}
              onBlur={agregarIngrediente}
              maxLength={40}
              placeholder="Escribe y presiona Enter"
              aria-label="Nuevo ingrediente"
            />
          </div>
        )}
      </div>

      {valor.grupos.map((g, i) => (
        <div key={i} className="eo-grupo">
          <div className="eo-grupo-cabeza">
            <input
              value={g.name}
              onChange={(e) => ponerGrupo(i, { name: e.target.value })}
              maxLength={30}
              placeholder="Nombre del grupo (ej. Sabor)"
              aria-label="Nombre del grupo"
            />
            <select
              value={g.modo}
              onChange={(e) => ponerGrupo(i, { modo: e.target.value as Modo })}
              aria-label="Cómo se elige"
            >
              {MODOS.map((m) => (
                <option key={m.m} value={m.m}>
                  {m.texto}
                </option>
              ))}
            </select>
            {g.modo === 'varios' && (
              <label className="eo-max">
                Máx.
                <input
                  inputMode="numeric"
                  value={g.max}
                  onChange={(e) =>
                    ponerGrupo(i, { max: e.target.value.replace(/\D/g, '').slice(0, 2) })
                  }
                />
              </label>
            )}
            <button
              type="button"
              className="btn-icono"
              aria-label="Borrar grupo"
              onClick={() => cambiar({ ...valor, grupos: valor.grupos.filter((_, k) => k !== i) })}
            >
              <Icono n="basura" size={17} />
            </button>
          </div>
          {g.options.map((o, j) => (
            <div key={j} className="eo-opcion">
              <input
                value={o.name}
                onChange={(e) => ponerOpcion(i, j, { name: e.target.value })}
                maxLength={40}
                placeholder={g.modo === 'uno' ? 'Ej. BBQ' : 'Ej. Queso extra'}
                aria-label="Nombre de la opción"
              />
              <CampoDinero
                valor={o.price}
                cambiar={(v) => ponerOpcion(i, j, { price: v })}
                placeholder="0 (gratis)"
              />
              <button
                type="button"
                className="btn-icono"
                aria-label="Borrar opción"
                disabled={g.options.length === 1}
                onClick={() => ponerGrupo(i, { options: g.options.filter((_, k) => k !== j) })}
              >
                <Icono n="cerrar" size={16} />
              </button>
            </div>
          ))}
          <button
            type="button"
            className="btn btn-texto btn-chico"
            disabled={g.options.length >= 15}
            onClick={() => ponerGrupo(i, { options: [...g.options, { name: '', price: '' }] })}
          >
            <Icono n="mas" size={15} /> Opción
          </button>
        </div>
      ))}
      {valor.grupos.length < 6 && (
        <div className="eo-agregar">
          <span className="muted chico">Agregar grupo:</span>
          {PLANTILLAS.map((t) => (
            <button
              key={t.texto}
              type="button"
              className="btn btn-borde btn-chico"
              onClick={() =>
                cambiar({ ...valor, grupos: [...valor.grupos, structuredClone(t.grupo)] })
              }
            >
              <Icono n="mas" size={15} /> {t.texto}
            </button>
          ))}
        </div>
      )}
    </details>
  );
}
