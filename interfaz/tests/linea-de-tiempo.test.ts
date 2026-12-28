import { describe, expect, it } from 'vitest';
import { leerPartitura, type Metrica, type Nota, type Partitura, type Tempo } from '../src/lector';
import { crearLineaDeTiempo } from '../src/linea-de-tiempo';
import { leerPartituraDePrueba } from './ayudas';

// Con 4 decimales el error admitido es de 0,05 ms; la spec permite 1 ms.
const DECIMALES = 4;

const nota = (compas: number, posicion: number, duracion = 1): Nota => ({
  compas,
  posicion,
  duracion,
  cuerda: 1,
  traste: compas,
  muerta: false,
});

const tempo = (compas: number, posicion: number, pulsosPorMinuto: number): Tempo => ({
  compas,
  posicion,
  pulsosPorMinuto,
});

/** Una nota en cada negra de cada compás en 4/4. El traste es el número de compás. */
const negrasEn = (compases: number): Nota[] =>
  Array.from({ length: compases * 4 }, (_, i) => nota(Math.floor(i / 4) + 1, i % 4));

const pista = (notas: Nota[]) => ({
  nombre: 'Guitarra',
  instrumento: 'Guitarra',
  tipo: 'guitarra' as const,
  cuerdas: [40, 45, 50, 55, 59, 64],
  notas,
});

/** Partitura con una pista y compases de cuatro negras. Si no se dice otra cosa, es de 4/4, va a 120 y se toca seguida. */
function partitura(
  compases: number,
  opciones: { notas?: Nota[]; tempos?: Tempo[]; recorrido?: number[]; metricas?: Metrica[] } = {},
): Partitura {
  return {
    titulo: '',
    artista: '',
    compases,
    pistas: [pista(opciones.notas ?? negrasEn(compases))],
    tempos: opciones.tempos ?? [tempo(1, 0, 120)],
    recorrido: opciones.recorrido ?? Array.from({ length: compases }, (_, i) => i + 1),
    duraciones: Array.from({ length: compases }, () => 4),
    metricas: opciones.metricas ?? Array.from({ length: compases }, () => ({ numerador: 4, denominador: 4 })),
  };
}

const REPETIDOS_LOS_4_PRIMEROS = [1, 2, 3, 4, 1, 2, 3, 4, 5, 6, 7, 8];

describe('Cada nota llega en su momento', () => {
  it('Canción con tres tempos: 120, 90 desde el compás 3 y 140 desde la mitad del 5', () => {
    const linea = crearLineaDeTiempo(
      partitura(5, { tempos: [tempo(1, 0, 120), tempo(3, 0, 90), tempo(5, 0.5, 140)] }),
    );
    const eventos = linea.eventos(0);

    expect(eventos).toHaveLength(20);
    expect(eventos[8]!.inicio).toBeCloseTo(4, DECIMALES);
    expect(eventos[9]!.inicio).toBeCloseTo(4 + 60 / 90, DECIMALES); // 4,667
    expect(eventos[18]!.inicio).toBeCloseTo(4 + 10 * (60 / 90), DECIMALES); // 10,667
    expect(eventos[19]!.inicio).toBeCloseTo(4 + 10 * (60 / 90) + 60 / 140, DECIMALES); // 11,095
    expect(linea.duracion).toBeCloseTo(4 + 10 * (60 / 90) + 2 * (60 / 140), DECIMALES);
  });

  it('cada evento lleva la cuerda, el traste y si es muerta, y es de la pista pedida', () => {
    const dosPistas = partitura(1, { notas: [nota(1, 0)] });
    dosPistas.pistas.push(pista([{ compas: 1, posicion: 2, duracion: 1, cuerda: 4, traste: 12, muerta: true }]));

    const eventos = crearLineaDeTiempo(dosPistas).eventos(1);

    expect(eventos).toEqual([
      { inicio: expect.closeTo(1, DECIMALES), duracion: expect.closeTo(0.5, DECIMALES), cuerda: 4, traste: 12, muerta: true },
    ]);
  });
});

describe('Las repeticiones se tocan', () => {
  it('Trozo repetido: el compás 1 suena en 0 y en 8, y el 5 en 16', () => {
    const linea = crearLineaDeTiempo(
      partitura(8, { recorrido: REPETIDOS_LOS_4_PRIMEROS, notas: [nota(1, 0), nota(5, 0)] }),
    );
    const eventos = linea.eventos(0);

    expect(eventos.map((evento) => evento.traste)).toEqual([1, 1, 5]);
    expect(eventos[0]!.inicio).toBeCloseTo(0, DECIMALES);
    expect(eventos[1]!.inicio).toBeCloseTo(8, DECIMALES);
    expect(eventos[2]!.inicio).toBeCloseTo(16, DECIMALES);
    expect(linea.duracion).toBeCloseTo(24, DECIMALES);
  });

  it.each([
    { escenario: 'Primera y segunda casilla', compases: 4, recorrido: [1, 2, 1, 3, 4] },
    { escenario: 'Salto al principio (Da Capo al Fine)', compases: 3, recorrido: [1, 2, 3, 1, 2] },
  ])('$escenario: las notas pasan en el orden en que se toca', ({ compases, recorrido }) => {
    const notas = Array.from({ length: compases }, (_, i) => nota(i + 1, 0));
    const linea = crearLineaDeTiempo(partitura(compases, { recorrido, notas }));
    const eventos = linea.eventos(0);

    expect(eventos.map((evento) => evento.traste)).toEqual(recorrido);
    eventos.forEach((evento, i) => expect(evento.inicio).toBeCloseTo(i * 2, DECIMALES));
    expect(linea.duracion).toBeCloseTo(10, DECIMALES);
  });

  it('Cambio de tempo dentro de una repetición: la segunda vuelta empieza en 9,333 y su compás 2, en 11,333', () => {
    const linea = crearLineaDeTiempo(
      partitura(4, {
        recorrido: [1, 2, 3, 4, 1, 2, 3, 4],
        tempos: [tempo(1, 0, 120), tempo(3, 0, 90)],
        notas: [nota(1, 0), nota(2, 0), nota(3, 0), nota(4, 0)],
      }),
    );
    const eventos = linea.eventos(0);

    expect(eventos.map((evento) => evento.traste)).toEqual([1, 2, 3, 4, 1, 2, 3, 4]);
    expect(eventos[4]!.inicio).toBeCloseTo(4 + 8 * (60 / 90), DECIMALES); // 9,333
    expect(eventos[5]!.inicio).toBeCloseTo(6 + 8 * (60 / 90), DECIMALES); // 11,333
    expect(linea.duracion).toBeCloseTo(8 + 16 * (60 / 90), DECIMALES);
  });
});

describe('Estela de las notas largas', () => {
  const unicoEvento = (compases: number, notas: Nota[], tempos?: Tempo[]) => {
    const eventos = crearLineaDeTiempo(partitura(compases, { notas, tempos })).eventos(0);
    expect(eventos).toHaveLength(1);
    return eventos[0]!;
  };

  it('Nota larga: dos negras desde el segundo 2 terminan en el 3', () => {
    const evento = unicoEvento(2, [nota(2, 0, 2)]);

    expect(evento.inicio).toBeCloseTo(2, DECIMALES);
    expect(evento.inicio + evento.duracion).toBeCloseTo(3, DECIMALES);
  });

  it('Nota larga que cruza un cambio de tempo: cada parte dura según su tempo', () => {
    // Redonda: dos negras a 120 (1 s) y dos a 90 (1,333 s).
    const evento = unicoEvento(1, [nota(1, 0, 4)], [tempo(1, 0, 120), tempo(1, 0.5, 90)]);

    expect(evento.inicio).toBeCloseTo(0, DECIMALES);
    expect(evento.duracion).toBeCloseTo(1 + 2 * (60 / 90), DECIMALES);
  });

  it('Nota ligada al compás siguiente, que va a otro tempo', () => {
    // Una negra a 120 al final del compás 2, ligada a otra a 90 al principio del 3.
    const evento = unicoEvento(3, [nota(2, 3, 2)], [tempo(1, 0, 120), tempo(3, 0, 90)]);

    expect(evento.inicio).toBeCloseTo(3.5, DECIMALES);
    expect(evento.duracion).toBeCloseTo(0.5 + 60 / 90, DECIMALES);
  });
});

describe('Ver el compás actual', () => {
  const linea = () => crearLineaDeTiempo(partitura(8, { recorrido: REPETIDOS_LOS_4_PRIMEROS }));

  it.each([
    { segundo: 7, compas: 4 },
    { segundo: 9, compas: 1 },
    { segundo: 17, compas: 5 },
  ])('Compás en una repetición: en el segundo $segundo, el $compas', ({ segundo, compas }) => {
    expect(linea().compasEn(segundo)).toBe(compas);
  });

  it.each([
    { segundo: 0, compas: 1 },
    { segundo: 2, compas: 2 },
    { segundo: 8, compas: 1 },
    { segundo: 16, compas: 5 },
  ])('en el límite exacto, segundo $segundo, da el compás que empieza: $compas', ({ segundo, compas }) => {
    expect(linea().compasEn(segundo)).toBe(compas);
  });

  it('al final de la canción da el último compás', () => {
    expect(linea().compasEn(24)).toBe(8);
  });
});

describe('Con una partitura leída de un archivo', () => {
  it('Trozo repetido y compás en una repetición: repeticiones.gp', () => {
    const linea = crearLineaDeTiempo(leerPartitura(leerPartituraDePrueba('repeticiones.gp')));
    const inicios = linea.eventos(0).map((evento) => evento.inicio);

    expect(linea.duracion).toBeCloseTo(24, DECIMALES);
    for (const segundo of [0, 8, 16]) expect(inicios).toContainEqual(expect.closeTo(segundo, DECIMALES));
    expect([7, 9, 17].map((segundo) => linea.compasEn(segundo))).toEqual([4, 1, 5]);
  });
});

describe('Compases que no duran cuatro negras', () => {
  it('cada compás empieza donde acaba el anterior, dure lo que dure', () => {
    const cancion = partitura(3, { notas: [nota(1, 0), nota(2, 0), nota(3, 0)] });
    const linea = crearLineaDeTiempo({ ...cancion, duraciones: [1, 3, 4] });

    expect(linea.eventos(0).map(({ inicio }) => inicio)).toEqual(
      [0, 0.5, 2].map((segundo) => expect.closeTo(segundo, DECIMALES)),
    );
    expect(linea.duracion).toBeCloseTo(4, DECIMALES);
    expect([0.4, 0.6, 1.9, 2.1].map((segundo) => linea.compasEn(segundo))).toEqual([1, 2, 2, 3]);
  });
});

describe('Swing leído de un archivo', () => {
  it('las corcheas a 120 llegan a los 0, 0,333 y 0,5 segundos', () => {
    const cancion = leerPartitura(leerPartituraDePrueba('swing.gp'));
    const corcheas = cancion.pistas.findIndex(({ nombre }) => nombre === 'Corcheas');
    const inicios = crearLineaDeTiempo(cancion)
      .eventos(corcheas)
      .slice(0, 3)
      .map(({ inicio }) => inicio);

    expect(inicios).toEqual([0, 1 / 3, 0.5].map((segundo) => expect.closeTo(segundo, 3)));
  });
});

describe('Notas de adorno al principio de un compás', () => {
  it('la canción empieza con el adorno, y todas las pistas se retrasan lo mismo', () => {
    const cancion = partitura(1, { notas: [nota(1, -0.125, 0.125), nota(1, 0)] });
    cancion.pistas.push(pista([nota(1, 0)]));
    const linea = crearLineaDeTiempo(cancion);

    expect(linea.eventos(0).map(({ inicio }) => inicio)).toEqual([0, 0.0625].map((s) => expect.closeTo(s, DECIMALES)));
    expect(linea.eventos(1)[0]!.inicio).toBeCloseTo(0.0625, DECIMALES);
    expect(linea.duracion).toBeCloseTo(2.0625, DECIMALES);
    expect(linea.compasEn(0)).toBe(1);
  });

  it('tras un salto, va al tempo del compás que acaba de sonar', () => {
    const linea = crearLineaDeTiempo(
      partitura(3, {
        recorrido: [1, 2, 3, 2],
        tempos: [tempo(1, 0, 120), tempo(3, 0, 60)],
        notas: [nota(2, -0.125, 0.125)],
      }),
    );
    const eventos = linea.eventos(0);

    // El compás 2 empieza en 2 a 120 y, en la segunda vuelta, en 8 a 60.
    expect(eventos.map(({ inicio }) => inicio)).toEqual([1.9375, 7.875].map((s) => expect.closeTo(s, DECIMALES)));
    expect(eventos.map(({ duracion }) => duracion)).toEqual([0.0625, 0.125].map((s) => expect.closeTo(s, DECIMALES)));
  });
});

it('los eventos van en orden aunque un compás tenga más notas de las que caben', () => {
  const notas = [...Array.from({ length: 8 }, (_, i) => nota(1, i)), nota(2, 0), nota(2, 1)];
  const inicios = crearLineaDeTiempo(partitura(2, { notas }))
    .eventos(0)
    .map(({ inicio }) => inicio);

  expect(inicios).toEqual([...inicios].sort((a, b) => a - b));
});

describe('Límites de los compases', () => {
  it('da el inicio de cada compás en el orden en que se toca y el final del último', () => {
    const linea = crearLineaDeTiempo(
      partitura(3, { recorrido: [1, 2, 1, 3], tempos: [tempo(1, 0, 120), tempo(3, 0, 60)] }),
    );

    expect(linea.limitesDeCompas).toEqual([0, 2, 4, 6, 10].map((segundo) => expect.closeTo(segundo, DECIMALES)));
  });
});

describe('Compás de la cuenta atrás', () => {
  const cuenta = (pulsos: number, segundosPorPulso: number) => ({
    pulsos,
    segundosPorPulso: expect.closeTo(segundosPorPulso, DECIMALES),
  });

  it('Empezar un 4/4: a 120, 4 pulsos de medio segundo', () => {
    expect(crearLineaDeTiempo(partitura(2)).cuentaEn(0)).toEqual(cuenta(4, 0.5));
  });

  it('Compás de 6/8: a 120 negras por minuto, 6 pulsos de 0,25 segundos', () => {
    const metricas = [
      { numerador: 4, denominador: 4 },
      { numerador: 6, denominador: 8 },
    ];
    const linea = crearLineaDeTiempo({ ...partitura(2, { metricas }), duraciones: [4, 3] });

    expect(linea.cuentaEn(2)).toEqual(cuenta(6, 0.25));
  });

  it('Anacrusa: aunque dure una negra, se cuenta el 4/4 completo', () => {
    const linea = crearLineaDeTiempo({ ...partitura(2, { notas: [] }), duraciones: [1, 4] });

    expect(linea.cuentaEn(0)).toEqual(cuenta(4, 0.5));
  });

  // De 120 a 90 en el compás 3, que empieza en el segundo 4.
  it.each([
    { caso: 'justo donde cambia, al nuevo', segundo: 4, pulsosPorMinuto: 90 },
    { caso: 'donde cambia, con un error de redondeo, también al nuevo', segundo: 4 - 1e-9, pulsosPorMinuto: 90 },
    { caso: 'un poco antes, al anterior', segundo: 3.9, pulsosPorMinuto: 120 },
  ])('Tempo y velocidad: $caso', ({ segundo, pulsosPorMinuto }) => {
    const linea = crearLineaDeTiempo(partitura(4, { tempos: [tempo(1, 0, 120), tempo(3, 0, 90)] }));

    expect(linea.cuentaEn(segundo)).toEqual(cuenta(4, 60 / pulsosPorMinuto));
  });

  it('Tempo y velocidad: el tempo que cambia a mitad de un compás vale desde ese punto', () => {
    const linea = crearLineaDeTiempo(partitura(2, { tempos: [tempo(1, 0, 120), tempo(2, 0.5, 90)] }));

    expect([2, 3].map((segundo) => linea.cuentaEn(segundo))).toEqual([cuenta(4, 0.5), cuenta(4, 60 / 90)]);
  });

  it('Tempo y velocidad: en la segunda vuelta de una repetición, al tempo del compás que toca', () => {
    const linea = crearLineaDeTiempo(
      partitura(4, { recorrido: [1, 2, 3, 4, 1, 2, 3, 4], tempos: [tempo(1, 0, 120), tempo(3, 0, 90)] }),
    );
    const segundaVuelta = 4 + 8 * (60 / 90); // 9,333

    expect(linea.cuentaEn(segundaVuelta)).toEqual(cuenta(4, 0.5));
    expect(linea.cuentaEn(segundaVuelta + 4)).toEqual(cuenta(4, 60 / 90));
  });
});
