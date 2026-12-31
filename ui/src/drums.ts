export type DrumPiece = 'kick' | 'hiHat' | 'crash' | 'snare' | 'highTom' | 'midTom' | 'floorTom' | 'ride';

export type HiHatStroke = 'closed' | 'open' | 'pedal';

/** Lo que se puede asignar a un pad. */
export type DrumPad = Exclude<DrumPiece, 'hiHat'> | 'hiHatClosed' | 'hiHatOpen' | 'hiHatPedal';

/** Un sonido de percusión de la partitura. */
export interface PercussionSound {
  /** Número de General MIDI con el que suena. */
  midi: number;
  /** Nombre que le da Guitar Pro. Falta en las pistas que alphaTab no reconoce como percusión. */
  elementType?: string;
}

const PIECES: Record<number, DrumPiece> = {
  35: 'kick',
  36: 'kick',
  37: 'snare',
  38: 'snare',
  40: 'snare',
  41: 'floorTom',
  42: 'hiHat',
  43: 'floorTom',
  44: 'hiHat',
  45: 'midTom',
  46: 'hiHat',
  47: 'midTom',
  48: 'highTom',
  49: 'crash',
  50: 'highTom',
  51: 'ride',
  52: 'crash',
  53: 'ride',
  55: 'crash',
  57: 'crash',
  59: 'ride',
};

const HI_HAT_STROKES: Record<number, HiHatStroke> = { 42: 'closed', 44: 'pedal', 46: 'open' };

/** Sonidos que comparten número MIDI con otro, de la batería o no, y solo se distinguen por su nombre. */
const NAMES_BY_ELEMENT = new Map([
  ['Grancassa', 'gran casa'],
  ['Piatti', 'platos de orquesta'],
  ['Bell Tree', 'árbol de campanas'],
  ['Jingle Bell', 'cascabel'],
  ['Tinkle Bell', 'campanilla'],
  ['Metronome', 'metrónomo'],
  ['Golpe', 'golpe'],
]);

const NAMES_BY_MIDI: Record<number, string> = {
  39: 'palmada',
  54: 'pandereta',
  56: 'cencerro',
  58: 'vibraslap',
  60: 'bongó agudo',
  61: 'bongó grave',
  62: 'conga aguda',
  63: 'conga aguda',
  64: 'conga grave',
  65: 'timbal agudo',
  66: 'timbal grave',
  67: 'agogó agudo',
  68: 'agogó grave',
  69: 'cabasa',
  70: 'maracas',
  71: 'silbato agudo',
  72: 'silbato grave',
  73: 'güiro',
  74: 'güiro',
  75: 'claves',
  76: 'caja china aguda',
  77: 'caja china grave',
  78: 'cuica',
  79: 'cuica',
  80: 'triángulo',
  81: 'triángulo',
  82: 'shaker',
  83: 'cascabel',
  84: 'árbol de campanas',
  85: 'castañuelas',
  86: 'surdo',
  87: 'surdo',
};

/** Pieza de la batería que da ese sonido, o null si no es de una batería normal. */
export function drumStroke({
  midi,
  elementType = '',
}: PercussionSound): { piece: DrumPiece; hiHatStroke: HiHatStroke | null } | null {
  const piece = PIECES[midi];
  if (!piece || NAMES_BY_ELEMENT.has(elementType)) return null;
  return { piece, hiHatStroke: HI_HAT_STROKES[midi] ?? null };
}

/** Nombre que ve el usuario de un sonido que no es de una batería normal. */
export function missingSoundName({ midi, elementType = '' }: PercussionSound): string {
  return NAMES_BY_ELEMENT.get(elementType) ?? NAMES_BY_MIDI[midi] ?? `sonido MIDI ${midi}`;
}

/** De menos a más: el pie y el abierto son lo que distingue un golpe de charles de los demás. */
const STROKE_PRIORITY = [null, 'closed', 'open', 'pedal'] as const;

/** Lo que se dibuja si el charles se toca de dos formas a la vez, porque las dos caen en el mismo sitio. */
export function dominantStroke(a: HiHatStroke | null, b: HiHatStroke | null): HiHatStroke | null {
  return STROKE_PRIORITY.indexOf(a) > STROKE_PRIORITY.indexOf(b) ? a : b;
}
