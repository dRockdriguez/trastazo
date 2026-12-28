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
  const minimapa = crearMinimapa();
  const zonaAutopista = document.createElement('div');
  zonaAutopista.className = 'autopista';
  /** Ocupa el lugar de la autopista cuando no se puede ver. */
  const aviso = document.createElement('p');
  aviso.className = 'aviso-de-vista';
  aviso.setAttribute('role', 'status');
  aviso.hidden = true;
  const botonDeMarcha = crearBoton('Reproducir');
  const botonDeVolver = crearBoton('Volver al principio');
  const botonDeOrden = crearBoton('Cuerda grave arriba');
  botonDeOrden.setAttribute('aria-pressed', 'false');
  const compas = document.createElement('p');

  const controles = document.createElement('div');
  controles.className = 'controles';
  controles.append(botonDeMarcha, botonDeVolver, botonDeOrden, compas);

  const elemento = document.createElement('section');
  elemento.className = 'reproduccion';
  elemento.setAttribute('aria-label', 'Reproducción');
  elemento.hidden = true;
  elemento.append(minimapa.elemento, zonaAutopista, aviso, controles);

  let graveArriba = false;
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

  botonDeOrden.addEventListener('click', () => {
    graveArriba = !graveArriba;
    botonDeOrden.setAttribute('aria-pressed', String(graveArriba));
  });

  entorno.cadaFotograma(() => {
    if (!cancion || elemento.hidden) return;
    const { partitura, lineaDeTiempo, reproductor } = cancion;
    const segundo = reproductor.segundo();
    cambiarTexto(botonDeMarcha, reproductor.enMarcha() ? 'Pausar' : 'Reproducir');
    const textoDelCompas = `Compás ${lineaDeTiempo.compasEn(segundo)} de ${partitura.compases}`;
    cambiarTexto(compas, textoDelCompas);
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
      cancion = { partitura, lineaDeTiempo, reproductor: crearReproductor(entorno.ahora, lineaDeTiempo.duracion) };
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

/** Se llama en cada fotograma: solo toca la página si el texto cambia. */
function cambiarTexto(elemento: HTMLElement, texto: string): void {
  if (elemento.textContent !== texto) elemento.textContent = texto;
}

function crearBoton(texto: string): HTMLButtonElement {
  const boton = crearElemento('button', texto);
  boton.type = 'button';
  return boton;
}
