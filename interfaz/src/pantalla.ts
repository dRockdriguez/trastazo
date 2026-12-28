import { leerPartitura, type Partitura, type Pista } from './lector';

export function crearPantalla(raiz: HTMLElement): void {
  const selector = document.createElement('input');
  selector.type = 'file';
  selector.accept = '.gp3,.gp4,.gp5,.gpx,.gp';

  const etiqueta = crearElemento('label', 'Abrir partitura');
  etiqueta.append(selector);

  const zonaPartitura = document.createElement('section');
  raiz.replaceChildren(etiqueta, zonaPartitura);

  selector.addEventListener('change', async () => {
    const archivo = selector.files?.[0];
    if (!archivo) return;
    const partitura = leerPartitura(new Uint8Array(await archivo.arrayBuffer()));
    mostrarPartitura(zonaPartitura, partitura, archivo.name);
  });
}

function mostrarPartitura(zona: HTMLElement, partitura: Partitura, nombreDeArchivo: string): void {
  const pistas = document.createElement('ul');
  pistas.append(...partitura.pistas.map(crearFilaDePista));

  zona.replaceChildren(
    crearElemento('h1', partitura.titulo || nombreDeArchivo),
    crearElemento('p', partitura.artista || 'Artista desconocido'),
    pistas,
  );
}

function crearFilaDePista(pista: Pista): HTMLLIElement {
  const fila = document.createElement('li');
  fila.append(crearElemento('strong', pista.nombre), ' ', crearElemento('span', pista.instrumento));
  return fila;
}

function crearElemento<E extends keyof HTMLElementTagNameMap>(etiqueta: E, texto: string): HTMLElementTagNameMap[E] {
  const elemento = document.createElement(etiqueta);
  elemento.textContent = texto;
  return elemento;
}
