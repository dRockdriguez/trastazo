import { beforeEach, describe, expect, it, vi } from 'vitest';
import { crearPantalla } from '../src/pantalla';
import { leerPartituraDePrueba } from './ayudas';

let raiz: HTMLElement;

beforeEach(() => {
  raiz = document.createElement('main');
  document.body.replaceChildren(raiz);
  crearPantalla(raiz);
});

function etiquetaAccesible(control: HTMLInputElement): string {
  const etiquetas = Array.from(control.labels ?? [], (etiqueta) => etiqueta.textContent);
  return (control.getAttribute('aria-label') ?? etiquetas.join(' ')).trim();
}

function selectorDeArchivo(): HTMLInputElement {
  const selector = Array.from(raiz.querySelectorAll<HTMLInputElement>('input[type="file"]')).find(
    (control) => etiquetaAccesible(control) === 'Abrir partitura',
  );
  if (!selector) throw new Error('No hay ningún selector de archivo con la etiqueta "Abrir partitura"');
  return selector;
}

/** Elige en la página una partitura de prueba, con el nombre que tendría en el ordenador del usuario. */
function abrir(partitura: string, nombre = partitura): void {
  const selector = selectorDeArchivo();
  const archivo = new File([leerPartituraDePrueba(partitura) as Uint8Array<ArrayBuffer>], nombre);
  // jsdom no deja construir un FileList.
  Object.defineProperty(selector, 'files', { configurable: true, value: [archivo] });
  selector.dispatchEvent(new Event('change', { bubbles: true }));
}

function tituloVisible(): string | undefined {
  return raiz.querySelector('h1')?.textContent.trim();
}

describe('Abrir archivos de Guitar Pro', () => {
  it('Cada formato admitido: el selector "Abrir partitura" acepta .gp3, .gp4, .gp5, .gpx y .gp', () => {
    const extensiones = selectorDeArchivo()
      .accept.split(',')
      .map((extension) => extension.trim());

    expect(extensiones.sort()).toEqual(['.gp', '.gp3', '.gp4', '.gp5', '.gpx']);
  });
});

describe('Mostrar los datos de la partitura', () => {
  it('Partitura con cinco pistas: se ven el título, el artista y cada pista con su nombre e instrumento', async () => {
    expect(raiz.textContent).not.toContain('Trastazo');

    abrir('quinteto.gp');

    await vi.waitFor(() => expect(tituloVisible()).toBe('Ejercicio de prueba'));
    expect(raiz.textContent).toContain('Trastazo');

    const pistas = Array.from(raiz.querySelectorAll('li'), (pista) => pista.textContent);
    const esperadas = [
      { nombre: 'Guitarra solista', instrumento: 'Guitarra' },
      { nombre: 'Bajo', instrumento: 'Bajo' },
      { nombre: 'Batería', instrumento: 'Batería' },
      { nombre: 'Voz', instrumento: 'Voz' },
      { nombre: 'Teclado', instrumento: 'Teclado' },
    ];
    expect(pistas).toHaveLength(esperadas.length);
    esperadas.forEach(({ nombre, instrumento }, indice) => {
      const texto = pistas[indice]!;
      expect(texto).toContain(nombre);
      // Se quita el nombre porque suele coincidir con el instrumento: "Voz" tiene que verse dos veces.
      expect(texto.replace(nombre, '')).toContain(instrumento);
    });
  });

  it('Archivo sin título ni artista: se ven "ensayo.gp" y "Artista desconocido"', async () => {
    abrir('sin-titulo.gp', 'ensayo.gp');

    await vi.waitFor(() => expect(tituloVisible()).toBe('ensayo.gp'));
    expect(raiz.textContent).toContain('Artista desconocido');
  });
});
