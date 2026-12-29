// Bloquea el scroll de la página mientras haya alguna ventana emergente abierta.
// Lleva la cuenta de cuántas hay: así, si una se cierra mientras otra se abre (en cualquier orden),
// la página nunca se queda bloqueada sin poder bajar.
let abiertas = 0;

export function bloquearScroll(): () => void {
  abiertas++;
  document.body.style.overflow = 'hidden';
  let soltado = false;

  return () => {
    if (soltado) return;
    soltado = true;
    abiertas = Math.max(0, abiertas - 1);
    if (abiertas === 0) document.body.style.overflow = '';
  };
}
