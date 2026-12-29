import { useMemo, useState, type FormEvent } from 'react';
import { admin } from '../../../modelo/api/endpoints';
import type { Producto } from '../../../modelo/api/types';
import { avisar, useConfirmar } from '../../componentes/comunes/Avisos';
import Icono from '../../componentes/comunes/Icono';
import {
  Aviso,
  Campo,
  CampoDinero,
  Cargando,
  Encabezado,
  Hoja,
  Imagen,
  Interruptor,
  Vacio,
} from '../../componentes/comunes/ui';
import { categoria, ordenCategorias } from '../../../modelo/reglas/categoria';
import { dinero } from '../../../modelo/reglas/format';
import { comprimirImagen, useAccion, useDatos } from '../../../controlador/hooks/hooks';
import EditorOpciones, { aEditor, deEditor } from './EditorOpciones';

// Productos del menú (AdminBusiness.kt): crear, editar, foto, disponible y borrar.
export default function Productos() {
  const confirmar = useConfirmar();
  const { datos, setDatos, error, cargando } = useDatos(admin.productos);
  const { ocupado, ejecutar } = useAccion();
  const [editando, setEditando] = useState<Partial<Producto> | null>(null);
  const [buscar, setBuscar] = useState('');

  const grupos = useMemo(() => {
    const m = new Map<string, Producto[]>();

    for (const p of datos ?? []) {
      if (buscar && !p.title.toLowerCase().includes(buscar.toLowerCase())) continue;
      m.set(p.category, [...(m.get(p.category) ?? []), p]);
    }

    return [...m.entries()].sort(([a], [b]) => ordenCategorias(a, b));
  }, [datos, buscar]);

  const guardado = (p: Producto) => {
    setDatos((ds) => {
      const l = ds ?? [];
      return l.some((x) => x.id === p.id) ? l.map((x) => (x.id === p.id ? p : x)) : [...l, p];
    });
    setEditando(null);
    avisar('Producto guardado');
  };

  return (
    <>
      <Encabezado titulo="Productos" sub={`${datos?.length ?? 0} productos en el menú`}>
        <input
          type="search"
          placeholder="Buscar…"
          value={buscar}
          onChange={(e) => setBuscar(e.target.value)}
          style={{ width: 200 }}
        />
        <button
          className="btn btn-primario"
          onClick={() => setEditando({ title: '', price: 0, category: '', description: '' })}
        >
          <Icono n="mas" size={18} /> Nuevo producto
        </button>
      </Encabezado>
      {error && <Aviso>{error}</Aviso>}
      {cargando && !datos ? (
        <Cargando />
      ) : grupos.length === 0 ? (
        <Vacio>No hay productos.</Vacio>
      ) : (
        grupos.map(([cat, ps]) => (
          <section key={cat}>
            <h2 className="titulo-seccion">
              {cat} <span className="cuenta">{ps.length}</span>
            </h2>
            <div className="grid">
              {ps.map((p) => (
                <article
                  key={p.id}
                  className={`producto tono-${categoria(p.category).tono}`}
                  style={{ opacity: p.available ? 1 : 0.6, cursor: 'default' }}
                >
                  <Imagen
                    src={p.imageUrl}
                    alt={p.title}
                    cat={p.category}
                    nombre={p.title}
                    desc={p.description}
                  />
                  <div className="producto-cuerpo">
                    <div className="linea">
                      <h3>{p.title}</h3>
                      <span className="precio">{dinero(p.price)}</span>
                    </div>
                    {p.description && <p>{p.description}</p>}
                    <Interruptor
                      on={p.available}
                      deshabilitado={ocupado}
                      label={p.available ? 'Disponible' : 'Agotado / oculto'}
                      cambiar={(v) =>
                        ejecutar(async () => guardado(await admin.disponible(p.id, v)))
                      }
                    />
                    <div className="acciones">
                      <button className="btn btn-suave btn-chico" onClick={() => setEditando(p)}>
                        <Icono n="editar" size={15} /> Editar
                      </button>
                      <button
                        className="btn btn-texto btn-chico"
                        style={{ color: 'var(--error)' }}
                        disabled={ocupado}
                        onClick={async () =>
                          (await confirmar({
                            titulo: `¿Borrar "${p.title}"?`,
                            texto: 'Los pedidos anteriores no se afectan.',
                            peligro: true,
                            icono: 'basura',
                            boton: 'Eliminar',
                          })) &&
                          ejecutar(async () => {
                            await admin.borrarProducto(p.id);
                            setDatos((ds) => (ds ?? []).filter((x) => x.id !== p.id));
                          })
                        }
                      >
                        <Icono n="basura" size={15} /> Borrar
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))
      )}
      {editando && (
        <EditarProducto
          p={editando}
          categorias={[...new Set((datos ?? []).map((x) => x.category))]}
          cerrar={() => setEditando(null)}
          listo={guardado}
        />
      )}
    </>
  );
}

function EditarProducto({
  p,
  categorias,
  cerrar,
  listo,
}: {
  p: Partial<Producto>;
  categorias: string[];
  cerrar: () => void;
  listo: (p: Producto) => void;
}) {
  const [f, setF] = useState({
    title: p.title ?? '',
    description: p.description ?? '',
    category: p.category ?? '',
    price: p.price ? String(Math.round(Number(p.price))) : '',
    imageUrl: p.imageUrl ?? (null as string | null),
  });
  const [opciones, setOpciones] = useState(() => aEditor(p.options));
  const [error, setError] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const { ocupado, ejecutar } = useAccion();

  const subir = async (archivo: File | undefined) => {
    if (!archivo) return;
    setSubiendo(true);
    setError(null);

    try {
      const blob = await comprimirImagen(archivo);
      const { imageUrl } = await admin.subirImagen(blob);
      setF((x) => ({ ...x, imageUrl }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo subir la imagen.');
    } finally {
      setSubiendo(false);
    }
  };

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const op = deEditor(opciones);
    const sinNombre = op?.groups.find((g) => !g.name || !g.options.length);

    if (sinNombre) {
      setError('Cada grupo de personalización necesita un nombre y al menos una opción.');
      return;
    }

    const datos = {
      title: f.title,
      description: f.description,
      category: f.category,
      price: Number(f.price),
      imageUrl: f.imageUrl,
      options: op,
    };

    ejecutar(
      async () =>
        listo(p.id ? await admin.editarProducto(p.id, datos) : await admin.crearProducto(datos)),
      setError,
    );
  };

  return (
    <Hoja titulo={p.id ? 'Editar producto' : 'Nuevo producto'} icono="hamburguesa" cerrar={cerrar}>
      <form className="form" onSubmit={enviar}>
        <div className="linea" style={{ alignItems: 'flex-start' }}>
          <div style={{ width: 140, flexShrink: 0 }}>
            <Imagen
              src={f.imageUrl}
              alt=""
              cat={f.category}
              nombre={f.title}
              desc={f.description}
            />
          </div>
          <div className="pila" style={{ flex: 1 }}>
            <label className="btn btn-suave" style={{ cursor: 'pointer' }}>
              <Icono n="editar" size={16} />{' '}
              {subiendo ? 'Subiendo…' : f.imageUrl ? 'Cambiar foto' : 'Subir foto'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={(e) => subir(e.target.files?.[0])}
              />
            </label>
            {f.imageUrl && (
              <button
                type="button"
                className="btn btn-texto btn-chico"
                onClick={() => setF({ ...f, imageUrl: null })}
              >
                Quitar foto
              </button>
            )}
          </div>
        </div>
        <Campo label="Nombre">
          <input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required />
        </Campo>
        <div className="fila">
          <Campo label="Precio">
            <CampoDinero valor={f.price} cambiar={(v) => setF({ ...f, price: v })} />
          </Campo>
          <Campo label="Categoría">
            <input
              list="categorias"
              value={f.category}
              onChange={(e) => setF({ ...f, category: e.target.value })}
              placeholder="Platos, Bebidas…"
            />
            <datalist id="categorias">
              {categorias.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Campo>
        </div>
        <Campo label="Descripción">
          <textarea
            value={f.description}
            onChange={(e) => setF({ ...f, description: e.target.value })}
          />
        </Campo>
        <EditorOpciones valor={opciones} cambiar={setOpciones} descripcion={f.description} />
        {error && <Aviso>{error}</Aviso>}
        <button className="btn btn-primario" disabled={ocupado || subiendo}>
          Guardar
        </button>
      </form>
    </Hoja>
  );
}
