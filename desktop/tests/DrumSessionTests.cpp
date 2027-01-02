#include "DrumSession.h"
#include "FakeHardware.h"
#include "JuceMidiDevices.h"

// Qué batería se abre, cuándo, y qué se cuenta de ella.
namespace
{
using namespace trastazo;
using namespace trastazo::fakes;

const MidiDevice td07 { "-1001", "TD-07" };
const MidiDevice other { "-2002", "Teclado" };

struct Rig
{
    FakeMidi midi;
    Settings settings { .inputKind = InputKind::midi };
    int changes = 0;
    std::vector<bool> connections;
    std::vector<std::pair<int, int>> received;
    std::unique_ptr<DrumSession> session = std::make_unique<DrumSession> (midi, settings, DrumSession::Callbacks {
        [this] { ++changes; },
        [this] (bool connected) { connections.push_back (connected); },
        [this] (int note, int velocity) { received.push_back ({ note, velocity }); } });

    void start (std::optional<SavedDrums> saved)
    {
        settings.drums = std::move (saved);
        session->start();
    }

    juce::String notices() const
    {
        std::vector<Notice> found;
        session->addNotices (found);
        juce::StringArray lines;
        for (const auto& notice : found)
            lines.add (juce::String (notice.code == NoticeCode::inputMissing ? "inputMissing " : "drumsFailed ")
                       + notice.name.value_or (""));
        return lines.joinIntoString (", ");
    }
};

class DrumSessionTests final : public juce::UnitTest
{
public:
    DrumSessionTests() : juce::UnitTest (utf8 ("Sesión de batería"), "trastazo") {}

    void runTest() override
    {
        beginTest (utf8 ("Elegir: lista lo conectado y no abre nada por su cuenta"));
        {
            Rig rig;
            rig.midi.connected = { td07, other };
            rig.start (std::nullopt);
            expect (! rig.midi.opened.has_value() && rig.midi.attempts.empty());
            const auto choice = rig.session->choice();
            expect (! choice.selected.has_value() && ! choice.connected);
            expectEquals (static_cast<int> (choice.options.size()), 2);
            expect (choice.options[0].id == td07.id && choice.options[0].name == td07.name);
        }

        beginTest (utf8 ("Aparece al conectarla, sin reiniciar"));
        {
            Rig rig;
            rig.start (std::nullopt);
            rig.midi.plug (td07);
            expectEquals (rig.changes, 1);
            expectEquals (static_cast<int> (rig.session->choice().options.size()), 1);
        }

        beginTest (utf8 ("Se recuerda: al abrir la app usa la guardada y le llegan sus golpes"));
        {
            Rig rig;
            rig.midi.connected = { other, td07 };
            rig.start (SavedDrums { td07.id, td07.name });
            expect (rig.midi.opened == std::optional (td07.id));
            expect (rig.session->isConnected() && rig.session->choice().connected);
            expect (rig.connections == std::vector<bool> { true });
            rig.midi.hit (38, 90);
            expect (rig.received == std::vector<std::pair<int, int>> { { 38, 90 } });
            expectEquals (rig.notices(), juce::String());
        }

        beginTest (utf8 ("Con otro identificador usa la única con ese nombre, y con dos, ninguna"));
        {
            Rig rig;
            rig.midi.connected = { { "nuevo", td07.name } };
            rig.start (SavedDrums { td07.id, td07.name });
            expect (rig.midi.opened == std::optional<juce::String> ("nuevo"));
            expect (rig.session->choice().selected->id == "nuevo");

            Rig two;
            two.midi.connected = { { "uno", td07.name }, { "dos", td07.name } };
            two.start (SavedDrums { td07.id, td07.name });
            expect (! two.midi.opened.has_value());
        }

        beginTest (utf8 ("Abrir sin ella: avisa con su nombre, se muestra como no conectada y al conectarla funciona"));
        {
            Rig rig;
            rig.start (SavedDrums { td07.id, td07.name });
            expectEquals (rig.notices(), juce::String ("inputMissing TD-07"));
            const auto choice = rig.session->choice();
            expect (choice.selected.has_value() && choice.selected->name == td07.name && ! choice.connected);
            rig.midi.plug (td07);
            expect (rig.session->isConnected());
            expectEquals (rig.notices(), juce::String());
        }

        beginTest (utf8 ("Desconectar y volver a conectar: avisa con su nombre y después se usa sin elegirla"));
        {
            Rig rig;
            rig.midi.connected = { td07 };
            rig.start (SavedDrums { td07.id, td07.name });
            rig.midi.unplug (td07.id);
            expect (! rig.session->isConnected() && ! rig.midi.opened.has_value());
            expectEquals (rig.notices(), juce::String ("inputMissing TD-07"));
            rig.midi.plug (td07);
            expect (rig.session->isConnected());
            expectEquals (rig.notices(), juce::String());
            expect (rig.connections == std::vector<bool> { true, false, true });
        }

        beginTest (utf8 ("No se puede abrir: lo dice, no insiste y se puede elegir otra"));
        {
            Rig rig;
            rig.midi.connected = { td07, other };
            rig.midi.failing = td07.id;
            rig.start (SavedDrums { td07.id, td07.name });
            expect (! rig.session->isConnected());
            expectEquals (rig.notices(), juce::String ("drumsFailed TD-07"));
            rig.midi.changed();
            expectEquals (static_cast<int> (rig.midi.attempts.size()), 1);

            rig.settings.drums = SavedDrums { other.id, other.name };
            rig.session->reopen();
            expect (rig.midi.opened == std::optional (other.id));
            expectEquals (rig.notices(), juce::String());
        }

        beginTest (utf8 ("Al cerrar la sesión cierra la batería y deja de atender a los avisos"));
        {
            Rig rig;
            rig.midi.connected = { td07 };
            rig.start (SavedDrums { td07.id, td07.name });
            rig.session->shutDown();
            expect (! rig.midi.opened.has_value() && rig.midi.onChange == nullptr);
        }

        beginTest (utf8 ("Solo cuentan los «note on» con fuerza, por cualquier canal"));
        {
            std::vector<std::pair<int, int>> received;
            const MidiDevices::Receiver receiver = [&] (int note, int velocity) { received.push_back ({ note, velocity }); };
            for (const auto& message : { juce::MidiMessage::noteOn (10, 38, static_cast<juce::uint8> (90)),
                                         juce::MidiMessage::noteOn (1, 36, static_cast<juce::uint8> (1)),
                                         juce::MidiMessage::noteOn (10, 38, static_cast<juce::uint8> (0)),
                                         juce::MidiMessage::noteOff (10, 38),
                                         juce::MidiMessage::controllerEvent (10, 4, 90) })
                JuceMidiDevices::deliver (message, receiver);
            expect (received == std::vector<std::pair<int, int>> { { 38, 90 }, { 36, 1 } });
        }
    }
};

DrumSessionTests drumSessionTests;
}
