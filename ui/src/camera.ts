export interface CameraOption {
  id: string;
  name: string;
}

export type CameraFailure = 'denied' | 'missing' | 'busy';

export type CameraResult =
  | { status: 'on'; stream: MediaStream; selected: string; cameras: CameraOption[] }
  | { status: 'failed'; reason: CameraFailure }
  /** Se ha apagado, o se ha pedido otra, antes de que esta llegara. */
  | { status: 'cancelled' };

export interface Camera {
  /** Apaga la que hubiera y enciende la elegida. Sin `id`, la última que se usó. */
  open(id?: string): Promise<CameraResult>;
  close(): void;
  /** Solo avisa si se desconecta, no al apagarla. */
  onDisconnect(listener: () => void): void;
}

const FAILURES: Record<string, CameraFailure> = {
  NotAllowedError: 'denied',
  NotFoundError: 'missing',
};

function stopTracks(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
}

export function createCamera(mediaDevices: MediaDevices): Camera {
  let current: MediaStream | null = null;
  let remembered: string | undefined;
  let notifyDisconnect = () => {};
  /** Cambia al encender y al apagar: así se sabe si lo que llega aún hace falta. */
  let attempt = 0;

  function close(): void {
    attempt++;
    if (current) stopTracks(current);
    current = null;
  }

  async function listCameras(): Promise<CameraOption[]> {
    const devices = await mediaDevices.enumerateDevices();
    return devices
      .filter(({ kind }) => kind === 'videoinput')
      .map(({ deviceId, label }) => ({ id: deviceId, name: label }));
  }

  return {
    async open(id) {
      close();
      const ownAttempt = attempt;
      try {
        const stream = await mediaDevices.getUserMedia({
          audio: false,
          video: {
            // La recordada puede no estar ya conectada: entonces vale otra.
            deviceId: id === undefined ? { ideal: remembered } : { exact: id },
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 30 },
          },
        });
        if (attempt !== ownAttempt) {
          stopTracks(stream);
          return { status: 'cancelled' };
        }
        current = stream;
        const track = stream.getVideoTracks()[0]!;
        track.addEventListener('ended', () => {
          if (current !== stream) return;
          close();
          notifyDisconnect();
        });

        const cameras = await listCameras();
        if (attempt !== ownAttempt) return { status: 'cancelled' };
        const selected = track.getSettings().deviceId ?? '';
        remembered = selected;
        return { status: 'on', stream, selected, cameras };
      } catch (error) {
        if (attempt !== ownAttempt) return { status: 'cancelled' };
        close();
        return { status: 'failed', reason: FAILURES[(error as Error).name] ?? 'busy' };
      }
    },
    close,
    onDisconnect(listener) {
      notifyDisconnect = listener;
    },
  };
}
