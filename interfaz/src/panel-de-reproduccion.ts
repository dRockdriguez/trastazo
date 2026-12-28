import { SinDibujo3D, type Autopista } from './autopista';
import { crearElemento } from './elementos';
import { crearEscena, limitesALaVista, type Escena } from './escena';
import type { Partitura } from './lector';
import { crearLineaDeTiempo, type LineaDeTiempo } from './linea-de-tiempo';
import { crearMinimapa } from './minimapa';
import { crearReproductor, type Reproductor } from './reproductor';

/** Lo que la pantalla necesita del navegador. Los tests ponen el suyo. */
export interface Entorno {
  /** Hora en segundos, desde cualquier origen. */
  ahora(): number;
  /** Llama a `pintar` en cada fotograma, sin parar. */
  cadaFotograma(pintar: () => void): void;
  crearAutopista(contenedor: HTMLElement): Autopista;
}

/** La autopista y sus controles. Hay uno para toda la vida de la página. */
export interface PanelDeReproduccion {
  elemento: HTMLElement;
  /** Deja la canción al principio y en pausa, con el panel oculto hasta que se elija una pista. */
  abrir(partitura: Partitura): void;
  /** Muestra la pista sin mover la canción. El panel tiene que estar ya en la página. */
  elegirPista(indicePista: number): void;
}

interface Cancion {
  partitura: Partitura;
  lineaDeTiempo: LineaDeTiempo;
  reproductor: Reproductor;
}

interface PistaALaVista {
  escena: Escena;
  numeroDeCuerdas: number;
}

export function crearPanelDeReproduccion(entorno: Entorno): PanelDeReproduccion {
  const minimapa = crearMinimapa({ saltar: saltarAlCompas, marcarTrozo });
  const zonaAutopista = document.createElement('div');
  zonaAutopista.className = 'autopista';
  /** Ocupa el lugar de la autopista cuando no se puede ver. */
  const aviso = document.createElement('p');
  aviso.className = 'aviso-de-vista';
  aviso.setAttribute('role', 'status');
  aviso.hidden = true;
  const cuentaAtras = document.createElement('p');
  cuentaAtras.className = 'cuenta-atras';
  cuentaAtras.hidden = true;
  const vista = document.createElement('div');
  vista.className = 'vista';
  vista.append(zonaAutopista, aviso, cuentaAtras);

  const botonDeMarcha = crearBoton('Reproducir');
  const botonDeVolver = crearBoton('Volver al principio');
  const botonDeOrden = crearInterruptor('Cuerda grave arriba', false, (activado) => {
    graveArriba = activado;
  });
  const botonDeCuenta = crearInterruptor('Cuenta atrás', true, (activado) => {
    cuentaActiva = activado;
    cancion?.reproductor.activarCuenta(cuentaActiva);
  });
  const velocidad = crearControlDeVelocidad((elegida) => cancion?.reproductor.cambiarVelocidad(elegida));
  const compas = document.createElement('p');
  const botonDeQuitarTrozo = crearBoton('Quitar repetición');

  const controles = document.createElement('div');
  controles.className = 'controles';
  controles.append(
    botonDeMarcha,
    botonDeVolver,
    botonDeOrden,
    botonDeCuenta,
    velocidad.elemento,
    compas,
    botonDeQuitarTrozo,
  );

  const elemento = document.createElement('section');
  elemento.className = 'reproduccion';
  elemento.setAttribute('aria-label', 'Reproducción');
  elemento.hidden = true;
  elemento.append(minimapa.elemento, vista, controles);

  let graveArriba = false;
  let cuentaActiva = true;
  let cancion: Cancion | null = null;
  let pistaALaVista: PistaALaVista | null = null;
  let autopista: Autopista | null = null;

  botonDeMarcha.addEventListener('click', () => {
    if (!cancion) return;
    const { reproductor } = cancion;
    if (reproductor.enMarcha()) reproductor.pausar();
    else reproductor.reproducir();
  });
  botonDeVolver.addEventListener('click', () => cancion?.reproductor.volverAlPrincipio());
  botonDeQuitarTrozo.addEventListener('click', () => {
    cancion?.reproductor.quitarTrozo();
    mostrarTrozo();
  });

  entorno.cadaFotograma(() => {
    if (!cancion || elemento.hidden) return;
    const { partitura, lineaDeTiempo, reproductor } = cancion;
    const segundo = reproductor.segundo();
    cambiarTexto(botonDeMarcha, reproductor.enMarcha() ? 'Pausar' : 'Reproducir');
    const textoDelCompas = `Compás ${lineaDeTiempo.compasEn(segundo)} de ${partitura.compases}`;
    cambiarTexto(compas, textoDelCompas);
    const cuenta = reproductor.cuenta();
    cambiarTexto(cuentaAtras, String(cuenta ?? ''));
    cambiarOculto(cuentaAtras, cuenta === null);
    if (!pistaALaVista) return;
    minimapa.avanzar(segundo, textoDelCompas);
    const { escena, numeroDeCuerdas } = pistaALaVista;
    autopista?.pintar({
      notas: escena.en(segundo, graveArriba),
      limitesDeCompas: limitesALaVista(lineaDeTiempo.limitesDeCompas, segundo),
      numeroDeCuerdas,
      graveArriba,
    });
  });

  function saltarAlCompas(indice: number): void {
    if (!cancion) return;
    cancion.reproductor.saltar(cancion.lineaDeTiempo.limitesDeCompas[indice]!);
  }

  function marcarTrozo(desde: number, hasta: number): void {
    if (!cancion) return;
    const { limitesDeCompas } = cancion.lineaDeTiempo;
    cancion.reproductor.marcarTrozo(limitesDeCompas[desde]!, limitesDeCompas[hasta + 1]!);
    mostrarTrozo();
  }

  /** Enseña el trozo que tiene el reproductor, que puede no haber aceptado el último marcado. */
  function mostrarTrozo(): void {
    const trozo = cancion?.reproductor.trozo() ?? null;
    botonDeQuitarTrozo.hidden = trozo === null;
    if (!cancion || !trozo) {
      minimapa.mostrarTrozo(null);
      return;
    }
    const { limitesDeCompas } = cancion.lineaDeTiempo;
    minimapa.mostrarTrozo({
      desde: limitesDeCompas.lastIndexOf(trozo.desde),
      hasta: limitesDeCompas.indexOf(trozo.hasta) - 1,
    });
  }

  /** Pone el aviso en lugar de la autopista o, sin texto, deja la autopista a la vista. */
  function avisar(texto: string): void {
    aviso.textContent = texto;
    aviso.hidden = texto === '';
    zonaAutopista.hidden = texto !== '';
  }

  return {
    elemento,
    abrir(partitura) {
      const lineaDeTiempo = crearLineaDeTiempo(partitura);
      const reproductor = crearReproductor(entorno.ahora, lineaDeTiempo.duracion, lineaDeTiempo.cuentaEn);
      reproductor.cambiarVelocidad(velocidad.elegida());
      reproductor.activarCuenta(cuentaActiva);
      cancion = { partitura, lineaDeTiempo, reproductor };
      mostrarTrozo();
      elemento.hidden = true;
      pistaALaVista = null;
      autopista?.destruir();
      autopista = null;
    },
    elegirPista(indicePista) {
      if (!cancion) return;
      const { tipo, cuerdas } = cancion.partitura.pistas[indicePista]!;
      elemento.hidden = false;
      minimapa.elemento.hidden = tipo === 'bateria';
      if (tipo === 'bateria') {
        pistaALaVista = null;
        avisar('La vista de batería aún no existe.');
        return;
      }

      const eventos = cancion.lineaDeTiempo.eventos(indicePista);
      minimapa.mostrar(cancion.lineaDeTiempo.limitesDeCompas, eventos);
      pistaALaVista = {
        escena: crearEscena(eventos, cuerdas.length),
        numeroDeCuerdas: cuerdas.length,
      };
      avisar('');
      try {
        autopista ??= entorno.crearAutopista(zonaAutopista);
      } catch (error) {
        if (!(error instanceof SinDibujo3D)) throw error;
        avisar('La autopista no se puede mostrar en este navegador, porque no puede dibujar en 3D.');
      }
    },
  };
}

/** Como `cambiarOculto`, se llama en cada fotograma: solo toca la página si hay un cambio. */
function cambiarTexto(elemento: HTMLElement, texto: string): void {
  if (elemento.textContent !== texto) elemento.textContent = texto;
}

function cambiarOculto(elemento: HTMLElement, oculto: boolean): void {
  if (elemento.hidden !== oculto) elemento.hidden = oculto;
}

function crearBoton(texto: string): HTMLButtonElement {
  const boton = crearElemento('button', texto);
  boton.type = 'button';
  return boton;
}

/** Botón que se queda pulsado mientras está activado. */
function crearInterruptor(
  texto: string,
  activadoAlPrincipio: boolean,
  alCambiar: (activado: boolean) => void,
): HTMLButtonElement {
  let activado = activadoAlPrincipio;
  const boton = crearBoton(texto);
  boton.setAttribute('aria-pressed', String(activado));
  boton.addEventListener('click', () => {
    activado = !activado;
    boton.setAttribute('aria-pressed', String(activado));
    alCambiar(activado);
  });
  return boton;
}

interface ControlDeVelocidad {
  elemento: HTMLElement;
  /** 1 es el 100 %. */
  elegida(): number;
}

function crearControlDeVelocidad(alCambiar: (velocidad: number) => void): ControlDeVelocidad {
  const control = document.createElement('input');
  control.type = 'range';
  control.min = '50';
  control.max = '100';
  control.step = '5';
  control.value = '100';
  control.setAttribute('aria-label', 'Velocidad');
  const porcentaje = crearElemento('span', '100 %');
  const elemento = crearElemento('label', 'Velocidad');
  elemento.append(control, porcentaje);

  const elegida = () => control.valueAsNumber / 100;
  control.addEventListener('input', () => {
    porcentaje.textContent = `${control.value} %`;
    alCambiar(elegida());
  });
  return { elemento, elegida };
}
