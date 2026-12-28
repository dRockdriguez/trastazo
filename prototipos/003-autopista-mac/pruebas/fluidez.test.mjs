import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const codigo = readFileSync(new URL('../src/fluidez.js', import.meta.url), 'utf8');

function montar() {
  let pendientes = [];
  const enviados = [];
  const boton = { textContent: 'Pausar' };
  const lienzo = { width: 1920, height: 1080 };
  const document = { hidden: false, querySelector: (s) => (s.includes('canvas') ? lienzo : boton) };
  const window = {
    requestAnimationFrame: (f) => pendientes.push(f),
    __JUCE__: { backend: { emitEvent: (_, datos) => enviados.push(datos) } },
  };
  new Function('window', 'document', codigo)(window, document);
  let reloj = 1000;
  const avanzar = (ms, veces = 1) => {
    for (let i = 0; i < veces; i++) {
      reloj += ms;
      const lote = pendientes;
      pendientes = [];
      for (const f of lote) f(reloj);
    }
  };
  return { avanzar, boton, document, window, ultimo: () => enviados.at(-1) };
}

const imagenesPorSegundo = ({ imagenes, milisegundos }) => (imagenes * 1000) / milisegundos;

test('a ritmo constante da 60 imágenes por segundo y ninguna lenta', () => {
  const p = montar();
  p.avanzar(1000 / 60, 600);
  assert.ok(Math.abs(imagenesPorSegundo(p.ultimo()) - 60) < 0.01);
  assert.equal(p.ultimo().lentas, 0);
  assert.equal(p.ultimo().ancho, 1920);
});

test('cuenta las imágenes que se saltan y recuerda la peor', () => {
  const p = montar();
  p.avanzar(16, 100);
  p.avanzar(33, 3);
  p.avanzar(120);
  p.avanzar(16, 100);
  assert.equal(p.ultimo().lentas, 4);
  assert.equal(p.ultimo().peor, 120);
});

test('la pausa y la ventana oculta no cuentan', () => {
  const p = montar();
  p.avanzar(16, 100);
  p.boton.textContent = 'Reproducir';
  p.avanzar(400, 5);
  p.boton.textContent = 'Pausar';
  p.avanzar(16, 50);
  p.document.hidden = true;
  p.avanzar(1000, 3);
  p.document.hidden = false;
  p.avanzar(16, 100);
  assert.equal(p.ultimo().lentas, 0);
  assert.equal(p.ultimo().peor, 16);
});

test('al reiniciar empieza de cero', () => {
  const p = montar();
  p.avanzar(100, 50);
  p.window.trastazoFluidez.reiniciar();
  p.avanzar(16, 100);
  assert.equal(p.ultimo().lentas, 0);
});

test('la página sigue recibiendo sus imágenes', () => {
  const p = montar();
  let dibujadas = 0;
  p.window.requestAnimationFrame(function dibujar() {
    dibujadas++;
    p.window.requestAnimationFrame(dibujar);
  });
  p.avanzar(16, 10);
  assert.equal(dibujadas, 10);
});

test('dice qué intervalos son los más frecuentes', () => {
  const p = montar();
  p.avanzar(17, 1);
  p.avanzar(17, 60);
  p.avanzar(25, 40);
  p.avanzar(600);
  assert.equal(p.ultimo().reparto, '17 ms 59.4 %, 25 ms 39.6 %, 600 ms 1.0 %');
});
