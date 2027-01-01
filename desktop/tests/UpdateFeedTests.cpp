#include "UpdateFeed.h"

#include <juce_core/juce_core.h>

namespace
{
using namespace trastazo;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

/** El anuncio de ejemplo, que anuncia la 0.3.0. */
juce::String example()
{
    return juce::File (TRASTAZO_PROTOCOL_DIR).getChildFile ("appcast-windows.xml").loadFileAsString();
}

class UpdateFeedTests final : public juce::UnitTest
{
public:
    UpdateFeedTests() : juce::UnitTest ("UpdateFeed", "trastazo") {}

    void runTest() override
    {
        beginTest (utf8 ("Hay una versión más nueva: el anuncio de ejemplo ofrece la 0.3.0 a la 0.2.0"));
        {
            const auto answer = readUpdateFeed (example(), "0.2.0");
            expect (answer.has_value() && answer->newVersion == juce::String ("0.3.0"));
        }

        beginTest (utf8 ("Ya está la última: con la misma versión o una anterior no hay nada que ofrecer"));
        {
            for (const auto* current : { "0.3.0", "0.4.0" })
            {
                const auto answer = readUpdateFeed (example(), current);
                expect (answer.has_value() && ! answer->newVersion.has_value(), current);
            }
        }

        beginTest (utf8 ("Los números se comparan por partes: 0.10.0 es más que 0.9.1, y no al revés"));
        {
            const auto newer = readUpdateFeed (example().replace ("0.3.0", "0.10.0"), "0.9.1");
            expect (newer.has_value() && newer->newVersion == juce::String ("0.10.0"));

            const auto older = readUpdateFeed (example().replace ("0.3.0", "0.9.1"), "0.10.0");
            expect (older.has_value() && ! older->newVersion.has_value());
        }

        beginTest (utf8 ("Un anuncio vacío, roto, sin número, sin firma, sin dirección o de otro sistema no se entiende"));
        {
            const std::pair<const char*, juce::String> feeds[] = {
                { "vacio", {} },
                { "roto", example().upToFirstOccurrenceOf ("</item>", false, false) },
                { "no es un anuncio", "<html><body>404</body></html>" },
                { "sin entradas", "<rss><channel/></rss>" },
                { "sin numero", example().replace ("sparkle:version>", "other>") },
                { "numero raro", example().replace ("<sparkle:version>0.3.0", "<sparkle:version>next") },
                { "sin descarga", example().replace ("<enclosure", "<other") },
                { "sin firma", example().replace ("sparkle:edSignature", "other") },
                { "firma vacia", example().replace ("c2lnbmF0dXJlIG9mIGFuIGV4YW1wbGU=", "") },
                { "sin direccion", example().replace ("url=", "other=") },
                { "sin sistema", example().replace ("sparkle:os", "other") },
                { "de Mac", example().replace ("windows-x64", "macos") },
            };

            for (const auto& [name, feed] : feeds)
                expect (! readUpdateFeed (feed, "0.2.0").has_value(), name);
        }
    }
};

UpdateFeedTests updateFeedTests;
}
