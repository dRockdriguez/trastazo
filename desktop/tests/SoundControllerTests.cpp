#include "FakeHardware.h"

// Lo demás de SoundController: respuestas a la página, volumen, panel, nivel y medidas.
namespace
{
using namespace trastazo;
using namespace trastazo::fakes;

const juce::String tone = "AudioUnit:tone";
const juce::String echo = "VST3:echo";

class SoundControllerTests final : public juce::UnitTest
{
public:
    SoundControllerTests() : juce::UnitTest ("SoundController: volumen, nivel y medidas", "trastazo") {}

    void runTest() override
    {
        testAnswers();
        testVolumeAndPanel();
        testLevel();
        testAudioClock();
        testMeasurements();
    }

private:
    void testAnswers()
    {
        beginTest (utf8 ("Las órdenes responden con el estado aunque no cambie; volumen, panel e imágenes, no"));
        {
            FakeMac mac (*this);
            mac.openApp();
            const auto answers = [&mac] (const SoundCommand& command)
            {
                mac.sent.clear();
                mac.send (command);
                return ! mac.sent.empty();
            };

            expect (answers (Ready {}), "ready");
            expect (answers (SetGuitarOn { true }), "setGuitarOn");
            expect (! mac.state().guitarOn, "Se enciende sin entrada ni salida");
            expect (answers (OpenPluginWindow {}), "openPluginWindow");
            expect (answers (SelectPlugin { std::nullopt }), "selectPlugin");
            expect (! answers (SetVolume { 30 }), "setVolume");
            expect (! answers (SetTracksPanelOpen { false }), "setTracksPanelOpen");
            expect (! answers (ReportFrames { 60, 1000.0, 0 }), "reportFrames");
        }
    }

    void testVolumeAndPanel()
    {
        beginTest (utf8 ("El volumen se ajusta al margen de 0 a 100 y cambia lo que suena"));
        {
            FakeMac mac (*this);
            mac.saveUsb();
            mac.openApp();
            mac.send (SetGuitarOn { true });
            mac.expectSounds (0.4f);

            mac.send (SetVolume { 150 });
            expectEquals (mac.state().volume, 100);
            mac.expectSounds (0.8f);
            mac.send (SetVolume { 25 });
            expectEquals (mac.state().volume, 25);
            mac.expectSounds (0.2f);
            mac.send (SetVolume { -5 });
            expectEquals (mac.state().volume, 0);
            mac.expectSounds (0.0f);
        }

        beginTest (utf8 ("El volumen se guarda medio segundo después del último cambio"));
        {
            FakeMac mac (*this);
            mac.openApp();
            const auto tickAt = [&mac] (double seconds)
            {
                mac.now = 1000.0 + seconds;
                mac.controller->tick();
                return mac.store.load().volume;
            };

            mac.send (SetVolume { 80 });
            expectEquals (tickAt (0.4), 50);
            mac.send (SetVolume { 70 });
            expectEquals (tickAt (0.6), 50);
            expectEquals (tickAt (0.88), 50);
            expectEquals (tickAt (0.92), 70);
        }

        beginTest (utf8 ("Volver a abrirla: el volumen y el panel están como se dejaron, aunque se cierre enseguida"));
        {
            FakeMac mac (*this);
            mac.saveUsb();
            mac.openApp();
            expect (mac.state().tracksPanelOpen);
            mac.send (SetTracksPanelOpen { false });
            expect (! mac.state().tracksPanelOpen);
            expect (! mac.store.load().tracksPanelOpen, "El panel no se guarda al cambiarlo");
            mac.send (SetVolume { 80 });

            mac.openApp();
            expectEquals (mac.state().volume, 80);
            expect (! mac.state().tracksPanelOpen);
            mac.send (SetGuitarOn { true });
            mac.expectSounds (0.64f);
        }

        beginTest (utf8 ("Ajustes ilegibles: la app se abre como la primera vez"));
        {
            FakeMac mac (*this);
            mac.settingsFile.replaceWithText ("{ \"input\": ");
            mac.openApp();
            expectEquals (mac.notices(), juce::String ("chooseDevices"));
            expectEquals (mac.state().volume, 50);
            expect (mac.state().tracksPanelOpen);
        }
    }

    void testLevel()
    {
        beginTest (utf8 ("Tocar con la guitarra apagada: el nivel sube y baja, en cada tick, al menos 30 veces en 2 segundos"));
        {
            FakeMac mac (*this);
            mac.openApp();
            tick (mac);
            expect (mac.levels.empty(), "Manda el nivel sin entrada abierta");

            mac.chooseUsb();
            mac.levels.clear();
            for (const auto guitar : { 0.8f, 0.3f, 0.0f })
            {
                mac.expectSounds (0.0f, { guitar });
                tick (mac);
                expect (! mac.levels.empty());
                if (! mac.levels.empty())
                    expectWithinAbsoluteError (mac.levels.back(), guitar, 0.001f);
            }
            expectEquals (static_cast<int> (mac.levels.size()), 3);

            mac.levels.clear();
            for (const auto end = mac.now + 2.0; mac.now + 0.06 <= end;)
                tick (mac);
            expectGreaterOrEqual (static_cast<int> (mac.levels.size()), 30);
        }

        beginTest (utf8 ("El nivel es el de antes del plugin y del volumen"));
        {
            FakeMac mac (*this);
            mac.plugins.installed = { { tone, "ToneGrid", "AudioUnit", 0.5f, {}, true } };
            mac.saveUsb();
            mac.openApp();
            mac.choosePlugin (tone);
            mac.send (SetVolume { 0 });
            mac.send (SetGuitarOn { true });
            mac.expectSounds (0.0f);
            tick (mac);
            expect (! mac.levels.empty());
            if (! mac.levels.empty())
                expectWithinAbsoluteError (mac.levels.back(), 0.8f, 0.001f);
        }

        beginTest (utf8 ("Al cerrarse la entrada, el nivel termina en 0"));
        {
            FakeMac mac (*this);
            mac.saveUsb();
            mac.openApp();
            mac.play ({ 0.8f });
            tick (mac);
            mac.play ({ 0.8f });
            mac.levels.clear();
            mac.devices.unplugInput (usb);
            mac.devices.changed();
            tick (mac);
            expectEquals (static_cast<int> (mac.levels.size()), 1);
            expect (! mac.levels.empty() && juce::exactlyEqual (mac.levels.back(), 0.0f), utf8 ("El último nivel no es 0"));
            tick (mac);
            expectEquals (static_cast<int> (mac.levels.size()), 1, "Sigue mandando el nivel");
        }
    }

    void testAudioClock()
    {
        beginTest (utf8 ("El reloj se manda en cada tick, con y sin aparato, sin mandar el estado"));
        {
            FakeMac mac (*this);
            mac.openApp();
            mac.sent.clear();
            mac.audioClock = 20.0;
            expectClock (mac, 20.0, 0.0, false);
            mac.audioClock = 20.06;
            expectClock (mac, 20.06, 0.0, false);
            expect (mac.sent.empty(), "El reloj provoca un estado");

            // 441 muestras de latencia y un bloque de 64, a 44100 Hz.
            const auto lead = 0.010 + 64.0 / 44100.0 + 0.030;
            mac.chooseUsb();
            mac.playBlock ({ 0.8f });
            expectClock (mac, 20.06, lead, true);
            mac.audioClock = 20.061;
            expectClock (mac, 20.061, lead, true);

            mac.devices.unplugInput (usb);
            mac.devices.unplugOutput (usb);
            mac.devices.changed();
            mac.audioClock = 30.061;
            expectClock (mac, 30.061, 0.0, false);
        }
    }

    void expectClock (FakeMac& mac, double seconds, double lead, bool running)
    {
        mac.clocks.clear();
        tick (mac);
        expectEquals (static_cast<int> (mac.clocks.size()), 1, "Relojes por tick");
        if (mac.clocks.empty())
            return;

        expectWithinAbsoluteError (mac.clocks.back().seconds, seconds, 1.0e-6);
        expectWithinAbsoluteError (mac.clocks.back().lead, lead, 1.0e-6);
        expect (mac.clocks.back().running == running, "El reloj no dice bien si hay una salida abierta");
    }

    void testMeasurements()
    {
        beginTest (utf8 ("Las medidas llevan segundos de canción, imágenes por segundo, lentas, cortes, interfaz y plugin, y vuelven a cero"));
        {
            FakeMac mac (*this);
            measuringApp (mac);
            // 35400 imágenes en 300 segundos: 118 por segundo.
            for (int i = 0; i < 100; ++i)
            {
                mac.send (ReportFrames { 200, 2000.0, 0 });
                mac.send (ReportFrames { 154, 1000.0, i < 37 ? 1 : 0 });
            }
            mac.devices.xRuns += 21;
            playLate (mac, 2);

            auto text = mac.controller->takeMeasurements();
            for (const auto* number : { "300", "118", "37", "23" })
                expect (hasNumber (text, number), juce::String ("Falta ") + number + " en: " + text);
            expect (text.contains (usb), "Falta la interfaz en: " + text);
            expect (text.contains ("ToneGrid"), "Falta el plugin en: " + text);

            for (int i = 0; i < 10; ++i)
                mac.send (ReportFrames { 61, 1000.0, i < 4 ? 1 : 0 });
            mac.devices.xRuns += 12;
            playLate (mac, 1);
            text = mac.controller->takeMeasurements();
            for (const auto* number : { "10", "61", "4", "13" })
                expect (hasNumber (text, number), juce::String ("Falta ") + number + " en: " + text);

            text = mac.controller->takeMeasurements();
            expect (hasNumber (text, "0"), text);
            for (const auto* number : { "10", "61", "13" })
                expect (! hasNumber (text, number), juce::String ("Sobra ") + number + " en: " + text);
            expect (! text.containsIgnoreCase ("nan") && ! text.containsIgnoreCase ("inf"), text);
        }

        beginTest (utf8 ("Los cortes solo cuentan con la guitarra encendida"));
        {
            FakeMac mac (*this);
            measuringApp (mac);
            mac.devices.xRuns += 11;
            playLate (mac, 1);
            mac.send (SetGuitarOn { false });
            mac.devices.xRuns += 100;
            playLate (mac, 5);
            tick (mac);
            mac.send (SetGuitarOn { true });
            mac.devices.xRuns += 14;
            playLate (mac, 3);
            mac.send (SetGuitarOn { false });
            mac.devices.xRuns += 200;

            const auto text = mac.controller->takeMeasurements();
            expect (hasNumber (text, "29"), "Se esperaban 29 cortes en: " + text);
        }

        beginTest (utf8 ("Cambiar de entrada, de salida o de plugin pone las medidas a cero"));
        {
            const std::vector<std::function<void (FakeMac&)>> changes {
                [] (FakeMac& mac) { mac.chooseInput (mic); },
                [] (FakeMac& mac) { mac.chooseOutput (headphones); },
                [] (FakeMac& mac) { mac.choosePlugin (echo); },
                [] (FakeMac& mac) { mac.send (SelectPlugin { std::nullopt }); }
            };

            for (const auto& change : changes)
            {
                FakeMac mac (*this);
                measuringApp (mac);
                mac.send (ReportFrames { 35400, 300000.0, 37 });
                mac.devices.xRuns += 21;
                playLate (mac, 2);
                change (mac);
                mac.send (SetGuitarOn { true });
                mac.devices.xRuns += 16;
                playLate (mac, 1);

                const auto text = mac.controller->takeMeasurements();
                expect (hasNumber (text, "17"), "Se esperaban 17 cortes en: " + text);
                for (const auto* number : { "300", "118", "37" })
                    expect (! hasNumber (text, number), juce::String ("Sobra ") + number + " en: " + text);
            }
        }
    }

    static void measuringApp (FakeMac& mac)
    {
        mac.plugins.installed = { { tone, "ToneGrid", "AudioUnit", 0.5f, {}, true }, { echo, "Eco", "VST3", 0.25f, {}, true } };
        mac.saveUsb();
        mac.openApp();
        mac.choosePlugin (tone);
        mac.send (SetGuitarOn { true });
    }

    static void tick (FakeMac& mac)
    {
        mac.now += 0.06;
        mac.controller->tick();
    }

    // Bloques que tardan un segundo cada uno, mucho más de lo que duran.
    static void playLate (FakeMac& mac, int blocks)
    {
        mac.audioCost = 1.0;
        for (int i = 0; i < blocks; ++i)
            mac.playBlock ({ 0.8f });
        mac.audioCost = 0.0;
    }

    // Busca el número entero suelto, con o sin decimales a cero: 118 vale por 118,0, pero no por 1180 ni 0,118.
    static bool hasNumber (const juce::String& text, const juce::String& number)
    {
        const auto isDigit = [] (juce::juce_wchar character) { return character >= '0' && character <= '9'; };
        for (int start = text.indexOf (number); start >= 0; start = text.indexOf (start + 1, number))
        {
            const auto end = start + number.length();
            const auto afterDecimalPoint = start > 1 && (text[start - 1] == '.' || text[start - 1] == ',') && isDigit (text[start - 2]);
            auto rest = end;
            if ((text[rest] == '.' || text[rest] == ',') && isDigit (text[rest + 1]))
                for (++rest; text[rest] == '0';)
                    ++rest;
            if (! (start > 0 && isDigit (text[start - 1])) && ! afterDecimalPoint && ! isDigit (text[rest]))
                return true;
        }
        return false;
    }
};

SoundControllerTests soundControllerTests;
}
