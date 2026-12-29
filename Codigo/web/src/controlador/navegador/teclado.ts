// Teclado del celular. Mientras está abierto:
//  - <html> lleva la clase "con-teclado" y las medidas --alto-visible, --vv-arriba y --teclado (ver caja.css),
//    para que las ventanas ocupen solo lo que se ve y la página se pueda deslizar hasta el final.
//  - el campo donde se escribe se acomoda en la parte visible (una vez; después la persona desliza libremente).
// En Android la página se encoge sola (interactive-widget en index.html); el iPhone solo cambia visualViewport.

const NO_ESCRIBEN = [
  'checkbox',
  'radio',
  'file',
  'button',
  'submit',
  'reset',
  'range',
  'color',
  'hidden',
];

const campoActivo = (): HTMLElement | null => {
  const el = document.activeElement;
  if (el instanceof HTMLTextAreaElement) return el;
  return el instanceof HTMLInputElement && !NO_ESCRIBEN.includes(el.type) ? el : null;
};

/** El contenedor que de verdad desliza al campo; null = la página. */
function contenedor(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight + 1)
      return p;
  }

  return null;
}

export function vigilarTeclado() {
  const vv = window.visualViewport;
  if (!vv || !window.matchMedia('(any-pointer: coarse)').matches) return;
  const raiz = document.documentElement;
  // Alto sin teclado para cada ancho: al girar el celular cambia.
  const lleno = new Map<number, number>();
  let porAcomodar = false;
  let espera = 0;

  const acomodar = () => {
    const el = campoActivo();
    if (!porAcomodar || !el || !raiz.classList.contains('con-teclado')) return;
    porAcomodar = false;
    const caja = contenedor(el);
    const r = el.getBoundingClientRect();
    let arriba = vv.offsetTop;
    let abajo = vv.offsetTop + vv.height;

    if (caja) {
      const c = caja.getBoundingClientRect();
      arriba = Math.max(arriba, c.top);
      abajo = Math.min(abajo, c.bottom);
    } else if (!el.closest('.hoja, .cajon')) {
      arriba = Math.max(
        arriba,
        document.querySelector('.barra')?.getBoundingClientRect().bottom ?? 0,
      );
    }

    // El buscador con sugerencias va arriba para que la lista quepa debajo; los demás, un poco más arriba del centro.
    const conLista = !!el.closest('.buscador-vivo');
    if (!conLista && r.top >= arriba + 34 && r.bottom <= abajo - 14) return;
    const meta = conLista ? arriba + 12 : arriba + Math.max(34, (abajo - arriba - r.height) * 0.4);
    (caja ?? window).scrollBy({ top: r.top - meta, behavior: 'instant' });
  };

  const medir = () => {
    // Con zoom de dos dedos la parte visible también se achica, pero eso no es el teclado.
    const conZoom = vv.scale > 1.05;
    const ancho = window.innerWidth;
    if (!conZoom) lleno.set(ancho, Math.max(lleno.get(ancho) ?? 0, vv.height));
    const abierto = !conZoom && !!campoActivo() && (lleno.get(ancho) ?? 0) - vv.height > 120;
    raiz.classList.toggle('con-teclado', abierto);

    if (abierto) {
      raiz.style.setProperty('--alto-visible', `${Math.round(vv.height)}px`);
      raiz.style.setProperty('--vv-arriba', `${Math.round(vv.offsetTop)}px`);

      raiz.style.setProperty(
        '--teclado',
        `${Math.max(0, Math.round(window.innerHeight - vv.height))}px`,
      );
    }

    clearTimeout(espera);
    espera = window.setTimeout(acomodar, 120);
  };

  medir();
  vv.addEventListener('resize', medir);
  vv.addEventListener('scroll', medir);

  // Al tocar un botón no se mide enseguida: si la ventana cambiara de tamaño en pleno toque, el toque se perdería.
  document.addEventListener('focusin', () => {
    porAcomodar = !!campoActivo();
    if (porAcomodar) medir();
  });

  document.addEventListener('focusout', () => {
    window.setTimeout(medir, 350);
  });
}
