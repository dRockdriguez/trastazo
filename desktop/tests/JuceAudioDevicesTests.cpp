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

// Una familia de un solo modo, y lo necesario para manejarla desde el test.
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
            expectEquals (devices.xRunCount(), 0);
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

            devices.close();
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
