// Genera las partituras de prueba .gp. Son ejercicios inventados: no contienen canciones.
import { writeFileSync } from 'node:fs';
import * as alphaTab from '@coderline/alphatab';

const BARS = 8;
const bar = (note) => `:4 ${`${note} `.repeat(4)}`;
const bars = (note) => Array(BARS).fill(bar(note)).join('| ');

const guitarWithTempos = [
  bar('0.1'),
  bar('0.1'),
  `\\tempo 90 ${bar('0.1')}`,
  bar('0.1'),
  ':4 0.1 0.1 0.1{tempo 140} 0.1 ',
  bar('0.1'),
  bar('0.1'),
  bar('0.1'),
].join('| ');

const GUITAR = `\\track "Guitarra solista" "Gtr" \\staff{tabs} \\tuning (E4 B3 G3 D3 A2 E2) \\instrument 29 ${guitarWithTempos}`;
const BASS = `\\track "Bajo" "Bj" \\staff{tabs} \\tuning (G2 D2 A1 E1) \\instrument 33 ${bars('0.1')}`;
const DRUMS = `\\track "Batería" "Bat" \\instrument percussion \\articulation defaults ${bars('"Kick (hit)"')}`;
const VOICE = `\\track "Voz" "Voz" \\staff{score} \\instrument 52 ${bars('C4')}`;
const KEYBOARD = `\\track "Teclado" "Tec" \\staff{score} \\instrument 4 ${bars('C4')}`;
// Los números de instrumento van desde 0: 105 es el banjo y 32 el contrabajo.
const CONGAS = `\\track "Congas" "Con" \\instrument percussion \\articulation defaults ${bars('"Conga low (hit)"')}`;
const BANJO = `\\track "Banjo" "Ban" \\staff{tabs} \\tuning (D4 B3 G3 D3 G4) \\instrument 105 ${bars('0.1')}`;
const DOUBLE_BASS = `\\track "Contrabajo" "Cb" \\staff{tabs} \\tuning (G2 D2 A1 E1) \\instrument 32 ${bars('0.1')}`;

const withRepeat = Array.from({ length: BARS }, (_, i) => {
  const marker = i === 0 ? '\\ro ' : i === 3 ? '\\rc 2 ' : '';
  return `${marker}${bar('0.1')}`;
}).join('| ');
const GUITAR_WITH_REPEAT = `\\track "Guitarra" "Gtr" \\staff{tabs} \\tuning (E4 B3 G3 D3 A2 E2) \\instrument 29 ${withRepeat}`;

const ONE_BAR_GUITAR = `\\track "Guitarra" "Gtr" \\staff{tabs} \\tuning (E4 B3 G3 D3 A2 E2) \\instrument 29 ${bar('0.1')}`;

// En alphaTex, "traste.cuerda" con la cuerda 1 la más aguda, y "x" en lugar del traste es una nota muerta.
const BASS_4 = `\\track "Bajo de 4" "B4" \\staff{tabs} \\tuning (G2 D2 A1 E1) \\instrument 33 :4 3.4 5.3 7.2 12.1 | :2 1.4 :4 r 9.1`;
const BASS_5 = `\\track "Bajo de 5" "B5" \\staff{tabs} \\tuning (G2 D2 A1 E1 B0) \\instrument 33 :4 2.5 4.4 6.3 11.1 | :2 5.5 10.1`;
const GUITAR_6 = `\\track "Guitarra de 6" "G6" \\staff{tabs} \\tuning (E4 B3 G3 D3 A2 E2) \\instrument 29 :4 3.6 12.1 (4.3 5.4 7.5) x.4 | :4 5.4 7.3{gr} 9.3 :2 0.6`;
const GUITAR_7 = `\\track "Guitarra de 7" "G7" \\staff{tabs} \\tuning (E4 B3 G3 D3 A2 E2 B1) \\instrument 29 :4 1.7 3.6 8.2 15.1 | :2 6.7 14.1`;

const guitar = (name, content) =>
  `\\track "${name}" "Gtr" \\staff{tabs} \\tuning (E4 B3 G3 D3 A2 E2) \\instrument 29 ${content}`;

// El compás 2 es la primera casilla y el 3, la segunda.
const WITH_ENDINGS = guitar(
  'Guitarra',
  `\\ro ${bar('1.1')}| \\ae 1 \\rc 2 ${bar('2.1')}| \\ae 2 ${bar('3.1')}| ${bar('4.1')}`,
);
const WITH_DA_CAPO = guitar(
  'Guitarra',
  `${bar('1.1')}| \\jump fine ${bar('2.1')}| \\jump dacapoalfine ${bar('3.1')}`,
);
// Anacrusa de una negra, un compás de 4/4, uno de 3/4 y uno de 6/8.
const WITH_PICKUP = guitar(
  'Guitarra',
  `\\ts 4 4 \\ac :4 1.1 | ${bar('2.1')}| \\ts 3 4 :4 3.1 3.1 3.1 | \\ts 6 8 :8 4.1 4.1 4.1 4.1 4.1 4.1`,
);

// En alphaTex, "-" en lugar del traste es una nota ligada a la anterior de esa cuerda.
const TIED = [
  guitar('Mismo compás', ':4 5.4 -.4 5.4 7.4 | :1 r'),
  guitar('Compás siguiente', ':2 3.6 5.5 | :4 -.5 7.5 :2 r'),
  guitar('Tres seguidas', ':4 r 3.6 5.5 7.4 | :4 -.4 -.4 9.4 r'),
  guitar('Acorde', ':2 (4.3 5.4 7.5) (6.3 -.4 9.5) | :1 r'),
];

// Swing de corcheas en el compás 1 y ninguno en el 2. "\tf" sigue en vigor hasta que se cambia.
const WITH_SWING = [
  guitar('Corcheas', `\\tf triplet8th :8 ${'5.4 '.repeat(8)}| \\tf none :8 ${'7.4 '.repeat(8)}`),
  guitar('Ligada', ':8 5.4 7.4 -.4 9.4 :2 r | :1 r'),
];

// Una pista por cada cosa que cambia cómo suena una nota. El tempo es de todas las pistas: baja a 60 en el compás 3.
const keys = (name, content, properties = '') =>
  `\\track "${name}" "Tec" ${properties} \\staff{score} \\instrument 0 ${content}`;
const SOUNDS = [
  `\\track "Cejilla" "Gtr" \\staff{tabs} \\tuning (D4 A3 F3 C3 G2 C2) \\capo 2 \\instrument 25 :4 0.1 3.6 r r | :1 r | \\tempo 60 :1 r`,
  guitar('Armónicos', ':4 12.1{nh} 5.6{ah 12} r r'),
  guitar(
    'Intensidad',
    ':8 0.1{dy ppp} 0.1{dy pp} 0.1{dy p} 0.1{dy mp} 0.1{dy mf} 0.1{dy f} 0.1{dy ff} 0.1{dy fff} | :4 0.1{dy mf ac} 0.1{dy mf g} 0.1{dy mf} 0.1{dy fff ac}',
  ),
  // Negra muerta y negra normal a 120, semifusa muerta a 120 y negra muerta a 60.
  guitar('Muertas', ':4 x.4 r 5.4 r | :64 x.4 r :32 r :16 r :8 r :4 r :2 r | :4 x.4 r r r'),
  keys('Sin intensidad', ':4 C4 D4{playbackvelocity 0} E4 r'),
  keys('Dos voces', '\\voice :1 C4 | :2 C4{dy p} r \\voice :4 r C4 r r | :4 C4{dy ff} r r r'),
  keys('Dos pentagramas', ':1 C4 \\staff{score} :1 E3'),
  keys('Volumen 0', ':1 C4', '{volume 0}'),
  keys('Volumen 8', ':1 C4', '{volume 8}'),
  keys('Volumen 16', ':1 C4', '{volume 16}'),
];

const drums = (name, ...content) =>
  `\\track "${name}" "Bat" \\instrument percussion \\articulation defaults ${content.join(' | ')}`;

// Charles en las ocho corcheas, bombo en las negras 1 y 3, y caja en la 2 y la 4.
const DRUM_RHYTHM = `:8 ${'("Hi-Hat (closed)" "Kick (hit)") "Hi-Hat (closed)" ("Hi-Hat (closed)" "Snare (hit)") "Hi-Hat (closed)" '.repeat(2)}`;

// Los mismos sonidos, y en el mismo orden, que PIECES de generate_legacy.py.
const DRUM_KIT = drums(
  'Batería',
  DRUM_RHYTHM,
  ':8 "Kick (hit)" "Kick (hit) 2" "Snare (side stick)" "Snare (hit)" "Electric Snare (hit)" "Hi-Hat (closed)" "Pedal Hi-Hat (hit)" "Hi-Hat (open)"',
  ':8 "High Floor Tom (hit)" "High Tom (hit)" "Mid Tom (hit)" "Low Tom (hit)" "Very Low Tom (hit)" "Low Floor Tom (hit)" "Crash high (hit)" "Crash medium (hit)"',
  ':8 "China (hit)" "Splash (hit)" "Ride (middle)" "Ride (bell)" "Ride (edge) 2" r r r',
);

const REST = ':1 r';
// El swing es de todas las pistas a la vez: solo está en el compás 7, que las demás no usan.
const DRUM_TRACKS = [
  drums('Ritmo', DRUM_RHYTHM),
  drums(
    'Piezas',
    ':4 "Kick (hit)" "Kick (hit) 2" r r',
    ':8 "Snare (hit)" "Snare (side stick)" "Snare (rim shot)" "Electric Snare (hit)" "Snare (side stick) 2" r r r',
    ':8 "High Floor Tom (hit)" "High Tom (hit)" "Mid Tom (hit)" "Low Tom (hit)" "Very Low Tom (hit)" "Low Floor Tom (hit)" r r',
    ':8 "Crash high (hit)" "Crash medium (hit)" "Splash (hit)" "China (hit)" "Crash high (choke)" "Reverse Cymbal (hit)" r r',
    ':8 "Ride (middle)" "Ride (edge)" "Ride (bell)" "Ride (edge) 2" r r r r',
    ':4 "Hi-Hat (open)" "Hi-Hat (half)" "Hi-Hat (closed)" "Pedal Hi-Hat (hit)"',
  ),
  drums('A la vez', ':4 ("Hi-Hat (closed)" "Snare (hit)") ("Snare (hit)" "Kick (hit)") r r'),
  drums(
    'Charles a la vez',
    ':4 ("Hi-Hat (closed)" "Pedal Hi-Hat (hit)") ("Pedal Hi-Hat (hit)" "Hi-Hat (closed)") ("Hi-Hat (closed)" "Hi-Hat (open)") ("Hi-Hat (open)" "Hi-Hat (closed)")',
  ),
  drums('Repetidos', ':4 ("Kick (hit)" "Kick (hit) 2") ("Crash high (hit)" "Crash medium (hit)") "Kick (hit)" r'),
  drums(
    'Con %',
    ':4 "Kick (hit)" "Snare (hit)" r r',
    '\\simile simple r',
    '\\simile none :4 "Ride (middle)" r r r',
    ':4 r "Crash high (hit)" r r',
    '\\simile firstofdouble r',
    '\\simile secondofdouble r',
  ),
  drums('Ligadas', ':4 "Snare (hit)" "Snare (hit)"{t} "Snare (hit)" "Crash high (hit)"', ':4 "Crash high (hit)"{t} "Kick (hit)" r r'),
  drums('Cencerro', ':4 "Snare (hit)" "Cowbell medium (hit)" "Cowbell low (hit)" "Conga low (hit)"'),
  drums('Desordenados', ':4 "Conga low (hit)" "Cowbell medium (hit)" "Conga high (hit)" "Conga low (hit)"'),
  drums(
    'De otros instrumentos',
    ':4 "Grancassa (hit)" "Piatti (hit)" "Bell Tree (hit)" "Jingle Bell (hit)"',
    ':4 "Tinkle Bell (hit)" "Metronome (hit)" "Metronome (bell)" r',
  ),
  drums('Golpe y conga', ':4 "Golpe (thumb)" "Conga high (mute)" r r'),
  drums('Sin nombre', ':4 "Hand Clap (hit)" r r r'),
  drums('Swing', REST, REST, REST, REST, REST, REST, `\\tf triplet8th :8 ${'"Snare (hit)" '.repeat(4)}r r r r`),
];

const cleanGuitar = (name, content) =>
  `\\track "${name}" "Gtr" \\staff{tabs} \\tuning (E4 B3 G3 D3 A2 E2) \\instrument 27 ${content}`;

// Cambios de instrumento. alphaTex los escribe en una nota o en un silencio, y valen para toda la pista.
// El swing es de todas las pistas a la vez: solo está en el compás 5, que las demás no usan.
const SOUND_CHANGES = [
  cleanGuitar('Limpia y distorsión', [bar('5.4'), bar('5.4'), ':4 5.4{instrument 30} 5.4 5.4 5.4', bar('5.4')].join('| ')),
  cleanGuitar('Varios seguidos', ':4 5.4 5.4 5.4{instrument 30} 5.4 | :4 5.4{instrument 29} 5.4{instrument 25} 5.4 5.4{instrument 27}'),
  // El cambio cae donde solo hay notas en la segunda voz o en el segundo pentagrama.
  cleanGuitar('Dos voces', '\\voice :2 5.4{d} :4 5.4 \\voice :2 3.6 3.6{instrument 30}'),
  `\\track "Dos pentagramas" "Tec" \\staff{score} \\instrument 0 :2 C4{d} :4 C4 \\staff{score} :2 E3 E3{instrument 48}`,
  cleanGuitar('Ligada', ':2 3.6 5.4 | :4 -.4{instrument 30} 7.4 :2 r'),
  // El compás 2 repite el 1 y cambia en su tercer pulso; el 3 repite el 2.
  cleanGuitar('Con %', `${bar('5.4')}| \\simile simple :4 r r r{instrument 30} r | \\simile simple r`),
  // La segunda corchea está escrita en 0,5 y suena en 0,667. El cambio está escrito en 0,625.
  cleanGuitar(
    'Swing',
    `\\voice ${`${REST} | `.repeat(4)}\\tf triplet8th :8 5.4 5.4 5.4 5.4 :2 r \\voice ${`${REST} | `.repeat(4)}:8 r :32 r r{instrument 30} :16 r :4 r :2 r`,
  ),
  cleanGuitar('Con adorno', `${bar('5.4')}| :4 7.4{gr ob} 5.4{instrument 30} 5.4 :2 r`),
  cleanGuitar('Fuera de MIDI', ':4 5.4 5.4{instrument 30} 5.4{instrument 99} 5.4'),
  `\\track "Bajo" "Bj" \\staff{tabs} \\tuning (G2 D2 A1 E1) \\instrument 33 ${Array(4).fill(bar('0.1')).join('| ')}`,
  drums('Batería', DRUM_RHYTHM),
];

/** alphaTex no admite un programa mayor de 127: se cambia el 99 por el 200. */
function useProgramOutOfRange(score) {
  const track = score.tracks.find(({ name }) => name === 'Fuera de MIDI');
  for (const { automations } of track.staves[0].bars[0].voices[0].beats) {
    for (const change of automations) if (change.value === 99) change.value = 200;
  }
}

/**
 * Lo que se pica y lo que no: {h} hammer-on o pull-off, {lht} ligado con la mano izquierda, {sl} slide ligado
 * y {ss} slide que se vuelve a picar. El último compás es un acorde con una nota muerta.
 */
const TECHNIQUES = `\\track "Técnicas" "Tec" \\staff{tabs} \\tuning (E4 B3 G3 D3 A2 E2) \\instrument 29 :4 x.6 5.5{h} 7.5 7.4{h} | 5.4 3.3{lht} 5.3{sl} 7.3 | 5.2{ss} 7.2 :2 r | :1 (x.6 2.5 2.4 2.3)`;
const DROP_D_WITH_CAPO = `\\track "Drop D con cejilla" "Cej" \\staff{tabs} \\tuning (E4 B3 G3 D3 A2 D2) \\capo 2 \\instrument 29 :1 0.6 | 3.1 | r | r`;

/** alphaTex no admite un número MIDI sin nombre: se cambia el de la única palmada, que es el 39, por el 27. */
function useUnnamedSound(score) {
  const track = score.tracks.find(({ name }) => name === 'Sin nombre');
  for (const articulation of track.percussionArticulations) {
    if (articulation.outputMidiNumber === 39) Object.assign(articulation, { id: 27, outputMidiNumber: 27, elementType: 'Percussion' });
  }
}

// Sin argumentos se generan todas; con nombres de archivo, solo esas.
const ONLY = process.argv.slice(2);

function exportScore(file, title, artist, tracks, change = () => {}) {
  if (ONLY.length > 0 && !ONLY.includes(file)) return;
  const settings = new alphaTab.Settings();
  const reader = new alphaTab.importer.AlphaTexImporter();
  const data = `\\title "${title}" \\artist "${artist}" \\tempo 120 .\n${tracks.join('\n')}`;
  reader.initFromString(data, settings);
  const score = reader.readScore();
  change(score);
  const bytes = new alphaTab.exporter.Gp7Exporter().export(score, settings);
  writeFileSync(new URL(file, import.meta.url), bytes);
}

exportScore('quintet.gp', 'Ejercicio de prueba', 'Trastazo', [GUITAR, BASS, DRUMS, VOICE, KEYBOARD]);
exportScore('untitled.gp', '', '', [GUITAR]);
exportScore('similar-instruments.gp', 'Instrumentos parecidos', 'Trastazo', [CONGAS, BANJO, DOUBLE_BASS]);
exportScore('repeats.gp', 'Con repeticiones', 'Trastazo', [GUITAR_WITH_REPEAT]);
exportScore('no-playable-tracks.gp', 'Solo voz y teclado', 'Trastazo', [VOICE, KEYBOARD]);
exportScore('one-bar.gp', 'Un solo compás', 'Trastazo', [ONE_BAR_GUITAR]);
exportScore('strings.gp', 'Todas las cuerdas', 'Trastazo', [BASS_4, BASS_5, GUITAR_6, GUITAR_7]);
exportScore('endings.gp', 'Con dos casillas', 'Trastazo', [WITH_ENDINGS]);
exportScore('da-capo.gp', 'Da Capo al Fine', 'Trastazo', [WITH_DA_CAPO]);
exportScore('pickup.gp', 'Con anacrusa', 'Trastazo', [WITH_PICKUP]);
exportScore('ties.gp', 'Notas ligadas', 'Trastazo', TIED);
exportScore('techniques.gp', 'Técnicas', 'Trastazo', [TECHNIQUES, DROP_D_WITH_CAPO]);
exportScore('swing.gp', 'Con swing', 'Trastazo', WITH_SWING);
exportScore('sounds.gp', 'Cómo suena cada nota', 'Trastazo', SOUNDS);
exportScore('drums.gp', 'Batería', 'Trastazo', DRUM_TRACKS, useUnnamedSound);
exportScore('drum-kit.gp', 'Batería completa', 'Trastazo', [DRUM_KIT]);
exportScore('sound-changes.gp', 'Cambios de sonido', 'Trastazo', SOUND_CHANGES, useProgramOutOfRange);

// Un flam de caja (adorno y golpe principal) y un cencerro, que no se dibuja.
exportScore('flam.gp', 'Flam y cencerro', 'Trastazo', [
  drums('Flam', ':4 "Snare (hit)"{gr} "Snare (hit)" "Cowbell medium (hit)" r r'),
]);

// Las técnicas que dibuja la autopista, una pista por cosa. Los tests leen cada pista por su nombre.
const ARTICULATIONS = [
  // A 120, el bending empieza en el segundo 2,000: sube un tono en medio pulso y vuelve.
  guitar('Bending', ':1 r | :4 5.3{be (0 0 30 4 60 0)} 7.3 r r'),
  // Previo: se ataca ya estirada y baja.
  guitar('Previo', ':4 5.3{be (0 4 60 0)} r r r'),
  // El bending sigue en una nota ligada: sin puntos propios, se mantiene; con ellos, baja.
  guitar('Bending ligado', ':4 r r r r | :4 5.3{be (0 0 60 4)} -.3 r r | :4 5.3{be (0 0 60 4)} -.3{be (0 4 60 0)} r r'),
  // El bending está solo en la nota ligada.
  guitar('Bending al final', ':4 5.3 -.3{be (0 0 60 4)} r r'),
  // Vibrato normal y amplio, uno solo en la parte ligada y, al final, el de la palanca, que es de todo el beat.
  guitar('Vibrato', ':4 5.3{v} 7.3{vw} r r | :4 5.3 -.3{v} r r | :4 5.3{v} -.3 r r | :4 5.3{vw} -.3{v} r r | :4 5.3{vw} r r r | :4 7.3.4{vw} r r r'),
  // Slide ligado y slide que se vuelve a picar. En el último, el slide está en la nota ligada.
  guitar('Slide', ':4 5.3{sl} 8.3 5.3{ss} 8.3 | :4 5.3 -.3{sl} 9.3 r'),
  // Slides sin destino: dos de entrada y cuatro de salida. Después, uno ligado sin nota a la que ir.
  guitar('Slide suelto', ':4 5.3{sib} 5.3{sia} 5.3{sou} 5.3{sod} | :4 5.3{psu} 5.3{psd} r r | :4 r r r 5.3{sl}'),
  // Hammer-on y pull-off, tapping, ligado con la mano izquierda y destino de un slide ligado.
  guitar('Letras', ':4 5.3{h} 7.3{h} 5.3 r | :4 12.3.4{tt} 7.3{lht} 5.3{sl} 8.3'),
  // Palm mute y armónicos, natural y artificial.
  guitar('Palm mute y armónicos', ':4 5.6{pm} 12.1{nh} 5.6{ah 12} 5.6'),
  // Varias en una nota; un acorde en el que cada nota lleva las suyas, y otro con tapping.
  guitar('Combinadas', ':4 5.3{be (0 0 60 4) v pm} (7.3{be (0 0 60 4)} 7.4{v} 5.5) (12.2 12.3).4{tt} r'),
  // Para los tiempos en segundos: un bending, un vibrato y un slide en la nota ligada.
  guitar('Tiempos', ':1 r | :4 5.3{be (0 0 30 4 60 0)} r r r | :4 5.3 -.3{v} r r | :4 5.3 -.3{sl} 8.3 r'),
  // Para la pantalla: una nota con bending, otra sin nada y un acorde con una de sus tres notas con bending.
  guitar('Comprobación', ':4 5.3{be (0 0 60 4)} 5.4 (3.6{be (0 0 60 4)} 5.5 7.4) r'),
];
exportScore('articulations.gp', 'Articulaciones', 'Trastazo', ARTICULATIONS);

// Saltos de altura entre notas ligadas.
exportScore('articulation-ties.gp', 'Articulaciones ligadas', 'Trastazo', [
  guitar('Saltos', ':2 5.3{be (0 0 20 4)}{d} :4 -.3{be (0 0 60 4)} | :4 5.3 -.3{be (0 4 60 4)} r r'),
]);

// Un bending antes y después de un cambio de tempo, dentro de un compás que se repite.
exportScore('articulation-tempos.gp', 'Articulaciones con tempo', 'Trastazo', [
  guitar('Tempo', '\\ro \\rc 2 :4 5.3{be (0 0 60 4)} -.3{tempo 60} r r'),
]);

// Signos de repetir el compás anterior (%) y los dos anteriores. Esos compases no traen notas en el archivo.
exportScore('simile-bars.gp', 'Compases repetidos', 'Trastazo', [
  guitar(
    'Uno',
    ':4 1.1 2.1 3.1 4.1 | \\simile simple r | \\simile simple r | \\simile none :1 5.1 | :1 6.1 | :1 7.1',
  ),
  guitar('Dos', ':1 1.1 | :1 2.1 | \\simile firstofdouble r | \\simile secondofdouble r | \\simile none :1 5.1 | :1 6.1'),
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
  // Las técnicas: bending y vuelta, previo y vibrato; slides; hammer-on, pull-off, tapping, PM y armónicos.
  ':2 7.3{be (0 0 30 4 60 0)} 7.3{be (0 0 30 4 60 4)}',
  ':2 7.3{be (0 4 30 4 60 0)} 7.3{v}',
  ':2 7.3{vw} 7.3{be (0 0 15 2 60 2) v}',
  ':4 5.5{sl} 8.5 5.4{ss} 8.4',
  ':4 5.3{sib} 7.3{sia} 5.2{sou} 7.2{sod}',
  ':4 5.5{h} 7.5{h} 5.5 12.3.4{tt}',
  ':4 3.6{pm} :2 3.6{pm} :4 0.6{pm}',
  ':2 12.3{nh} :4 7.4{nh} 5.2{ah 12}',
  ':1 (7.5{be (0 0 30 4 60 4)} 7.4{v} 5.6)',
];
const BASS_LINE = [
  ':8 0.4 0.4 3.4 5.4 0.4 0.4 3.4 5.4',
  ':8 0.4 0.4 3.4 5.4 :2 5.4',
  '\\ro :8 3.4 3.4 5.3 3.4 3.4 3.4 5.3 2.3',
  '\\rc 2 :8 5.4 5.4 7.3 5.4 5.4 5.4 7.3 4.3',
  ':1 0.4',
  ':4 0.3 2.3 3.3 5.3',
  ':2 5.3 :2 -.3',
  ':1 0.4',
];
const HI_HAT = '"Hi-Hat (closed)"';
const OPEN_HI_HAT = '"Hi-Hat (open)"';
const KICK = '"Kick (hit)"';
const SNARE = '"Snare (hit)"';
const GROOVE = `:8 (${KICK} "Crash high (hit)") ${HI_HAT} (${SNARE} ${HI_HAT}) ${HI_HAT} (${KICK} ${HI_HAT}) (${KICK} ${HI_HAT}) (${SNARE} ${HI_HAT}) ${OPEN_HI_HAT}`;
const RIDE_GROOVE = `:8 (${KICK} "Ride (middle)") "Ride (middle)" (${SNARE} "Ride (middle)") ("Ride (middle)" "Pedal Hi-Hat (hit)") (${KICK} "Ride (middle)") "Ride (middle)" (${SNARE} "Ride (middle)") ("Ride (middle)" "Pedal Hi-Hat (hit)")`;
const FILL = `:16 ${`${SNARE} `.repeat(4)}${'"High Tom (hit)" '.repeat(4)}${'"Mid Tom (hit)" '.repeat(4)}${'"Very Low Tom (hit)" '.repeat(4)}`;
const DRUM_DEMO = [GROOVE, FILL, `\\ro ${RIDE_GROOVE}`, `\\rc 2 ${FILL}`, GROOVE, RIDE_GROOVE, GROOVE, `:1 (${KICK} "Crash high (hit)")`];
exportScore('demo.gp', 'Ejercicio de demostración', 'Trastazo', [
  `\\track "Guitarra" "Gtr" \\staff{tabs} \\tuning (E4 B3 G3 D3 A2 E2) \\instrument 29 ${RIFF.join(' | ')}`,
  `\\track "Bajo" "Bj" \\staff{tabs} \\tuning (G2 D2 A1 E1) \\instrument 33 ${BASS_LINE.join(' | ')}`,
  `\\track "Batería" "Bat" \\instrument percussion \\articulation defaults ${DRUM_DEMO.join(' | ')}`,
]);
