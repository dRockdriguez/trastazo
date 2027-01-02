#include "FakeHardware.h"

// Interfaces ASIO en SoundController: la entrada y la salida son del mismo aparato.
namespace
{
using namespace trastazo;
using namespace trastazo::fakes;

const juce::String asio = "Interfaz (ASIO)";
const juce::String otherAsio = "Otra (ASIO)";

class SharedDevicesTests final : public juce::UnitTest
{
public:
    SharedDevicesTests() : juce::UnitTest ("SoundController: interfaces ASIO", "trastazo") {}

    void runTest() override
    {
        testChoosingInput();
        testChoosingOutput();
        testChoosingNormal();
        testUnplugging();
        testChoosingNormalWhileUnplugged();
        testStoppingOnOpen();
    }

private:
    static void connectAsio (FakeMac& mac)
    {
        for (const auto& name : { asio, otherAsio })
        {
            mac.devices.connectedInputs.push_back ({ name, 2, false, true });
            mac.devices.connectedOutputs.push_back ({ name, false, true });
        }
    }

    // Lo que ve el usuario y lo que queda guardado. Vacío si no hay nada elegido.
    void expectChosen (FakeMac& mac, const juce::String& input, const juce::String& output)
    {
        const auto state = mac.state();
        const auto nameOf = [] (const DeviceChoice& choice) { return choice.selected.has_value() ? choice.selected->name : juce::String(); };
        expectEquals (nameOf (state.input), input, "Entrada elegida");
        expectEquals (nameOf (state.output), output, "Salida elegida");

        const auto saved = mac.store.load();
        expectEquals (saved.input.has_value() ? saved.input->device + ", entrada " + juce::String (saved.input->channel + 1) : juce::String(),
                      input, "Entrada guardada");
        expectEquals (saved.output.value_or (juce::String()), output, "Salida guardada");
    }

    void testChoosingInput()
    {
        beginTest (utf8 ("Elegir una entrada ASIO: la salida pasa a ser esa interfaz, y sigue así al volver a abrir la app"));
        {
            FakeMac mac (*this);
            connectAsio (mac);
            mac.openApp();
            mac.chooseInput (usb + ", entrada 1");
            mac.chooseOutput (headphones);
            mac.send (SetListening { true });
            mac.devices.attempts.clear();

            mac.chooseInput (asio + ", entrada 2");
            expectChosen (mac, asio + ", entrada 2", asio);
            expectEquals (mac.notices(), juce::String());
            expect (mac.state().canListen && ! mac.state().listening);
            mac.expectOpened ({ asio, 1, asio });
            expect (mac.devices.attempts == std::vector { OpenedDevices { asio, 1, asio } }, "Ha intentado abrir otra cosa");
            mac.send (SetListening { true });
            mac.expectSounds (0.4f, { 0.0f, 0.8f });

            mac.openApp();
            expectChosen (mac, asio + ", entrada 2", asio);
            mac.expectOpened ({ asio, 1, asio });
        }
    }

    void testChoosingOutput()
    {
        beginTest (utf8 ("Elegir una salida ASIO que no es la de la entrada: la entrada pasa a ser la primera de esa interfaz"));
        {
            FakeMac mac (*this);
            connectAsio (mac);
            mac.openApp();
            mac.chooseOutput (asio);
            expectChosen (mac, asio + ", entrada 1", asio);
            expectEquals (mac.notices(), juce::String());
            mac.expectOpened ({ asio, 0, asio });

            // Con la entrada 2 de una normal, y después de otra interfaz ASIO.
            mac.chooseInput (usb + ", entrada 2");
            for (const auto& device : { asio, otherAsio })
            {
                mac.chooseOutput (device);
                expectChosen (mac, device + ", entrada 1", device);
                expectEquals (mac.notices(), juce::String());
                mac.expectOpened ({ device, 0, device });
                mac.chooseInput (device + ", entrada 2");
            }
        }

        beginTest (utf8 ("Elegir una salida ASIO con la entrada 2 de esa interfaz ya elegida: sigue siendo la 2"));
        {
            FakeMac mac (*this);
            connectAsio (mac);
            Settings settings;
            settings.input = SavedInput { asio, 1 };
            mac.store.save (settings);
            mac.openApp();
            for (int i = 0; i < 2; ++i)
            {
                mac.chooseOutput (asio);
                expectChosen (mac, asio + ", entrada 2", asio);
                mac.expectOpened ({ asio, 1, asio });
            }
        }
    }

    void testChoosingNormal()
    {
        beginTest (utf8 ("Pasar a una salida normal: la entrada ASIO queda sin elegir y avisa de que falta para oír la guitarra"));
        {
            FakeMac mac (*this);
            connectAsio (mac);
            saveAsio (mac);
            mac.openApp();
            mac.send (SetListening { true });
            mac.devices.attempts.clear();

            mac.chooseOutput (headphones);
            expectChosen (mac, {}, headphones);
            expectEquals (mac.notices(), juce::String ("chooseInput"));
            mac.expectOnlyOutput (headphones);
            expect (mac.devices.attempts == std::vector { onlyOutput (headphones) }, "Ha intentado abrir otra cosa");

            mac.openApp();
            expectChosen (mac, {}, headphones);
        }

        beginTest (utf8 ("Pasar a una entrada normal: la salida ASIO queda sin elegir, avisa de que falta y no se abre nada"));
        {
            FakeMac mac (*this);
            connectAsio (mac);
            saveAsio (mac);
            mac.openApp();
            mac.send (SetListening { true });
            mac.devices.attempts.clear();

            mac.chooseInput (usb + ", entrada 2");
            expectChosen (mac, usb + ", entrada 2", {});
            expectEquals (mac.notices(), juce::String ("chooseOutput"));
            expect (! mac.state().canListen && ! mac.state().listening);
            expect (! mac.devices.current.has_value(), "Hay algo abierto sin salida");
            expect (mac.devices.attempts.empty(), "Ha intentado abrir un aparato");
        }
    }

    void testUnplugging()
    {
        beginTest (utf8 ("Desenchufar la interfaz ASIO mientras se toca: dice qué falta, apaga la guitarra y no abre otra; al volver la recupera apagada"));
        {
            FakeMac mac (*this);
            connectAsio (mac);
            mac.openApp();
            mac.chooseInput (asio + ", entrada 2");
            mac.send (SetListening { true });
            const auto inputs = mac.devices.connectedInputs;
            const auto outputs = mac.devices.connectedOutputs;
            mac.devices.attempts.clear();

            mac.devices.unplugInput (asio);
            mac.devices.unplugOutput (asio);
            mac.devices.changed();
            expectChosen (mac, asio + ", entrada 2", asio);
            expectEquals (mac.notices(), "inputMissing " + asio + ", outputMissing " + asio);
            expect (! mac.state().canListen && ! mac.state().listening);
            expect (! mac.devices.current.has_value(), "Sigue abierta");
            expect (mac.devices.attempts.empty(), "Ha intentado abrir otro aparato");

            mac.devices.connectedInputs = inputs;
            mac.devices.connectedOutputs = outputs;
            mac.devices.changed();
            expectEquals (mac.notices(), juce::String());
            expect (mac.state().canListen && ! mac.state().listening);
            mac.expectOpened ({ asio, 1, asio });
            mac.send (SetListening { true });
            mac.expectSounds (0.4f, { 0.0f, 0.8f });
        }
    }

    void testChoosingNormalWhileUnplugged()
    {
        for (const auto choosesOutput : { true, false })
        {
            beginTest (utf8 (choosesOutput ? "Con la interfaz ASIO desenchufada, elegir una salida normal deja la entrada sin elegir"
                                           : "Con la interfaz ASIO desenchufada, elegir una entrada normal deja la salida sin elegir"));
            FakeMac mac (*this);
            saveAsio (mac);
            mac.openApp();

            if (choosesOutput)
            {
                mac.chooseOutput (headphones);
                expectChosen (mac, {}, headphones);
                expectEquals (mac.notices(), juce::String ("chooseInput"));
            }
            else
            {
                mac.chooseInput (usb + ", entrada 2");
                expectChosen (mac, usb + ", entrada 2", {});
                expectEquals (mac.notices(), juce::String ("chooseOutput"));
            }
        }
    }

    void testStoppingOnOpen()
    {
        beginTest (utf8 ("La interfaz ASIO se para nada más abrirse: dice que falla y no la abre otra vez solo con la salida"));
        FakeMac mac (*this);
        connectAsio (mac);
        saveAsio (mac);
        mac.devices.dyingOutput = asio;
        mac.openApp();
        expect (mac.devices.attempts == std::vector { OpenedDevices { asio, 1, asio } }, "La ha abierto otra vez");
        expectEquals (mac.notices(), "deviceFailed " + asio);
        expect (! mac.devices.current.has_value(), "Sigue abierta");
    }

    // Como si ya se hubiera elegido otro día.
    static void saveAsio (FakeMac& mac)
    {
        Settings settings;
        settings.input = SavedInput { asio, 1 };
        settings.output = asio;
        mac.store.save (settings);
    }
};

SharedDevicesTests sharedDevicesTests;
}
