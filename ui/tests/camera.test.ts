import { describe, expect, it, vi } from 'vitest';
import { createCamera } from '../src/camera';

const FRONT = { deviceId: 'front', label: 'Cámara integrada' };
const DESK = { deviceId: 'desk', label: 'Cámara de mesa' };

/** Una pista de cámara. Como en el navegador, `stop` no lanza `ended`: solo lo hace desenchufarla. */
class FakeTrack extends EventTarget {
  readonly kind = 'video';
  readyState: MediaStreamTrackState = 'live';

  constructor(readonly deviceId: string) {
    super();
  }

  getSettings() {
    return { deviceId: this.deviceId };
  }

  stop() {
    this.readyState = 'ended';
  }

  unplug() {
    this.readyState = 'ended';
    this.dispatchEvent(new Event('ended'));
  }
}

const requestedId = (id: ConstrainDOMString | undefined) =>
  typeof id === 'object' && !Array.isArray(id)
    ? { exact: id.exact, wanted: id.exact ?? id.ideal }
    : { exact: undefined, wanted: id };

/** Las cámaras de un ordenador. Con `wait`, el permiso no se contesta hasta que lo diga el test. */
function createFakeDevices(cameras = [FRONT, DESK], { wait = false } = {}) {
  let connected = cameras;
  let error: string | null = null;
  let allowed = false;
  const requests: MediaStreamConstraints[] = [];
  const tracks: FakeTrack[] = [];
  const answers: (() => void)[] = [];

  function openTrack(constraints: MediaStreamConstraints): MediaStream {
    if (error) throw new DOMException('', error);
    if (connected.length === 0) throw new DOMException('', 'NotFoundError');
    const { deviceId } = constraints.video as MediaTrackConstraints;
    const { exact, wanted } = requestedId(deviceId);
    const found = connected.find((camera) => camera.deviceId === wanted);
    if (exact !== undefined && !found) throw new DOMException('', 'OverconstrainedError');
    const track = new FakeTrack((found ?? connected[0]!).deviceId);
    allowed = true;
    tracks.push(track);
    return { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
  }

  const mediaDevices = {
    async getUserMedia(constraints: MediaStreamConstraints) {
      requests.push(constraints);
      if (wait) await new Promise<void>((resolve) => answers.push(resolve));
      return openTrack(constraints);
    },
    /** Sin permiso, el sistema no dice cómo se llaman las cámaras. */
    async enumerateDevices() {
      return [
        { kind: 'audioinput', deviceId: 'mic', label: allowed ? 'Micrófono' : '' },
        ...connected.map(({ deviceId, label }) => ({
          kind: 'videoinput',
          deviceId: allowed ? deviceId : '',
          label: allowed ? label : '',
        })),
      ] as MediaDeviceInfo[];
    },
  } as unknown as MediaDevices;

  return {
    mediaDevices,
    requests,
    tracks,
    /** Las cámaras que siguen encendidas. */
    live: () => tracks.filter((track) => track.readyState === 'live').map((track) => track.deviceId),
    failWith(name: string) {
      error = name;
    },
    remove(deviceId: string) {
      connected = connected.filter((camera) => camera.deviceId !== deviceId);
    },
    /** Contesta a una de las peticiones que esperan, por orden de llegada. */
    answer(index: number) {
      answers[index]!();
    },
  };
}

describe('Elegir la cámara', () => {
  it('no enciende ninguna cámara hasta que se le pide', () => {
    const devices = createFakeDevices();

    createCamera(devices.mediaDevices);

    expect(devices.requests).toEqual([]);
  });

  it('Sin micrófono: pide solo la imagen, a 1280 por 720 y 30 por segundo si se puede', async () => {
    const devices = createFakeDevices();
    const camera = createCamera(devices.mediaDevices);

    await camera.open();
    await camera.open('desk');

    expect(devices.requests).toHaveLength(2);
    for (const { audio, video } of devices.requests) {
      expect(audio ?? false).toBe(false);
      expect(video).toMatchObject({ width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } });
    }
  });

  it('al encenderla, da su imagen, cuál es y los nombres de las conectadas, sin los micrófonos', async () => {
    const devices = createFakeDevices();

    const result = await createCamera(devices.mediaDevices).open();

    expect(result).toEqual({
      status: 'on',
      stream: expect.anything(),
      selected: 'front',
      cameras: [
        { id: 'front', name: 'Cámara integrada' },
        { id: 'desk', name: 'Cámara de mesa' },
      ],
    });
    expect(result.status === 'on' && result.stream.getVideoTracks()).toEqual([devices.tracks[0]]);
  });

  it('Dos cámaras: al elegir la segunda, da su imagen y la primera queda apagada', async () => {
    const devices = createFakeDevices();
    const camera = createCamera(devices.mediaDevices);
    await camera.open();

    const result = await camera.open('desk');

    expect(result).toMatchObject({ status: 'on', selected: 'desk' });
    expect(result.status === 'on' && result.stream.getVideoTracks()).toEqual([devices.tracks[1]]);
    expect(devices.live()).toEqual(['desk']);
  });

  it('al volver a encenderla, recuerda la cámara elegida', async () => {
    const devices = createFakeDevices();
    const camera = createCamera(devices.mediaDevices);
    await camera.open();
    await camera.open('desk');
    camera.close();

    expect(await camera.open()).toMatchObject({ status: 'on', selected: 'desk' });
  });

  it('si la cámara recordada ya no está, enciende otra', async () => {
    const devices = createFakeDevices();
    const camera = createCamera(devices.mediaDevices);
    await camera.open();
    await camera.open('desk');
    camera.close();
    devices.remove('desk');

    expect(await camera.open()).toMatchObject({ status: 'on', selected: 'front' });
  });
});

describe('Apagar la cámara', () => {
  it('Apagarlo: la cámara se apaga', async () => {
    const devices = createFakeDevices();
    const camera = createCamera(devices.mediaDevices);
    await camera.open();
    expect(devices.live()).toEqual(['front']);

    camera.close();

    expect(devices.live()).toEqual([]);
  });

  it('si se apaga mientras se espera el permiso, la cámara que llega tarde se apaga', async () => {
    const devices = createFakeDevices([FRONT, DESK], { wait: true });
    const camera = createCamera(devices.mediaDevices);
    const opening = camera.open();
    camera.close();

    devices.answer(0);

    expect(await opening).toEqual({ status: 'cancelled' });
    expect(devices.tracks).toHaveLength(1);
    expect(devices.live()).toEqual([]);
  });

  it('si se apaga mientras se espera el permiso y se deniega, no cuenta como fallo', async () => {
    const devices = createFakeDevices([FRONT, DESK], { wait: true });
    const camera = createCamera(devices.mediaDevices);
    const opening = camera.open();
    camera.close();
    devices.failWith('NotAllowedError');

    devices.answer(0);

    expect(await opening).toEqual({ status: 'cancelled' });
  });

  it('si se apaga y se enciende otra vez mientras se espera, solo queda encendida la última', async () => {
    const devices = createFakeDevices([FRONT, DESK], { wait: true });
    const camera = createCamera(devices.mediaDevices);
    const first = camera.open();
    camera.close();
    const second = camera.open();

    devices.answer(1);
    expect(await second).toMatchObject({ status: 'on' });
    devices.answer(0);

    expect(await first).toEqual({ status: 'cancelled' });
    expect(devices.tracks.map((track) => track.readyState)).toEqual(['live', 'ended']);
  });
});

describe('Cuando no se puede usar la cámara', () => {
  it.each([
    ['Permiso denegado', 'NotAllowedError', 'denied'],
    ['Sin cámara', 'NotFoundError', 'missing'],
    ['Cámara ocupada por otro programa', 'NotReadableError', 'busy'],
  ])('%s: dice qué pasa', async (_, error, reason) => {
    const devices = createFakeDevices();
    devices.failWith(error);

    const result = await createCamera(devices.mediaDevices).open();

    expect(result).toEqual({ status: 'failed', reason });
  });

  it('Se desconecta: avisa una vez', async () => {
    const devices = createFakeDevices();
    const camera = createCamera(devices.mediaDevices);
    const disconnected = vi.fn();
    camera.onDisconnect(disconnected);
    await camera.open();
    expect(disconnected).not.toHaveBeenCalled();

    devices.tracks[0]!.unplug();

    expect(disconnected).toHaveBeenCalledTimes(1);
  });

  it('apagarla o cambiar a otra no avisa de que se ha desconectado', async () => {
    const devices = createFakeDevices();
    const camera = createCamera(devices.mediaDevices);
    const disconnected = vi.fn();
    camera.onDisconnect(disconnected);

    await camera.open();
    await camera.open('desk');
    camera.close();

    expect(disconnected).not.toHaveBeenCalled();
  });
});
