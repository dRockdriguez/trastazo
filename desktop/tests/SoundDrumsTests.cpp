#include "FakeHardware.h"

// Lo que SoundController hace con la batería.
namespace
{
using namespace trastazo;
using namespace trastazo::fakes;

const MidiDevice td07 { "-1001", "TD-07" };

/** La app abierta con la interfaz USB y la batería conectada y elegida. */
void openWithDrums (FakeMac& mac)
{
    mac.saveUsb();
    mac.midi.connected = { td07 };
    mac.openApp();
    mac.send (SetDrums { td07.id });
}

/** El pad que dice el último `drumHit` de ese golpe. */
juce::String hitOnPanel (FakeMac& mac, int note)
{
    mac.drumHits.clear();
    mac.midi.hit (note);
    mac.controller->tick();
    if (mac.drumHits.size() != 1 || mac.drumHits[0].note != note)
        return "?";
    return juce::String (std::string (mac.drumHits[0].pad.has_value() ? nameOf (*mac.drumHits[0].pad) : "ninguno"));
}

class SoundDrumsTests final : public juce::UnitTest
{
public:
    SoundDrumsTests() : juce::UnitTest (utf8 ("SoundController: batería"), "trastazo") {}

    void runTest() override
    {
        testChoosing();
        testPads();
        testSound();
        testScoring();
    }

private:
    void testChoosing()
    {
        beginTest (utf8 ("Elegir la batería: sin elegirla no se usa ninguna; elegida, se guarda y se abre"));
        {
            FakeMac mac (*this);
            mac.midi.connected = { td07 };
            mac.openApp();
            expect (! mac.midi.opened.has_value() && ! mac.state().drums.selected.has_value());
            mac.send (SetDrums { "no existe" });
            expect (! mac.midi.opened.has_value());
            mac.send (SetDrums { td07.id });
            expect (mac.state().drums.connected && mac.midi.opened == std::optional (td07.id));
            expect (mac.store.load().drums.has_value() && mac.store.load().drums->name == td07.name);
        }

        beginTest (utf8 ("Se recuerda: al reabrir sigue elegida y en uso, con el pad cambiado"));
        {
            FakeMac mac (*this);
            openWithDrums (mac);
            mac.send (LearnDrumPad { Pad::crash });
            mac.midi.hit (38);
            mac.controller->tick();
            mac.openApp();
            expect (mac.midi.opened == std::optional (td07.id) && mac.state().drums.connected);
            expectEquals (hitOnPanel (mac, 38), juce::String ("crash"));
        }

        beginTest (utf8 ("Desconectar y volver a conectar: avisa con su nombre y después el aviso desaparece"));
        {
            FakeMac mac (*this);
            openWithDrums (mac);
            mac.midi.unplug (td07.id);
            expect (! mac.state().drums.connected);
            expect (mac.notices().contains ("inputMissing TD-07"), mac.notices());
            mac.midi.plug (td07);
            expect (mac.state().drums.connected && mac.notices().isEmpty(), mac.notices());
        }

        beginTest (utf8 ("No se puede abrir: la app lo dice y se puede elegir otra"));
        {
            FakeMac mac (*this);
            mac.midi.connected = { td07, { "otra", "Otra" } };
            mac.midi.failing = td07.id;
            mac.openApp();
            mac.send (SetDrums { td07.id });
            expect (mac.notices().contains ("drumsFailed TD-07"), mac.notices());
            mac.send (SetDrums { "otra" });
            expect (mac.state().drums.connected);
            expectEquals (mac.notices(), juce::String ("chooseOutput"));
        }
    }

    void testPads()
    {
        beginTest (utf8 ("El panel dice qué pieza es cada golpe, o ninguna"));
        {
            FakeMac mac (*this);
            openWithDrums (mac);
            expectEquals (hitOnPanel (mac, 38), juce::String ("snare"));
            expectEquals (hitOnPanel (mac, 25), juce::String ("ninguno"));
        }

        beginTest (utf8 ("Asignar y deshacer: el pad golpeado pasa a la pieza elegida y vuelve a la inicial"));
        {
            FakeMac mac (*this);
            openWithDrums (mac);
            mac.send (LearnDrumPad { Pad::midTom });
            expect (mac.state().drumLearning == std::optional (Pad::midTom));
            expectEquals (hitOnPanel (mac, 48), juce::String ("midTom"));
            expect (! mac.state().drumLearning.has_value());
            expect (mac.store.load().drumPads == std::map<int, Pad> { { 48, Pad::midTom } });
            expectEquals (hitOnPanel (mac, 48), juce::String ("midTom"));

            mac.send (ResetDrumPads {});
            expect (mac.store.load().drumPads.empty());
            expectEquals (hitOnPanel (mac, 48), juce::String ("highTom"));
        }

        beginTest (utf8 ("Asignar un pad a su pieza inicial no lo guarda como cambiado"));
        {
            FakeMac mac (*this);
            openWithDrums (mac);
            for (const auto pad : { Pad::midTom, Pad::highTom })
            {
                mac.send (LearnDrumPad { pad });
                mac.midi.hit (48);
                mac.controller->tick();
            }
            expect (mac.store.load().drumPads.empty());
        }

        beginTest (utf8 ("Cancelar: el golpe siguiente no cambia la asignación; el anterior al pedirla tampoco"));
        {
            FakeMac mac (*this);
            openWithDrums (mac);
            mac.send (LearnDrumPad { Pad::crash });
            mac.send (LearnDrumPad { std::nullopt });
            expectEquals (hitOnPanel (mac, 48), juce::String ("highTom"));

            mac.midi.hit (38);
            mac.send (LearnDrumPad { Pad::crash });
            mac.controller->tick();
            expect (mac.state().drumLearning == std::optional (Pad::crash) && mac.store.load().drumPads.empty());
        }
    }

    void testSound()
    {
        beginTest (utf8 ("Escuchar mi batería: apagado al abrir la app, y solo encendido suena el golpe"));
        {
            FakeMac mac (*this);
            openWithDrums (mac);
            expect (! mac.state().listening);
            const auto notesOn = [&] { return mac.synths.count (FakeSynths::Call::Kind::noteOn); };
            mac.midi.hit (38);
            mac.playBlock ({ 0.0f });
            expectEquals (notesOn(), 0);
            mac.send (SetListening { true });
            expect (mac.state().listening);
            mac.midi.hit (38);
            mac.playBlock ({ 0.0f });
            expectEquals (notesOn(), 1);
            expect (mac.synths.problem.load() == nullptr);
            mac.openApp();
            expect (! mac.state().listening);
        }
    }

    /** Pone la canción a sonar desde ahora y devuelve la hora de su segundo 0. */
    static double startSong (FakeMac& mac)
    {
        mac.playBlock ({ 0.0f }); // para saber por dónde va el reloj
        const auto zero = mac.engine->heardNow() + 0.2;
        mac.send (SetTransport { zero, true, 0.0, {}, std::nullopt, 1.0 });
        return zero;
    }

    static void playUntil (FakeMac& mac, double time)
    {
        while (mac.engine->heardNow() < time)
            mac.playBlock ({ 0.0f });
    }

    /** Todo lo que llega del comprobador en texto, "4: e0 0+". */
    static juce::String received (FakeMac& mac, int count)
    {
        for (int i = 0; i < 500; ++i)
        {
            mac.messages.arrived.wait (10);
            mac.messages.deliver();
            auto found = 0;
            for (const auto& marks : mac.marks)
                found += static_cast<int> (marks.marks.size() + marks.early.size());
            if (found >= count)
                break;
        }
        juce::StringArray said;
        for (const auto& marks : mac.marks)
        {
            for (const auto index : marks.early)
                said.add (juce::String (marks.target) + " e" + juce::String (index));
            for (const auto& verdict : marks.marks)
                said.add (juce::String (marks.target) + " " + juce::String (verdict.index) + (verdict.hit ? "+" : "-"));
        }
        return said.joinIntoString (", ");
    }

    void testScoring()
    {
        const LoadSong song { 4.0, {}, {} };
        const SetCheckedDrums notes { 4, { { 0.5, Piece::snare }, { 1.0, Piece::kick } }, 0.0 };

        beginTest (utf8 ("Se puntúa con la guitarra y el sonido apagados: acierto adelantado y fallo, con su target"));
        {
            FakeMac mac (*this);
            openWithDrums (mac);
            mac.send (song);
            mac.send (notes);
            const auto zero = startSong (mac);
            playUntil (mac, zero + 0.4);
            mac.midi.hit (38);
            juce::Thread::sleep (20);
            playUntil (mac, zero + 1.5);
            expectEquals (received (mac, 3), juce::String ("4 e0, 4 0+, 4 1-"));
        }

        beginTest (utf8 ("Sin batería conectada no hay marcas de batería"));
        {
            FakeMac mac (*this);
            mac.saveUsb();
            mac.openApp();
            mac.send (song);
            mac.send (notes);
            const auto zero = startSong (mac);
            playUntil (mac, zero + 1.5);
            juce::Thread::sleep (50);
            mac.messages.deliver();
            expect (mac.marks.empty());
        }

        beginTest (utf8 ("Desconectar a mitad: las notas que pasan sin batería no cuentan, y al volver sí"));
        {
            FakeMac mac (*this);
            openWithDrums (mac);
            mac.send (song);
            mac.send (notes);
            const auto zero = startSong (mac);
            playUntil (mac, zero + 0.4);
            mac.midi.unplug (td07.id);
            playUntil (mac, zero + 0.8);
            juce::Thread::sleep (20);
            mac.midi.plug (td07);
            playUntil (mac, zero + 1.5);
            expectEquals (received (mac, 1), juce::String ("4 1-"));
        }

        beginTest (utf8 ("loadSong vacía los golpes que había que comprobar"));
        {
            FakeMac mac (*this);
            openWithDrums (mac);
            mac.send (notes);
            mac.send (song);
            const auto zero = startSong (mac);
            playUntil (mac, zero + 1.5);
            juce::Thread::sleep (50);
            mac.messages.deliver();
            expect (mac.marks.empty());
        }

        beginTest (utf8 ("Pista de guitarra: golpear un pad no cambia las marcas de la guitarra"));
        {
            FakeMac mac (*this);
            openWithDrums (mac);
            mac.chooseInput (usb + ", entrada 1");
            mac.send (SetListening { true });
            mac.send (song);
            mac.send (SetCheckedNotes { 3, { 40, 45, 50, 55, 59, 64 }, { { 0.5, { 45 } } }, 0.0 });
            const auto zero = startSong (mac);
            playUntil (mac, zero + 0.5);
            mac.midi.hit (38);
            playUntil (mac, zero + 1.5);
            expectEquals (received (mac, 1), juce::String ("3 0-"));
        }
    }
};

SoundDrumsTests soundDrumsTests;
}
