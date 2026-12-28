import { describe, expect, it } from 'vitest';
import { leerPartitura } from '../src/lector';
import { cambiarActivada, crearSeleccion } from '../src/seleccion';
import { leerPartituraDePrueba } from './ayudas';

// Orden de las pistas en quinteto.gp: guitarra, bajo, batería, voz y teclado.
const BAJO = 1;
const VOZ = 3;
const TECLADO = 4;

function seleccionRecienAbierta() {
  return crearSeleccion(leerPartitura(leerPartituraDePrueba('quinteto.gp')));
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
});
