#include "AudioClock.h"

#include <juce_audio_utils/juce_audio_utils.h>

#include <atomic>
#include <thread>

namespace
{
using namespace trastazo;

// Muy por debajo de una muestra: las horas salen de contar muestras, sin acumular error.
constexpr double tolerance = 1.0e-6;
constexpr double messageMargin = 0.030;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

class AudioClockTests final : public juce::UnitTest
{
public:
    AudioClockTests() : juce::UnitTest ("AudioClock", "trastazo") {}

    void runTest() override
    {
        testSampleTime();
        testHeardTime();
        testDeviceChanges();
        testThreads();
    }

private:
    void testSampleTime()
    {
        beginTest (utf8 ("La primera muestra lleva la hora del sistema más la latencia, y desde ahí la hora avanza por muestras"));
        {
            double system = 1000.0;
            AudioClock clock ([&system] { return system; });
            clock.open (48000.0, 480, 960);

            expectTime (clock.beginBlock (480), 1000.020);
            // Los bloques se piden antes o después de tiempo, y no siempre son iguales.
            system = 1000.013;
            expectTime (clock.beginBlock (240), 1000.030);
            system = 1000.014;
            expectTime (clock.beginBlock (480), 1000.035);
            system = 1000.900;
            expectTime (clock.beginBlock (480), 1000.045);
        }
    }

    void testHeardTime()
    {
        beginTest (utf8 ("Lo que se oye descuenta la latencia de salida y avanza con el sistema entre bloques"));
        {
            double system = 1000.0;
            AudioClock clock ([&system] { return system; });
            clock.open (48000.0, 480, 960);
            clock.beginBlock (480);
            expectTime (clock.state().seconds, 1000.0);
            system = 1000.004;
            expectTime (clock.state().seconds, 1000.004);

            // El segundo bloque se pide 1 ms antes: lo que se oye lo marca el audio.
            system = 1000.009;
            clock.beginBlock (480);
            expectTime (clock.state().seconds, 1000.010);
            system = 1000.012;
            expectTime (clock.state().seconds, 1000.013);
        }

        beginTest (utf8 ("La hora de lo que se oye en un instante del sistema es ese instante más el desfase del audio"));
        {
            double system = 1000.0;
            AudioClock clock ([&system] { return system; });
            clock.open (48000.0, 480, 960);
            clock.beginBlock (480);
            expectTime (clock.heardAt (1000.004), 1000.004);
            system = 1000.009;
            clock.beginBlock (480);
            expectTime (clock.heardAt (1000.012), 1000.013);
        }

        beginTest (utf8 ("Con una salida abierta, la antelación es la latencia, un bloque y 30 ms para los mensajes"));
        {
            double system = 1000.0;
            AudioClock clock ([&system] { return system; });
            clock.open (48000.0, 480, 960);
            expect (clock.state().running);
            expectTime (clock.state().lead, 0.020 + 0.010 + messageMargin);

            clock.close();
            clock.open (44100.0, 64, 441);
            expectTime (clock.state().lead, 0.010 + 64.0 / 44100.0 + messageMargin);
        }

        beginTest (utf8 ("Tras cinco minutos: con un audio que se adelanta 30 ms, la hora es la del audio"));
        {
            double system = 1000.0;
            AudioClock clock ([&system] { return system; });
            clock.open (44100.0, 441, 441);
            // 300 segundos del ordenador son 300,030 de audio.
            const int blocks = 30003;
            for (int i = 0; i <= blocks; ++i)
            {
                system = 1000.0 + 300.0 * i / blocks;
                clock.beginBlock (441);
            }
            expectTime (system, 1300.0);
            expectTime (clock.state().seconds, 1300.030);
        }

        beginTest (utf8 ("Un bloque que se pide tarde no hace retroceder la hora"));
        {
            double system = 1000.0;
            AudioClock clock ([&system] { return system; });
            clock.open (48000.0, 480, 960);
            clock.beginBlock (480);
            system = 1000.015;
            expectTime (clock.state().seconds, 1000.015);
            clock.beginBlock (480);
            expectTime (clock.state().seconds, 1000.015);
            system = 1000.018;
            expectTime (clock.state().seconds, 1000.015);
            system = 1000.022;
            expectTime (clock.state().seconds, 1000.017);
        }
    }

    void testDeviceChanges()
    {
        beginTest (utf8 ("Sin aparato sigue la hora del sistema, parado y sin antelación"));
        {
            double system = 1000.0;
            AudioClock clock ([&system] { return system; });
            expectStopped (clock, 1000.0);
            system = 1002.5;
            expectStopped (clock, 1002.5);
        }

        beginTest (utf8 ("Se pierde y vuelve la salida: la hora sigue sin saltos al abrir, cerrar y volver a abrir"));
        {
            double system = 1000.0;
            AudioClock clock ([&system] { return system; });
            expectTime (clock.state().seconds, 1000.0);

            // El primer bloque llega 50 ms después de abrir.
            clock.open (48000.0, 480, 960);
            expectTime (clock.state().seconds, 1000.0);
            system = 1000.049;
            expectTime (clock.state().seconds, 1000.049);
            system = 1000.050;
            expectTime (clock.beginBlock (480), 1000.070);
            expectTime (clock.state().seconds, 1000.050);

            // El audio se adelanta 30 ms al sistema y se cierra así.
            for (int i = 1; i <= 100; ++i)
            {
                system = 1000.050 + 0.0097 * i;
                clock.beginBlock (480);
            }
            expectTime (clock.state().seconds, 1001.050);
            clock.close();
            expectStopped (clock, 1001.050);
            system = 1011.020;
            expectStopped (clock, 1011.050);

            // Vuelve otro aparato, con otra frecuencia y otra latencia.
            clock.open (44100.0, 441, 4410);
            expectTime (clock.state().seconds, 1011.050);
            system = 1011.120;
            expectTime (clock.state().seconds, 1011.150);
            expectTime (clock.beginBlock (441), 1011.250);
            expectTime (clock.state().seconds, 1011.150);
            system = 1011.130;
            expectTime (clock.beginBlock (441), 1011.260);
            expectTime (clock.state().seconds, 1011.160);
        }

        beginTest (utf8 ("Abrir y cerrar sin que llegue ningún bloque no cambia la hora"));
        {
            double system = 1000.0;
            AudioClock clock ([&system] { return system; });
            clock.open (48000.0, 480, 960);
            system = 1000.2;
            clock.close();
            expectStopped (clock, 1000.2);
        }

        beginTest (utf8 ("Cerrar justo después de un bloque tardío no hace retroceder la hora"));
        {
            double system = 1000.0;
            AudioClock clock ([&system] { return system; });
            clock.open (48000.0, 480, 960);
            clock.beginBlock (480);
            system = 1000.040;
            const auto before = clock.state().seconds;
            clock.beginBlock (480);
            clock.close();
            expectGreaterOrEqual (clock.state().seconds, before);
            clock.open (48000.0, 480, 0);
            clock.beginBlock (480);
            expectGreaterOrEqual (clock.state().seconds, before);
        }
    }

    void testThreads()
    {
        beginTest (utf8 ("Leer la hora con el audio en marcha en otro hilo da siempre un valor coherente"));
        {
            // Cada bloque dura 1/64 de segundo exacto y se pide a su hora: lo que se oye es la hora
            // del sistema. Mezclar datos de dos bloques daría un error de un bloque.
            std::atomic<double> system { 1000.0 };
            AudioClock clock ([&system] { return system.load(); });
            clock.open (32768.0, 512, 512);
            clock.beginBlock (512);

            std::atomic<bool> finished { false };
            std::atomic<bool> started { false };
            std::thread audio ([&]
            {
                while (! finished)
                {
                    system = system + 1.0 / 64.0;
                    clock.beginBlock (512);
                    started = true;
                }
            });
            while (! started)
                std::this_thread::yield();

            int wrong = 0;
            for (int i = 0; i < 200000; ++i)
            {
                const auto before = system.load();
                const auto heard = clock.state().seconds;
                const auto after = system.load();
                if (! (heard >= before - tolerance && heard <= after + tolerance))
                    ++wrong;
            }
            finished = true;
            audio.join();
            expectEquals (wrong, 0);
        }
    }

    void expectTime (double actual, double expected)
    {
        expectWithinAbsoluteError (actual, expected, tolerance);
    }

    void expectStopped (const AudioClock& clock, double seconds)
    {
        const auto state = clock.state();
        expectTime (state.seconds, seconds);
        expect (! state.running, "Sigue en marcha sin aparato");
        expectEquals (state.lead, 0.0);
    }
};

AudioClockTests audioClockTests;
}
