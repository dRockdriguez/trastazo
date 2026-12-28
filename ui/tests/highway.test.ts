import { afterEach, expect, it, vi } from 'vitest';
import { createHighway, No3DError } from '../src/highway';

afterEach(() => vi.restoreAllMocks());

it('avisa con SinDibujo3D si no hay WebGL', () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

  expect(() => createHighway(document.createElement('div'))).toThrow(No3DError);
});
