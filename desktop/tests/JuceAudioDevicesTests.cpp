#include "FakeDeviceType.h"
#include "FakeHardware.h"
#include "JuceAudioDevices.h"

#include <memory>
#include <optional>
#include <utility>
#include <vector>

using namespace trastazo;
using namespace trastazo::fakes;

namespace
{
using Side = AudioDevices::Side;

struct OverloadRequest
{
    std::optional<juce::String> input;
    juce::String output;
};

struct FakeOverloads
{
    std::vector<OverloadRequest> requests;
    int count = 0;
};

class FakeOverloadCounter final : public OverloadCounter
{
public:
    explicit FakeOverloadCounter (std::shared_ptr<const FakeOverloads> source) : overloads (std::move (source)) {}
    int count() const override { return overloads->count; }

private:
    const std::shared_ptr<const FakeOverloads> overloads;
};

// Una familia, de un solo modo si no se le añade otro, y lo necesario para manejarla desde el test.
struct TestFamily
{
    explicit TestFamily (const juce::String& suffix = {})
    {
        auto newType = std::make_unique<FakeDeviceType> (connections);
        type = newType.get();
        family.suffix = suffix;
        family.modes.push_back (std::move (newType));
        family.describeInput = [] (const juce::String& name) { return InputDevice { name, name == mic ? 1 : 2, name == mic }; };
        family.describeOutput = [] (const juce::String& name) { return OutputDevice { name, name == speakers }; };
    }

    /** Otra forma de abrir los mismos aparatos, con sus propios bloques y frecuencias. */
    std::shared_ptr<FakeConnections> addMode()
    {
        auto mode = std::make_shared<FakeConnections>();
        family.modes.push_back (std::make_unique<FakeDeviceType> (mode));
        return mode;
    }

    const std::shared_ptr<FakeConnections> connections = std::make_shared<FakeConnections>();
    FakeDeviceType* type = nullptr; // lo tiene la familia
    DeviceFamily family;
};

std::vector<DeviceFamily> familiesOf (TestFamily& first)
{
    std::vector<DeviceFamily> families;
    families.push_back (std::move (first.family));
    return families;
}

std::vector<DeviceFamily> familiesOf (TestFamily& first, TestFamily& second)
{
    auto families = familiesOf (first);
    families.push_back (std::move (second.family));
    return families;
}

template <typename Device>
juce::String namesOf (const std::vector<Device>& devices)
{
    juce::StringArray names;
    for (const auto& device : devices)
        names.add (device.name);
    return names.joinIntoString (", ");
}

class JuceAudioDevicesTests final : public juce::UnitTest
{
public:
    JuceAudioDevicesTests() : juce::UnitTest ("JuceAudioDevices", "trastazo") {}

    void runTest() override
    {
        testLists();
        testOpening();
        testFailures();
        testStopping();
        testOverloads();
        testTwoFamilies();
        testModes();
        testModeLists();
        testSampleRates();
        testConnectedDrivers();
        testDriverNotices();
        testSlowDrivers();
        testChangesWhileBusy();
        testSilentDriver();
        testStoppedDriverRetries();
    }

private:
    // Una interfaz con entrada y salida, el micrófono y los altavoces del ordenador.
    static void connectUsual (TestFamily& family)
    {
        family.connections->inputs = { { usb }, { mic, 1 } };
        family.connections->outputs = { { usb }, { speakers } };
    }

    void expectOpenedSide (std::optional<Side> failed, std::optional<Side> expected)
    {
        const auto text = [] (std::optional<Side> side) { return ! side.has_value() ? "ninguno" : *side == Side::input ? "entrada" : "salida"; };
        expectEquals (juce::String (text (failed)), juce::String (text (expected)), "Lado que falla");
    }

    void testLists()
    {
        beginTest (utf8 ("Una familia: las listas son las de su tipo, con la descripción de cada aparato"));
        {
            TestFamily normal;
            connectUsual (normal);
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal));

            const auto inputs = devices.inputs();
            expectEquals (namesOf (inputs), usb + ", " + mic);
            expect (inputs.size() == 2 && inputs[0].channelCount == 2 && ! inputs[0].isBuiltInMicrophone);
            expect (inputs.size() == 2 && inputs[1].channelCount == 1 && inputs[1].isBuiltInMicrophone);

            const auto outputs = devices.outputs();
            expectEquals (namesOf (outputs), usb + ", " + speakers);
            expect (outputs.size() == 2 && ! outputs[0].isBuiltInSpeakers && outputs[1].isBuiltInSpeakers);
        }

        beginTest (utf8 ("Una familia: al desenchufar un aparato avisa y ya no está en las listas"));
        {
            TestFamily normal;
            connectUsual (normal);
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal));
            int changes = 0;
            devices.onChange = [&] { ++changes; };

            normal.connections->inputs = { { mic, 1 } };
            normal.connections->outputs = { { speakers } };
            normal.type->systemChanged();

            expectEquals (changes, 1);
            expectEquals (namesOf (devices.inputs()), mic);
            expectEquals (namesOf (devices.outputs()), speakers);
        }
    }

    void testOpening()
    {
        beginTest ("Una familia: abre el canal elegido de la entrada y los dos lados de la salida");
        {
            TestFamily normal;
            connectUsual (normal);
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal));
            expect (! devices.isRunning());

            expectOpenedSide (devices.open (SavedInput { usb, 1 }, speakers), std::nullopt);

            expect (devices.isRunning());
            expectLastOpening (normal, usb, speakers, 2, 3);
            normal.connections->sendBlock();
            expect (engine.receivedBlocks() == 1, "El motor no recibe el audio");

            devices.close();
            expect (! devices.isRunning());
            expectEquals (normal.connections->openNow, 0);
        }

        beginTest ("Una familia: sin entrada abre solo la salida");
        {
            TestFamily normal;
            connectUsual (normal);
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal));

            expectOpenedSide (devices.open (std::nullopt, speakers), std::nullopt);

            expect (devices.isRunning());
            expectLastOpening (normal, {}, speakers, 0, 3);
        }

        beginTest ("Una familia: de una salida de un solo canal abre ese canal");
        {
            TestFamily normal;
            normal.connections->outputs = { { speakers, 1 } };
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal));

            expectOpenedSide (devices.open (std::nullopt, speakers), std::nullopt);

            expectLastOpening (normal, {}, speakers, 0, 1);
        }

        beginTest (utf8 ("Una familia: al abrir otro aparato cierra el que había"));
        {
            TestFamily normal;
            connectUsual (normal);
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal));

            devices.open (SavedInput { usb, 0 }, usb);
            expectOpenedSide (devices.open (SavedInput { mic, 0 }, speakers), std::nullopt);

            expectLastOpening (normal, mic, speakers, 1, 3);
            expectEquals (normal.connections->openNow, 1);
        }
    }

    void testFailures()
    {
        const auto expectFailure = [this] (const juce::String& title, Side expected, auto prepare)
        {
            beginTest (title);
            TestFamily normal;
            connectUsual (normal);
            prepare (*normal.connections);
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal));

            expectOpenedSide (devices.open (SavedInput { usb, 0 }, speakers), expected);

            expect (! devices.isRunning());
            expectEquals (normal.connections->openNow, 0);
        };

        expectFailure (utf8 ("Una familia: si la entrada no está conectada, falla la entrada"), Side::input,
                       [] (FakeConnections& connections) { connections.inputs = { { mic, 1 } }; });
        expectFailure (utf8 ("Una familia: si la salida no está conectada, falla la salida"), Side::output,
                       [] (FakeConnections& connections) { connections.outputs = { { usb } }; });
        expectFailure ("Una familia: si la entrada no se abre y la salida sola se puede abrir, falla la entrada", Side::input,
                       [] (FakeConnections& connections) { connections.inputs[0].opens = false; });
        expectFailure ("Una familia: si la salida no se abre, falla la salida", Side::output,
                       [] (FakeConnections& connections) { connections.outputs[1].opens = false; });
    }

    void testStopping()
    {
        beginTest ("Una familia: mientras llega audio no avisa, y si deja de llegar avisa y no abre otro");
        {
            TestFamily normal;
            connectUsual (normal);
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal));
            int changes = 0;
            devices.onChange = [&] { ++changes; };
            devices.open (SavedInput { usb, 0 }, usb);

            for (int i = 0; i < 10; ++i)
            {
                normal.connections->sendBlock();
                devices.checkRunning();
            }
            expectEquals (changes, 0);
            expect (devices.isRunning());

            devices.checkRunning();
            expectEquals (changes, 1);
            expect (! devices.isRunning());
            expectEquals (static_cast<int> (normal.connections->openings.size()), 1);
        }

        beginTest ("Una familia: si JUCE da el aparato por parado, avisa");
        {
            TestFamily normal;
            connectUsual (normal);
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal));
            int changes = 0;
            devices.onChange = [&] { ++changes; };
            devices.open (SavedInput { usb, 0 }, usb);
            normal.connections->sendBlock();

            normal.connections->stopped = true;
            expect (! devices.isRunning());
            devices.checkRunning();
            expectEquals (changes, 1);
        }

        beginTest (utf8 ("Una familia: si se abre pero no manda nada, espera cinco comprobaciones y da por muda la entrada"));
        {
            TestFamily normal;
            connectUsual (normal);
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal));
            int changes = 0;
            std::optional<Side> whileChanging;
            devices.onChange = [&]
            {
                ++changes;
                whileChanging = devices.open (SavedInput { usb, 0 }, usb);
                expectOpenedSide (devices.open (std::nullopt, usb), std::nullopt);
            };
            devices.open (SavedInput { usb, 0 }, usb);

            for (int i = 0; i < 4; ++i)
                devices.checkRunning();
            expectEquals (changes, 0);
            expect (devices.isRunning());

            devices.checkRunning();
            expectEquals (changes, 1);
            expectOpenedSide (whileChanging, Side::input);
            expect (devices.isRunning(), "La salida sola no queda abierta");

            expectOpenedSide (devices.open (SavedInput { usb, 0 }, usb), std::nullopt);
        }
    }

    void testOverloads()
    {
        beginTest (utf8 ("Una familia con countOverloads: los cortes son los de su contador"));
        {
            TestFamily normal;
            connectUsual (normal);
            const auto overloads = std::make_shared<FakeOverloads>();
            normal.family.countOverloads = [overloads] (const std::optional<juce::String>& input, const juce::String& output)
            {
                overloads->requests.push_back ({ input, output });
                return std::make_unique<FakeOverloadCounter> (overloads);
            };
            normal.connections->xRuns = 9; // no son estos
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal));

            devices.open (SavedInput { usb, 1 }, speakers);
            overloads->count = 3;
            expectEquals (devices.xRunCount(), 3);
            devices.open (std::nullopt, speakers);

            expectEquals (static_cast<int> (overloads->requests.size()), 2);
            if (overloads->requests.size() == 2)
            {
                expect (overloads->requests[0].input == usb && overloads->requests[0].output == speakers);
                expect (! overloads->requests[1].input.has_value() && overloads->requests[1].output == speakers);
            }

            devices.close();
            expectEquals (devices.xRunCount(), 3);
        }

        beginTest (utf8 ("Una familia sin countOverloads: los cortes son los que cuenta el aparato abierto"));
        {
            TestFamily normal;
            connectUsual (normal);
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal));

            devices.open (SavedInput { usb, 0 }, speakers);
            expectEquals (devices.xRunCount(), 0);
            normal.connections->xRuns = 4;
            expectEquals (devices.xRunCount(), 4);
        }

        beginTest (utf8 ("Cortes: al cerrar o pararse el aparato se conservan hasta abrir otro"));
        {
            TestFamily asio (" (ASIO)");
            asio.family.sharesBothSides = true;
            asio.connections->inputs = asio.connections->outputs = { { usb } };
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (asio));
            int whileChanging = -1;
            devices.onChange = [&] { whileChanging = devices.xRunCount(); };

            devices.open (SavedInput { usb + " (ASIO)", 0 }, usb + " (ASIO)");
            asio.connections->sendBlock();
            asio.connections->xRuns = 4;
            asio.connections->stopped = true;
            devices.checkRunning();
            expectEquals (whileChanging, 4);

            asio.connections->xRuns = 0;
            devices.close();
            expectEquals (devices.xRunCount(), 4, "Cerrar dos veces los pierde");

            expectOpenedSide (devices.open (std::nullopt, "No existe"), Side::output);
            expectEquals (devices.xRunCount(), 0, "Al abrir otro siguen los de antes");
        }

        beginTest ("Una familia sin countOverloads: si el aparato no sabe contar los cortes y da -1, son 0");
        {
            TestFamily normal;
            connectUsual (normal);
            normal.connections->xRuns = -1;
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal));

            devices.open (SavedInput { usb, 0 }, speakers);
            expectEquals (devices.xRunCount(), 0);
        }
    }

    void testTwoFamilies()
    {
        beginTest ("Con ASIO: las listas juntan los aparatos de las dos familias y el sufijo distingue los de la segunda");
        {
            TestFamily normal, asio (" (ASIO)");
            connectUsual (normal);
            asio.connections->inputs = { { usb } };
            asio.connections->outputs = { { usb } };
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal, asio));

            expectEquals (namesOf (devices.inputs()), usb + ", " + mic + ", " + usb + " (ASIO)");
            expectEquals (namesOf (devices.outputs()), usb + ", " + speakers + ", " + usb + " (ASIO)");
        }

        beginTest ("Con ASIO: cada aparato se abre con el tipo de su familia y con su nombre sin sufijo");
        {
            // La misma interfaz está en las dos, con el mismo nombre de JUCE.
            TestFamily normal, asio (" (ASIO)");
            connectUsual (normal);
            asio.connections->inputs = { { usb } };
            asio.connections->outputs = { { usb } };
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal, asio));

            expectOpenedSide (devices.open (SavedInput { usb + " (ASIO)", 1 }, usb + " (ASIO)"), std::nullopt);
            expect (devices.isRunning());
            expectLastOpening (asio, usb, usb, 2, 3);
            expectEquals (static_cast<int> (normal.connections->openings.size()), 0);

            expectOpenedSide (devices.open (SavedInput { usb, 0 }, usb), std::nullopt);
            expect (devices.isRunning());
            expectLastOpening (normal, usb, usb, 1, 3);
            expectEquals (asio.connections->openNow, 0);
            expectEquals (static_cast<int> (asio.connections->openings.size()), 1);
        }

        beginTest ("Con ASIO: con la entrada de una familia y la salida de otra, falla la entrada y no se abre nada");
        {
            TestFamily normal, asio (" (ASIO)");
            connectUsual (normal);
            connectUsual (asio);
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal, asio));

            expectOpenedSide (devices.open (SavedInput { usb + " (ASIO)", 0 }, usb), Side::input);
            expectOpenedSide (devices.open (SavedInput { usb, 0 }, usb + " (ASIO)"), Side::input);

            expect (! devices.isRunning());
            expect (normal.connections->openings.empty() && asio.connections->openings.empty(), "Ha abierto algo");
        }
    }

    // La interfaz en un modo, igual en la entrada y en la salida.
    static void connectInterface (FakeConnections& mode, std::vector<int> blocks, double rate)
    {
        mode.inputs = mode.outputs = { { usb, 2, std::move (blocks), { rate } } };
    }

    // El primer modo hace de compartido y el segundo, de exclusivo.
    void testModes()
    {
        struct Case
        {
            FakeConnections& shared;
            FakeConnections& exclusive;
        };
        struct Expected
        {
            bool isExclusive;
            double rate;
            int block;
        };
        // `expected` vacío: no se abre en ninguno, y falla `failed`.
        const auto check = [this] (const juce::String& title, std::optional<Expected> expected, auto prepare,
                                   std::optional<Side> failed = std::nullopt, bool withInput = true)
        {
            beginTest (title);
            TestFamily normal;
            const auto shared = normal.connections;
            const auto exclusive = normal.addMode();
            connectInterface (*shared, { 480 }, 48000);
            connectInterface (*exclusive, { 128 }, 48000);
            prepare (Case { *shared, *exclusive });
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal));

            expectOpenedSide (devices.open (withInput ? std::optional (SavedInput { usb, 1 }) : std::nullopt, usb), failed);

            expect (devices.isRunning() == expected.has_value(), "Aparato en marcha");
            expectEquals (shared->openNow, expected.has_value() && ! expected->isExclusive ? 1 : 0, "Abiertos en compartido");
            expectEquals (exclusive->openNow, expected.has_value() && expected->isExclusive ? 1 : 0, "Abiertos en exclusivo");
            if (! expected.has_value())
                return;

            const auto& openings = (expected->isExclusive ? exclusive : shared)->openings;
            expect (! openings.empty(), "No se ha abierto en el modo esperado");
            if (openings.empty())
                return;
            expectEquals (openings.back().block, expected->block, "Bloque");
            expectEquals (openings.back().rate, expected->rate, "Frecuencia");
            expectEquals (openings.back().input, withInput ? usb : juce::String());
            expectEquals (openings.back().output, usb);
        };
        const auto asTheyAre = [] (Case) {};

        beginTest (utf8 ("Tamaño de bloque: abre con 64 muestras o con el tamaño admitido siguiente"));
        {
            TestFamily normal;
            normal.connections->outputs = { { usb, 2, { 32, 64, 128 } }, { speakers, 2, { 128, 256 } } };
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal));

            devices.open (std::nullopt, usb);
            devices.open (std::nullopt, speakers);

            const auto& openings = normal.connections->openings;
            expect (openings.size() == 2 && openings[0].block == 64 && openings[1].block == 128);
        }

        check ("Dos modos: con 480 en compartido y 128 en exclusivo, abre en exclusivo con 128", Expected { true, 48000, 128 }, asTheyAre);
        check ("Dos modos: abriendo solo la salida, elige igual", Expected { true, 48000, 128 }, asTheyAre, std::nullopt, false);
        check ("Dos modos: si los dos admiten 128, abre en compartido", Expected { false, 48000, 128 },
               [] (Case modes) { connectInterface (modes.shared, { 128 }, 48000); });
        check (utf8 ("Dos modos: 512 a 96000 Hz es más corto que 480 a 48000 Hz, y abre en exclusivo"), Expected { true, 96000, 512 },
               [] (Case modes) { connectInterface (modes.exclusive, { 512 }, 96000); });
        check (utf8 ("Dos modos: 128 a 44100 Hz es más largo que 256 a 96000 Hz, y abre en compartido"), Expected { false, 96000, 256 },
               [] (Case modes)
               {
                   connectInterface (modes.shared, { 256 }, 96000);
                   connectInterface (modes.exclusive, { 128 }, 44100);
               });

        check ("El mejor modo no se abre: con el exclusivo ocupado, abre en compartido con 480 y sin error", Expected { false, 48000, 480 },
               [] (Case modes) { modes.exclusive.inputs[0].opens = modes.exclusive.outputs[0].opens = false; });
        check ("El mejor modo no se abre: si es el compartido, abre en exclusivo", Expected { true, 48000, 256 },
               [] (Case modes)
               {
                   connectInterface (modes.shared, { 128 }, 48000);
                   connectInterface (modes.exclusive, { 256 }, 48000);
                   modes.shared.outputs[0].opens = false;
               });

        check ("Dos modos: se salta el que no puede crear el aparato", Expected { true, 48000, 128 },
               [] (Case modes) { modes.shared.outputs[0].creates = false; });
        check ("Dos modos: se salta el que no tiene la salida en su lista", Expected { false, 48000, 480 },
               [] (Case modes) { modes.exclusive.outputs.clear(); });
        check ("Dos modos: se salta el que no tiene la entrada en su lista", Expected { false, 48000, 480 },
               [] (Case modes) { modes.exclusive.inputs.clear(); });

        check (utf8 ("Ningún modo se abre: si es por la entrada, falla la entrada"), std::nullopt,
               [] (Case modes) { modes.shared.inputs[0].opens = modes.exclusive.inputs[0].opens = false; }, Side::input);
        check (utf8 ("Ningún modo se abre: si es por la salida, falla la salida"), std::nullopt,
               [] (Case modes) { modes.shared.outputs[0].opens = modes.exclusive.outputs[0].opens = false; }, Side::output);
    }

    void testModeLists()
    {
        beginTest (utf8 ("Dos modos: si solo avisa el primero al enchufar, abre en el segundo, que es más rápido"));
        TestFamily normal;
        const auto shared = normal.connections;
        const auto exclusive = normal.addMode();
        AudioEngine engine;
        JuceAudioDevices devices (engine, familiesOf (normal));

        connectInterface (*shared, { 480 }, 48000);
        connectInterface (*exclusive, { 128 }, 48000);
        normal.type->systemChanged();

        expectOpenedSide (devices.open (SavedInput { usb, 0 }, usb), std::nullopt);
        expectEquals (shared->openNow, 0, "Abiertos en compartido");
        expectEquals (exclusive->openNow, 1, "Abiertos en exclusivo");
    }

    void expectOnlyRate (const FakeConnections& mode, double rate)
    {
        expectEquals (static_cast<int> (mode.openings.size()), 1, "Veces que se ha abierto");
        if (! mode.openings.empty())
            expectEquals (mode.openings.back().rate, rate, "Frecuencia");
    }

    // En WASAPI la frecuencia actual es 0 hasta abrir, y el primer modo solo ofrece la de Windows.
    void testSampleRates()
    {
        const auto connectUnknown = [] (FakeConnections& mode, std::vector<int> blocks, std::vector<double> rates)
        {
            mode.inputs = mode.outputs = { { usb, 2, std::move (blocks), std::move (rates) } };
            mode.rateUnknownUntilOpen = true;
        };

        beginTest ("Frecuencia desconocida hasta abrir: en exclusivo usa la que ofrece el compartido");
        {
            TestFamily normal;
            const auto exclusive = normal.addMode();
            connectUnknown (*normal.connections, { 480 }, { 48000 });
            connectUnknown (*exclusive, { 128 }, { 44100, 48000 });
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal));

            expectOpenedSide (devices.open (SavedInput { usb, 0 }, usb), std::nullopt);
            expectOnlyRate (*exclusive, 48000);
        }

        beginTest ("Frecuencia desconocida hasta abrir: compara los bloques con la que ofrece el compartido");
        {
            TestFamily normal;
            const auto exclusive = normal.addMode();
            connectUnknown (*normal.connections, { 480 }, { 48000 });
            // Más corto que el compartido a 48000 Hz, y más largo a 44100 Hz.
            connectUnknown (*exclusive, { 460 }, { 44100, 48000 });
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal));

            devices.open (SavedInput { usb, 0 }, usb);
            expectEquals (exclusive->openNow, 1, "Abiertos en exclusivo");
        }

        beginTest ("Frecuencia desconocida hasta abrir: al probar la salida sola usa la que ofrece el compartido");
        {
            TestFamily normal;
            const auto exclusive = normal.addMode();
            connectUnknown (*normal.connections, { 480 }, { 48000 });
            connectUnknown (*exclusive, { 128 }, { 44100, 48000 });
            normal.connections->outputs[0].opens = exclusive->inputs[0].opens = false;
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal));

            expectOpenedSide (devices.open (SavedInput { usb, 0 }, usb), Side::input);
            expectOnlyRate (*exclusive, 48000);
        }

        beginTest (utf8 ("Frecuencia desconocida hasta abrir: con un solo modo usa 44100 y no crea un aparato de más"));
        {
            TestFamily normal;
            connectUnknown (*normal.connections, { 64 }, { 8000, 44100, 48000 });
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal));

            devices.open (SavedInput { usb, 0 }, usb);
            expectOnlyRate (*normal.connections, 44100);
            expectEquals (normal.connections->requested.size(), 1, "Aparatos creados");
        }

        beginTest ("Modo de reserva: si la entrada y la salida no comparten frecuencia, abre en el modo que las convierte");
        {
            TestFamily normal;
            const auto exclusive = normal.addMode();
            const auto converting = normal.addMode();
            connectUnknown (*normal.connections, { 128 }, {});
            connectUnknown (*exclusive, { 64 }, {});
            connectUnknown (*converting, { 480 }, { 44100, 48000 });
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal));

            expectOpenedSide (devices.open (SavedInput { usb, 0 }, usb), std::nullopt);
            expect (devices.isRunning());
            expectEquals (converting->openNow, 1, "Abiertos en el de reserva");
        }
    }

    // Los drivers instalados salen siempre en los nombres de JUCE. Con su interfaz desenchufada, no se pueden crear.
    static void setPlugged (FakeConnections& drivers, const juce::String& name, bool plugged)
    {
        FakeConnections::find (drivers.inputs, name)->creates = plugged;
        FakeConnections::find (drivers.outputs, name)->creates = plugged;
    }

    void expectDrivers (JuceAudioDevices& devices, const juce::String& expected)
    {
        const auto shared = [] (const auto& list)
        {
            juce::StringArray names;
            for (const auto& device : list)
                if (device.sharesBothSides)
                    names.add (device.name);
            return names.joinIntoString (", ");
        };
        expectEquals (shared (devices.inputs()), expected, "Entradas ASIO");
        expectEquals (shared (devices.outputs()), expected, "Salidas ASIO");
    }

    const juce::String other = "Otra interfaz";
    const juce::String usbAsio = usb + " (ASIO)", otherAsio = other + " (ASIO)";

    // La segunda familia hace de ASIO: `usb` y `other` son sus drivers instalados.
    void connect (TestFamily& normal, TestFamily& asio) const
    {
        connectUsual (normal);
        asio.family.sharesBothSides = true;
        asio.connections->inputs = asio.connections->outputs = { { usb }, { other } };
    }

    void testConnectedDrivers()
    {

        beginTest (utf8 ("Con ASIO: sus aparatos dicen que la entrada y la salida van juntas, con los canales del driver, y nunca son los internos"));
        {
            TestFamily normal, asio (" (ASIO)");
            connectUsual (normal);
            asio.family.sharesBothSides = true;
            // Con estos nombres, las funciones que describen los aparatos los darían por internos.
            asio.connections->inputs = { { mic, 8 }, { speakers, 1 } };
            asio.connections->outputs = { { mic, 4 }, { speakers, 2 } };
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal, asio));

            const auto inputs = devices.inputs();
            expectEquals (namesOf (inputs), usb + ", " + mic + ", " + mic + " (ASIO), " + speakers + " (ASIO)");
            if (inputs.size() == 4)
            {
                expect (! inputs[0].sharesBothSides && ! inputs[1].sharesBothSides, "Una entrada normal va junta con la salida");
                expect (inputs[2].sharesBothSides && inputs[3].sharesBothSides, "Una entrada ASIO no va junta con la salida");
                expectEquals (inputs[2].channelCount, 8);
                expectEquals (inputs[3].channelCount, 1);
                expect (! inputs[2].isBuiltInMicrophone && ! inputs[3].isBuiltInMicrophone);
            }

            const auto outputs = devices.outputs();
            expectEquals (namesOf (outputs), usb + ", " + speakers + ", " + mic + " (ASIO), " + speakers + " (ASIO)");
            if (outputs.size() == 4)
            {
                expect (! outputs[0].sharesBothSides && ! outputs[1].sharesBothSides, "Una salida normal va junta con la entrada");
                expect (outputs[2].sharesBothSides && outputs[3].sharesBothSides, "Una salida ASIO no va junta con la entrada");
                expect (! outputs[2].isBuiltInSpeakers && ! outputs[3].isBuiltInSpeakers);
            }
        }

        beginTest (utf8 ("Driver sin interfaz: al abrir la app no está el que no se abre ni el que no tiene canales de entrada y de salida"));
        {
            TestFamily normal, asio (" (ASIO)");
            connectUsual (normal);
            asio.family.sharesBothSides = true;
            asio.connections->inputs = { { "No se abre" }, { "Sin canales", 0 }, { "Sin entrada", 0 }, { "Sin salida", 2 }, { usb } };
            asio.connections->outputs = { { "No se abre" }, { "Sin canales", 0 }, { "Sin entrada", 2 }, { "Sin salida", 0 }, { usb } };
            setPlugged (*asio.connections, "No se abre", false);
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal, asio));

            expectDrivers (devices, usbAsio);
            expectEquals (asio.connections->aliveNow, 0, "Drivers sin soltar");
        }

        beginTest ("Con ASIO: comprueba los drivers al arrancar, y pedir las listas no abre ninguno");
        {
            TestFamily normal, asio (" (ASIO)");
            connect (normal, asio);
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal, asio));

            expect (asio.connections->requested.contains (usb) && asio.connections->requested.contains (other), "No los ha comprobado");
            const auto requested = asio.connections->requested.size();
            for (int i = 0; i < 3; ++i)
                expectDrivers (devices, usbAsio + ", " + otherAsio);
            expectEquals (asio.connections->requested.size(), requested);
            expectEquals (asio.connections->aliveNow, 0, "Drivers sin soltar");
        }

        // Avisa el primer modo de los aparatos normales o el segundo.
        for (const auto* const notifier : { "los aparatos normales", "su segundo modo" })
        {
            beginTest (utf8 ("Con ASIO: al avisar de un cambio ") + notifier + utf8 (", desaparece la interfaz desenchufada, y al volver reaparece"));
            TestFamily normal, asio (" (ASIO)");
            normal.addMode();
            connect (normal, asio);
            auto* const secondMode = static_cast<FakeDeviceType*> (normal.family.modes.back().get());
            auto* const type = juce::String (notifier) == "su segundo modo" ? secondMode : normal.type;
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal, asio));
            int changes = 0;
            juce::String whileChanging;
            devices.onChange = [&] { ++changes; whileChanging = namesOf (devices.outputs()); };

            setPlugged (*asio.connections, usb, false);
            type->systemChanged();
            expectEquals (changes, 1);
            expect (! whileChanging.contains (usbAsio), "Al avisar, sigue en la lista");
            expectDrivers (devices, otherAsio);

            setPlugged (*asio.connections, usb, true);
            type->systemChanged();
            expectEquals (changes, 2);
            expect (whileChanging.contains (usbAsio), utf8 ("Al avisar, aún no está en la lista"));
            expectDrivers (devices, usbAsio + ", " + otherAsio);
            expectEquals (asio.connections->aliveNow, 0, "Drivers sin soltar");
        }

        beginTest (utf8 ("Con ASIO: la que está en uso no se comprueba y sigue en las listas; las demás, sí"));
        {
            TestFamily normal, asio (" (ASIO)");
            connect (normal, asio);
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal, asio));
            expectOpenedSide (devices.open (SavedInput { usbAsio, 1 }, usbAsio), std::nullopt);
            asio.connections->sendBlock();
            asio.connections->requested.clear();

            // Con el driver ya abierto, abrirlo otra vez fallaría.
            setPlugged (*asio.connections, usb, false);
            setPlugged (*asio.connections, other, false);
            normal.type->systemChanged();

            expect (! asio.connections->requested.contains (usb), utf8 ("Ha comprobado la que está en uso"));
            expect (asio.connections->requested.contains (other), utf8 ("No ha comprobado la otra"));
            expectDrivers (devices, usbAsio);
            expect (devices.isRunning(), "Ha cortado el sonido");
            expectEquals (asio.connections->openNow, 1);
        }

        for (const auto unplugged : { true, false })
        {
            beginTest (unplugged ? utf8 ("Con ASIO: al desenchufar la que está en uso la cierra y desaparece antes de avisar, y al volver reaparece")
                                 : utf8 ("Con ASIO: si se para la que está en uso y se deja abrir, la cierra, avisa y sigue en las listas"));
            TestFamily normal, asio (" (ASIO)");
            connect (normal, asio);
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal, asio));
            int changes = 0, aliveWhileChanging = -1;
            juce::String whileChanging;
            devices.onChange = [&]
            {
                ++changes;
                whileChanging = namesOf (devices.outputs());
                aliveWhileChanging = asio.connections->aliveNow;
            };
            expectOpenedSide (devices.open (SavedInput { usbAsio, 1 }, usbAsio), std::nullopt);
            asio.connections->sendBlock();
            devices.checkRunning();
            expectEquals (changes, 0);
            asio.connections->requested.clear();
            asio.connections->mostAlive = asio.connections->aliveNow;

            setPlugged (*asio.connections, usb, ! unplugged);
            devices.checkRunning();

            expectEquals (changes, 1);
            expect (asio.connections->requested.contains (usb), "No la ha comprobado");
            expectEquals (asio.connections->mostAlive, 1, "La ha comprobado sin cerrarla antes");
            expectEquals (aliveWhileChanging, 0, "Al avisar, drivers sin soltar");
            expect (whileChanging.contains (usbAsio) == ! unplugged, "Lista al avisar: " + whileChanging);
            expectDrivers (devices, unplugged ? otherAsio : usbAsio + ", " + otherAsio);
            expect (! devices.isRunning());

            setPlugged (*asio.connections, usb, true);
            normal.type->systemChanged();
            expectEquals (changes, 2);
            expectDrivers (devices, usbAsio + ", " + otherAsio);
            expectOpenedSide (devices.open (SavedInput { usbAsio, 1 }, usbAsio), std::nullopt);
            expect (devices.isRunning());
        }
    }

    void testDriverNotices()
    {
        beginTest (utf8 ("Con ASIO: si avisa un driver y el abierto sigue en marcha, avisa sin comprobar ninguno"));
        {
            TestFamily normal, asio (" (ASIO)");
            connect (normal, asio);
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal, asio));
            int changes = 0;
            devices.onChange = [&] { ++changes; };
            devices.open (SavedInput { usbAsio, 0 }, usbAsio);
            asio.connections->requested.clear();

            asio.type->systemChanged();

            expectEquals (changes, 1);
            expectEquals (asio.connections->requested.joinIntoString (", "), juce::String(), "Comprobados");
            expect (devices.isRunning(), "Ha cortado el sonido");
            expectDrivers (devices, usbAsio + ", " + otherAsio);
        }

        for (const auto unplugged : { true, false })
        {
            beginTest (unplugged ? utf8 ("Con ASIO: si avisa un driver y el abierto se ha parado y no se abre, lo cierra, comprueba solo ese y lo quita")
                                 : utf8 ("Con ASIO: si avisa un driver y el abierto se ha parado y se abre, lo cierra, comprueba solo ese y lo deja"));
            TestFamily normal, asio (" (ASIO)");
            connect (normal, asio);
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal, asio));
            int changes = 0;
            devices.onChange = [&] { ++changes; };
            devices.open (SavedInput { usbAsio, 0 }, usbAsio);
            asio.connections->requested.clear();

            asio.connections->stopped = true;
            setPlugged (*asio.connections, usb, ! unplugged);
            asio.type->systemChanged();

            expectEquals (changes, 1);
            expectEquals (asio.connections->requested.joinIntoString (", "), usb, "Comprobados");
            expectEquals (asio.connections->aliveNow, 0, "Drivers sin soltar");
            expectDrivers (devices, unplugged ? otherAsio : usbAsio + ", " + otherAsio);
        }

        for (const auto inputOnly : { true, false })
        {
            beginTest (inputOnly ? utf8 ("Con ASIO: si no se abre por la entrada, falla la salida, para no abrir otra vez el mismo driver")
                                 : utf8 ("Con ASIO: si el driver no se abre, falla la salida y solo se intenta una vez"));
            TestFamily normal, asio (" (ASIO)");
            connect (normal, asio);
            asio.connections->inputs[0].opens = false;
            asio.connections->outputs[0].opens = inputOnly;
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal, asio));
            asio.connections->requested.clear();

            expectOpenedSide (devices.open (SavedInput { usbAsio, 0 }, usbAsio), Side::output);
            expectEquals (asio.connections->requested.size(), 1, "Intentos");
        }
    }

    void testSlowDrivers()
    {
        beginTest (utf8 ("Driver que tarda: tras el aviso se comprueban otra vez solo los que faltan, y avisa si aparece alguno"));
        {
            TestFamily normal, asio (" (ASIO)");
            connect (normal, asio);
            setPlugged (*asio.connections, usb, false);
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal, asio));
            int changes = 0;
            devices.onChange = [&] { ++changes; };
            normal.type->systemChanged();
            expectEquals (changes, 1);
            asio.connections->requested.clear();

            devices.checkMissingDrivers();
            expectEquals (asio.connections->requested.joinIntoString (", "), usb, "Comprobados");
            expectEquals (changes, 1, "Avisa sin que haya aparecido ninguno");

            setPlugged (*asio.connections, usb, true);
            devices.checkMissingDrivers();
            expectEquals (changes, 2);
            expectDrivers (devices, usbAsio + ", " + otherAsio);
            expectEquals (asio.connections->aliveNow, 0, "Drivers sin soltar");
        }

        beginTest (utf8 ("Driver que tarda: se comprueba dos veces y ninguna más, y un aviso nuevo vuelve a empezar"));
        {
            TestFamily normal, asio (" (ASIO)");
            connect (normal, asio);
            setPlugged (*asio.connections, usb, false);
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal, asio));
            const auto countChecks = [&]
            {
                asio.connections->requested.clear();
                for (int i = 0; i < 5; ++i)
                    devices.checkMissingDrivers();
                return asio.connections->requested.size();
            };
            expectEquals (countChecks(), 0, "Sin aviso");

            normal.type->systemChanged();
            expectEquals (countChecks(), 2);

            normal.type->systemChanged();
            devices.checkMissingDrivers();
            normal.type->systemChanged();
            expectEquals (countChecks(), 2, "Tras otro aviso a medias");
        }
    }

    void testChangesWhileBusy()
    {
        for (const auto opens : { true, false })
        {
            beginTest (opens ? utf8 ("Con ASIO: un cambio que llega mientras se abre un driver se comprueba y se avisa después, una sola vez")
                             : utf8 ("Con ASIO: un cambio que llega mientras se comprueban los drivers se comprueba y se avisa después, una sola vez"));
            TestFamily normal, asio (" (ASIO)");
            connect (normal, asio);
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal, asio));
            int changes = 0;
            devices.onChange = [&] { ++changes; };

            const auto unplug = [&]
            {
                setPlugged (*asio.connections, opens ? other : usb, false);
                normal.type->systemChanged();
            };
            if (opens)
            {
                asio.connections->whileCreating = unplug;
                expectOpenedSide (devices.open (SavedInput { usbAsio, 0 }, usbAsio), std::nullopt);
            }
            else
            {
                // Llega al comprobar `other`, cuando `usb` ya se ha dado por conectada.
                asio.connections->whileCreating = [&] { asio.connections->whileCreating = unplug; };
                normal.type->systemChanged();
            }
            expectEquals (changes, 1);
            expectDrivers (devices, usbAsio + ", " + otherAsio);

            devices.checkMissingDrivers();
            expectEquals (changes, 2, "Tras comprobar");
            expectDrivers (devices, opens ? usbAsio : otherAsio);
            for (int i = 0; i < 5; ++i)
                devices.checkMissingDrivers();
            expectEquals (changes, 2, "Avisa otra vez del mismo cambio");
            expect (devices.isRunning() == opens);
        }

        beginTest (utf8 ("Con ASIO: un cambio que llega mientras se comprueban los que faltan se avisa aunque no aparezca ninguno"));
        {
            TestFamily normal, asio (" (ASIO)");
            connect (normal, asio);
            setPlugged (*asio.connections, usb, false);
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal, asio));
            juce::StringArray lists;
            devices.onChange = [&] { lists.add (namesOf (devices.outputs())); };
            normal.type->systemChanged();
            devices.checkMissingDrivers();

            asio.connections->whileCreating = [&]
            {
                normal.connections->outputs.push_back ({ headphones });
                normal.type->systemChanged();
            };
            // La última comprobación de las dos.
            for (int i = 0; i < 5; ++i)
                devices.checkMissingDrivers();
            expectEquals (lists.size(), 2);
            expect (lists[lists.size() - 1].contains (headphones), "Lista al avisar: " + lists[lists.size() - 1]);
        }

        beginTest (utf8 ("Una familia: un cambio que llega mientras se abre un aparato avisa una vez y no se comprueba nada después"));
        {
            TestFamily normal;
            connectUsual (normal);
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal));
            int changes = 0;
            devices.onChange = [&] { ++changes; };
            normal.connections->whileCreating = [&] { normal.type->systemChanged(); };
            expectOpenedSide (devices.open (SavedInput { usb, 0 }, usb), std::nullopt);
            devices.checkMissingDrivers();
            expectEquals (changes, 1);
        }
    }

    void testSilentDriver()
    {
        beginTest (utf8 ("Con ASIO: si el driver se abre con entrada pero no manda nada, falla la salida y no se abre otra vez"));
        TestFamily normal, asio (" (ASIO)");
        connect (normal, asio);
        AudioEngine engine;
        JuceAudioDevices devices (engine, familiesOf (normal, asio));
        int changes = 0;
        devices.onChange = [&]
        {
            ++changes;
            expectOpenedSide (devices.open (SavedInput { usbAsio, 0 }, usbAsio), Side::output);
        };
        devices.open (SavedInput { usbAsio, 0 }, usbAsio);

        for (int i = 0; i < 5; ++i)
            devices.checkRunning();
        expectEquals (changes, 1);
        expectEquals (static_cast<int> (asio.connections->openings.size()), 1, "Veces que se ha abierto");
    }

    void testStoppedDriverRetries()
    {
        for (const auto driverTells : { true, false })
        {
            beginTest (driverTells ? utf8 ("Con ASIO: si el abierto se para, avisa y falta, se comprueba otra vez y reaparece al estar listo")
                                   : utf8 ("Con ASIO: si el abierto se para sin avisar y falta, se comprueba otra vez y reaparece al estar listo"));
            TestFamily normal, asio (" (ASIO)");
            connect (normal, asio);
            AudioEngine engine;
            JuceAudioDevices devices (engine, familiesOf (normal, asio));
            int changes = 0;
            devices.onChange = [&] { ++changes; };
            devices.open (SavedInput { usbAsio, 0 }, usbAsio);
            asio.connections->sendBlock();

            asio.connections->stopped = true;
            setPlugged (*asio.connections, usb, false);
            if (driverTells)
                asio.type->systemChanged();
            else
                devices.checkRunning();
            expectEquals (changes, 1);
            expectDrivers (devices, otherAsio);

            devices.checkMissingDrivers();
            expectEquals (changes, 1, "Avisa sin que haya aparecido");
            setPlugged (*asio.connections, usb, true);
            devices.checkMissingDrivers();
            expectEquals (changes, 2);
            expectDrivers (devices, usbAsio + ", " + otherAsio);
        }
    }

    // Los canales van en bits: 1 es el primero, 2 el segundo y 3 los dos.
    void expectLastOpening (const TestFamily& family, const juce::String& input, const juce::String& output, int inputBits, int outputBits)
    {
        const auto& openings = family.connections->openings;
        expect (! openings.empty(), "No ha abierto nada en esa familia");
        if (openings.empty())
            return;

        expectEquals (openings.back().input, input);
        expectEquals (openings.back().output, output);
        expectEquals (openings.back().inputChannels.toInteger(), inputBits, "Canales de entrada");
        expectEquals (openings.back().outputChannels.toInteger(), outputBits, "Canales de salida");
    }
};

JuceAudioDevicesTests juceAudioDevicesTests;
}
