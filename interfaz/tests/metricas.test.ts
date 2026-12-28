import { describe, expect, it } from 'vitest';
import { leerPartitura, type Metrica } from '../src/lector';
import { leerPartituraDePrueba } from './ayudas';

const abrir = (archivo: string) => leerPartitura(leerPartituraDePrueba(archivo));

const metrica = (numerador: number, denominador: number): Metrica => ({ numerador, denominador });

describe('Compás de la cuenta atrás: compás escrito de cada compás', () => {
  it('Anacrusa y compás de 6/8: la anacrusa es de 4/4 aunque dure una negra', () => {
    expect(abrir('anacrusa.gp').metricas).toEqual([metrica(4, 4), metrica(4, 4), metrica(3, 4), metrica(6, 8)]);
  });

  it.each(['quinteto.gp3', 'quinteto.gp4', 'quinteto.gp5', 'quinteto.gpx', 'quinteto.gp'])(
    'Cada formato admitido: los 8 compases de %s son de 4/4',
    (archivo) => {
      expect(abrir(archivo).metricas).toEqual(Array.from({ length: 8 }, () => metrica(4, 4)));
    },
  );
});
