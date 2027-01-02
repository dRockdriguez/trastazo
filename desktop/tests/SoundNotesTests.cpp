#include "FakeHardware.h"
#include "Signals.h"

// Lo que SoundController hace con las notas que hay que comprobar.
namespace
{
using namespace trastazo;
using namespace trastazo::fakes;

const std::vector<int> standard { 40, 45, 50, 55, 59, 64 };

class SoundNotesTests final : public juce::UnitTest
{
public:
    SoundNotesTests() : juce::UnitTest (utf8 ("SoundController: comprobación de notas"), "trastazo") {}

    void runTest() override
    {
        const SetCheckedNotes oneNote { 3, standard, { { 1.0, { 45 } } } };
        const LoadSong song { 4.0, {}, {} };

        beginTest (utf8 ("Con la guitarra encendida, las marcas llegan con su target"));
        {
            FakeMac mac (*this);
            start (mac, true);
            mac.send (song);
            mac.send (oneNote);
            playNote (mac);
            expect (mac.messages.arrived.wait (5000));
            mac.messages.deliver();
            expectEquals (static_cast<int> (mac.marks.size()), 1);
            if (mac.marks.size() == 1)
            {
                expectEquals (mac.marks[0].target, 3);
                expect (mac.marks[0].marks.size() == 1 && mac.marks[0].marks[0].index == 0 && mac.marks[0].marks[0].hit);
            }
        }

        beginTest (utf8 ("Se borra: con `since` al empezar la canción, su primera pasada se comprueba"));
        {
            FakeMac mac (*this);
            start (mac, true);
            mac.send (song);
            playNote (mac, 0.0);
            expect (mac.messages.arrived.wait (5000));
            mac.messages.deliver();
            expect (mac.marks.size() == 1 && mac.marks[0].target == 3);
        }

        beginTest (utf8 ("Se borra: lo que suena antes del `since` de setCheckedNotes no se comprueba"));
        {
            FakeMac mac (*this);
            start (mac, true);
            mac.send (song);
            playNote (mac, 2.0); // la nota suena 1 s después de empezar
            expect (! mac.messages.arrived.wait (100));
        }

        beginTest (utf8 ("loadSong vacía las notas que había que comprobar"));
        {
            FakeMac mac (*this);
            start (mac, true);
            mac.send (oneNote);
            mac.send (song);
            playNote (mac);
            expect (! mac.messages.arrived.wait (100));
        }

        beginTest (utf8 ("Con la guitarra apagada no hay marcas"));
        {
            FakeMac mac (*this);
            start (mac, false);
            mac.send (song);
            mac.send (oneNote);
            playNote (mac);
            expect (! mac.messages.arrived.wait (100));
        }

        beginTest (utf8 ("Un resultado que llega con la guitarra ya apagada no se manda"));
        {
            FakeMac mac (*this);
            start (mac, true);
            mac.send (song);
            mac.send (oneNote);
            playNote (mac);
            expect (mac.messages.arrived.wait (5000));
            mac.send (SetListening { false });
            mac.messages.deliver();
            expect (mac.marks.empty());
        }
    }

private:
    static void start (FakeMac& mac, bool guitarOn)
    {
        mac.saveUsb();
        mac.openApp();
        mac.send (SetListening { guitarOn });
    }

    /** Reproduce la canción y toca un La2 en su segundo 1. Con `since`, antes pide comprobar esa nota
        desde `since` segundos después de que empiece la canción. */
    static void playNote (FakeMac& mac, std::optional<double> since = std::nullopt)
    {
        constexpr auto rate = 44100.0; // la de la interfaz falsa
        const auto block = static_cast<std::size_t> (mac.devices.block);
        mac.playBlock ({ 0.0f }); // para saber por dónde va el reloj
        const auto heard = mac.engine->clockState().seconds;
        if (since)
            mac.send (SetCheckedNotes { 3, standard, { { 1.0, { 45 } } }, heard + 0.5 + *since });
        mac.send (SetTransport { heard + 0.5, true, 0.0, {}, std::nullopt, 1.0 });

        auto signal = signals::silence (2.5, rate);
        signals::pluck (signal, rate, 1.5 - static_cast<double> (block) / rate, 45);
        std::vector<float> left (block), right (block);
        for (std::size_t first = 0; first + block <= signal.size(); first += block)
        {
            const float* const inputs[] { signal.data() + first };
            float* const outputs[] { left.data(), right.data() };
            mac.engine->audioDeviceIOCallbackWithContext (inputs, 1, outputs, 2, mac.devices.block, {});
        }
    }
};

SoundNotesTests soundNotesTests;
}
