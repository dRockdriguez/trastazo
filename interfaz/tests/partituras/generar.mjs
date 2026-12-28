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

function exportar(archivo, titulo, artista, pistas) {
  const ajustes = new alphaTab.Settings();
  const lector = new alphaTab.importer.AlphaTexImporter();
  const datos = `\\title "${titulo}" \\artist "${artista}" \\tempo 120 .\n${pistas.join('\n')}`;
  lector.initFromString(datos, ajustes);
  const bytes = new alphaTab.exporter.Gp7Exporter().export(lector.readScore(), ajustes);
  writeFileSync(new URL(archivo, import.meta.url), bytes);
}

exportar('quinteto.gp', 'Ejercicio de prueba', 'Trastazo', [GUITARRA, BAJO, BATERIA, VOZ, TECLADO]);
exportar('sin-pistas-tocables.gp', 'Solo voz y teclado', 'Trastazo', [VOZ, TECLADO]);
