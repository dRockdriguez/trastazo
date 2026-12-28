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
