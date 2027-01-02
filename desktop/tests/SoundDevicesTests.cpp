#include "FakeHardware.h"

// Entrada, salida, permiso y acople de SoundController.
namespace
{
using namespace trastazo;
using namespace trastazo::fakes;

class SoundDevicesTests final : public juce::UnitTest
{
public:
    SoundDevicesTests() : juce::UnitTest ("SoundController: aparatos", "trastazo") {}

    void runTest() override
    {
        testChoosing();
        testMissing();
        testOnlyOutput();
        testPermission();
        testFeedback();
    }

private:
    void testChoosing()
    {
        beginTest (utf8 ("Tamaño de bloque: 64 o el admitido siguiente, y sin ninguno mayor, el más grande"));
        {
            expectEquals (chooseBlockSize ({ 32, 64, 128 }), 64);
            expectEquals (chooseBlockSize ({ 128, 256 }), 128);
            expectEquals (chooseBlockSize ({ 16, 32 }), 32);
        }

        beginTest (utf8 ("Primera vez: pide elegir, no abre nada y no suena hasta encender la guitarra"));
        {
            FakeMac mac (*this);
            mac.openApp();
            auto state = mac.state();
            expect (! state.input.selected.has_value() && ! state.input.connected);
            expect (! state.output.selected.has_value() && ! state.output.connected);
            expect (! state.canListen && ! state.listening);
            expectEquals (state.volume, 50);
            expectEquals (mac.notices(), juce::String ("chooseDevices"));
            expect (mac.devices.attempts.empty(), "Ha abierto un aparato sin que se elija");
            expectEquals (mac.permission.requests, 0);

            mac.chooseInput (usb + ", entrada 1");
            state = mac.state();
            expect (state.input.connected && ! state.canListen);
            expectEquals (mac.notices(), juce::String ("chooseOutput"));
            expect (mac.devices.attempts.empty(), "Ha abierto la entrada sin salida");

            mac.chooseOutput (usb);
            state = mac.state();
            expect (state.output.connected && state.canListen && ! state.listening);
            expectEquals (mac.notices(), juce::String());
            mac.expectOpened ({ usb, 0, usb });
            mac.expectSounds (0.0f);

            mac.send (SetListening { true });
            expect (mac.state().listening);
            mac.expectSounds (0.4f);

            mac.send (SetListening { false });
            expect (! mac.state().listening);
            mac.expectSounds (0.0f);
        }

        beginTest (utf8 ("Interfaz con dos entradas: se ven por separado y solo suena la segunda"));
        {
            FakeMac mac (*this);
            mac.openApp();
            const auto options = mac.state().input.options;
            expectEquals (static_cast<int> (options.size()), 3);
            juce::StringArray names, ids;
            for (const auto& option : options)
            {
                names.add (option.name);
                ids.addIfNotAlreadyThere (option.id);
            }
            expectEquals (names.joinIntoString ("|"), usb + ", entrada 1|" + usb + ", entrada 2|" + mic);
            expectEquals (ids.size(), 3, "Hay entradas con el mismo id");
            expectEquals (static_cast<int> (mac.state().output.options.size()), 3);

            mac.chooseInput (usb + ", entrada 2");
            mac.chooseOutput (usb);
            const auto selected = mac.state().input.selected;
            expect (selected.has_value() && selected->id == options[1].id && selected->name == options[1].name);
            mac.send (SetListening { true });
            mac.expectSounds (0.0f, { 0.8f, 0.0f });
            mac.expectSounds (0.4f, { 0.0f, 0.8f });
        }

        beginTest (utf8 ("Interfaz a 44100 Hz: se usa a esa frecuencia y la guitarra suena, con el bloque que admite cada interfaz"));
        {
            FakeMac mac (*this);
            mac.plugins.installed = { { "half", "Mitad", "VST3", 0.5f, {}, true } };
            mac.openApp();
            mac.choosePlugin ("half");
            mac.chooseUsb();
            expectEquals (mac.plugins.instance ("half").preparedRate, 44100.0);
            expectEquals (mac.plugins.instance ("half").preparedBlock, 64);
            mac.send (SetListening { true });
            mac.expectSounds (0.2f);

            mac.devices.supportedBlocks = { 128, 256 };
            mac.chooseOutput (headphones);
            expectEquals (mac.plugins.instance ("half").preparedRate, 44100.0);
            expectEquals (mac.plugins.instance ("half").preparedBlock, 128);
        }

        beginTest (utf8 ("Cambiar de interfaz: la guitarra queda apagada y se puede volver a encender"));
        {
            FakeMac mac (*this);
            mac.openApp();
            mac.chooseUsb();
            mac.send (SetListening { true });
            mac.chooseOutput (headphones);
            expect (! mac.state().listening && mac.state().canListen);
            mac.expectOpened ({ usb, 0, headphones });
            mac.expectSounds (0.0f);

            mac.send (SetListening { true });
            mac.expectSounds (0.4f);
            mac.chooseInput (mic);
            expect (! mac.state().listening && mac.state().canListen);
            mac.expectOpened ({ mic, 0, headphones });
            mac.expectSounds (0.0f);
        }

        beginTest (utf8 ("Una entrada o una salida que no está en la lista se ignora"));
        {
            FakeMac mac (*this);
            mac.openApp();
            mac.chooseUsb();
            mac.send (SetListening { true });
            mac.send (SetInput { "no existe" });
            mac.send (SetOutput { "no existe" });
            expect (mac.state().listening);
            mac.expectOpened ({ usb, 0, usb });
            mac.expectSounds (0.4f);
        }

        beginTest (utf8 ("No se puede abrir: dice qué interfaz es y se puede elegir otra"));
        {
            FakeMac mac (*this);
            mac.devices.failingInput = mic;
            mac.devices.failingOutput = headphones;
            mac.openApp();
            mac.chooseInput (mic);
            mac.chooseOutput (usb);
            expectEquals (mac.notices(), "deviceFailed " + mic);
            mac.expectOnlyOutput (usb);

            mac.chooseInput (usb + ", entrada 1");
            expectEquals (mac.notices(), juce::String());
            expect (mac.state().canListen);

            mac.send (SetListening { true });
            mac.chooseOutput (headphones);
            expectEquals (mac.notices(), "deviceFailed " + headphones);
            expect (! mac.state().canListen && ! mac.state().listening);
            expect (! mac.devices.current.has_value(), "Hay algo abierto sin salida");

            mac.chooseOutput (usb);
            expectEquals (mac.notices(), juce::String());
            mac.expectOpened ({ usb, 0, usb });
        }

        beginTest (utf8 ("Volver a abrirla: la entrada y la salida siguen elegidas y en uso, con la guitarra apagada"));
        {
            FakeMac mac (*this);
            mac.openApp();
            mac.chooseInput (usb + ", entrada 2");
            mac.chooseOutput (headphones);
            mac.send (SetListening { true });
            const auto before = mac.state();
            mac.closeController();
            expect (! mac.devices.current.has_value(), "Los aparatos siguen abiertos");

            mac.openApp();
            const auto after = mac.state();
            mac.expectOpened ({ usb, 1, headphones });
            expect (after.input.selected.has_value() && after.input.selected->id == before.input.selected->id);
            expect (after.output.selected.has_value() && after.output.selected->id == before.output.selected->id);
            expect (after.canListen && ! after.listening);
            expectEquals (mac.notices(), juce::String());
            mac.expectSounds (0.0f, { 0.8f, 0.8f });
        }
    }

    void testMissing()
    {
        beginTest (utf8 ("Abrir la app sin la interfaz: avisa, no abre otra y se puede elegir otra"));
        {
            FakeMac mac (*this);
            mac.saveUsb();
            mac.devices.unplugInput (usb);
            mac.devices.unplugOutput (usb);
            mac.openApp();
            const auto state = mac.state();
            expectEquals (mac.notices(), "inputMissing " + usb + ", outputMissing " + usb);
            expect (state.input.selected.has_value() && state.input.selected->name.contains (usb) && ! state.input.connected);
            expect (state.output.selected.has_value() && state.output.selected->name == usb && ! state.output.connected);
            expect (! state.canListen);
            expect (mac.devices.attempts.empty(), "Ha intentado abrir un aparato");

            mac.chooseInput (mic);
            expectEquals (mac.notices(), "outputMissing " + usb);
            expect (! mac.state().canListen);
            mac.chooseOutput (headphones);
            expectEquals (mac.notices(), juce::String());
            mac.expectOpened ({ mic, 0, headphones });
        }

        beginTest (utf8 ("Desenchufar mientras se toca: apaga la guitarra y dice qué falta; al volver a enchufarla la recupera apagada"));
        {
            FakeMac mac (*this);
            mac.openApp();
            mac.chooseInput (usb + ", entrada 2");
            mac.chooseOutput (usb);
            mac.send (SetListening { true });
            const auto inputs = mac.devices.connectedInputs;
            const auto outputs = mac.devices.connectedOutputs;
            const auto attempts = mac.devices.attempts.size();

            mac.devices.unplugInput (usb);
            mac.devices.unplugOutput (usb);
            mac.devices.changed();
            expectEquals (mac.notices(), "inputMissing " + usb + ", outputMissing " + usb);
            expect (! mac.state().listening && ! mac.state().canListen);
            expectEquals (static_cast<int> (mac.state().input.options.size()), 1);
            expect (! mac.devices.current.has_value(), "Sigue abierta");
            expect (mac.devices.attempts.size() == attempts, "Ha intentado abrir otro aparato");
            mac.send (SetListening { true });
            expect (! mac.state().listening);

            mac.devices.connectedInputs = inputs;
            mac.devices.connectedOutputs = outputs;
            mac.devices.changed();
            expectEquals (mac.notices(), juce::String());
            expect (mac.state().canListen && ! mac.state().listening);
            mac.expectOpened ({ usb, 1, usb });
            mac.expectSounds (0.0f, { 0.0f, 0.8f });
            mac.send (SetListening { true });
            mac.expectSounds (0.4f, { 0.0f, 0.8f });
        }

        beginTest (utf8 ("Desenchufar solo la entrada o solo la salida: dice cuál falta, y sin la entrada la salida sigue sonando"));
        {
            FakeMac mac (*this);
            mac.openApp();
            mac.chooseInput (usb + ", entrada 1");
            mac.chooseOutput (headphones);
            mac.send (SetListening { true });
            const auto inputs = mac.devices.connectedInputs;
            const auto attempts = mac.devices.attempts.size();

            mac.devices.unplugInput (usb);
            mac.devices.changed();
            expectEquals (mac.notices(), "inputMissing " + usb);
            expect (mac.state().output.connected && ! mac.state().listening);
            expect (mac.devices.attempts.size() == attempts + 1, utf8 ("Se corta el sonido más de una vez"));
            mac.expectOnlyOutput (headphones);

            mac.devices.connectedInputs = inputs;
            mac.devices.changed();
            expectEquals (mac.notices(), juce::String());
            mac.expectOpened ({ usb, 0, headphones });
            expect (mac.state().canListen && ! mac.state().listening);
            mac.send (SetListening { true });
            mac.expectSounds (0.4f);
            mac.devices.unplugOutput (headphones);
            mac.devices.changed();
            expectEquals (mac.notices(), "outputMissing " + headphones);
            expect (mac.state().input.connected && ! mac.state().canListen && ! mac.state().listening);
            expect (! mac.devices.current.has_value(), "Hay algo abierto sin salida");
        }

        beginTest (utf8 ("Se desenchufa y vuelve antes del aviso: se abre otra vez, con la guitarra apagada"));
        {
            FakeMac mac (*this);
            mac.openApp();
            mac.chooseUsb();
            mac.send (SetListening { true });
            const auto attempts = mac.devices.attempts.size();
            mac.devices.stopped = true;
            mac.devices.changed();
            expect (mac.devices.attempts.size() == attempts + 1);
            expect (mac.devices.isRunning());
            expect (mac.state().canListen);
            expect (! mac.state().listening);
            expectEquals (mac.notices(), juce::String());
        }

        beginTest (utf8 ("Conectar otro aparato no apaga la guitarra, y sale en la lista"));
        {
            FakeMac mac (*this);
            mac.openApp();
            mac.chooseUsb();
            mac.send (SetListening { true });
            mac.devices.connectedOutputs.push_back ({ "Monitor", false });
            mac.devices.changed();
            expectEquals (mac.state().output.options.back().name, juce::String ("Monitor"));
            expect (mac.state().listening);
            mac.expectSounds (0.4f);
        }
    }

    void testOnlyOutput()
    {
        beginTest (utf8 ("Solo la salida: se abre sin pedir permiso, y el aviso solo dice que falta la entrada"));
        {
            FakeMac mac (*this);
            mac.openApp();
            mac.chooseOutput (speakers);
            for (int run = 0; run < 2; ++run)
            {
                expectEquals (mac.notices(), juce::String ("chooseInput"));
                mac.expectOnlyOutput (speakers);
                expectEquals (mac.permission.requests, 0, "Pide el permiso sin entrada elegida");
                mac.openApp();
            }

            mac.chooseInput (usb + ", entrada 1");
            expectEquals (mac.notices(), juce::String());
            mac.expectOpened ({ usb, 0, speakers });
            mac.send (SetListening { true });
            mac.expectSounds (0.4f);
        }

        beginTest (utf8 ("Cada aviso dice lo que falta: sin entrada elegida y con la salida desenchufada, las dos cosas"));
        {
            FakeMac mac (*this);
            mac.openApp();
            mac.chooseOutput (headphones);
            mac.devices.unplugOutput (headphones);
            mac.devices.changed();
            expectEquals (mac.notices(), "chooseInput, outputMissing " + headphones);
            expect (! mac.devices.current.has_value(), "Sigue abierta");
        }

        beginTest (utf8 ("Abrir la app sin la entrada: avisa, suena por la salida y no pide permiso ni usa otra entrada"));
        {
            FakeMac mac (*this);
            mac.saveUsb();
            mac.devices.unplugInput (usb);
            mac.openApp();
            expectEquals (mac.notices(), "inputMissing " + usb);
            mac.expectOnlyOutput (usb);
            expectEquals (mac.permission.requests, 0, "Pide el permiso sin la entrada conectada");
            expect (mac.devices.attempts == std::vector { onlyOutput (usb) }, "Ha intentado abrir otra cosa");
        }

        beginTest (utf8 ("No se puede abrir la entrada: no se reintenta hasta que se vuelve a enchufar"));
        {
            FakeMac mac (*this);
            mac.devices.failingInput = usb;
            mac.saveUsb();
            mac.openApp();
            expectEquals (mac.notices(), "deviceFailed " + usb);
            mac.expectOnlyOutput (usb);
            expectNoMoreAttempts (mac);

            const auto inputs = mac.devices.connectedInputs;
            mac.devices.unplugInput (usb);
            mac.devices.changed();
            expectEquals (mac.notices(), "inputMissing " + usb);
            mac.expectOnlyOutput (usb);

            mac.devices.failingInput = {};
            mac.devices.connectedInputs = inputs;
            mac.devices.changed();
            expectEquals (mac.notices(), juce::String());
            mac.expectOpened ({ usb, 0, usb });
            expect (mac.state().canListen);
        }

        beginTest (utf8 ("Reabrir no se repite sin fin: ni si la entrada se para al abrirse ni si los aparatos avisan mientras se abren"));
        {
            for (const auto dies : { false, true })
            {
                FakeMac mac (*this);
                mac.devices.changesWhileOpening = true;
                (dies ? mac.devices.dyingInput : mac.devices.failingInput) = usb;
                mac.saveUsb();
                mac.openApp();
                expectEquals (mac.notices(), "deviceFailed " + usb);
                mac.expectOnlyOutput (usb);
                expectNoMoreAttempts (mac);
            }
        }

        beginTest (utf8 ("Reabrir no se repite sin fin: si también se para la salida, se deja cerrada y se avisa"));
        {
            FakeMac mac (*this);
            mac.devices.changesWhileOpening = true;
            mac.devices.dyingOutput = headphones;
            mac.openApp();
            mac.chooseOutput (headphones);
            expectEquals (mac.notices(), "chooseInput, deviceFailed " + headphones);
            expect (! mac.devices.current.has_value(), "Sigue abierta");
            expectNoMoreAttempts (mac);

            mac.chooseInput (usb + ", entrada 1");
            expect (mac.notices().contains ("deviceFailed " + headphones), "No avisa de la salida: " + mac.notices());
            expect (! mac.devices.current.has_value(), "Sigue abierta");
            expect (! mac.state().canListen);
            expectNoMoreAttempts (mac);
        }

        beginTest (utf8 ("Se para lo abierto y la entrada ya no se deja abrir: sigue la salida, que se recupera si se para otra vez"));
        {
            FakeMac mac (*this);
            mac.saveUsb();
            mac.openApp();
            mac.send (SetListening { true });
            mac.devices.failingInput = usb;
            mac.devices.stopped = true;
            mac.devices.changed();
            expectEquals (mac.notices(), "deviceFailed " + usb);
            mac.expectOnlyOutput (usb);

            const auto attempts = mac.devices.attempts.size();
            mac.devices.stopped = true;
            mac.devices.changed();
            expect (mac.devices.isRunning(), "No recupera la salida");
            expect (mac.devices.attempts.size() == attempts + 1, "Reintenta la entrada que ha fallado");
            mac.expectOnlyOutput (usb);
        }
    }

    // Que los aparatos avisen de un cambio que no afecta a los elegidos no corta el sonido.
    void expectNoMoreAttempts (FakeMac& mac)
    {
        const auto attempts = mac.devices.attempts.size();
        expect (attempts < 10, utf8 ("Se abre demasiadas veces: ") + juce::String (static_cast<int> (attempts)));
        for (int i = 0; i < 3; ++i)
            mac.devices.changed();
        expect (mac.devices.attempts.size() == attempts, "Reintenta en cada aviso");
    }

    void testPermission()
    {
        beginTest (utf8 ("Permiso denegado al elegir y al abrir la app: avisa, no deja encender la guitarra y suena por la salida"));
        {
            FakeMac mac (*this);
            mac.permission.granted = false;
            mac.openApp();
            mac.chooseUsb();
            for (int run = 0; run < 2; ++run)
            {
                expectEquals (mac.notices(), juce::String ("permissionDenied"));
                mac.expectOnlyOutput (usb);
                expectNoMoreAttempts (mac);
                expect (neverOpenedInput (mac), "Ha abierto la entrada sin permiso");
                mac.openApp();
            }
        }

        beginTest (utf8 ("El permiso responde más tarde: hasta entonces suena solo la salida, y después se abre lo último elegido"));
        {
            FakeMac mac (*this);
            mac.permission.answersLater = true;
            mac.openApp();
            mac.chooseUsb();
            expect (mac.permission.requests > 0, "No ha pedido el permiso");
            expectEquals (mac.notices(), juce::String());
            mac.expectOnlyOutput (usb);
            expectNoMoreAttempts (mac);

            mac.chooseInput (mic);
            mac.chooseOutput (headphones);
            mac.expectOnlyOutput (headphones);
            expect (neverOpenedInput (mac), "Ha abierto la entrada sin permiso");
            expectEquals (mac.permission.requests, 1, "Pide el permiso otra vez mientras espera");

            mac.devices.attempts.clear();
            mac.permission.answerAll();
            mac.expectOpened ({ mic, 0, headphones });
            expect (mac.devices.attempts == std::vector { OpenedDevices { mic, 0, headphones } }, utf8 ("Ha abierto algo más"));
            expect (mac.state().canListen && ! mac.state().listening);
            expectEquals (mac.notices(), juce::String());
        }

        beginTest (utf8 ("El permiso llega con la interfaz ya desenchufada: avisa de que falta y no abre otra"));
        {
            FakeMac mac (*this);
            mac.permission.answersLater = true;
            mac.openApp();
            mac.chooseUsb();
            mac.devices.unplugInput (usb);
            mac.devices.unplugOutput (usb);
            mac.devices.changed();
            mac.permission.answerAll();
            expect (! mac.devices.current.has_value());
            expect (! mac.state().canListen);
            expectEquals (mac.notices(), "inputMissing " + usb + ", outputMissing " + usb);
        }

        beginTest (utf8 ("Cerrar la app con el permiso sin responder no falla ni abre nada después"));
        {
            FakeMac mac (*this);
            mac.permission.answersLater = true;
            mac.openApp();
            mac.chooseUsb();
            mac.closeController();
            const auto messages = mac.sent.size();
            const auto attempts = mac.devices.attempts.size();
            expect (! mac.devices.current.has_value(), "La salida sigue abierta");
            mac.permission.answerAll();
            expect (mac.devices.attempts.size() == attempts, "Ha abierto un aparato con la app cerrada");
            expect (mac.sent.size() == messages);
        }
    }

    static bool neverOpenedInput (const FakeMac& mac)
    {
        const auto& attempts = mac.devices.attempts;
        return std::all_of (attempts.begin(), attempts.end(), [] (const auto& attempt) { return attempt.input.isEmpty(); });
    }

    void testFeedback()
    {
        beginTest (utf8 ("El aviso de acople depende de lo elegido: sale mientras se pide el permiso, y no con solo los altavoces"));
        {
            FakeMac mac (*this);
            mac.permission.answersLater = true;
            mac.openApp();
            mac.chooseOutput (speakers);
            expectEquals (mac.notices(), juce::String ("chooseInput"));
            mac.chooseInput (mic);
            expectEquals (mac.notices(), juce::String ("feedbackRisk"));
        }

        beginTest (utf8 ("Micrófono y altavoces del Mac: avisa con la guitarra apagada y deja encenderla; con otras combinaciones, no"));
        {
            FakeMac mac (*this);
            mac.openApp();
            mac.chooseInput (mic);
            mac.chooseOutput (speakers);
            expectEquals (mac.notices(), juce::String ("feedbackRisk"));
            expect (mac.state().canListen && ! mac.state().listening);
            mac.send (SetListening { true });
            expect (mac.state().listening);
            expectEquals (mac.notices(), juce::String ("feedbackRisk"));

            mac.chooseOutput (headphones);
            expectEquals (mac.notices(), juce::String());
            mac.chooseOutput (speakers);
            expectEquals (mac.notices(), juce::String ("feedbackRisk"));
            mac.chooseOutput (usb);
            expectEquals (mac.notices(), juce::String());
            mac.chooseOutput (speakers);
            mac.chooseInput (usb + ", entrada 1");
            expectEquals (mac.notices(), juce::String());
        }
    }
};

SoundDevicesTests soundDevicesTests;
}
