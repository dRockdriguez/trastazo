// Genera las partituras de prueba .gp. Son ejercicios inventados: no contienen canciones.
import { writeFileSync } from 'node:fs';
import * as alphaTab from '@coderline/alphatab';

const COMPASES = 8;
const compas = (nota) => `:4 ${`${nota} `.repeat(4)}`;
const compases = (nota) => Array(COMPASES).fill(compas(nota)).join('| ');

const guitarraConTempos = [
  compas('0.1'),
  compas('0.1'),
  `\\tempo 90 ${compas('0.1')}`,
  compas('0.1'),
  ':4 0.1 0.1 0.1{tempo 140} 0.1 ',
  compas('0.1'),
  compas('0.1'),
  compas('0.1'),
].join('| ');

const GUITARRA = `\\track "Guitarra solista" "Gtr" \\staff{tabs} \\tuning (E4 B3 G3 D3 A2 E2) \\instrument 29 ${guitarraConTempos}`;
const BAJO = `\\track "Bajo" "Bj" \\staff{tabs} \\tuning (G2 D2 A1 E1) \\instrument 33 ${compases('0.1')}`;
const BATERIA = `\\track "Batería" "Bat" \\instrument percussion \\articulation defaults ${compases('"Kick (hit)"')}`;
const VOZ = `\\track "Voz" "Voz" \\staff{score} \\instrument 52 ${compases('C4')}`;
const TECLADO = `\\track "Teclado" "Tec" \\staff{score} \\instrument 4 ${compases('C4')}`;
// Los números de instrumento van desde 0: 105 es el banjo y 32 el contrabajo.
const CONGAS = `\\track "Congas" "Con" \\instrument percussion \\articulation defaults ${compases('"Conga low (hit)"')}`;
const BANJO = `\\track "Banjo" "Ban" \\staff{tabs} \\tuning (D4 B3 G3 D3 G4) \\instrument 105 ${compases('0.1')}`;
const CONTRABAJO = `\\track "Contrabajo" "Cb" \\staff{tabs} \\tuning (G2 D2 A1 E1) \\instrument 32 ${compases('0.1')}`;

const conRepeticion = Array.from({ length: COMPASES }, (_, i) => {
  const marca = i === 0 ? '\\ro ' : i === 3 ? '\\rc 2 ' : '';
  return `${marca}${compas('0.1')}`;
}).join('| ');
const GUITARRA_CON_REPETICION = `\\track "Guitarra" "Gtr" \\staff{tabs} \\tuning (E4 B3 G3 D3 A2 E2) \\instrument 29 ${conRepeticion}`;

const GUITARRA_DE_UN_COMPAS = `\\track "Guitarra" "Gtr" \\staff{tabs} \\tuning (E4 B3 G3 D3 A2 E2) \\instrument 29 ${compas('0.1')}`;

// En alphaTex, "traste.cuerda" con la cuerda 1 la más aguda, y "x" en lugar del traste es una nota muerta.
const BAJO_DE_4 = `\\track "Bajo de 4" "B4" \\staff{tabs} \\tuning (G2 D2 A1 E1) \\instrument 33 :4 3.4 5.3 7.2 12.1 | :2 1.4 :4 r 9.1`;
const BAJO_DE_5 = `\\track "Bajo de 5" "B5" \\staff{tabs} \\tuning (G2 D2 A1 E1 B0) \\instrument 33 :4 2.5 4.4 6.3 11.1 | :2 5.5 10.1`;
const GUITARRA_DE_6 = `\\track "Guitarra de 6" "G6" \\staff{tabs} \\tuning (E4 B3 G3 D3 A2 E2) \\instrument 29 :4 3.6 12.1 (4.3 5.4 7.5) x.4 | :4 5.4 7.3{gr} 9.3 :2 0.6`;
const GUITARRA_DE_7 = `\\track "Guitarra de 7" "G7" \\staff{tabs} \\tuning (E4 B3 G3 D3 A2 E2 B1) \\instrument 29 :4 1.7 3.6 8.2 15.1 | :2 6.7 14.1`;

const guitarra = (nombre, contenido) =>
  `\\track "${nombre}" "Gtr" \\staff{tabs} \\tuning (E4 B3 G3 D3 A2 E2) \\instrument 29 ${contenido}`;

// El compás 2 es la primera casilla y el 3, la segunda.
const CON_CASILLAS = guitarra(
  'Guitarra',
  `\\ro ${compas('1.1')}| \\ae 1 \\rc 2 ${compas('2.1')}| \\ae 2 ${compas('3.1')}| ${compas('4.1')}`,
);
const CON_DA_CAPO = guitarra(
  'Guitarra',
  `${compas('1.1')}| \\jump fine ${compas('2.1')}| \\jump dacapoalfine ${compas('3.1')}`,
);
// Anacrusa de una negra, un compás de 4/4, uno de 3/4 y uno de 6/8.
const CON_ANACRUSA = guitarra(
  'Guitarra',
  `\\ts 4 4 \\ac :4 1.1 | ${compas('2.1')}| \\ts 3 4 :4 3.1 3.1 3.1 | \\ts 6 8 :8 4.1 4.1 4.1 4.1 4.1 4.1`,
);

// En alphaTex, "-" en lugar del traste es una nota ligada a la anterior de esa cuerda.
const LIGADAS = [
  guitarra('Mismo compás', ':4 5.4 -.4 5.4 7.4 | :1 r'),
  guitarra('Compás siguiente', ':2 3.6 5.5 | :4 -.5 7.5 :2 r'),
  guitarra('Tres seguidas', ':4 r 3.6 5.5 7.4 | :4 -.4 -.4 9.4 r'),
  guitarra('Acorde', ':2 (4.3 5.4 7.5) (6.3 -.4 9.5) | :1 r'),
];

// Swing de corcheas en el compás 1 y ninguno en el 2. "\tf" sigue en vigor hasta que se cambia.
const CON_SWING = [
  guitarra('Corcheas', `\\tf triplet8th :8 ${'5.4 '.repeat(8)}| \\tf none :8 ${'7.4 '.repeat(8)}`),
  guitarra('Ligada', ':8 5.4 7.4 -.4 9.4 :2 r | :1 r'),
];

function exportar(archivo, titulo, artista, pistas) {
  const ajustes = new alphaTab.Settings();
  const lector = new alphaTab.importer.AlphaTexImporter();
  const datos = `\\title "${titulo}" \\artist "${artista}" \\tempo 120 .\n${pistas.join('\n')}`;
  lector.initFromString(datos, ajustes);
  const bytes = new alphaTab.exporter.Gp7Exporter().export(lector.readScore(), ajustes);
  writeFileSync(new URL(archivo, import.meta.url), bytes);
}

exportar('quinteto.gp', 'Ejercicio de prueba', 'Trastazo', [GUITARRA, BAJO, BATERIA, VOZ, TECLADO]);
exportar('sin-titulo.gp', '', '', [GUITARRA]);
exportar('parecidos.gp', 'Instrumentos parecidos', 'Trastazo', [CONGAS, BANJO, CONTRABAJO]);
exportar('repeticiones.gp', 'Con repeticiones', 'Trastazo', [GUITARRA_CON_REPETICION]);
exportar('sin-pistas-tocables.gp', 'Solo voz y teclado', 'Trastazo', [VOZ, TECLADO]);
exportar('un-compas.gp', 'Un solo compás', 'Trastazo', [GUITARRA_DE_UN_COMPAS]);
exportar('cuerdas.gp', 'Todas las cuerdas', 'Trastazo', [BAJO_DE_4, BAJO_DE_5, GUITARRA_DE_6, GUITARRA_DE_7]);
exportar('casillas.gp', 'Con dos casillas', 'Trastazo', [CON_CASILLAS]);
exportar('da-capo.gp', 'Da Capo al Fine', 'Trastazo', [CON_DA_CAPO]);
exportar('anacrusa.gp', 'Con anacrusa', 'Trastazo', [CON_ANACRUSA]);
exportar('ligadas.gp', 'Notas ligadas', 'Trastazo', LIGADAS);
exportar('swing.gp', 'Con swing', 'Trastazo', CON_SWING);

// Signos de repetir el compás anterior (%) y los dos anteriores. Esos compases no traen notas en el archivo.
exportar('compases-repetidos.gp', 'Compases repetidos', 'Trastazo', [
  guitarra(
    'Uno',
    ':4 1.1 2.1 3.1 4.1 | \\simile simple r | \\simile simple r | \\simile none :1 5.1 | :1 6.1 | :1 7.1',
  ),
  guitarra('Dos', ':1 1.1 | :1 2.1 | \\simile firstofdouble r | \\simile secondofdouble r | \\simile none :1 5.1 | :1 6.1'),
]);

// Un ejercicio inventado con un poco de todo, para probar la autopista a mano.
const RIFF = [
  ':8 0.6 3.6 5.6 0.6 :4 (0.6 2.5 2.4) :8 3.6 5.6',
  ':8 0.6 3.6 5.5 7.5 :2 (5.6 7.5 7.4)',
  '\\ro :4 (3.6 5.5 5.4 4.3) :8 5.2 7.2 8.2 7.2 :4 5.1',
  '\\rc 2 :4 (5.6 7.5 7.4 6.3) :8 x.5 x.4 12.1 10.1 :4 8.1',
  ':1 (0.6 2.5 2.4 1.3 0.2 0.1)',
  '\\tempo 90 :8 12.3 14.3 12.2 15.2 12.1 15.1 14.2 12.2',
  ':2 14.3 :2 -.3',
  ':1 (0.6 2.5 2.4)',
];
const LINEA_DE_BAJO = [
  ':8 0.4 0.4 3.4 5.4 0.4 0.4 3.4 5.4',
  ':8 0.4 0.4 3.4 5.4 :2 5.4',
  '\\ro :8 3.4 3.4 5.3 3.4 3.4 3.4 5.3 2.3',
  '\\rc 2 :8 5.4 5.4 7.3 5.4 5.4 5.4 7.3 4.3',
  ':1 0.4',
  ':4 0.3 2.3 3.3 5.3',
  ':2 5.3 :2 -.3',
  ':1 0.4',
];
exportar('demostracion.gp', 'Ejercicio de demostración', 'Trastazo', [
  `\\track "Guitarra" "Gtr" \\staff{tabs} \\tuning (E4 B3 G3 D3 A2 E2) \\instrument 29 ${RIFF.join(' | ')}`,
  `\\track "Bajo" "Bj" \\staff{tabs} \\tuning (G2 D2 A1 E1) \\instrument 33 ${LINEA_DE_BAJO.join(' | ')}`,
  BATERIA,
]);
