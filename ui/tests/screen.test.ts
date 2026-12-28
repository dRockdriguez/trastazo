import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createScreen } from '../src/screen';
import { readTestScore } from './helpers';

let root: HTMLElement;

beforeEach(() => {
  root = document.createElement('main');
  document.body.replaceChildren(root);
  createScreen(root);
});

function accessibleLabel(control: HTMLInputElement): string {
  const labelElements = Array.from(control.labels ?? [], (label) => label.textContent);
  return (control.getAttribute('aria-label') ?? labelElements.join(' ')).trim();
}

function fileInput(): HTMLInputElement {
  const selector = Array.from(root.querySelectorAll<HTMLInputElement>('input[type="file"]')).find(
    (control) => accessibleLabel(control) === 'Abrir partitura',
  );
  if (!selector) throw new Error('No hay ningún selector de archivo con la etiqueta "Abrir partitura"');
  return selector;
}

/** Elige en la página una partitura de prueba, con el nombre que tendría en el ordenador del usuario. */
function open(score: string, name = score): void {
  openFile(new File([readTestScore(score) as Uint8Array<ArrayBuffer>], name));
}

/** Imita al navegador: elegir un archivo rellena `files` y `value`, y vaciar `value` vacía también `files`. */
function openFile(file: File): void {
  const selector = fileInput();
  // jsdom no deja construir un FileList ni dar valor a un selector de archivo.
  let chosen = [file];
  Object.defineProperty(selector, 'files', { configurable: true, get: () => chosen });
  Object.defineProperty(selector, 'value', {
    configurable: true,
    get: () => (chosen[0] ? `C:\\fakepath\\${chosen[0].name}` : ''),
    set: (value: string) => {
      if (value === '') chosen = [];
    },
  });
  selector.dispatchEvent(new Event('change', { bubbles: true }));
}

function visibleTitle(): string | undefined {
  return root.querySelector('h1')?.textContent.trim();
}

describe('Abrir archivos de Guitar Pro', () => {
  it('Cada formato admitido: el selector "Abrir partitura" acepta .gp3, .gp4, .gp5, .gpx y .gp', () => {
    const extensions = fileInput()
      .accept.split(',')
      .map((extension) => extension.trim());

    expect(extensions.sort()).toEqual(['.gp', '.gp3', '.gp4', '.gp5', '.gpx']);
  });
});

describe('Mostrar los datos de la partitura', () => {
  it('Partitura con cinco pistas: se ven el título, el artista y cada pista con su nombre e instrumento', async () => {
    expect(root.textContent).not.toContain('Trastazo');

    open('quintet.gp');

    await vi.waitFor(() => expect(visibleTitle()).toBe('Ejercicio de prueba'));
    expect(root.textContent).toContain('Trastazo');

    const tracks = Array.from(root.querySelectorAll('li'), (track) => track.textContent);
    const expectedNotes = [
      { name: 'Guitarra solista', instrument: 'Guitarra' },
      { name: 'Bajo', instrument: 'Bajo' },
      { name: 'Batería', instrument: 'Batería' },
      { name: 'Voz', instrument: 'Voz' },
      { name: 'Teclado', instrument: 'Teclado' },
    ];
    expect(tracks).toHaveLength(expectedNotes.length);
    expectedNotes.forEach(({ name, instrument }, index) => {
      const text = tracks[index]!;
      expect(text).toContain(name);
      // Se quita el nombre porque suele coincidir con el instrumento: "Voz" tiene que verse dos veces.
      expect(text.replace(name, '')).toContain(instrument);
    });
  });

  it('Instrumentos parecidos: se puede tocar la pista de congas, pero no las de banjo y contrabajo', async () => {
    open('similar-instruments.gp');
    await vi.waitFor(() => expect(visibleTitle()).toBe('Instrumentos parecidos'));

    const options = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    expect(options.map((option) => option.disabled)).toEqual([false, true, true]);
  });

  it('Archivo sin título ni artista: se ven "ensayo.gp" y "Artista desconocido"', async () => {
    open('untitled.gp', 'ensayo.gp');

    await vi.waitFor(() => expect(visibleTitle()).toBe('ensayo.gp'));
    expect(root.textContent).toContain('Artista desconocido');
  });
});

const FIVE_TRACKS = ['Guitarra solista', 'Bajo', 'Batería', 'Voz', 'Teclado'];

async function openQuintet(): Promise<void> {
  open('quintet.gp');
  await vi.waitFor(() => expect(visibleTitle()).toBe('Ejercicio de prueba'));
}

/** Busca el control cada vez, porque la pantalla puede volver a crearlo tras un clic. */
function trackControl(kind: 'checkbox' | 'radio', accessibleName: string): HTMLInputElement {
  const control = Array.from(root.querySelectorAll<HTMLInputElement>(`li input[type="${kind}"]`)).find(
    (candidate) => accessibleLabel(candidate) === accessibleName,
  );
  if (!control) throw new Error(`No hay ningún control ${kind} con la etiqueta "${accessibleName}"`);
  return control;
}

const enabledCheckbox = (track: string) => trackControl('checkbox', `Activar ${track}`);
const playOption = (track: string) => trackControl('radio', `Tocar ${track}`);
const activeTracks = () => FIVE_TRACKS.filter((track) => enabledCheckbox(track).checked);
const selectedTracks = () => FIVE_TRACKS.filter((track) => playOption(track).checked);

function selectedTrackRegion(): HTMLElement | null {
  return root.querySelector('section[aria-label="Pista que tocas"]');
}

function selectedTrackText(): string {
  const region = selectedTrackRegion();
  if (!region) throw new Error('No se ve la región "Pista que tocas"');
  return region.textContent.replace(/\s+/g, ' ');
}

describe('Activar y desactivar cada pista', () => {
  it('Partitura recién abierta: los cinco interruptores aparecen activados', async () => {
    await openQuintet();

    expect(activeTracks()).toEqual(FIVE_TRACKS);
  });

  it('Desactivar una pista: solo cambia la de bajo y la guitarra sigue elegida', async () => {
    await openQuintet();
    playOption('Guitarra solista').click();

    enabledCheckbox('Bajo').click();

    expect(activeTracks()).toEqual(['Guitarra solista', 'Batería', 'Voz', 'Teclado']);
    expect(selectedTracks()).toEqual(['Guitarra solista']);
  });

  it('Desactivar la pista que se toca: queda desactivada y sigue elegida', async () => {
    await openQuintet();
    playOption('Guitarra solista').click();

    enabledCheckbox('Guitarra solista').click();

    expect(activeTracks()).toEqual(['Bajo', 'Batería', 'Voz', 'Teclado']);
    expect(selectedTracks()).toEqual(['Guitarra solista']);
  });
});

describe('Elegir la pista que se toca', () => {
  it('Ninguna pista elegida al abrir: ninguna opción está marcada ni se ven datos de pista', async () => {
    await openQuintet();

    expect(selectedTracks()).toEqual([]);
    expect(selectedTrackRegion()).toBeNull();
  });

  it('Voz y teclado no se pueden elegir: solo sus opciones aparecen desactivadas', async () => {
    await openQuintet();

    expect(FIVE_TRACKS.filter((track) => playOption(track).disabled)).toEqual(['Voz', 'Teclado']);
  });

  it('Elegir una pista que se puede tocar: la batería sustituye a la guitarra y ningún interruptor cambia', async () => {
    await openQuintet();
    playOption('Guitarra solista').click();

    playOption('Batería').click();

    expect(selectedTracks()).toEqual(['Batería']);
    expect(activeTracks()).toEqual(FIVE_TRACKS);
  });
});

describe('Mostrar los datos de la pista elegida', () => {
  it('Guitarra: se ven 8 compases, 120 y Mi La Re Sol Si Mi', async () => {
    await openQuintet();

    playOption('Guitarra solista').click();

    const text = selectedTrackText();
    expect(text).toContain('8 compases');
    expect(text).toContain('120');
    expect(text).toContain('Mi La Re Sol Si Mi');
  });

  it('Bajo: se ven 8 compases, 120 y Mi La Re Sol', async () => {
    await openQuintet();

    playOption('Bajo').click();

    const text = selectedTrackText();
    expect(text).toContain('8 compases');
    expect(text).toContain('120');
    expect(text).toContain('Mi La Re Sol');
    expect(text).not.toContain('Mi La Re Sol Si');
  });

  it('Batería: se ven 8 compases y 120, sin afinación', async () => {
    await openQuintet();

    playOption('Batería').click();

    const text = selectedTrackText();
    expect(text).toContain('8 compases');
    expect(text).toContain('120');
    expect(text).not.toMatch(/afinación/i);
  });

  it('Partitura de un solo compás: se ve "1 compás", en singular', async () => {
    open('one-bar.gp');
    await vi.waitFor(() => expect(visibleTitle()).toBe('Un solo compás'));

    playOption('Guitarra').click();

    const text = selectedTrackText();
    expect(text).toContain('1 compás');
    expect(text).not.toContain('compases');
  });
});

/** Texto de los mensajes de estado, o una cadena vacía si no se ve ninguno. */
function statusMessage(): string {
  return Array.from(root.querySelectorAll('[role="status"]'), (state) => state.textContent)
    .join(' ')
    .trim();
}

const NO_PLAYABLE_TRACKS = /ninguna pista que se pueda tocar/i;

describe('Avisar si no hay pistas que se puedan tocar', () => {
  it('Solo voz y teclado: se ven el título y las dos pistas, y dice que no hay ninguna que se pueda tocar', async () => {
    open('no-playable-tracks.gp');

    await vi.waitFor(() => expect(visibleTitle()).toBe('Solo voz y teclado'));
    expect(root.querySelectorAll('li')).toHaveLength(2);
    expect(enabledCheckbox('Voz').checked).toBe(true);
    expect(enabledCheckbox('Teclado').checked).toBe(true);
    expect(statusMessage()).toMatch(NO_PLAYABLE_TRACKS);
  });

  it('Partitura con pistas que se pueden tocar: ese texto no aparece', async () => {
    await openQuintet();

    expect(root.textContent).not.toMatch(NO_PLAYABLE_TRACKS);
  });
});

/** Texto del aviso, o una cadena vacía si no se ve ninguno. */
function notice(): string {
  return Array.from(root.querySelectorAll('[role="alert"]'), (alert) => alert.textContent)
    .join(' ')
    .trim();
}

async function waitForAlertAbout(name: string): Promise<void> {
  await vi.waitFor(() => expect(notice()).toContain(name));
  expect(notice()).toMatch(/no (se )?ha podido leer/i);
}

function damagedFile(): File {
  const complete = readTestScore('quintet.gp');
  return new File([complete.slice(0, complete.length / 2) as Uint8Array<ArrayBuffer>], 'cortado.gp');
}

function textNamedAsGuitarPro(): File {
  return new File(['Lista de la compra: pan, leche y café.\n'], 'notas.gp5');
}

describe('Avisar si el archivo no se puede leer', () => {
  it.each([
    { scenario: 'Archivo dañado', createFile: damagedFile },
    { scenario: 'Archivo que no es de Guitar Pro', createFile: textNamedAsGuitarPro },
  ])('$scenario: avisa y la partitura anterior sigue con las mismas elecciones', async ({ createFile }) => {
    await openQuintet();
    enabledCheckbox('Bajo').click();
    playOption('Guitarra solista').click();
    const file = createFile();

    openFile(file);

    await waitForAlertAbout(file.name);
    expect(visibleTitle()).toBe('Ejercicio de prueba');
    expect(activeTracks()).toEqual(['Guitarra solista', 'Batería', 'Voz', 'Teclado']);
    expect(selectedTracks()).toEqual(['Guitarra solista']);
  });

  it('Archivo dañado sin ninguna partitura abierta: también avisa', async () => {
    openFile(damagedFile());

    await waitForAlertAbout('cortado.gp');
  });

  it('Abrir un archivo válido después de uno dañado: el aviso desaparece', async () => {
    openFile(damagedFile());
    await waitForAlertAbout('cortado.gp');

    await openQuintet();

    expect(notice()).toBe('');
  });
});

describe('Abrir un archivo tras otro', () => {
  // Con el selector lleno, el navegador no avisa si se elige otra vez el mismo archivo.
  it('Volver a elegir el mismo archivo tras un fallo: el selector queda vacío', async () => {
    openFile(damagedFile());

    await vi.waitFor(() => expect(fileInput().value).toBe(''));
  });

  it('Volver a elegir el mismo archivo tras abrirlo bien: el selector queda vacío', async () => {
    await openQuintet();

    await vi.waitFor(() => expect(fileInput().value).toBe(''));
  });

  it('El primer archivo tarda más en leerse: se queda el segundo', async () => {
    const bytes = readTestScore('quintet.gp') as Uint8Array<ArrayBuffer>;
    const slow = new File([bytes], 'quintet.gp');
    let finishReading!: (content: ArrayBuffer) => void;
    const reading = new Promise<ArrayBuffer>((resolve) => (finishReading = resolve));
    slow.arrayBuffer = () => reading;

    openFile(slow);
    open('untitled.gp', 'ensayo.gp');
    await vi.waitFor(() => expect(visibleTitle()).toBe('ensayo.gp'));
    finishReading(bytes.buffer);
    // Cede el turno una vez, sin esperar tiempo, para que la página procese la lectura.
    await new Promise((resume) => setImmediate(resume));

    expect(visibleTitle()).toBe('ensayo.gp');
  });
});
