import { describe, expect, it } from 'vitest';
import { leerPartitura } from '../src/lector';
import { leerPartituraDePrueba } from './ayudas';

const abrir = (archivo: string) => leerPartitura(leerPartituraDePrueba(archivo));

describe('Las repeticiones se tocan: orden de los compases escritos', () => {
  it.each([
    { escenario: 'Trozo repetido', archivo: 'repeticiones.gp', recorrido: [1, 2, 3, 4, 1, 2, 3, 4, 5, 6, 7, 8] },
    { escenario: 'Primera y segunda casilla', archivo: 'casillas.gp', recorrido: [1, 2, 1, 3, 4] },
    { escenario: 'Salto al principio (Da Capo al Fine)', archivo: 'da-capo.gp', recorrido: [1, 2, 3, 1, 2] },
    { escenario: 'Sin repeticiones y con anacrusa', archivo: 'anacrusa.gp', recorrido: [1, 2, 3, 4] },
  ])('$escenario', ({ archivo, recorrido }) => {
    expect(abrir(archivo).recorrido).toEqual(recorrido);
  });
});

describe('Cada nota llega en su momento: duración en negras de cada compás escrito', () => {
  it('Trozo repetido: una duración por compás escrito, no por compás tocado', () => {
    expect(abrir('repeticiones.gp').duraciones).toEqual([4, 4, 4, 4, 4, 4, 4, 4]);
  });

  it('Anacrusa de una negra, 4/4, 3/4 y 6/8', () => {
    expect(abrir('anacrusa.gp').duraciones).toEqual([1, 4, 3, 3]);
  });
});
