import { KICK_COLOR, LANES } from './drum-scene';
import type { DrumPiece } from './drums';
import { createElementWithText } from './elements';
import { stringColor } from './scene';

export interface Legend {
  /** Se puede plegar, y sigue como la deje el usuario al cambiar de pista. */
  element: HTMLElement;
  show(kind: 'strings' | 'drums'): void;
}

interface Entry {
  /** Contenido de un SVG de 48 × 28, con la misma forma y color que en la autopista. */
  drawing: string;
  text: string;
}

const laneColor = (piece: DrumPiece) => LANES.find((lane) => lane.piece === piece)!.color;
const HI_HAT_COLOR = laneColor('hiHat');
const NOTE_COLOR = stringColor(3, 6);

const BAR_LINE: Entry = {
  drawing: '<path d="M2 14H46" stroke="#e6f7ff" stroke-width="3"/>',
  text: 'Principio de compás',
};

const disc = (color: string) => `<ellipse cx="24" cy="14" rx="15" ry="9" fill="${color}"/>`;
const symbol = (text: string, color = '#fff') =>
  `<text x="24" y="19.5" text-anchor="middle" font-size="16" font-weight="700" fill="${color}" stroke="#0b0e17" stroke-width="3" paint-order="stroke">${text}</text>`;
const note = (text: string) =>
  `<rect x="9" y="4" width="30" height="20" fill="#122a4d" stroke="${NOTE_COLOR}" stroke-width="4"/>${symbol(text)}`;

const trail = (path: string) => `<path d="${path}" fill="none" stroke="${NOTE_COLOR}" stroke-width="4"/>`;

const DRUM_ENTRIES: Entry[] = [
  { drawing: `<rect x="1" y="11" width="46" height="6" fill="${KICK_COLOR}"/>`, text: 'Bombo' },
  { drawing: `<rect x="9" y="7" width="30" height="14" fill="${laneColor('snare')}"/>`, text: 'Caja y toms, cada uno de su color' },
  { drawing: disc(laneColor('ride')), text: 'Platos y charles cerrado, cada uno de su color' },
  {
    drawing: `<ellipse cx="24" cy="14" rx="13" ry="7.5" fill="none" stroke="${HI_HAT_COLOR}" stroke-width="4"/>`,
    text: 'Charles abierto',
  },
  { drawing: disc(HI_HAT_COLOR) + symbol('P'), text: 'Charles pisado con el pie' },
  {
    drawing:
      '<path d="M2 14H46" stroke="#e6f7ff" stroke-width="2"/><ellipse cx="24" cy="14" rx="14" ry="9" fill="none" stroke="#fff" stroke-width="2"/>',
    text: 'Línea: golpea cuando llegue aquí',
  },
  {
    drawing: `<rect x="7.5" y="5.5" width="33" height="17" fill="${laneColor('snare')}" stroke="#fff" stroke-width="3"/>`,
    text: 'Borde blanco: los próximos golpes',
  },
  BAR_LINE,
];

const STRING_ENTRIES: Entry[] = [
  { drawing: note('5'), text: 'Traste que se pisa, del color de su cuerda' },
  { drawing: `<rect x="1" y="11" width="46" height="6" fill="${NOTE_COLOR}"/>${symbol('0')}`, text: 'Cuerda al aire' },
  { drawing: note('X'), text: 'Nota muerta: toca con la cuerda apagada' },
  {
    drawing: `<path d="M20 20 44 3" stroke="${NOTE_COLOR}" stroke-width="5"/><rect x="5" y="13" width="18" height="12" fill="#122a4d" stroke="${NOTE_COLOR}" stroke-width="3"/>`,
    text: 'Estela: mantén la nota',
  },
  {
    drawing: `<rect x="7" y="1" width="34" height="26" fill="none" stroke="#fff"/><rect x="11" y="16" width="11" height="7" fill="${NOTE_COLOR}"/><rect x="26" y="5" width="11" height="7" fill="${stringColor(4, 6)}"/>`,
    text: 'Marco: acorde, todas a la vez',
  },
  {
    drawing: `<rect x="9" y="5" width="30" height="18" fill="none" stroke="${NOTE_COLOR}" stroke-width="2"/>`,
    text: 'Hueco: toca cuando la nota llegue aquí',
  },
  { drawing: symbol('3 4 5', '#ffc94d'), text: 'Trastes donde va la mano' },
  {
    drawing: `<rect x="7" y="2" width="34" height="24" fill="#122a4d" stroke="#fff" stroke-width="3"/><rect x="10.5" y="5.5" width="27" height="17" fill="none" stroke="${NOTE_COLOR}" stroke-width="4"/>${symbol('5')}`,
    text: 'Borde blanco: lo siguiente que toca',
  },
  {
    drawing: `${trail('M4 24C16 24 14 9 26 9H46')}${symbol('1')}`,
    text: 'Estela que sube: bending, con lo que se estira en tonos',
  },
  {
    drawing: `<path d="M9 25V5M3 11 9 4l6 7" fill="none" stroke="#fff" stroke-width="3"/>${trail('M22 8H46')}`,
    text: 'Flecha: bending previo, estira antes de picar',
  },
  { drawing: trail('M2 14q5.5-10 11 0t11 0 11 0 11 0'), text: 'Estela ondulada: vibrato' },
  { drawing: trail('M4 23 44 5'), text: 'Estela a otro traste o trazo en diagonal: slide' },
  {
    drawing: `<rect x="14" y="9" width="20" height="15" fill="#122a4d" stroke="${NOTE_COLOR}" stroke-width="3"/>${symbol('H')}`,
    text: 'Pequeña con H, P o T: hammer-on, pull-off o tapping, sin púa',
  },
  { drawing: symbol('PM'), text: 'PM: palm mute, apaga con la palma' },
  {
    drawing: `<path d="M5 14 24 2 43 14 24 26Z" fill="#122a4d" stroke="${NOTE_COLOR}" stroke-width="3"/>${symbol('12')}`,
    text: 'Rombo: armónico',
  },
  BAR_LINE,
];

/** El destello de algo acertado, que solo pone la app de escritorio. */
const flashEntry = (color: string, text: string): Entry => ({
  drawing: `<ellipse cx="24" cy="14" rx="23" ry="14" fill="${color}" opacity="0.45"/><rect x="5" y="2" width="38" height="24" fill="none" stroke="${color}" stroke-width="2"/><rect x="12" y="7" width="24" height="14" fill="${color}"/>`,
  text,
});

/** Explica los símbolos de la autopista. Con `withFlash`, también el brillo de una nota o un golpe acertado. */
export function createLegend(withFlash: boolean): Legend {
  const stringEntries = withFlash ? [...STRING_ENTRIES, flashEntry(NOTE_COLOR, 'Brillo: nota acertada')] : STRING_ENTRIES;
  const drumEntries = withFlash ? [...DRUM_ENTRIES, flashEntry(laneColor('snare'), 'Brillo: golpe acertado')] : DRUM_ENTRIES;
  const list = document.createElement('ul');
  const element = document.createElement('details');
  element.className = 'legend';
  element.open = true;
  element.append(createElementWithText('summary', 'Leyenda'), list);
  return {
    element,
    show(kind) {
      list.replaceChildren(...(kind === 'drums' ? drumEntries : stringEntries).map(createEntry));
    },
  };
}

function createEntry({ drawing, text }: Entry): HTMLLIElement {
  const entry = document.createElement('li');
  // El dibujo es fijo, no sale de la partitura. El texto ya lo dice todo a quien no lo ve.
  entry.innerHTML = `<svg viewBox="0 0 48 28" aria-hidden="true">${drawing}</svg>`;
  entry.append(createElementWithText('span', text));
  return entry;
}
