#include "UpdateController.h"

#include <juce_core/juce_core.h>

#include <vector>

namespace
{
using namespace trastazo;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

/** Lo que haría Sparkle. */
class FakeSource final : public UpdateSource
{
public:
    void checkForInformation() override { ++checks; }
    void showUpdate() override { ++shown; }

    int checks = 0, shown = 0;
};

/** El controlador con su fuente falsa, apuntando lo que manda a la página. */
struct Fixture
{
    Fixture() { controller.onState = [this] (const UpdateState& state) { states.push_back (state); }; }

    FakeSource source;
    UpdateController controller { &source };
    std::vector<UpdateState> states;
};

class UpdateControllerTests final : public juce::UnitTest
{
public:
    UpdateControllerTests() : juce::UnitTest ("UpdateController", "trastazo") {}

    void runTest() override
    {
        beginTest (utf8 ("Windows y Linux: sin fuente, al pedir el estado no hay versión ni hay que moverla, y showUpdate no hace nada"));
        {
            UpdateController controller { nullptr };
            std::vector<UpdateState> states;
            controller.onState = [&states] (const UpdateState& state) { states.push_back (state); };

            controller.handle (RequestUpdateState {});
            controller.handle (ShowUpdate {});

            expect (states == std::vector<UpdateState> { {} });
        }

        beginTest (utf8 ("Hay una versión más nueva: al abrirse se mira, y el estado la lleva al cambiar y al pedirlo"));
        {
            Fixture f;
            expectEquals (f.source.checks, 1);
            f.source.onVersion ("0.3.0");
            f.controller.handle (RequestUpdateState {});

            expect (f.states == std::vector<UpdateState> (2, { juce::String ("0.3.0"), false }));
        }

        beginTest (utf8 ("Ya está la última: el estado no lleva versión"));
        {
            Fixture f;
            f.controller.handle (RequestUpdateState {});
            f.source.onNoVersion();
            expect (f.states == std::vector<UpdateState> { {} }, "sin cambios no se manda nada más");

            f.source.onVersion ("0.3.0");
            f.source.onNoVersion();
            expect (f.states.back() == UpdateState {});
        }

        beginTest (utf8 ("Abrir sin conexión: un fallo de la comprobación no cambia nada"));
        {
            Fixture f;
            f.source.onFailure (UpdateFailure::other);
            expect (f.states.empty());

            f.source.onVersion ("0.3.0");
            f.source.onFailure (UpdateFailure::other);
            f.controller.handle (RequestUpdateState {});
            expect (f.states == std::vector<UpdateState> (2, { juce::String ("0.3.0"), false }));
        }

        beginTest (utf8 ("Abierta desde el instalador: los errores de solo lectura y de traslado dicen que hay que moverla"));
        {
            for (const auto failure : { UpdateFailure::readOnlyVolume, UpdateFailure::translocated })
            {
                Fixture f;
                f.source.onFailure (failure);
                expect (f.states == std::vector<UpdateState> { { std::nullopt, true } });
            }
        }

        beginTest (utf8 ("Ver las novedades: showUpdate abre la actualización, y nada más la abre"));
        {
            Fixture f;
            f.source.onVersion ("0.3.0");
            f.controller.handle (RequestUpdateState {});
            expectEquals (f.source.shown, 0);

            f.controller.handle (ShowUpdate {});
            expectEquals (f.source.shown, 1);
        }
    }
};

UpdateControllerTests updateControllerTests;
}
