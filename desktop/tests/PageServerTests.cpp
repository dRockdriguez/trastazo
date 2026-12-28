#include "PageServer.h"

#include <juce_core/juce_core.h>

#include <map>

namespace
{
using namespace trastazo;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

const juce::File pageFolder (juce::String::fromUTF8 (TRASTAZO_PAGE_DIR));

/** Vacío si la extensión no está: hay que añadirla aquí y en la app. */
juce::String expectedType (const juce::File& file)
{
    static const std::map<juce::String, juce::String> types {
        { ".html", "text/html" },
        { ".js", "text/javascript" },
        { ".mjs", "text/javascript" },
        { ".css", "text/css" },
        { ".json", "application/json" },
        { ".svg", "image/svg+xml" },
        { ".png", "image/png" },
        { ".jpg", "image/jpeg" },
        { ".ico", "image/x-icon" },
        { ".woff", "font/woff" },
        { ".woff2", "font/woff2" },
        { ".ttf", "font/ttf" },
        { ".otf", "font/otf" },
        { ".wasm", "application/wasm" },
        { ".sf2", "application/octet-stream" },
        { ".sf3", "application/octet-stream" },
        { ".txt", "text/plain" },
    };
    const auto type = types.find (file.getFileExtension().toLowerCase());
    return type != types.end() ? type->second : juce::String();
}

class PageServerTests final : public juce::UnitTest
{
public:
    PageServerTests() : juce::UnitTest ("PageServer", "trastazo") {}

    void runTest() override
    {
        const auto files = pageFolder.findChildFiles (juce::File::findFiles, true);

        beginTest (utf8 ("Cada archivo de la página se sirve con su contenido y su tipo"));
        expect (! files.isEmpty(), utf8 ("no hay página compilada"));
        for (const auto& file : files)
            expectServed (pathOf (file), file);

        beginTest (utf8 ("«/» es index.html"));
        expectServed ("/", pageFolder.getChildFile ("index.html"));

        beginTest (utf8 ("Lo que va detrás de «?» se ignora"));
        expectServed ("/?prueba=1", pageFolder.getChildFile ("index.html"));
        for (const auto& file : files)
            expectServed (pathOf (file) + "?v=1&otra=/no-existe.js", file);

        beginTest (utf8 ("Un archivo que no existe da error"));
        expectMissing ("/no-existe.html");
        expectMissing ("/assets/no-existe.js");
        expectMissing ("/assets");
        // Existe, pero en otra carpeta.
        expectMissing ("/assets/index.html");
        for (const auto& file : files)
            if (file.getParentDirectory() != pageFolder)
                expectMissing ("/" + file.getFileName());
    }

private:
    static juce::String pathOf (const juce::File& file)
    {
        return "/" + file.getRelativePathFrom (pageFolder).replaceCharacter ('\\', '/');
    }

    void expectServed (const juce::String& path, const juce::File& file)
    {
        const auto served = findPageFile (path);
        expect (served.has_value(), "no se sirve " + path);
        if (! served.has_value())
            return;

        juce::MemoryBlock content;
        expect (file.loadFileAsData (content), "no se puede leer " + file.getFullPathName());
        expect (served->size >= 0 && content.matches (served->data, static_cast<size_t> (served->size)),
                "otro contenido en " + path);

        const auto type = expectedType (file);
        expect (type.isNotEmpty(), utf8 ("falta decidir el tipo de ") + path);
        expectEquals (served->mimeType, type, path);
    }

    void expectMissing (const juce::String& path) { expect (! findPageFile (path).has_value(), "se sirve " + path); }
};

PageServerTests pageServerTests;
}
