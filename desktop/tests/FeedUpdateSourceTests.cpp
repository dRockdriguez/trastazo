#include "FeedUpdateSource.h"

#include <juce_core/juce_core.h>

#include <vector>

namespace
{
using namespace trastazo;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

/** El anuncio de ejemplo, que anuncia la 0.3.0. */
juce::String example()
{
    return juce::File (TRASTAZO_PROTOCOL_DIR).getChildFile ("appcast-windows.xml").loadFileAsString();
}

/** La fuente con una descarga y una ventana falsas, apuntando lo que cuenta. */
struct Fixture
{
    explicit Fixture (const juce::String& currentVersion = "0.2.0")
        : source (std::make_unique<FeedUpdateSource> (
              currentVersion,
              [this] (FeedUpdateSource::Answer answer) { downloads.push_back (std::move (answer)); },
              [this] { ++windows; }))
    {
        source->onVersion = [this] (const juce::String& version) { events.add ("version " + version); };
        source->onNoVersion = [this] { events.add ("no version"); };
        source->onFailure = [this] (UpdateFailure failure)
        { events.add (failure == UpdateFailure::other ? "other failure" : "needs move"); };
    }

    std::vector<FeedUpdateSource::Answer> downloads; // las que están en marcha
    int windows = 0;
    juce::StringArray events;
    std::unique_ptr<FeedUpdateSource> source;
};

class FeedUpdateSourceTests final : public juce::UnitTest
{
public:
    FeedUpdateSourceTests() : juce::UnitTest ("FeedUpdateSource", "trastazo") {}

    void runTest() override
    {
        beginTest (utf8 ("Hay una versión más nueva: al mirar se descarga el anuncio y se dice su número, sin enseñar nada"));
        {
            Fixture f;
            f.source->checkForInformation();
            expectEquals ((int) f.downloads.size(), 1);
            expect (f.events.isEmpty());

            f.downloads[0] (example());
            expect (f.events == juce::StringArray { "version 0.3.0" });
            expectEquals (f.windows, 0);
        }

        beginTest (utf8 ("Ya está la última: se dice que no hay versión nueva"));
        {
            Fixture f { "0.3.0" };
            f.source->checkForInformation();
            f.downloads[0] (example());
            expect (f.events == juce::StringArray { "no version" });
        }

        beginTest (utf8 ("Abrir sin conexión, o con un anuncio que no se entiende: es un fallo corriente y no cambia nada"));
        {
            Fixture f;
            UpdateController controller { f.source.get() };
            std::vector<UpdateState> states;
            controller.onState = [&states] (const UpdateState& state) { states.push_back (state); };
            f.downloads[0] ({});
            f.source->checkForInformation();
            f.downloads[1] ("<html>404</html>");

            expect (states.empty(), "ni versión ni hay que moverla");
            expectEquals (f.windows, 0);

            Fixture alone;
            alone.source->checkForInformation();
            alone.downloads[0] ({});
            expect (alone.events == juce::StringArray { "other failure" });
        }

        beginTest (utf8 ("Ver las novedades o «Buscar actualizaciones…»: showUpdate enseña la actualización y vuelve a mirar"));
        {
            Fixture f;
            f.source->showUpdate();
            expectEquals (f.windows, 1);
            expectEquals ((int) f.downloads.size(), 1);

            f.downloads[0] (example());
            expect (f.events == juce::StringArray { "version 0.3.0" });
            expectEquals (f.windows, 1);
        }

        beginTest (utf8 ("Una respuesta que llega al cerrar la app, con la fuente ya destruida, no toca nada"));
        {
            Fixture f;
            f.source->checkForInformation();
            f.source.reset();
            f.downloads[0] (example());
            expect (f.events.isEmpty());
        }
    }
};

FeedUpdateSourceTests feedUpdateSourceTests;
}
