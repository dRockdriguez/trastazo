#include "FakeHardware.h"
#include "Signals.h"

// Lo que SoundController manda a la página con el afinador.
namespace
{
using namespace trastazo;
using namespace trastazo::fakes;

class SoundTunerTests final : public juce::UnitTest
{
public:
    SoundTunerTests() : juce::UnitTest ("SoundController: afinador", "trastazo") {}

    void runTest() override
    {
        beginTest (utf8 ("setTunerOpen: tunerReading va en cada tick solo con el afinador abierto"));
        {
            FakeMac mac (*this);
            mac.saveUsb();
            const auto& readings = open (mac);
            playString (mac);
            mac.controller->tick();
            expect (readings.empty(), "cerrado");

            mac.send (SetTunerOpen { true });
            playString (mac);
            mac.controller->tick();
            expectEquals (static_cast<int> (readings.size()), 1);
            expect (! readings.empty() && readings.back().hz.has_value()
                    && std::abs (*readings.back().hz - 110.0) < 0.1);
            mac.controller->tick(); // no ha entrado nada más
            expect (readings.size() == 2 && ! readings.back().hz.has_value());

            mac.send (SetTunerOpen { false });
            mac.controller->tick();
            expectEquals (static_cast<int> (readings.size()), 2);
        }

        beginTest (utf8 ("Entrada que falta: con ninguna elegida o desenchufada, hz es null"));
        {
            FakeMac mac (*this);
            const auto& readings = open (mac);
            mac.send (SetTunerOpen { true });
            mac.controller->tick();
            expect (readings.size() == 1 && ! readings.back().hz.has_value(), "sin elegir");

            mac.chooseUsb();
            playString (mac);
            mac.devices.unplugInput (usb);
            mac.devices.changed();
            mac.controller->tick();
            expect (readings.size() == 2 && ! readings.back().hz.has_value(), "desenchufada");
        }

        beginTest (utf8 ("Permiso denegado: hz es null"));
        {
            FakeMac mac (*this);
            mac.saveUsb();
            mac.permission.granted = false;
            const auto& readings = open (mac);
            mac.send (SetTunerOpen { true });
            playString (mac);
            mac.controller->tick();
            expect (readings.size() == 1 && ! readings.back().hz.has_value());
        }
    }

private:
    std::vector<TunerReading> received;

    const std::vector<TunerReading>& open (FakeMac& mac)
    {
        received.clear();
        mac.openApp();
        mac.controller->onTunerReading = [this] (const TunerReading& reading) { received.push_back (reading); };
        return received;
    }

    /** Toca un La2 por la entrada de la interfaz falsa, si hay algo abierto. */
    static void playString (FakeMac& mac)
    {
        if (! mac.devices.current.has_value())
            return;

        auto signal = signals::silence (0.25, 44100.0); // la frecuencia de la interfaz falsa
        signals::pluck (signal, 44100.0, 0.0, 45);
        const auto block = static_cast<std::size_t> (mac.devices.block);
        std::vector<float> left (block), right (block);
        for (std::size_t first = 0; first + block <= signal.size(); first += block)
        {
            const float* const inputs[] { signal.data() + first };
            float* const outputs[] { left.data(), right.data() };
            mac.engine->audioDeviceIOCallbackWithContext (inputs, mac.devices.current->input.isEmpty() ? 0 : 1,
                                                          outputs, 2, mac.devices.block, {});
        }
    }
};

SoundTunerTests soundTunerTests;
}
