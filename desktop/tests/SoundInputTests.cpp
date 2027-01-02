#include "FakeHardware.h"

// La entrada única de SoundController: una de audio o una batería MIDI, nunca las dos.
namespace
{
using namespace trastazo;
using namespace trastazo::fakes;

const MidiDevice td07 { "-1001", "TD-07" };
const juce::String tone = "AudioUnit:Effects/aufx,tone,grid";

class SoundInputTests final : public juce::UnitTest
{
public:
    SoundInputTests() : juce::UnitTest ("SoundController: una sola entrada", "trastazo") {}

    void runTest() override
    {
        testOneAtATime();
        testWithoutMicrophone();
        testListening();
        testDrumLevel();
        testRemembered();
        testNotices();
        testScoring();
    }

private:
    /** La app abierta con la interfaz USB elegida y la batería conectada, sin elegir. */
    static void openWithBoth (FakeMac& mac)
    {
        mac.plugins.installed = { { tone, "ToneGrid", "AudioUnit", 0.5f, {}, true } };
        mac.saveUsb();
        mac.midi.connected = { td07 };
        mac.openApp();
    }

    static int drumNotes (FakeMac& mac) { return mac.synths.count (FakeSynths::Call::Kind::noteOn); }

    void testWithoutMicrophone()
    {
        beginTest (utf8 ("Primera vez con batería: no se pide el permiso del micrófono y la salida se abre sola, también al volver a abrir la app"));
        {
            FakeMac mac (*this);
            mac.midi.connected = { td07 };
            mac.openApp();
            mac.chooseOutput (speakers);
            mac.send (SetDrums { td07.id });
            for (int run = 0; run < 2; ++run)
            {
                expectEquals (mac.permission.requests, 0, "Pide el permiso");
                mac.expectOpened (onlyOutput (speakers));
                mac.openApp();
            }
        }

        beginTest (utf8 ("Con batería y una entrada de audio recordada, al abrir la app no se pide el permiso ni se abre esa entrada"));
        {
            FakeMac mac (*this);
            Settings settings;
            settings.inputKind = InputKind::midi;
            settings.input = SavedInput { usb, 0 };
            settings.output = usb;
            settings.drums = SavedDrums { td07.id, td07.name };
            mac.store.save (settings);
            mac.midi.connected = { td07 };
            mac.openApp();
            expectEquals (mac.permission.requests, 0, "Pide el permiso");
            expect (mac.devices.attempts == std::vector { onlyOutput (usb) }, "Ha abierto la entrada");
        }

        beginTest (utf8 ("Con batería, una salida ASIO se abre sola y la entrada de audio guardada no cambia"));
        {
            const juce::String asio = "Interfaz (ASIO)";
            FakeMac mac (*this);
            mac.devices.connectedInputs.push_back ({ asio, 2, false, true });
            mac.devices.connectedOutputs.push_back ({ asio, false, true });
            mac.saveUsb();
            mac.midi.connected = { td07 };
            mac.openApp();
            mac.send (SetDrums { td07.id });
            mac.devices.attempts.clear();

            mac.chooseOutput (asio);
            mac.expectOpened (onlyOutput (asio));
            expect (mac.devices.attempts == std::vector { onlyOutput (asio) }, "Ha intentado abrir otra cosa");
            expect (mac.store.load().input.has_value() && mac.store.load().input->device == usb, "Cambia la entrada de audio");

            // Al volver a la de audio, la salida ASIO no vale con ella.
            mac.chooseInput (usb + ", entrada 1");
            expect (! mac.store.load().output.has_value());
        }
    }

    static void hitSnare (FakeMac& mac)
    {
        mac.midi.hit (38);
        mac.playBlock ({ 0.0f });
    }

    void testListening()
    {
        beginTest (utf8 ("Falta la salida: con una batería, «Escuchar mi instrumento» exige también la salida, y encendido suena la caja"));
        {
            FakeMac mac (*this);
            mac.midi.connected = { td07 };
            mac.openApp();
            mac.send (SetDrums { td07.id });
            expect (! mac.state().canListen, "Deja encender sin salida");
            mac.send (SetListening { true });
            expect (! mac.state().listening, "Se enciende sin salida");

            mac.chooseOutput (speakers);
            expect (mac.state().canListen && ! mac.state().listening);
            mac.send (SetListening { true });
            expect (mac.state().listening);
            hitSnare (mac);
            expectEquals (drumNotes (mac), 1);

            mac.send (SetListening { false });
            expect (! mac.state().listening);
            hitSnare (mac);
            expectEquals (drumNotes (mac), 1);
        }

        beginTest (utf8 ("Con batería: «Mi instrumento» cambia el volumen de los golpes, y al 0 % no se oyen"));
        {
            FakeMac mac (*this);
            openWithBoth (mac);
            mac.send (SetDrums { td07.id });
            mac.send (SetListening { true });
            mac.midi.hit (38);
            const auto half = mac.play ({}).first;
            expect (half > 0.0f);
            mac.send (SetVolume { 100 });
            expectWithinAbsoluteError (mac.play ({}).first, half * 2.0f, half * 0.01f);
            mac.send (SetVolume { 0 });
            expectEquals (mac.play ({}).first, 0.0f);
        }

        beginTest (utf8 ("Cambiar de salida o desconectar la batería apaga «Escuchar mi instrumento», y al volver sigue apagado"));
        {
            FakeMac mac (*this);
            openWithBoth (mac);
            mac.send (SetDrums { td07.id });
            mac.send (SetListening { true });
            mac.chooseOutput (headphones);
            expect (mac.state().canListen && ! mac.state().listening, "Cambiar de salida no lo apaga");

            mac.send (SetListening { true });
            mac.midi.unplug (td07.id);
            expect (! mac.state().canListen && ! mac.state().listening, "Desconectarla no lo apaga");
            mac.midi.plug (td07);
            expect (mac.state().canListen && ! mac.state().listening);

            mac.send (SetListening { true });
            mac.devices.unplugOutput (headphones);
            mac.devices.changed();
            expect (! mac.state().canListen && ! mac.state().listening, "Quedarse sin salida no lo apaga");
        }
    }

    /** El nivel que manda el siguiente `tick`, o -1 si no manda ninguno. */
    static float level (FakeMac& mac)
    {
        mac.levels.clear();
        mac.controller->tick();
        return mac.levels.empty() ? -1.0f : mac.levels.back();
    }

    void testDrumLevel()
    {
        beginTest (utf8 ("Golpe flojo y fuerte: con el botón apagado, el nivel sube con los dos, más con el segundo, y después vuelve a bajar"));
        {
            FakeMac mac (*this);
            mac.midi.connected = { td07 };
            mac.openApp();
            mac.send (SetDrums { td07.id });
            expectEquals (level (mac), 0.0f);

            mac.midi.hit (38, 40);
            expectWithinAbsoluteError (level (mac), 40.0f / 127.0f, 0.001f);
            expectWithinAbsoluteError (level (mac), 40.0f / 127.0f * 0.7f, 0.001f);
            for (int i = 0; i < 30; ++i)
                level (mac);
            expectEquals (level (mac), 0.0f);

            mac.midi.hit (38, 127);
            mac.midi.hit (38, 10); // entre dos envíos cuenta el más fuerte
            expectEquals (level (mac), 1.0f);
            expect (! mac.state().listening);
        }

        beginTest (utf8 ("Con el botón encendido el nivel también se mueve, y un pad sin pieza cuenta"));
        {
            FakeMac mac (*this);
            openWithBoth (mac);
            mac.send (SetDrums { td07.id });
            mac.send (SetListening { true });
            mac.midi.hit (25, 127);
            expectEquals (level (mac), 1.0f);
        }

        beginTest (utf8 ("Al dejar de usarse la batería, el nivel termina en 0"));
        {
            FakeMac mac (*this);
            mac.midi.connected = { td07 };
            mac.openApp();
            mac.send (SetDrums { td07.id });
            mac.midi.hit (38, 127);
            expectEquals (level (mac), 1.0f);
            mac.midi.unplug (td07.id);
            expectEquals (level (mac), 0.0f);
            expectEquals (level (mac), -1.0f, "Sigue mandando el nivel sin entrada");

            // Lo golpeado antes no queda para cuando vuelve.
            mac.midi.plug (td07);
            expectEquals (level (mac), 0.0f);
        }
    }

    /** Como si otro día se hubiera elegido la batería, con la interfaz USB de salida. */
    static void saveDrums (FakeMac& mac)
    {
        Settings settings;
        settings.inputKind = InputKind::midi;
        settings.drums = SavedDrums { td07.id, td07.name };
        settings.output = usb;
        mac.store.save (settings);
    }

    void testRemembered()
    {
        beginTest (utf8 ("Batería que no está al abrir: primero avisa de que «TD-07» no está conectada, y al conectarla se usa con el botón apagado"));
        {
            FakeMac mac (*this);
            saveDrums (mac);
            mac.openApp();
            expectEquals (mac.notices(), juce::String ("inputMissing TD-07"));
            expect (mac.state().drums.selected.has_value() && ! mac.state().drums.connected && ! mac.state().canListen);
            mac.expectOpened (onlyOutput (usb));

            mac.midi.plug (td07);
            expectEquals (mac.notices(), juce::String());
            expect (mac.midi.opened == std::optional (td07.id) && mac.state().canListen && ! mac.state().listening);
        }

        beginTest (utf8 ("Con batería, si falla la salida, volver a elegirla lo intenta otra vez sin cambiar de entrada"));
        {
            FakeMac mac (*this);
            saveDrums (mac);
            mac.midi.connected = { td07 };
            mac.devices.failingOutput = usb;
            mac.openApp();
            expectEquals (mac.notices(), "deviceFailed " + usb);

            mac.devices.failingOutput = {};
            mac.chooseOutput (usb);
            expectEquals (mac.notices(), juce::String());
            expect (mac.state().inputKind == InputKind::midi && mac.state().canListen);
            mac.expectOpened (onlyOutput (usb));
        }
    }

    void testNotices()
    {
        beginTest (utf8 ("Con interfaz: al desconectar la batería no sale ningún aviso"));
        {
            FakeMac mac (*this);
            openWithBoth (mac);
            mac.midi.unplug (td07.id);
            expectEquals (mac.notices(), juce::String());
        }

        beginTest (utf8 ("Con batería: con el permiso denegado y un plugin que falta, desconectar la interfaz de audio no da ningún aviso de esas cosas"));
        {
            FakeMac mac (*this);
            mac.permission.granted = false;
            mac.midi.connected = { td07 };
            mac.saveUsb (SavedPlugin { "no está", "ToneGrid", {} });
            mac.openApp();
            mac.chooseOutput (speakers);
            expectEquals (mac.notices(), juce::String ("permissionDenied, pluginMissing ToneGrid"));

            mac.send (SetDrums { td07.id });
            expectEquals (mac.notices(), juce::String());
            mac.devices.unplugInput (usb);
            mac.devices.changed();
            expectEquals (mac.notices(), juce::String());
        }

        beginTest (utf8 ("Con batería: no sale el aviso de acople"));
        {
            FakeMac mac (*this);
            mac.midi.connected = { td07 };
            mac.openApp();
            mac.chooseInput (mic);
            mac.chooseOutput (speakers);
            expectEquals (mac.notices(), juce::String ("feedbackRisk"));
            mac.send (SetDrums { td07.id });
            expectEquals (mac.notices(), juce::String());
        }
    }

    /** Pone a sonar la canción, toca un pad pasada la mitad y da cuántas marcas llegan. */
    static int marksPlaying (FakeMac& mac)
    {
        mac.playBlock ({ 0.0f }); // para saber por dónde va el reloj
        const auto zero = mac.engine->heardNow() + 0.2;
        mac.send (SetTransport { zero, true, 0.0, {}, std::nullopt, 1.0 });
        const auto playUntil = [&mac] (double time)
        {
            while (mac.engine->heardNow() < time)
                mac.playBlock ({ 0.8f });
        };
        playUntil (zero + 0.5);
        mac.midi.hit (38);
        playUntil (zero + 1.5);
        for (int i = 0; i < 20; ++i)
        {
            mac.messages.arrived.wait (10);
            mac.messages.deliver();
        }
        auto found = 0;
        for (const auto& marks : mac.marks)
            found += static_cast<int> (marks.marks.size() + marks.early.size());
        return found;
    }

    void testScoring()
    {
        const LoadSong song { 4.0, {}, {} };

        beginTest (utf8 ("Batería elegida con pista de guitarra: con el botón encendido no hay marcas, y la canción sigue"));
        {
            FakeMac mac (*this);
            openWithBoth (mac);
            mac.send (SetDrums { td07.id });
            mac.send (SetListening { true });
            mac.send (song);
            mac.send (SetCheckedNotes { 3, { 40, 45, 50, 55, 59, 64 }, { { 0.5, { 45 } } }, 0.0 });
            expectEquals (marksPlaying (mac), 0);
            expect (mac.engine->heardNow() > 1.0);
        }

        beginTest (utf8 ("Otra entrada elegida: con una de audio y la batería enchufada, la pista de batería no tiene marcas"));
        {
            FakeMac mac (*this);
            openWithBoth (mac);
            mac.send (SetDrums { td07.id });
            mac.chooseInput (usb + ", entrada 1");
            mac.send (SetListening { true });
            mac.send (song);
            mac.send (SetCheckedDrums { 4, { { 0.5, Piece::snare } }, 0.0 });
            expectEquals (marksPlaying (mac), 0);
        }
    }

    void testOneAtATime()
    {
        beginTest (utf8 ("Cambiar de entrada: con la guitarra encendida, al elegir la batería la guitarra deja de oírse y de medirse, y el botón queda apagado"));
        {
            FakeMac mac (*this);
            openWithBoth (mac);
            mac.send (SetListening { true });
            mac.expectSounds (0.4f);

            mac.send (SetDrums { td07.id });
            expect (mac.state().inputKind == InputKind::midi);
            expect (! mac.state().listening, "Sigue escuchando");
            mac.expectOpened (onlyOutput (usb));
            expect (mac.midi.opened == std::optional (td07.id), "No abre la batería");
            mac.expectSounds (0.0f);
        }

        beginTest (utf8 ("Cambiar de entrada: al volver a la de audio, los golpes no suenan ni puntúan"));
        {
            FakeMac mac (*this);
            openWithBoth (mac);
            mac.send (SetDrums { td07.id });
            mac.send (SetListening { true });
            mac.chooseInput (usb + ", entrada 1");

            expect (mac.state().inputKind == InputKind::audio);
            expect (! mac.state().listening, "Sigue escuchando");
            expect (! mac.midi.opened.has_value() && ! mac.state().drums.connected, "La batería sigue en uso");
            mac.expectOpened ({ usb, 0, usb });
            mac.send (SetListening { true });
            mac.midi.hit (38);
            mac.playBlock ({ 0.0f });
            expectEquals (drumNotes (mac), 0);
        }

        beginTest (utf8 ("Ida y vuelta: el plugin sigue elegido y el pad conserva su pieza, también al volver a abrir la app"));
        {
            FakeMac mac (*this);
            openWithBoth (mac);
            mac.choosePlugin (tone);
            mac.send (SetDrums { td07.id });
            mac.send (LearnDrumPad { Pad::crash });
            mac.midi.hit (38);
            mac.controller->tick();

            mac.chooseInput (usb + ", entrada 1");
            mac.expectPlugin (tone, PluginStatus::ready);
            mac.send (SetDrums { td07.id });
            expect (mac.store.load().drumPads == std::map<int, Pad> { { 38, Pad::crash } });
            expect (mac.store.load().input.has_value(), "Olvida la entrada de audio");

            mac.openApp();
            expect (mac.state().inputKind == InputKind::midi && mac.state().drums.connected);
            expect (mac.state().input.selected.has_value(), "Olvida la entrada de audio");
            mac.expectPlugin (tone, PluginStatus::ready);
        }

        beginTest (utf8 ("«Copiar medidas» pone como entrada la elegida"));
        {
            FakeMac mac (*this);
            openWithBoth (mac);
            expect (mac.controller->takeMeasurements().contains (usb + ", entrada 1 -> "));
            mac.send (SetDrums { td07.id });
            const auto text = mac.controller->takeMeasurements();
            expect (text.contains ("TD-07 -> " + usb), text);
        }
    }
};

SoundInputTests soundInputTests;
}
