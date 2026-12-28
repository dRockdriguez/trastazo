import { describe, expect, it } from 'vitest';
import { crearEscena, cuerdasEnUso, SEGUNDOS_VISIBLES, zonaDeLaMano, type NotaVisible } from '../src/escena';

const GRAVE_ABAJO = false;
const GRAVE_ARRIBA = true;

/** Una nota corta en la cuerda más grave, salvo lo que diga el test. Tiempos en segundos. */
const nota = (cambios: { inicio: number; duracion?: number; cuerda?: number; traste?: number; muerta?: boolean }) => ({
  duracion: 0.25,
  cuerda: 1,
  traste: 5,
  muerta: false,
  ...cambios,
});

type Evento = ReturnType<typeof nota>;

const ver = (eventos: Evento[], segundo: number, { cuerdas = 6, orden = GRAVE_ABAJO } = {}) =>
  crearEscena(eventos, cuerdas).en(segundo, orden);

/** Una nota en cada cuerda, todas a la vez. */
const unaPorCuerda = (cuerdas: number) =>
  Array.from({ length: cuerdas }, (_, i) => nota({ inicio: 2, cuerda: i + 1, traste: i + 1 }));

/** Lo que se ve de cada cuerda, de la 1 (la más grave) a la más aguda. */
const porCuerda = (eventos: Evento[], cuerdas: number, orden: boolean) =>
  ver(eventos, 2, { cuerdas, orden }).sort((a, b) => a.cuerda - b.cuerda);

describe('Las notas se acercan a la línea', () => {
  it('nota en el segundo 2: del 1,000 al 1,500 está más cerca, sin haber llegado', () => {
    const eventos = [nota({ inicio: 2 })];

    expect(ver(eventos, 1)).toEqual([expect.objectContaining({ faltan: expect.closeTo(1, 6) })]);
    expect(ver(eventos, 1.5)).toEqual([expect.objectContaining({ faltan: expect.closeTo(0.5, 6) })]);
  });

  it('está en la línea en su instante y, si es corta, desaparece al pasarla', () => {
    const eventos = [nota({ inicio: 2, duracion: 0.25 })];

    expect(ver(eventos, 2)).toEqual([expect.objectContaining({ faltan: expect.closeTo(0, 6) })]);
    expect(ver(eventos, 2.01)).toEqual([]);
  });

  it('solo se ve cuando le faltan SEGUNDOS_VISIBLES o menos', () => {
    const inicio = SEGUNDOS_VISIBLES + 10;
    const eventos = [nota({ inicio })];

    expect(ver(eventos, 9.99)).toEqual([]);
    expect(ver(eventos, 10.01)).toHaveLength(1);
  });
});

describe('Estela de las notas largas', () => {
  it('Nota larga: empieza en 2,000, dura un segundo y su estela termina de pasar en 3,000', () => {
    const eventos = [nota({ inicio: 2, duracion: 1 })];
    const momento = (segundo: number) => ver(eventos, segundo).map(({ faltan, estela }) => [faltan, estela]);
    const cerca = (valor: number) => expect.closeTo(valor, 6);

    expect(momento(1.5)).toEqual([[cerca(0.5), cerca(1)]]);
    expect(momento(2)).toEqual([[cerca(0), cerca(1)]]);
    expect(momento(2.25)).toEqual([[cerca(-0.25), cerca(0.75)]]);
    expect(momento(2.99)).toEqual([[cerca(-0.99), cerca(0.01)]]);
    expect(momento(3.01)).toEqual([]);
  });

  it('solo la llevan las que duran más de 0,3 segundos', () => {
    const estelaDe = (duracion: number) => ver([nota({ inicio: 2, duracion })], 2).map(({ estela }) => estela);

    expect(estelaDe(0.3)).toEqual([0]);
    // Al pasar negras a segundos, 0,3 puede salir con un error de redondeo.
    expect(estelaDe(0.3 + 1e-10)).toEqual([0]);
    expect(estelaDe(0.31)).toEqual([expect.closeTo(0.31, 6)]);
  });
});

describe.each([4, 5, 6, 7])('Número de cuerdas: instrumento de %i cuerdas', (cuerdas) => {
  const numeros = Array.from({ length: cuerdas }, (_, i) => i + 1);

  it('Orden inicial: cada nota está en su cuerda, con la más grave abajo y la más aguda arriba', () => {
    const vistas = porCuerda(unaPorCuerda(cuerdas), cuerdas, GRAVE_ABAJO);

    expect(vistas.map(({ cuerda, traste, altura }) => ({ cuerda, traste, altura }))).toEqual(
      numeros.map((n) => ({ cuerda: n, traste: n, altura: n - 1 })),
    );
  });

  it('cada cuerda tiene un color distinto', () => {
    const colores = porCuerda(unaPorCuerda(cuerdas), cuerdas, GRAVE_ABAJO).map(({ color }) => color);

    expect(colores).toHaveLength(cuerdas);
    expect(colores.every((color) => typeof color === 'string' && color !== '')).toBe(true);
    expect(new Set(colores).size).toBe(cuerdas);
  });

  it('Cambiar el orden: la más grave pasa arriba y cada cuerda conserva su color', () => {
    const antes = porCuerda(unaPorCuerda(cuerdas), cuerdas, GRAVE_ABAJO);
    const despues = porCuerda(unaPorCuerda(cuerdas), cuerdas, GRAVE_ARRIBA);

    expect(despues.map(({ cuerda, altura }) => ({ cuerda, altura }))).toEqual(
      numeros.map((n) => ({ cuerda: n, altura: cuerdas - n })),
    );
    expect(despues.map(({ color }) => color)).toEqual(antes.map(({ color }) => color));
  });
});

describe('Cuerda y traste de cada nota', () => {
  it('Notas en dos cuerdas: muestran 3 y 12, cada una con el color de su cuerda', () => {
    const eventos = [
      nota({ inicio: 2, cuerda: 1, traste: 3 }),
      nota({ inicio: 2.25, cuerda: 6, traste: 12 }),
      nota({ inicio: 2.5, cuerda: 1, traste: 7 }),
    ];
    const vistas = ver(eventos, 2).sort((a, b) => a.faltan - b.faltan);

    expect(vistas.map(({ texto, traste, alAire }) => ({ texto, traste, alAire }))).toEqual([
      { texto: '3', traste: 3, alAire: false },
      { texto: '12', traste: 12, alAire: false },
      { texto: '7', traste: 7, alAire: false },
    ]);
    const [grave, aguda, otraGrave] = vistas.map(({ color }) => color);
    expect(aguda).not.toBe(grave);
    expect(otraGrave).toBe(grave);
  });

  it('Cuerda al aire: muestra un 0 y se marca para ocupar todo el ancho', () => {
    expect(ver([nota({ inicio: 2, traste: 0 })], 2)).toEqual([expect.objectContaining({ texto: '0', alAire: true })]);
  });

  it('Nota muerta: muestra una X en lugar del traste', () => {
    expect(ver([nota({ inicio: 2, traste: 5, muerta: true })], 2)).toEqual([expect.objectContaining({ texto: 'X' })]);
  });
});

describe('Acordes', () => {
  const acorde = (inicio: number) => [
    nota({ inicio, cuerda: 2, traste: 7 }),
    nota({ inicio, cuerda: 3, traste: 5 }),
    nota({ inicio, cuerda: 4, traste: 4 }),
  ];

  it('Acorde de tres notas: llegan a la vez, en un solo grupo, cada una con su cuerda y su traste', () => {
    const vistas = ver(acorde(2), 1.5).sort((a, b) => a.cuerda - b.cuerda);

    expect(vistas.map(({ cuerda, texto }) => [cuerda, texto])).toEqual([
      [2, '7'],
      [3, '5'],
      [4, '4'],
    ]);
    expect(new Set(vistas.map(({ faltan }) => faltan)).size).toBe(1);
    expect(vistas[0]!.grupo).toEqual(expect.any(Number));
    expect(new Set(vistas.map(({ grupo }) => grupo)).size).toBe(1);
  });

  it('dos acordes seguidos son dos grupos distintos', () => {
    const vistas = ver([...acorde(2), ...acorde(2.5)], 2);
    const gruposDe = (faltan: number) => new Set(vistas.filter((n) => n.faltan === faltan).map(({ grupo }) => grupo));

    expect(gruposDe(0).size).toBe(1);
    expect(gruposDe(0.5).size).toBe(1);
    expect(new Set(vistas.map(({ grupo }) => grupo)).size).toBe(2);
  });

  it.each([
    { caso: 'separadas medio segundo', segunda: 2.5 },
    { caso: 'muy próximas, a 0,05 segundos', segunda: 2.05 },
  ])('Notas sueltas: $caso, no forman grupo', ({ segunda }) => {
    const eventos = [nota({ inicio: 2, cuerda: 2 }), nota({ inicio: segunda, cuerda: 3 })];

    expect(ver(eventos, 1.5).map(({ grupo }) => grupo)).toEqual([null, null]);
  });
});

describe('Qué se ilumina', () => {
  type DatosDeNota = { faltan: number; cuerda?: number; traste?: number; grupo?: number };
  const visibles = (...notas: DatosDeNota[]): NotaVisible[] =>
    notas.map(({ faltan, cuerda = 1, traste = 5, grupo = null }) => ({
      faltan,
      cuerda,
      traste,
      grupo,
      estela: 0,
      altura: cuerda - 1,
      color: '#ffffff',
      texto: String(traste),
      alAire: traste === 0,
    }));

  it('las cuerdas en uso son las que suenan o se tocan en el próximo segundo y medio', () => {
    const notas = visibles(
      { faltan: -0.5, cuerda: 1 },
      { faltan: 0, cuerda: 2 },
      { faltan: 1.5, cuerda: 5 },
      { faltan: 1.6, cuerda: 6 },
    );
    expect(cuerdasEnUso(notas)).toEqual(new Set([1, 2, 5]));
    expect(cuerdasEnUso([])).toEqual(new Set());
  });

  it.each([
    { caso: 'una nota suelta abre cuatro trastes', notas: visibles({ faltan: 1, traste: 5 }), zona: [5, 8] },
    {
      caso: 'reúne las notas seguidas que caben en cuatro trastes',
      notas: visibles({ faltan: 0, traste: 7 }, { faltan: 1, traste: 5 }, { faltan: 2, traste: 8 }),
      zona: [5, 8],
    },
    {
      caso: 'no cuenta con las que aún obligan a mover la mano',
      notas: visibles({ faltan: 0, traste: 3 }, { faltan: 1, traste: 12 }, { faltan: 2, traste: 1 }),
      zona: [3, 6],
    },
    {
      caso: 'un acorde más ancho cabe entero',
      notas: visibles({ faltan: 0, traste: 2, grupo: 0 }, { faltan: 0, traste: 7, grupo: 0 }),
      zona: [2, 7],
    },
    { caso: 'las cuerdas al aire no cuentan', notas: visibles({ faltan: 0, traste: 0 }, { faltan: 1, traste: 9 }), zona: [9, 12] },
    {
      caso: 'una nota que se mantiene no retiene la mano si ya se ha tocado otra',
      notas: visibles({ faltan: -2, traste: 3 }, { faltan: -0.5, traste: 12 }, { faltan: 1, traste: 14 }),
      zona: [12, 15],
    },
    {
      caso: 'mientras se mantiene la última nota tocada, la mano sigue ahí',
      notas: visibles({ faltan: -1, traste: 3 }, { faltan: 2, traste: 12 }),
      zona: [3, 6],
    },
    { caso: 'no se sale del mástil', notas: visibles({ faltan: 0, traste: 24 }), zona: [21, 24] },
  ])('zona de la mano: $caso', ({ notas, zona }) => {
    expect(zonaDeLaMano(notas)).toEqual({ desde: zona[0], hasta: zona[1] });
  });

  it('sin notas pisadas no hay zona de la mano', () => {
    expect(zonaDeLaMano(visibles({ faltan: 0, traste: 0 }))).toBeNull();
  });

  it('la mano sigue a una melodía de notas cortas aunque se mantenga un bajo', () => {
    const evento = (inicio: number, duracion: number, cuerda: number, traste: number) => ({
      inicio,
      duracion,
      cuerda,
      traste,
      muerta: false,
    });
    const escena = crearEscena([evento(0, 4, 1, 3), evento(1, 0.2, 6, 12), evento(1.5, 0.2, 6, 12), evento(2, 0.2, 6, 13)], 6);

    for (const segundo of [0.9, 1, 1.02, 1.4, 1.5]) {
      expect(zonaDeLaMano(escena.en(segundo, false)), `segundo ${segundo}`).toMatchObject({ desde: 12 });
    }
    // Pasada la última nota del 12, lo próximo es el 13.
    expect(zonaDeLaMano(escena.en(1.52, false))).toMatchObject({ desde: 13 });
    expect(zonaDeLaMano(escena.en(3, false))).toMatchObject({ desde: 3 });
  });
});
