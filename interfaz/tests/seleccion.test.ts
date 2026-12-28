import { describe, expect, it } from 'vitest';
import { leerPartitura } from '../src/lector';
import { cambiarActivada, crearSeleccion, elegirPista } from '../src/seleccion';
import { leerPartituraDePrueba } from './ayudas';

// Orden de las pistas en quinteto.gp: guitarra, bajo, batería, voz y teclado.
const GUITARRA = 0;
const BAJO = 1;
const BATERIA = 2;
const VOZ = 3;
const TECLADO = 4;

function abrir(archivo: string) {
  const partitura = leerPartitura(leerPartituraDePrueba(archivo));
  return { partitura, seleccion: crearSeleccion(partitura) };
}

function seleccionRecienAbierta() {
  return abrir('quinteto.gp').seleccion;
}

function conGuitarraElegida() {
  const { partitura, seleccion } = abrir('quinteto.gp');
  return { partitura, seleccion: elegirPista(seleccion, partitura, GUITARRA) };
}

describe('Todas las pistas empiezan activadas', () => {
  it('Partitura recién abierta: las cinco pistas están activadas', () => {
    expect(seleccionRecienAbierta().activadas).toEqual([true, true, true, true, true]);
  });
});

describe('Activar y desactivar cada pista', () => {
  it('Desactivar una pista: solo la de bajo queda desactivada', () => {
    const seleccion = cambiarActivada(seleccionRecienAbierta(), BAJO, false);

    expect(seleccion.activadas).toEqual([true, false, true, true, true]);
  });

  it('Volver a activar una pista: la de bajo queda activada y las demás no cambian', () => {
    const sinBajo = cambiarActivada(seleccionRecienAbierta(), BAJO, false);

    const seleccion = cambiarActivada(sinBajo, BAJO, true);

    expect(seleccion.activadas).toEqual([true, true, true, true, true]);
  });

  it('Pistas de voz y teclado: al desactivar las dos y activar la voz, solo el teclado queda desactivado', () => {
    const sinVoz = cambiarActivada(seleccionRecienAbierta(), VOZ, false);
    const sinVozNiTeclado = cambiarActivada(sinVoz, TECLADO, false);
    expect(sinVozNiTeclado.activadas).toEqual([true, true, true, false, false]);

    const seleccion = cambiarActivada(sinVozNiTeclado, VOZ, true);

    expect(seleccion.activadas).toEqual([true, true, true, true, false]);
  });

  it('Desactivar una pista: al desactivar el bajo, la guitarra sigue elegida para tocar', () => {
    const seleccion = cambiarActivada(conGuitarraElegida().seleccion, BAJO, false);

    expect(seleccion).toEqual({ activadas: [true, false, true, true, true], pistaQueSeToca: GUITARRA });
  });

  it('Desactivar la pista que se toca: queda desactivada y sigue elegida para tocar', () => {
    const seleccion = cambiarActivada(conGuitarraElegida().seleccion, GUITARRA, false);

    expect(seleccion).toEqual({ activadas: [false, true, true, true, true], pistaQueSeToca: GUITARRA });
  });
});

describe('Elegir la pista que se toca', () => {
  it('Ninguna pista elegida al abrir', () => {
    expect(seleccionRecienAbierta().pistaQueSeToca).toBeNull();
  });

  it('Elegir una pista que se puede tocar: la batería sustituye a la guitarra y ningún interruptor cambia', () => {
    const { partitura, seleccion: conGuitarra } = conGuitarraElegida();
    expect(conGuitarra.pistaQueSeToca).toBe(GUITARRA);
    const sinBajo = cambiarActivada(conGuitarra, BAJO, false);

    const seleccion = elegirPista(sinBajo, partitura, BATERIA);

    expect(seleccion).toEqual({ activadas: [true, false, true, true, true], pistaQueSeToca: BATERIA });
  });

  it.each([
    { nombre: 'voz', pista: VOZ },
    { nombre: 'teclado', pista: TECLADO },
  ])('Voz y teclado no se pueden elegir: al intentarlo con $nombre, la guitarra sigue elegida', ({ pista }) => {
    const { partitura, seleccion: conGuitarra } = conGuitarraElegida();

    const seleccion = elegirPista(conGuitarra, partitura, pista);

    expect(seleccion).toEqual({ activadas: [true, true, true, true, true], pistaQueSeToca: GUITARRA });
  });

  // Orden de las pistas en parecidos.gp: congas, banjo y contrabajo.
  it.each([
    { nombre: 'las congas se pueden elegir', pista: 0, elegida: 0 },
    { nombre: 'el banjo no se puede elegir', pista: 1, elegida: null },
    { nombre: 'el contrabajo no se puede elegir', pista: 2, elegida: null },
  ])('Instrumentos parecidos: $nombre', ({ pista, elegida }) => {
    const { partitura, seleccion } = abrir('parecidos.gp');

    expect(elegirPista(seleccion, partitura, pista).pistaQueSeToca).toBe(elegida);
  });
});
