#include "LibraryProtocol.h"
#include "LibraryStore.h"

#include <juce_core/juce_core.h>

namespace
{
using namespace trastazo;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

// Carpeta propia de cada caso, que se borra al terminar.
struct TemporaryFolder
{
    TemporaryFolder() { folder.createDirectory(); }
    ~TemporaryFolder() { folder.deleteRecursively(); }

    juce::File library() const { return folder.getChildFile ("library"); }
    juce::File index() const { return library().getChildFile ("library.json"); }
    juce::File damaged() const { return library().getChildFile ("library.json.damaged"); }

    const juce::File folder = juce::File::getSpecialLocation (juce::File::tempDirectory)
                                  .getChildFile ("trastazo-tests-" + juce::Uuid().toString());
};

// Dos carpetas, una de ellas vacía; una canción con todos sus datos y otra recién añadida.
Library fullLibrary()
{
    LibrarySong played;
    played.id = "3f2a";
    played.fileName = utf8 ("Canción  del Árbol.GP5");
    played.extension = "gp5";
    played.title = utf8 ("Canción del Árbol");
    played.artist = utf8 ("Íñigo y los Ñandús");
    played.instruments = { "guitar", "bass", "drums" };
    played.size = 5'000'000'000; // no cabe en 32 bits
    played.sha256 = juce::String::repeatedString ("ab", 32);
    played.folderId = juce::String ("rock");
    played.timesPlayed = 3;
    played.secondsPlayed = 40.5;
    played.lastPlayedAt = 1'798'588'800'123; // milisegundos desde 1970
    played.lastTrack = 0;                    // la primera pista no es «ninguna»

    LibrarySong added;
    added.id = "9c1b";
    added.fileName = "ensayo.gp";
    added.extension = "gp";
    added.size = 12;
    added.sha256 = juce::String::repeatedString ("cd", 32);

    Library library;
    library.folders = { { "rock", utf8 ("Rock  añejo") }, { "vacia", "Directo" } };
    library.songs = { played, added };
    return library;
}

// Un índice con esas carpetas, escritas tal cual, y sin canciones.
juce::String indexWith (const char* folders)
{
    return juce::String (R"({"version":1,"folders":)") + folders + R"(,"songs":[]})";
}

// De qué carpeta cuelga cada una: «hija<madre», o solo «hija» si no lleva parentId.
juce::String parentsOf (const juce::var& folders)
{
    juce::StringArray parents;
    if (const auto* array = folders.getArray())
        for (const auto& folder : *array)
            parents.add (folder["id"].toString()
                         + (folder["parentId"].isString() ? "<" + folder["parentId"].toString() : juce::String()));

    return parents.joinIntoString (", ");
}

class LibraryStoreTests final : public juce::UnitTest
{
public:
    LibraryStoreTests() : juce::UnitTest ("LibraryStore", "trastazo") {}

    void runTest() override
    {
        beginTest (utf8 ("Volver a abrirla: se conservan las canciones, las carpetas y todos sus datos"));
        {
            const TemporaryFolder temporary;
            expect (LibraryStore (temporary.library()).save (fullLibrary()));
            expectSame (LibraryStore (temporary.library()).load(), fullLibrary());
        }

        beginTest (utf8 ("Guardar otra vez sustituye lo anterior, sin dejar archivos temporales"));
        {
            const TemporaryFolder temporary;
            LibraryStore store (temporary.library());
            expect (store.save (fullLibrary()));
            expect (store.save (Library()));
            expectSame (LibraryStore (temporary.library()).load(), Library());
            expectEquals (temporary.library().getNumberOfChildFiles (juce::File::findFilesAndDirectories), 1,
                          "Solo debe quedar library.json");
        }

        beginTest (utf8 ("El índice tiene los campos acordados, con null en lo que aún no hay"));
        {
            const TemporaryFolder temporary;
            expect (LibraryStore (temporary.library()).save (fullLibrary()));
            const auto json = juce::JSON::parse (temporary.index());

            expectKeys (json, { "version", "folders", "songs" });
            expectEquals (static_cast<int> (json["version"]), 1);
            expectKeys (json["folders"][0], { "id", "name" });
            for (int i = 0; i < 2; ++i)
                expectKeys (json["songs"][i], { "id", "fileName", "extension", "title", "artist", "instruments",
                                                "size", "sha256", "folderId", "timesPlayed", "secondsPlayed",
                                                "lastPlayedAt", "lastTrack" });

            const auto added = json["songs"][1];
            expect (added["folderId"].isVoid(), "folderId");
            expect (added["lastPlayedAt"].isVoid(), "lastPlayedAt");
            expect (added["lastTrack"].isVoid(), "lastTrack");
        }

        beginTest (utf8 ("Sin índice la biblioteca está vacía y no se aparta nada"));
        {
            const TemporaryFolder temporary;
            expectSame (LibraryStore (temporary.library()).load(), Library());
            expect (! temporary.damaged().exists());
        }

        beginTest (utf8 ("Un índice que no se entiende da una biblioteca vacía y se aparta como library.json.damaged antes de escribir otro"));
        {
            for (const auto* text : { "", "hola", "[]", "7", "null", R"({"version":1,"songs":[{"id":"3f)" })
            {
                logMessage (juce::String ("  ") + juce::String (text).quoted());
                const TemporaryFolder temporary;
                temporary.library().createDirectory();
                expect (temporary.index().replaceWithText (text), "No se ha podido preparar el índice del test");

                LibraryStore store (temporary.library());
                expectSame (store.load(), Library());
                expect (store.save (fullLibrary()));

                expect (temporary.damaged().existsAsFile(), "library.json.damaged");
                expectEquals (temporary.damaged().loadFileAsString(), juce::String (text));
                expectSame (LibraryStore (temporary.library()).load(), fullLibrary());
            }
        }

        beginTest (utf8 ("Biblioteca de la versión anterior: se lee y se vuelve a escribir igual, sin parentId"));
        {
            const auto* previous = R"({"version":1,"folders":[{"id":"rock","name":"Rock"},{"id":"vacia","name":"Directo"}],)"
                                   R"("songs":[{"id":"3f2a","fileName":"a.gp5","extension":"gp5","title":"A","artist":"B",)"
                                   R"("instruments":["bass"],"size":7,"sha256":"abab","folderId":"rock","timesPlayed":3,)"
                                   R"("secondsPlayed":40.5,"lastPlayedAt":1798588800123,"lastTrack":1}]})";
            const TemporaryFolder temporary;
            temporary.library().createDirectory();
            expect (temporary.index().replaceWithText (previous), "No se ha podido preparar el índice del test");

            LibraryStore store (temporary.library());
            expect (store.save (store.load()));

            expectEquals (juce::JSON::toString (juce::JSON::parse (temporary.index()), true),
                          juce::JSON::toString (juce::JSON::parse (juce::String (previous)), true));
            expect (! temporary.damaged().exists());
        }

        beginTest (utf8 ("Carpetas en árbol: al volver a abrirla cada subcarpeta sigue en su carpeta, a cualquier nivel"));
        {
            // La nieta va antes que sus madres: el orden del índice no importa.
            const TemporaryFolder temporary;
            temporary.library().createDirectory();
            expect (temporary.index().replaceWithText (indexWith (
                        R"([{"id":"anio","name":"2025","parentId":"directo"},{"id":"grupo","name":"Grupo"},)"
                        R"({"id":"directo","name":"Directo","parentId":"grupo"}])")),
                    "No se ha podido preparar el índice del test");

            LibraryStore store (temporary.library());
            expect (store.save (store.load()));
            const auto folders = juce::JSON::parse (temporary.index())["folders"];

            expectEquals (parentsOf (folders), juce::String ("anio<directo, grupo, directo<grupo"));
            // Solo se escribe cuando existe.
            expectKeys (folders[0], { "id", "name", "parentId" });
            expectKeys (folders[1], { "id", "name" });
        }

        beginTest (utf8 ("Un parentId que no existe o que forma un ciclo deja la carpeta en el primer nivel, sin dar el índice por dañado"));
        {
            struct Case { const char* folders; const char* expected; };
            for (const auto& [folders, expected] : {
                     Case { R"([{"id":"a","name":"A","parentId":"nadie"},{"id":"b","name":"B","parentId":"a"}])", "a, b<a" },
                     Case { R"([{"id":"a","name":"A","parentId":"a"}])", "a" },
                     Case { R"([{"id":"a","name":"A","parentId":"b"},{"id":"b","name":"B","parentId":"a"}])", "a, b" },
                     Case { R"([{"id":"a","name":"A","parentId":"c"},{"id":"b","name":"B","parentId":"a"},)"
                            R"({"id":"c","name":"C","parentId":"b"}])", "a, b, c" } })
            {
                logMessage (juce::String ("  ") + folders);
                const TemporaryFolder temporary;
                temporary.library().createDirectory();
                expect (temporary.index().replaceWithText (indexWith (folders)),
                        "No se ha podido preparar el índice del test");

                LibraryStore store (temporary.library());
                const auto loaded = store.load();

                // Lo que recibe la página: parentId va siempre, texto o null.
                const auto message = toVar (loaded)["folders"];
                expectEquals (parentsOf (message), juce::String (expected), "Mensaje library");
                for (int i = 0; i < message.size(); ++i)
                    expect (message[i].hasProperty ("parentId"), "Falta parentId en el mensaje");

                expect (store.save (loaded));
                expectEquals (parentsOf (juce::JSON::parse (temporary.index())["folders"]), juce::String (expected),
                              "library.json");
                expect (! temporary.damaged().exists(), "library.json.damaged");
            }
        }

        beginTest (utf8 ("Si no se puede escribir, save devuelve false"));
        {
            const TemporaryFolder temporary;
            expect (temporary.library().replaceWithText ("contenido"));
            expect (! LibraryStore (temporary.library()).save (fullLibrary()));
            expectEquals (temporary.library().loadFileAsString(), juce::String ("contenido"));
        }
    }

private:
    void expectSame (const Library& actual, const Library& expected)
    {
        expectEquals (static_cast<int> (actual.folders.size()), static_cast<int> (expected.folders.size()), "folders");
        if (actual.folders.size() == expected.folders.size())
            for (size_t i = 0; i < expected.folders.size(); ++i)
            {
                expectEquals (actual.folders[i].id, expected.folders[i].id);
                expectEquals (actual.folders[i].name, expected.folders[i].name);
            }

        expectEquals (static_cast<int> (actual.songs.size()), static_cast<int> (expected.songs.size()), "songs");
        if (actual.songs.size() != expected.songs.size())
            return;

        for (size_t i = 0; i < expected.songs.size(); ++i)
        {
            const auto& song = actual.songs[i];
            const auto& wanted = expected.songs[i];
            expectEquals (song.id, wanted.id);
            expectEquals (song.fileName, wanted.fileName);
            expectEquals (song.extension, wanted.extension);
            expectEquals (song.title, wanted.title);
            expectEquals (song.artist, wanted.artist);
            expectEquals (song.instruments.joinIntoString (","), wanted.instruments.joinIntoString (","));
            expect (song.size == wanted.size, "size");
            expectEquals (song.sha256, wanted.sha256);
            expect (song.folderId == wanted.folderId, "folderId");
            expectEquals (song.timesPlayed, wanted.timesPlayed);
            expectEquals (song.secondsPlayed, wanted.secondsPlayed);
            expect (song.lastPlayedAt == wanted.lastPlayedAt, "lastPlayedAt");
            expect (song.lastTrack == wanted.lastTrack, "lastTrack");
        }
    }

    void expectKeys (const juce::var& value, juce::StringArray expected)
    {
        juce::StringArray actual;
        if (const auto* object = value.getDynamicObject())
            for (const auto& property : object->getProperties())
                actual.add (property.name.toString());

        actual.sort (false);
        expected.sort (false);
        expectEquals (actual.joinIntoString (", "), expected.joinIntoString (", "));
    }
};

LibraryStoreTests libraryStoreTests;
}
