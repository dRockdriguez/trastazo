#include "FakeHardware.h"

#include <algorithm>
#include <cmath>

// Lo demás de SoundController: respuestas a la página, canción, volúmenes, panel, nivel y medidas.
namespace
{
using namespace trastazo;
using namespace trastazo::fakes;

const juce::String tone = "AudioUnit:tone";
const juce::String echo = "VST3:echo";

class SoundControllerTests final : public juce::UnitTest
{
public:
    SoundControllerTests() : juce::UnitTest (utf8 ("SoundController: canción, volúmenes, nivel y medidas"), "trastazo") {}

    void runTest() override
    {
        testAnswers();
        testVolumeAndPanel();
        testSongOrders();
        testSongVolumes();
        testLevel();
        testAudioClock();
        testMeasurements();
    }

private:
    void testAnswers()
    {
        beginTest (utf8 ("Las órdenes responden con el estado aunque no cambie; volúmenes, separación, panel, imágenes y canción, no"));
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
            expect (answers (SetListening { true }), "setListening");
            expect (! mac.state().listening, "Se enciende sin entrada ni salida");
            expect (answers (OpenPluginWindow {}), "openPluginWindow");
            expect (answers (SelectPlugin { std::nullopt }), "selectPlugin");
            expect (! answers (SetVolume { 30 }), "setVolume");
            expect (! answers (SetNoteSpacing { 180 }), "setNoteSpacing");
            expect (! answers (SetTracksPanelOpen { false }), "setTracksPanelOpen");
            expect (! answers (ReportFrames { 60, 1000.0, 0 }), "reportFrames");
            expect (! answers (bassAndDrums()), "loadSong");
            expect (! answers (SetTransport { 0.0, true, 0.0, {}, std::nullopt, 1.0 }), "setTransport");
            expect (! answers (SetMasterVolume { 30 }), "setMasterVolume");
            expect (! answers (SetMetronomeVolume { 30 }), "setMetronomeVolume");
            expect (! answers (SetMetronomeOn { false }), "setMetronomeOn");
            expect (! answers (SetTrackVolume { 0, 30 }), "setTrackVolume");
            expect (! answers (SetTrackEnabled { 0, false }), "setTrackEnabled");
        }
    }

    void testVolumeAndPanel()
    {
        beginTest (utf8 ("El volumen se ajusta al margen de 0 a 100 y cambia lo que suena"));
        {
            FakeMac mac (*this);
            mac.saveUsb();
            mac.openApp();
            mac.send (SetListening { true });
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
            mac.send (SetListening { true });
            mac.expectSounds (0.64f);
        }

        beginTest (utf8 ("La separación se ajusta al margen de 100 a 200, sale en el estado y se guarda al cambiarla"));
        {
            FakeMac mac (*this);
            mac.openApp();
            expectEquals (mac.state().noteSpacing, 150);
            for (const auto& [spacing, expected] : { std::pair (180, 180), std::pair (90, 100), std::pair (250, 200) })
            {
                mac.send (SetNoteSpacing { spacing });
                expectEquals (mac.state().noteSpacing, expected);
                mac.now += 1.0;
                mac.controller->tick();
                expectEquals (mac.store.load().noteSpacing, expected, "No se guarda");
            }
        }

        beginTest (utf8 ("La separación no se guarda en cada movimiento, sino medio segundo después del último"));
        {
            FakeMac mac (*this);
            mac.openApp();
            mac.send (SetNoteSpacing { 160 });
            expectEquals (savedAt (mac, 0.3).noteSpacing, 150);
            mac.send (SetNoteSpacing { 180 });
            expectEquals (savedAt (mac, 0.6).noteSpacing, 150, "Se guarda sin esperar al último movimiento");
            expectEquals (savedAt (mac, 0.78).noteSpacing, 150, "Se guarda antes de tiempo");
            expectEquals (savedAt (mac, 0.82).noteSpacing, 180, "No se guarda");
        }

        beginTest (utf8 ("Volver a abrirla: la separación está al 180 %, como se dejó, aunque se cierre enseguida"));
        {
            FakeMac mac (*this);
            mac.openApp();
            mac.send (SetNoteSpacing { 180 });
            mac.openApp();
            expectEquals (mac.state().noteSpacing, 180);
        }

        beginTest (utf8 ("Ajustes ilegibles: la app se abre como la primera vez"));
        {
            FakeMac mac (*this);
            mac.settingsFile.replaceWithText ("{ \"input\": ");
            mac.openApp();
            expectEquals (mac.notices(), juce::String ("chooseDevices"));
            expectVolumes (mac, 50, 100, 50);
            expectEquals (mac.state().noteSpacing, 150);
            expect (mac.state().tracksPanelOpen);
        }
    }

    void testSongOrders()
    {
        beginTest (utf8 ("Cada orden de la canción llega al motor: cargar, reproducir, pausar, y volumen y casilla de cada pista"));
        {
            FakeMac mac (*this);
            mac.saveUsb();
            mac.openApp();
            mac.send (bassAndDrums());
            mac.expectSounds (0.0f);
            playSong (mac);
            mac.expectSounds (bass + drums);

            mac.send (SetTrackVolume { 0, 50 });
            mac.expectSounds (bass * 0.5f + drums);
            mac.send (SetTrackEnabled { 0, false });
            mac.expectSounds (drums);
            mac.send (SetTrackEnabled { 0, true });
            mac.expectSounds (bass * 0.5f + drums);
            mac.send (SetTrackVolume { 0, 150 });
            mac.expectSounds (bass + drums);
            mac.send (SetTrackVolume { 0, -5 });
            mac.expectSounds (drums);

            sendTransport (mac, false);
            mac.expectSounds (0.0f);
            expect (mac.synths.problem.load() == nullptr, "Se usa mal un sintetizador");
        }

        beginTest (utf8 ("Se ignora una pista que no existe, también sin ninguna canción cargada"));
        {
            FakeMac mac (*this);
            mac.saveUsb();
            mac.openApp();
            const auto sendToMissingTracks = [&mac]
            {
                for (const auto track : { -1, 2, 1000000 })
                {
                    mac.send (SetTrackVolume { track, 0 });
                    mac.send (SetTrackEnabled { track, false });
                }
            };
            sendToMissingTracks();
            mac.expectSounds (0.0f);
            mac.send (bassAndDrums());
            sendToMissingTracks();
            playSong (mac);
            sendToMissingTracks();
            mac.expectSounds (bass + drums);
        }

        beginTest (utf8 ("Otra partitura: todas sus pistas están activadas y al 100 %"));
        {
            FakeMac mac (*this);
            mac.saveUsb();
            mac.openApp();
            mac.send (bassAndDrums());
            mac.send (SetTrackVolume { 0, 30 });
            mac.send (SetTrackEnabled { 1, false });
            playSong (mac);
            mac.expectSounds (bass * 0.3f);

            mac.send (bassAndDrums());
            mac.expectSounds (0.0f);
            playSong (mac);
            mac.expectSounds (bass + drums);
        }

        beginTest (utf8 ("El metrónomo empieza encendido y al 50 %, y se conserva apagado al cambiar de partitura"));
        {
            FakeMac mac (*this);
            mac.saveUsb();
            mac.openApp();
            mac.send (onlyClicks());
            playSong (mac);
            const auto initial = clickPeak (mac);
            expectGreaterThan (initial, 0.01f, "No suena al abrir la app");
            mac.send (SetMetronomeVolume { 100 });
            expectWithinAbsoluteError (clickPeak (mac), initial * 2.0f, initial * 0.02f);
            mac.send (SetMetronomeVolume { 50 });
            expectWithinAbsoluteError (clickPeak (mac), initial, initial * 0.02f);

            mac.send (SetMetronomeOn { false });
            expectEquals (clickPeak (mac), 0.0f, "Suena apagado");
            mac.send (onlyClicks());
            playSong (mac);
            expectEquals (clickPeak (mac), 0.0f, "Se enciende con otra partitura");
            mac.send (SetMetronomeOn { true });
            expectWithinAbsoluteError (clickPeak (mac), initial, initial * 0.02f);
        }
    }

    void testSongVolumes()
    {
        beginTest (utf8 ("El principal y el del metrónomo se ajustan al margen de 0 a 100, y el principal cambia todo lo que suena"));
        {
            FakeMac mac (*this);
            mac.saveUsb();
            mac.openApp();
            expectVolumes (mac, 50, 100, 50);
            mac.send (bassAndDrums());
            playSong (mac);
            mac.send (SetListening { true });
            const auto all = bass + drums + 0.4f;
            mac.expectSounds (all);

            mac.send (SetMasterVolume { 50 });
            expectVolumes (mac, 50, 50, 50);
            mac.expectSounds (all * 0.5f);
            mac.send (SetMasterVolume { -5 });
            expectVolumes (mac, 50, 0, 50);
            mac.expectSounds (0.0f);
            mac.send (SetMasterVolume { 150 });
            expectVolumes (mac, 50, 100, 50);
            mac.expectSounds (all);

            mac.send (SetMetronomeVolume { 150 });
            expectVolumes (mac, 50, 100, 100);
            mac.send (SetMetronomeVolume { -5 });
            expectVolumes (mac, 50, 100, 0);
        }

        beginTest (utf8 ("Cada volumen se guarda medio segundo después de su cambio"));
        {
            const std::vector<std::pair<SoundCommand, int Settings::*>> volumes {
                { SetVolume { 70 }, &Settings::volume },
                { SetMasterVolume { 70 }, &Settings::masterVolume },
                { SetMetronomeVolume { 70 }, &Settings::metronomeVolume }
            };
            for (const auto& [command, member] : volumes)
            {
                FakeMac mac (*this);
                mac.openApp();
                const auto before = mac.store.load().*member;
                mac.send (command);
                expectEquals (savedAt (mac, 0.48).*member, before, "Se guarda antes de tiempo");
                expectEquals (savedAt (mac, 0.52).*member, 70, "No se guarda");
            }
        }

        beginTest (utf8 ("Si se mueven varios volúmenes, se guardan medio segundo después del último cambio"));
        {
            FakeMac mac (*this);
            mac.openApp();
            const auto expectSaved = [this, &mac] (double seconds, int instrument, int master, int metronome)
            {
                const auto saved = savedAt (mac, seconds);
                const auto when = "A los " + juce::String (seconds, 2);
                expectEquals (saved.volume, instrument, when);
                expectEquals (saved.masterVolume, master, when);
                expectEquals (saved.metronomeVolume, metronome, when);
            };
            mac.send (SetMasterVolume { 70 });
            expectSaved (0.3, 50, 100, 50);
            mac.send (SetMetronomeVolume { 20 });
            expectSaved (0.6, 50, 100, 50);
            mac.send (SetVolume { 80 });
            expectSaved (1.08, 50, 100, 50);
            expectSaved (1.12, 80, 70, 20);
        }

        beginTest (utf8 ("Volver a abrirla: los tres volúmenes están y suenan como se dejaron, y el metrónomo, encendido"));
        {
            FakeMac mac (*this);
            mac.saveUsb();
            mac.openApp();
            mac.send (onlyClicks());
            playSong (mac);
            const auto initial = clickPeak (mac);
            mac.send (bassAndDrums());
            mac.send (SetTrackVolume { 0, 30 });
            mac.send (SetVolume { 80 });
            mac.send (SetMasterVolume { 70 });
            mac.send (SetMetronomeVolume { 20 });
            mac.send (SetMetronomeOn { false });

            mac.openApp();
            expectVolumes (mac, 80, 70, 20);
            mac.send (SetListening { true });
            mac.expectSounds (0.8f * 0.8f * 0.7f);
            mac.send (SetListening { false });

            mac.send (onlyClicks());
            playSong (mac);
            // Del 50 al 20 % y, con el principal, al 70 % de eso.
            expectWithinAbsoluteError (clickPeak (mac), initial * 0.4f * 0.7f, initial * 0.02f);
            mac.send (bassAndDrums());
            playSong (mac);
            mac.expectSounds ((bass + drums) * 0.7f);
        }

        beginTest (utf8 ("Ajustes de la versión anterior: principal al 100, metrónomo al 50, instrumento al 80 y separación al 150"));
        {
            FakeMac mac (*this);
            mac.settingsFile.replaceWithText (R"({ "version": 1, "volume": 80, "tracksPanelOpen": true })");
            mac.openApp();
            expectVolumes (mac, 80, 100, 50);
            expectEquals (mac.state().noteSpacing, 150);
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
            mac.send (SetListening { true });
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
            mac.send (SetListening { false });
            mac.devices.xRuns += 100;
            playLate (mac, 5);
            tick (mac);
            mac.send (SetListening { true });
            mac.devices.xRuns += 14;
            playLate (mac, 3);
            mac.send (SetListening { false });
            mac.devices.xRuns += 200;

            const auto text = mac.controller->takeMeasurements();
            expect (hasNumber (text, "29"), "Se esperaban 29 cortes en: " + text);
        }

        beginTest (utf8 ("Con batería, los cortes cuentan con «Escuchar mi instrumento» encendido"));
        {
            FakeMac mac (*this);
            mac.saveUsb();
            mac.midi.connected = { { "td07", "TD-07" } };
            mac.openApp();
            mac.send (SetDrums { "td07" });
            mac.devices.xRuns += 100;
            playLate (mac, 5);
            tick (mac);
            mac.send (SetListening { true });
            mac.devices.xRuns += 14;
            playLate (mac, 3);
            mac.send (SetListening { false });
            mac.devices.xRuns += 200;

            const auto text = mac.controller->takeMeasurements();
            expect (hasNumber (text, "17"), "Se esperaban 17 cortes en: " + text);
        }

        beginTest (utf8 ("Con batería, al desconectarse dejan de contarse los cortes"));
        {
            FakeMac mac (*this);
            mac.saveUsb();
            mac.midi.connected = { { "td07", "TD-07" } };
            mac.openApp();
            mac.send (SetDrums { "td07" });
            mac.send (SetListening { true });
            mac.devices.xRuns += 19;
            mac.midi.unplug ("td07");
            mac.devices.xRuns += 200;

            expect (! mac.state().listening);
            const auto text = mac.controller->takeMeasurements();
            expect (hasNumber (text, "19"), "Se esperaban 19 cortes en: " + text);
        }

        beginTest (utf8 ("Las medidas dicen cuántos bloques de sonido ha perdido la grabación, solo si hay alguno, y vuelven a cero"));
        {
            FakeMac mac (*this);
            measuringApp (mac);
            const auto lossless = mac.controller->takeMeasurements();
            expect (! lossless.contains ("perdidos"), lossless);

            // Nadie recoge la copia: los bloques que no caben se pierden.
            auto& tap = mac.engine->outputTap();
            tap.setOn (true);
            while (tap.lostBlocks() < 73)
                mac.playBlock ({ 0.8f });

            auto text = mac.controller->takeMeasurements();
            expect (text.contains ("73 bloques de sonido perdidos"), text);
            text = mac.controller->takeMeasurements();
            expect (! text.contains ("perdidos"), text);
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
                mac.send (SetListening { true });
                mac.devices.xRuns += 16;
                playLate (mac, 1);

                const auto text = mac.controller->takeMeasurements();
                expect (hasNumber (text, "17"), "Se esperaban 17 cortes en: " + text);
                for (const auto* number : { "300", "118", "37" })
                    expect (! hasNumber (text, number), juce::String ("Sobra ") + number + " en: " + text);
            }
        }
    }

    // Lo que da cada pista de bassAndDrums en la salida, ya mezclada.
    static constexpr float bass = 0.25f;
    static constexpr float drums = 0.125f;

    static LoadSong bassAndDrums()
    {
        return { 24.0, { { false, 1.0, { { 0.0, 20.0, 64, 100, 33 } } }, { true, 1.0, { { 0.0, 20.0, 63, 100 } } } }, {} };
    }

    static LoadSong onlyClicks()
    {
        LoadSong song { 24.0, {}, {} };
        for (int i = 0; i < 48; ++i)
            song.clicks.push_back ({ i * 0.5, true });
        return song;
    }

    // Manda la orden como la página: para la hora del último reloj más la antelación.
    static void sendTransport (FakeMac& mac, bool playing)
    {
        mac.clocks.clear();
        mac.controller->tick();
        const auto clock = mac.clocks.empty() ? AudioClockState {} : mac.clocks.back();
        mac.send (SetTransport { clock.seconds + clock.lead, playing, 0.0, {}, std::nullopt, 1.0 });
    }

    static void playSong (FakeMac& mac)
    {
        sendTransport (mac, true);
        mac.play ({});
    }

    // El máximo en algo más de medio segundo, cuando ya se ha asentado el último cambio.
    static float clickPeak (FakeMac& mac)
    {
        mac.play ({});
        float peak = 0.0f;
        for (int i = 0; i < 400; ++i)
        {
            const auto [left, right] = mac.outputBlock ({});
            for (const auto sample : left)
                peak = std::max (peak, std::abs (sample));
        }
        return peak;
    }

    void expectVolumes (FakeMac& mac, int instrument, int master, int metronome)
    {
        const auto state = mac.state();
        expectEquals (state.volume, instrument, "Instrumento");
        expectEquals (state.masterVolume, master, "Principal");
        expectEquals (state.metronomeVolume, metronome, utf8 ("Metrónomo"));
    }

    // Lo que hay en el disco tras el tick de ese momento, desde que se abrió la app.
    static Settings savedAt (FakeMac& mac, double seconds)
    {
        mac.now = 1000.0 + seconds;
        mac.controller->tick();
        return mac.store.load();
    }

    static void measuringApp (FakeMac& mac)
    {
        mac.plugins.installed = { { tone, "ToneGrid", "AudioUnit", 0.5f, {}, true }, { echo, "Eco", "VST3", 0.25f, {}, true } };
        mac.saveUsb();
        mac.openApp();
        mac.choosePlugin (tone);
        mac.send (SetListening { true });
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
