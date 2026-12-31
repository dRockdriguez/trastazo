#include "LibraryProtocol.h"

#include <juce_core/juce_core.h>

#include <limits>
#include <optional>
#include <variant>
#include <vector>

namespace
{
using namespace trastazo;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

juce::var readExample (const juce::String& name)
{
    return juce::JSON::parse (juce::File (TRASTAZO_PROTOCOL_DIR).getChildFile (name));
}

bool isNumber (const juce::var& value) { return value.isInt() || value.isInt64() || value.isDouble(); }

// Compara también lo que va dentro de objetos y listas. Los números de los ejemplos son exactos en binario.
bool sameValue (const juce::var& a, const juce::var& b)
{
    if (isNumber (a) && isNumber (b))
        return juce::exactlyEqual (static_cast<double> (a), static_cast<double> (b));

    if (const auto* first = a.getArray())
    {
        const auto* second = b.getArray();
        if (second == nullptr || first->size() != second->size())
            return false;

        for (int i = 0; i < first->size(); ++i)
            if (! sameValue (first->getReference (i), second->getReference (i)))
                return false;

        return true;
    }

    if (const auto* first = a.getDynamicObject())
    {
        const auto* second = b.getDynamicObject();
        if (second == nullptr || first->getProperties().size() != second->getProperties().size())
            return false;

        for (const auto& property : first->getProperties())
            if (! second->hasProperty (property.name) || ! sameValue (property.value, second->getProperty (property.name)))
                return false;

        return true;
    }

    return a.hasSameTypeAs (b) && a == b;
}

// Lo que va en base64 en los ejemplos.
juce::MemoryBlock exampleData()
{
    const juce::uint8 bytes[] { 0, 1, 2, 253, 254, 255, 16 };
    return { bytes, sizeof (bytes) };
}

const char* const songId = "a1b2c3d4-0000-4000-8000-000000000001";
const char* const otherSongId = "a1b2c3d4-0000-4000-8000-000000000002";
const char* const folderId = "f0d1e2c3-0000-4000-8000-000000000001";
const char* const subfolderId = "f0d1e2c3-0000-4000-8000-000000000002";

// La biblioteca del segundo ejemplo, con lo que la página no necesita saber de cada copia.
Library exampleLibrary()
{
    LibrarySong added;
    added.id = songId;
    added.fileName = "ensayo.gp";
    added.extension = "gp";
    added.instruments = { "guitar", "drums" };
    added.size = 7;
    added.sha256 = juce::String::repeatedString ("ab", 32);

    LibrarySong played;
    played.id = otherSongId;
    played.fileName = utf8 ("Canción del Árbol.gp5");
    played.extension = "gp5";
    played.title = utf8 ("Canción del Árbol");
    played.artist = "Los Ejemplos";
    played.instruments = { "bass" };
    played.size = 7;
    played.sha256 = juce::String::repeatedString ("cd", 32);
    played.folderId = juce::String (folderId);
    played.timesPlayed = 3;
    played.secondsPlayed = 3900.5;
    played.lastPlayedAt = 1'798'646'400'000;
    played.lastTrack = 1;

    Library library;
    library.folders = { { folderId, "Rock", std::nullopt }, { subfolderId, "Solos", juce::String (folderId) } };
    library.songs = { added, played };
    return library;
}

const char* const validAdd = R"({"type":"addSong","fileName":"a.gp","data":"AAEC/f7/EA==","title":"","artist":"","instruments":["bass"]})";
const char* const validMove = R"({"type":"moveSongs","ids":["a"],"folderId":"f"})";
const char* const validTrack = R"({"type":"setSongTrack","id":"a","track":0})";
const char* const validPractice = R"({"type":"recordPractice","id":"a","seconds":1,"completed":0,"flush":false})";
const char* const validRead = R"({"type":"readImportFile","index":0})";
const char* const validImport = R"({"type":"importSong","index":0,"title":"","artist":"","instruments":["bass"]})";

class LibraryProtocolTests final : public juce::UnitTest
{
public:
    LibraryProtocolTests() : juce::UnitTest ("LibraryProtocol", "trastazo") {}

    void runTest() override
    {
        beginTest (utf8 ("Se leen todas las órdenes de library-commands.json"));
        {
            const auto commands = readExample ("library-commands.json");
            expectEquals (commands.size(), 19);

            if (commands.size() == 19)
            {
                expectCommand<RequestLibrary> (commands[0], [] (const auto&) { return true; });
                expectCommand<AddSong> (commands[1], [] (const auto& c)
                {
                    return c.fileName == "ensayo.gp" && c.data == exampleData() && c.title.isEmpty() && c.artist.isEmpty()
                        && c.instruments == juce::StringArray { "guitar", "drums" };
                });
                expectCommand<AddSong> (commands[2], [] (const auto& c)
                {
                    return c.fileName == utf8 ("Canción del Árbol.gp5") && c.data == exampleData()
                        && c.title == utf8 ("Canción del Árbol") && c.artist == "Los Ejemplos"
                        && c.instruments == juce::StringArray { "bass" };
                });
                expectCommand<OpenSong> (commands[3], [] (const auto& c) { return c.id == songId; });
                expectCommand<RemoveSong> (commands[4], [] (const auto& c) { return c.id == songId; });
                expectCommand<CreateFolder> (commands[5], [] (const auto& c) { return c.name == "Rock"; });
                expectCommand<CreateFolder> (commands[6], [] (const auto& c) { return c.name == "Solos"; });
                expectCommand<RenameFolder> (commands[7], [] (const auto& c)
                                             { return c.id == folderId && c.name == "Directo"; });
                expectCommand<DeleteFolder> (commands[8], [] (const auto& c) { return c.id == folderId; });
                expectCommand<MoveSongs> (commands[9], [] (const auto& c)
                {
                    return c.ids == juce::StringArray { songId, otherSongId } && c.folderId == juce::String (folderId);
                });
                expectCommand<MoveSongs> (commands[10], [] (const auto& c)
                                          { return c.ids == juce::StringArray { songId } && ! c.folderId.has_value(); });
                expectCommand<SetSongTrack> (commands[11], [] (const auto& c) { return c.id == songId && c.track == 0; });
                expectCommand<SetSongTrack> (commands[12], [] (const auto& c) { return c.id == songId && c.track == 2; });
                expectCommand<RecordPractice> (commands[13], [] (const auto& c)
                {
                    return c.id == songId && juce::exactlyEqual (c.seconds, 1.0) && c.completed == 0 && ! c.flush;
                });
                expectCommand<RecordPractice> (commands[14], [] (const auto& c)
                {
                    return c.id == songId && juce::exactlyEqual (c.seconds, 0.25) && c.completed == 1 && c.flush;
                });
                expectCommand<ChooseImportFolder> (commands[15], [] (const auto&) { return true; });
                expectCommand<ReadImportFile> (commands[16], [] (const auto& c) { return c.index == 0; });
                expectCommand<ImportSong> (commands[17], [] (const auto& c)
                {
                    return c.index == 1 && c.title == utf8 ("Canción del Árbol") && c.artist == "Los Ejemplos"
                        && c.instruments == juce::StringArray { "bass" };
                });
                expectCommand<EndImport> (commands[18], [] (const auto&) { return true; });
            }
        }

        beginTest (utf8 ("Todos los sucesos salen igual que en library-events.json, con parentId siempre en las carpetas"));
        {
            const std::vector<juce::var> events {
                toVar (Library()),
                toVar (exampleLibrary()),
                toVar (AddResult { "ensayo.gp", AddOutcome::added }),
                toVar (AddResult { "copia.gp", AddOutcome::duplicate }),
                toVar (AddResult { "cortado.gp", AddOutcome::failed }),
                toVar (SongContent { songId, exampleData() }),
                toVar (SongUnavailable { songId }),
                toVar (WriteFailed {}),
                toVar (ImportScanning { "Grupo" }),
                toVar (ImportScanned { { "ensayo.gp", utf8 ("Directo/Canción del Árbol.gp5") }, { "Directo/Privado" } }),
                toVar (ImportFile { 0, exampleData() }),
                toVar (ImportFileFailed { 1 }),
                toVar (ImportResult { 0, ImportOutcome::added }),
                toVar (ImportResult { 1, ImportOutcome::present }),
                toVar (ImportResult { 2, ImportOutcome::repeated }),
                toVar (ImportResult { 3, ImportOutcome::failed })
            };

            const auto expected = readExample ("library-events.json");
            expectEquals (expected.size(), static_cast<int> (events.size()));

            for (int i = 0; i < expected.size() && i < static_cast<int> (events.size()); ++i)
            {
                const auto& event = events[static_cast<size_t> (i)];
                expectSameMessage (event, expected[i]);
                // Y también ya escritos, que es como llegan a la página.
                expectSameMessage (juce::JSON::parse (juce::JSON::toString (event, true)), expected[i]);
            }
        }

        beginTest (utf8 ("Una orden de la biblioteca desconocida se ignora"));
        {
            expectIgnored (R"({"type":"explode"})");
            expectIgnored (R"({"type":"RequestLibrary"})");
            expectIgnored (R"({"type":7})");
            expectIgnored (R"({"id":"a"})");
            expectIgnored (R"([{"type":"requestLibrary"}])");
            expect (! parseLibraryCommand (juce::var()).has_value(), "null");
            expect (! parseLibraryCommand (juce::var ("requestLibrary")).has_value(), "texto suelto");
        }

        beginTest (utf8 ("Una orden a la que le falta un campo, o con uno de otro tipo, se ignora"));
        {
            for (const auto* json : { validAdd, validMove, validTrack, validPractice, validRead, validImport,
                                      R"({"type":"openSong","id":"a"})", R"({"type":"removeSong","id":"a"})",
                                      R"({"type":"createFolder","name":"Rock","parentId":"f"})",
                                      R"({"type":"renameFolder","id":"f","name":"Rock"})",
                                      R"({"type":"deleteFolder","id":"f"})" })
                expectEveryFieldNeeded (json);
        }

        beginTest (utf8 ("Datos que no son base64, o listas con algo que no es un texto, se ignoran"));
        {
            for (const auto* data : { "esto no es base64", "AAEC/f7/EA", "AAEC*f7/", "=AAA", "7.AAAA" })
                expectIgnoredWith (validAdd, "data", data);

            const juce::var mixed (juce::Array<juce::var> { "a", 7 });
            expectIgnoredWith (validAdd, "instruments", mixed);
            expectIgnoredWith (validMove, "ids", mixed);
            expectIgnoredWith (validImport, "instruments", mixed);
        }

        beginTest (utf8 ("Números negativos, no finitos o no enteros donde se cuenta se ignoran"));
        {
            const auto infinity = std::numeric_limits<double>::infinity();
            for (const auto& value : { juce::var (-1), juce::var (2.5), juce::var (infinity) })
            {
                expectIgnoredWith (validTrack, "track", value);
                expectIgnoredWith (validPractice, "completed", value);
                expectIgnoredWith (validRead, "index", value);
                expectIgnoredWith (validImport, "index", value);
            }

            for (const auto value : { -1.0, infinity, std::numeric_limits<double>::quiet_NaN() })
                expectIgnoredWith (validPractice, "seconds", value);
        }
    }

private:
    void expectSameMessage (const juce::var& actual, const juce::var& expected)
    {
        expect (sameValue (actual, expected),
                "Sale:\n" + juce::JSON::toString (actual) + "\nSe esperaba:\n" + juce::JSON::toString (expected));
    }

    template <typename Command, typename Check>
    void expectCommand (const juce::var& message, Check&& hasExpectedFields)
    {
        const auto text = juce::JSON::toString (message, true);
        const auto command = parseLibraryCommand (message);
        expect (command.has_value(), "Se ha ignorado: " + text);

        if (! command.has_value())
            return;

        const auto* parsed = std::get_if<Command> (&*command);
        expect (parsed != nullptr, utf8 ("Se ha leído como otra orden: ") + text);

        if (parsed != nullptr)
            expect (hasExpectedFields (*parsed), "Campos distintos de los de: " + text);
    }

    void expectIgnored (const juce::String& json)
    {
        const auto message = juce::JSON::parse (json);
        expect (! message.isVoid(), utf8 ("El JSON del test no es válido: ") + json);
        expect (! parseLibraryCommand (message).has_value(), "No se ha ignorado: " + json);
    }

    // El mensaje es válido y deja de serlo al poner ese valor en ese campo.
    void expectIgnoredWith (const juce::String& json, const juce::Identifier& field, const juce::var& replacement)
    {
        const auto message = juce::JSON::parse (json);
        expect (parseLibraryCommand (message).has_value(), utf8 ("Antes de estropearla debe ser válida: ") + json);

        message.getDynamicObject()->setProperty (field, replacement);
        expect (! parseLibraryCommand (message).has_value(),
                "No se ha ignorado con " + field.toString() + " = " + replacement.toString() + ": " + json);
    }

    // Se ignora si le falta cualquiera de sus campos o si es de otro tipo.
    void expectEveryFieldNeeded (const juce::String& json)
    {
        const auto original = juce::JSON::parse (json);
        for (const auto& property : original.getDynamicObject()->getProperties())
        {
            const auto message = juce::JSON::parse (json);
            message.getDynamicObject()->removeProperty (property.name);
            expect (! parseLibraryCommand (message).has_value(),
                    "No se ha ignorado sin " + property.name.toString() + ": " + json);

            expectIgnoredWith (json, property.name, property.value.isString() ? juce::var (7) : juce::var ("texto"));
        }
    }
};

LibraryProtocolTests libraryProtocolTests;
}
