import { afterEach, expect, it, vi } from 'vitest';
import { crearAutopista, SinDibujo3D } from '../src/autopista';

afterEach(() => vi.restoreAllMocks());

it('avisa con SinDibujo3D si no hay WebGL', () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

  expect(() => crearAutopista(document.createElement('div'))).toThrow(SinDibujo3D);
});
