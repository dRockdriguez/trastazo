#include "LibraryController.h"

#include <juce_core/juce_core.h>

#include <cstring>
#include <vector>

#if ! JUCE_WINDOWS
 #include <csignal>
 #include <sys/resource.h>
 #include <sys/stat.h>
#endif

namespace
{
using namespace trastazo;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

juce::MemoryBlock bytes (const juce::String& text) { return { text.toRawUTF8(), text.getNumBytesAsUTF8() }; }

// La SHA-256 de «abc», del estándar.
const char* const abcSha256 = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

// La biblioteca y el original de cada caso, en una carpeta propia que se borra al terminar.
struct TemporaryFolder
{
    TemporaryFolder() { folder.createDirectory(); }
    ~TemporaryFolder() { folder.deleteRecursively(); }

    juce::File library() const { return folder.getChildFile ("library"); }
    juce::File copy (const LibrarySong& song) const
    {
        return library().getChildFile ("songs").getChildFile (song.id + "." + song.extension);
    }

    const juce::File folder = juce::File::getSpecialLocation (juce::File::tempDirectory)
                                  .getChildFile ("trastazo-tests-" + juce::Uuid().toString());
};

struct Rig
{
    // Con una biblioteca ya guardada, como al volver a abrir la app.
    explicit Rig (const Library& initial = {}) : controller (prepare (initial), [this] { return now; })
    {
        controller.onEvent = [this] (const LibraryEvent& event) { events.push_back (event); };
    }

    juce::File prepare (const Library& initial) const
    {
        if (! initial.songs.empty() || ! initial.folders.empty())
            LibraryStore (temporary.library()).save (initial);

        return temporary.library();
    }

    void add (const juce::String& fileName, const juce::MemoryBlock& data)
    {
        controller.handle (AddSong { fileName, data, {}, {}, { "guitar" } });
    }

    Library saved() const { return LibraryStore (temporary.library()).load(); }

    template <typename Event>
    std::vector<Event> all() const
    {
        std::vector<Event> found;
        for (const auto& event : events)
            if (const auto* match = std::get_if<Event> (&event))
                found.push_back (*match);

        return found;
    }

    const TemporaryFolder temporary;
    juce::int64 now = 1'800'000'000'000; // milisegundos desde 1970; solo avanza cuando lo dice el test
    std::vector<LibraryEvent> events;
    LibraryController controller;
};

// Tres canciones en «Sin carpeta», con datos que no son los de recién añadida, y dos carpetas vacías.
Library playedLibrary()
{
    Library library;
    library.folders = { { "rock", "Rock" }, { "directo", "Directo" } };

    for (const auto* id : { "uno", "dos", "tres" })
    {
        LibrarySong song;
        song.id = id;
        song.fileName = song.id + ".gp";
        song.extension = "gp";
        song.title = "Tema " + song.id;
        song.artist = "Grupo";
        song.instruments = { "bass" };
        song.size = 3;
        song.sha256 = abcSha256;
        song.timesPlayed = 3;
        song.secondsPlayed = 40.5;
        song.lastPlayedAt = 1'798'588'800'123;
        song.lastTrack = 1;
        library.songs.push_back (song);
    }

    return library;
}

// «Grupo» > «Directo» > «2025», y aparte «Otra» > «Directo». Las canciones de `playedLibrary`: una en
// «Grupo», otra en «2025» y la tercera en el «Directo» de «Otra».
Library nestedLibrary()
{
    auto library = playedLibrary();
    library.folders = { { "grupo", "Grupo", std::nullopt },
                        { "directo", "Directo", juce::String ("grupo") },
                        { "anio", "2025", juce::String ("directo") },
                        { "otra", "Otra", std::nullopt },
                        { "otro-directo", "Directo", juce::String ("otra") } };
    library.songs[0].folderId = juce::String ("grupo");
    library.songs[1].folderId = juce::String ("anio");
    library.songs[2].folderId = juce::String ("otro-directo");
    return library;
}

// La ruta de cada carpeta, ordenadas: «Grupo/Directo».
juce::String tree (const Library& library)
{
    juce::StringArray paths;
    for (const auto& folder : library.folders)
    {
        auto path = folder.name;
        for (auto above = folder.parentId; above.has_value();)
        {
            const auto parent = std::find_if (library.folders.begin(), library.folders.end(),
                                              [&above] (const LibraryFolder& other) { return other.id == *above; });
            if (parent == library.folders.end())
                return "parentId perdido en " + folder.name;

            path = parent->name + "/" + path;
            above = parent->parentId;
        }

        paths.add (path);
    }

    paths.sort (false);
    return paths.joinIntoString (", ");
}

// La orden como la manda la página; sin `parentId`, en el primer nivel.
void createFolder (Rig& rig, const juce::String& name, const juce::var& parentId = {})
{
    auto* message = new juce::DynamicObject();
    message->setProperty ("type", "createFolder");
    message->setProperty ("name", name);
    message->setProperty ("parentId", parentId);

    if (const auto command = parseLibraryCommand (juce::var (message)))
        rig.controller.handle (*command);
}

// El identificador de la primera con ese nombre.
juce::String idOf (const Rig& rig, const juce::String& name)
{
    for (const auto& folder : rig.saved().folders)
        if (folder.name == name)
            return folder.id;

    return "no-esta";
}

class LibraryControllerTests final : public juce::UnitTest
{
public:
    LibraryControllerTests() : juce::UnitTest ("LibraryController", "trastazo") {}

    void runTest() override
    {
        beginTest (utf8 ("Añadir una canción guarda la copia, sus datos, el tamaño y la SHA-256, y lo dice"));
        {
            Rig rig;
            rig.controller.handle (AddSong { utf8 ("Canción del Árbol.GP5"), bytes ("abc"),
                                             utf8 ("Canción del Árbol"), utf8 ("Íñigo"), { "guitar", "drums" } });

            const auto library = rig.saved();
            expectEquals (static_cast<int> (library.songs.size()), 1);
            if (library.songs.size() == 1)
            {
                const auto& song = library.songs.front();
                expect (song.id.isNotEmpty(), "id");
                expectEquals (song.fileName, utf8 ("Canción del Árbol.GP5"));
                expectEquals (song.extension, juce::String ("gp5"));
                expectEquals (song.title, utf8 ("Canción del Árbol"));
                expectEquals (song.artist, utf8 ("Íñigo"));
                expectEquals (song.instruments.joinIntoString (","), juce::String ("guitar,drums"));
                expect (song.size == 3, "size");
                expectEquals (song.sha256, juce::String (abcSha256));
                expect (! song.folderId.has_value(), "folderId");
                expectEquals (song.timesPlayed, 0);
                expectEquals (song.secondsPlayed, 0.0);
                expect (! song.lastPlayedAt.has_value(), "lastPlayedAt");
                expect (! song.lastTrack.has_value(), "lastTrack");
                expectCopy (rig.temporary.copy (song), bytes ("abc"));
            }

            const auto results = rig.all<AddResult>();
            expectEquals (static_cast<int> (results.size()), 1);
            if (results.size() == 1)
            {
                expectEquals (results.front().fileName, utf8 ("Canción del Árbol.GP5"));
                expect (results.front().result == AddOutcome::added, "added");
            }

            const auto listed = rig.all<Library>();
            expect (! listed.empty() && listed.back().songs.size() == 1, "Falta el suceso con la biblioteca");
        }

        beginTest (utf8 ("Añadir otra conserva la anterior, cada una con su identificador y su copia"));
        {
            Rig rig;
            rig.add ("uno.gp", bytes ("uno"));
            rig.add ("dos.gp", bytes ("dos"));

            const auto library = rig.saved();
            expectEquals (static_cast<int> (library.songs.size()), 2);
            if (library.songs.size() == 2)
            {
                expect (library.songs[0].id != library.songs[1].id, "id repetido");
                expectCopy (rig.temporary.copy (library.songs[0]), bytes ("uno"));
                expectCopy (rig.temporary.copy (library.songs[1]), bytes ("dos"));
            }
        }

        beginTest (utf8 ("Original borrado: el original no se toca al añadirlo y la canción sigue sin él"));
        {
            Rig rig;
            const auto original = rig.temporary.folder.getChildFile ("ensayo.gp");
            expect (original.replaceWithText ("abc"));
            const auto modified = original.getLastModificationTime();

            juce::MemoryBlock data;
            expect (original.loadFileAsData (data));
            rig.add (original.getFileName(), data);

            expectCopy (original, bytes ("abc"));
            expect (original.getLastModificationTime() == modified, "Se ha tocado el original");
            expect (original.deleteFile());

            const auto library = rig.saved();
            expectEquals (static_cast<int> (library.songs.size()), 1);
            if (library.songs.size() == 1)
                expectCopy (rig.temporary.copy (library.songs.front()), bytes ("abc"));
        }

        beginTest (utf8 ("El mismo archivo con otro nombre, o dos iguales a la vez: da duplicate y no añade nada"));
        {
            Rig rig;
            rig.add ("demo.gp", bytes ("abc"));
            const auto index = rig.temporary.library().getChildFile ("library.json");
            const auto before = index.loadFileAsString();
            rig.events.clear();

            rig.add ("copia.gp", bytes ("abc"));

            expectDuplicate (rig.all<AddResult>(), "copia.gp");
            expect (rig.all<Library>().empty(), "No ha cambiado nada: no se manda la biblioteca");
            expectEquals (index.loadFileAsString(), before);
            expectEquals (rig.temporary.library().getChildFile ("songs").getNumberOfChildFiles (juce::File::findFiles), 1);
        }

        beginTest (utf8 ("Al volver a abrir la app, un archivo ya guardado sigue dando duplicate, aunque falte su copia"));
        {
            Rig rig;
            rig.add ("demo.gp", bytes ("abc"));
            const auto library = rig.saved();
            expectEquals (static_cast<int> (library.songs.size()), 1);
            if (library.songs.size() == 1)
                expect (rig.temporary.copy (library.songs.front()).deleteFile());

            LibraryController reopened { rig.temporary.library() };
            std::vector<AddResult> results;
            reopened.onEvent = [&results] (const LibraryEvent& event)
            {
                if (const auto* result = std::get_if<AddResult> (&event))
                    results.push_back (*result);
            };
            reopened.handle (AddSong { "otra vez.gp", bytes ("abc"), {}, {}, { "guitar" } });

            expectDuplicate (results, "otra vez.gp");
            expectEquals (static_cast<int> (rig.saved().songs.size()), 1);
        }

        beginTest (utf8 ("Elegir una canción devuelve el contenido de su copia, también al volver a abrir la app"));
        {
            Rig rig;
            rig.add ("demo.gp", bytes ("abc"));
            const auto id = onlyId (rig);
            rig.events.clear();

            rig.controller.handle (OpenSong { id });
            expectContent (rig.all<SongContent>(), id, bytes ("abc"));
            expect (rig.all<SongUnavailable>().empty(), "songUnavailable");
            expect (rig.all<Library>().empty(), "No ha cambiado nada: no se manda la biblioteca");

            LibraryController reopened { rig.temporary.library() };
            std::vector<SongContent> contents;
            reopened.onEvent = [&contents] (const LibraryEvent& event)
            {
                if (const auto* content = std::get_if<SongContent> (&event))
                    contents.push_back (*content);
            };
            reopened.handle (OpenSong { id });
            expectContent (contents, id, bytes ("abc"));
        }

        beginTest (utf8 ("Copia borrada o cambiada: da songUnavailable sin contenido y la otra se abre"));
        {
            // «abd» tiene el mismo tamaño que el original: solo la SHA-256 lo distingue.
            for (const auto* changed : { static_cast<const char*> (nullptr), "abd", "abcd", "" })
            {
                logMessage (changed == nullptr ? juce::String ("  borrada") : "  " + juce::String (changed).quoted());
                Rig rig;
                rig.add ("rota.gp", bytes ("abc"));
                rig.add ("sana.gp", bytes ("sana"));
                const auto library = rig.saved();
                expectEquals (static_cast<int> (library.songs.size()), 2);
                if (library.songs.size() != 2)
                    continue;

                const auto broken = library.songs[0];
                const auto healthy = library.songs[1].id;
                const auto copy = rig.temporary.copy (broken);
                expect (changed == nullptr ? copy.deleteFile() : copy.replaceWithData (changed, std::strlen (changed)));
                rig.events.clear();

                rig.controller.handle (OpenSong { broken.id });
                const auto unavailable = rig.all<SongUnavailable>();
                expectEquals (static_cast<int> (unavailable.size()), 1);
                if (unavailable.size() == 1)
                    expectEquals (unavailable.front().id, broken.id);
                expect (rig.all<SongContent>().empty(), "No se manda contenido dañado");

                rig.controller.handle (OpenSong { healthy });
                expectContent (rig.all<SongContent>(), healthy, bytes ("sana"));
                expectEquals (static_cast<int> (rig.all<SongUnavailable>().size()), 1);
                expectEquals (static_cast<int> (rig.saved().songs.size()), 2);
            }
        }

        beginTest (utf8 ("Quitar borra la entrada y la copia, no el original ni las demás, y se puede volver a añadir"));
        {
            Rig rig;
            const auto original = rig.temporary.folder.getChildFile ("demo.gp");
            expect (original.replaceWithText ("abc"));
            rig.add ("demo.gp", bytes ("abc"));
            rig.add ("otra.gp", bytes ("otra"));
            const auto before = rig.saved();
            expectEquals (static_cast<int> (before.songs.size()), 2);
            if (before.songs.size() == 2)
            {
                const auto removed = before.songs[0];
                const auto kept = before.songs[1];
                rig.events.clear();

                rig.controller.handle (RemoveSong { removed.id });

                const auto after = rig.saved();
                expectEquals (static_cast<int> (after.songs.size()), 1);
                if (after.songs.size() == 1)
                    expectEquals (after.songs.front().id, kept.id);

                expect (! rig.temporary.copy (removed).exists(), "La copia sigue");
                expectCopy (rig.temporary.copy (kept), bytes ("otra"));
                expectCopy (original, bytes ("abc"));

                const auto listed = rig.all<Library>();
                expectEquals (static_cast<int> (listed.size()), 1);
                if (listed.size() == 1)
                {
                    expectEquals (static_cast<int> (listed.front().songs.size()), 1);
                    if (listed.front().songs.size() == 1)
                        expectEquals (listed.front().songs.front().id, kept.id);
                }
                expect (rig.all<WriteFailed>().empty(), "writeFailed");

                rig.events.clear();
                rig.add ("demo.gp", bytes ("abc"));
                const auto results = rig.all<AddResult>();
                expect (results.size() == 1 && results.front().result == AddOutcome::added, "added");
            }
        }

        beginTest (utf8 ("Si no se puede escribir el índice al quitar, da writeFailed y la canción sigue con su copia"));
        {
            Rig rig;
            rig.add ("demo.gp", bytes ("abc"));
            const auto library = rig.saved();
            const auto id = onlyId (rig);
            if (library.songs.size() == 1)
            {
                // Una carpeta con algo dentro donde va el índice: no se puede sustituir.
                const auto index = rig.temporary.library().getChildFile ("library.json");
                expect (index.deleteFile());
                expect (index.getChildFile ("ocupado").create().wasOk());
                rig.events.clear();

                rig.controller.handle (RemoveSong { id });

                expectEquals (static_cast<int> (rig.all<WriteFailed>().size()), 1);
                for (const auto& listed : rig.all<Library>())
                    expectEquals (static_cast<int> (listed.songs.size()), 1);

                expectCopy (rig.temporary.copy (library.songs.front()), bytes ("abc"));
                rig.events.clear();
                rig.controller.handle (OpenSong { id });
                expectContent (rig.all<SongContent>(), id, bytes ("abc"));
            }
        }

        beginTest (utf8 ("Crear carpetas guarda cada una con su nombre sin espacios sobrantes, y lo dice"));
        {
            Rig rig;
            rig.add ("demo.gp", bytes ("abc"));
            rig.events.clear();

            rig.controller.handle (CreateFolder { "  Rock  " });
            rig.controller.handle (CreateFolder { utf8 ("Para  el sábado") });

            const auto library = rig.saved();
            expectNames (library, { "Rock", utf8 ("Para  el sábado") });
            if (library.folders.size() == 2)
            {
                expect (library.folders[0].id.isNotEmpty(), "id");
                expect (library.folders[0].id != library.folders[1].id, "id repetido");
            }
            expectEquals (static_cast<int> (library.songs.size()), 1);

            const auto listed = rig.all<Library>();
            expectEquals (static_cast<int> (listed.size()), 2);
            if (listed.size() == 2)
                expectNames (listed.back(), { "Rock", utf8 ("Para  el sábado") });
        }

        beginTest (utf8 ("Renombrar una carpeta cambia solo su nombre, también si solo cambian mayúsculas o tildes"));
        {
            Rig rig;
            rig.controller.handle (CreateFolder { "Rock" });
            rig.controller.handle (CreateFolder { "Ensayo" });
            const auto ids = folderIds (rig, 2);
            if (ids.size() == 2)
            {
                rig.events.clear();
                rig.controller.handle (RenameFolder { ids[0], "  Directo " });
                expectNames (rig.saved(), { "Directo", "Ensayo" });

                rig.controller.handle (RenameFolder { ids[0], utf8 ("DIRECTÓ") });
                expectNames (rig.saved(), { utf8 ("DIRECTÓ"), "Ensayo" });
                expect (folderIds (rig, 2) == ids, "Han cambiado los identificadores");

                const auto listed = rig.all<Library>();
                expectEquals (static_cast<int> (listed.size()), 2);
                if (listed.size() == 2)
                    expectNames (listed.back(), { utf8 ("DIRECTÓ"), "Ensayo" });
            }
        }

        beginTest (utf8 ("Un nombre vacío, repetido sin contar mayúsculas ni tildes, «Sin carpeta» o «Todas» no crea ni renombra nada"));
        {
            Rig rig;
            rig.controller.handle (CreateFolder { utf8 ("Éxitos") });
            rig.controller.handle (CreateFolder { "Rock" });
            const auto ids = folderIds (rig, 2);
            const auto index = rig.temporary.library().getChildFile ("library.json");
            const auto before = index.loadFileAsString();

            for (const auto* name : { "", "   ", "Rock", "  rOCK ", "exitos", "ÉXITOS", "éxitos",
                                      "Sin carpeta", " SIN CARPETA ", "Sín carpeta", "Todas", "todas", "TODÁS" })
            {
                logMessage (juce::String ("  ") + utf8 (name).quoted());
                rig.events.clear();

                rig.controller.handle (CreateFolder { utf8 (name) });
                // «Éxitos» y sus variantes solo están repetidos para la otra carpeta.
                if (ids.size() == 2)
                    rig.controller.handle (RenameFolder { ids[1], utf8 (name) == "Rock" || utf8 (name) == "  rOCK "
                                                                      ? utf8 ("Éxitos")
                                                                      : utf8 (name) });

                expectEquals (index.loadFileAsString(), before);
                expect (rig.all<Library>().empty(), "No ha cambiado nada: no se manda la biblioteca");
                expect (rig.all<WriteFailed>().empty(), "writeFailed");
            }
        }

        beginTest (utf8 ("Renombrar una carpeta que no está no cambia nada"));
        {
            Rig rig;
            rig.controller.handle (CreateFolder { "Rock" });
            rig.events.clear();

            rig.controller.handle (RenameFolder { "no-existe", "Directo" });

            expectNames (rig.saved(), { "Rock" });
            expect (rig.all<Library>().empty(), "No ha cambiado nada: no se manda la biblioteca");
        }

        beginTest (utf8 ("Si no se puede escribir el índice, crear una carpeta da writeFailed y no queda"));
        {
            Rig rig;
            const auto index = rig.temporary.library().getChildFile ("library.json");
            expect (index.getChildFile ("ocupado").create().wasOk());

            rig.controller.handle (CreateFolder { "Rock" });

            expectEquals (static_cast<int> (rig.all<WriteFailed>().size()), 1);
            for (const auto& listed : rig.all<Library>())
                expectNames (listed, {});

            // Tampoco aparece después, al crear otra que sí se puede guardar.
            expect (index.deleteRecursively());
            rig.controller.handle (CreateFolder { "Directo" });
            expectNames (rig.saved(), { "Directo" });
        }

        beginTest (utf8 ("Mover varias: las marcadas pasan a la carpeta, la otra sigue en «Sin carpeta», y pueden volver"));
        {
            Rig rig (playedLibrary());

            rig.controller.handle (MoveSongs { { "uno", "tres" }, juce::String ("rock") });
            expectFolders (rig.saved(), { "rock", "-", "rock" });
            expectLastListed (rig, { "rock", "-", "rock" });

            rig.controller.handle (MoveSongs { { "tres", "dos" }, juce::String ("directo") });
            expectFolders (rig.saved(), { "rock", "directo", "directo" });

            rig.controller.handle (MoveSongs { { "uno", "dos" }, std::nullopt });
            expectFolders (rig.saved(), { "-", "-", "directo" });
            expectLastListed (rig, { "-", "-", "directo" });

            expectEquals (static_cast<int> (rig.all<Library>().size()), 3);
            expectData (rig.saved());
        }

        beginTest (utf8 ("Mover a una carpeta que no está no cambia nada"));
        {
            Rig rig (playedLibrary());

            rig.controller.handle (MoveSongs { { "uno" }, juce::String ("no-existe") });

            expectFolders (rig.saved(), { "-", "-", "-" });
            expect (rig.all<Library>().empty(), "No ha cambiado nada: no se manda la biblioteca");
        }

        beginTest (utf8 ("Borrar una carpeta deja sus canciones en «Sin carpeta» con sus datos y no toca las demás"));
        {
            Rig rig (playedLibrary());
            rig.controller.handle (MoveSongs { { "uno", "dos" }, juce::String ("rock") });
            rig.controller.handle (MoveSongs { { "tres" }, juce::String ("directo") });
            rig.events.clear();

            rig.controller.handle (DeleteFolder { "rock" });

            const auto library = rig.saved();
            expectNames (library, { "Directo" });
            expectFolders (library, { "-", "-", "directo" });
            expectData (library);

            expectEquals (static_cast<int> (rig.all<Library>().size()), 1);
            expectLastListed (rig, { "-", "-", "directo" });
            if (! rig.all<Library>().empty())
                expectNames (rig.all<Library>().back(), { "Directo" });
        }

        beginTest (utf8 ("Borrar una carpeta que no está no cambia nada"));
        {
            Rig rig (playedLibrary());

            rig.controller.handle (DeleteFolder { "no-existe" });

            expectNames (rig.saved(), { "Rock", "Directo" });
            expect (rig.all<Library>().empty(), "No ha cambiado nada: no se manda la biblioteca");
        }

        beginTest (utf8 ("Si no se puede escribir el índice, mover o borrar la carpeta da writeFailed y no cambia nada"));
        {
            Rig rig (playedLibrary());
            const auto index = rig.temporary.library().getChildFile ("library.json");
            expect (index.deleteFile());
            expect (index.getChildFile ("ocupado").create().wasOk());

            rig.controller.handle (MoveSongs { { "uno" }, juce::String ("rock") });
            rig.controller.handle (DeleteFolder { "directo" });

            expectEquals (static_cast<int> (rig.all<WriteFailed>().size()), 2);
            for (const auto& listed : rig.all<Library>())
            {
                expectNames (listed, { "Rock", "Directo" });
                expectFolders (listed, { "-", "-", "-" });
            }

            // Tampoco aparece después, al cambiar algo que sí se puede guardar.
            expect (index.deleteRecursively());
            rig.controller.handle (CreateFolder { "Ensayo" });
            expectNames (rig.saved(), { "Rock", "Directo", "Ensayo" });
            expectFolders (rig.saved(), { "-", "-", "-" });
        }

        beginTest (utf8 ("Subcarpeta a mano: se crea dentro de la elegida, a cualquier nivel, y lo dice"));
        {
            Rig rig;
            createFolder (rig, "Grupo");
            createFolder (rig, "Directo", idOf (rig, "Grupo"));
            rig.events.clear();

            createFolder (rig, "  2025  ", idOf (rig, "Directo"));

            expectEquals (tree (rig.saved()), juce::String ("Grupo, Grupo/Directo, Grupo/Directo/2025"));
            const auto listed = rig.all<Library>();
            expectEquals (static_cast<int> (listed.size()), 1);
            if (listed.size() == 1)
                expectEquals (tree (listed.back()), juce::String ("Grupo, Grupo/Directo, Grupo/Directo/2025"));
        }

        beginTest (utf8 ("Subcarpeta a mano: dentro de una carpeta que no está no crea nada"));
        {
            Rig rig;
            createFolder (rig, "Rock");
            rig.events.clear();

            createFolder (rig, "Solos", "no-existe");

            expectEquals (tree (rig.saved()), juce::String ("Rock"));
            expect (rig.all<Library>().empty(), "No ha cambiado nada: no se manda la biblioteca");
        }

        beginTest (utf8 ("Subcarpeta a mano: el mismo nombre vale en sitios distintos"));
        {
            Rig rig;
            createFolder (rig, "Rock");
            createFolder (rig, "Jazz");

            createFolder (rig, "Solos", idOf (rig, "Rock"));
            createFolder (rig, "Solos", idOf (rig, "Jazz"));
            createFolder (rig, "Solos");                         // en el primer nivel
            createFolder (rig, "Rock", idOf (rig, "Rock"));     // como su madre

            expectEquals (tree (rig.saved()), juce::String ("Jazz, Jazz/Solos, Rock, Rock/Rock, Rock/Solos, Solos"));
        }

        beginTest (utf8 ("En el mismo sitio, dos subcarpetas no pueden llamarse igual, ni con un nombre reservado"));
        {
            Rig rig;
            createFolder (rig, "Rock");
            createFolder (rig, utf8 ("Éxitos"), idOf (rig, "Rock"));
            expectEquals (tree (rig.saved()), utf8 ("Rock, Rock/Éxitos"));
            rig.events.clear();

            for (const auto* name : { "exitos", " ÉXITOS ", "   ", "Todas", "Sin carpeta" })
                createFolder (rig, utf8 (name), idOf (rig, "Rock"));

            expectEquals (tree (rig.saved()), utf8 ("Rock, Rock/Éxitos"));
            expect (rig.all<Library>().empty(), "No ha cambiado nada: no se manda la biblioteca");
        }

        beginTest (utf8 ("Renombrar a cualquier nivel: el nombre solo choca con el de sus hermanas"));
        {
            Rig rig (nestedLibrary());

            // «Otra» solo está en el primer nivel, y «2025» dentro de «Grupo/Directo».
            rig.controller.handle (RenameFolder { "anio", "Otra" });
            rig.controller.handle (RenameFolder { "otra", "2025" });
            rig.controller.handle (RenameFolder { "otro-directo", "Grupo" });

            expectEquals (tree (rig.saved()),
                          juce::String ("2025, 2025/Grupo, Grupo, Grupo/Directo, Grupo/Directo/Otra"));
            expectFolders (rig.saved(), { "grupo", "anio", "otro-directo" });
        }

        beginTest (utf8 ("Renombrar una subcarpeta con el nombre de una hermana no cambia nada"));
        {
            auto initial = nestedLibrary();
            initial.folders.push_back ({ "ensayo", "Ensayo", juce::String ("grupo") });
            Rig rig (initial);
            const auto before = tree (rig.saved());

            rig.controller.handle (RenameFolder { "ensayo", utf8 (" DIRECTÓ ") });

            expectEquals (tree (rig.saved()), before);
            expect (rig.all<Library>().empty(), "No ha cambiado nada: no se manda la biblioteca");
        }

        beginTest (utf8 ("Borrar con subcarpetas: se van todas sus descendientes y las canciones quedan en «Sin carpeta» con sus datos"));
        {
            Rig rig (nestedLibrary());

            rig.controller.handle (DeleteFolder { "grupo" });

            expectEquals (tree (rig.saved()), juce::String ("Otra, Otra/Directo"));
            expectFolders (rig.saved(), { "-", "-", "otro-directo" });
            expectData (rig.saved());
            expectEquals (static_cast<int> (rig.all<Library>().size()), 1);
            expectLastListed (rig, { "-", "-", "otro-directo" });
        }

        beginTest (utf8 ("Borrar una subcarpeta no toca la de arriba ni sus canciones"));
        {
            Rig rig (nestedLibrary());

            rig.controller.handle (DeleteFolder { "directo" });

            expectEquals (tree (rig.saved()), juce::String ("Grupo, Otra, Otra/Directo"));
            expectFolders (rig.saved(), { "grupo", "-", "otro-directo" });
            expectData (rig.saved());
        }

        beginTest (utf8 ("Elegir una pista la guarda solo en esa canción, también la primera, y lo dice"));
        {
            auto initial = playedLibrary();
            initial.songs[0].lastTrack = std::nullopt;
            Rig rig (initial);

            for (const auto track : { 0, 2 })
            {
                rig.events.clear();
                rig.controller.handle (SetSongTrack { "uno", track });

                expectTracks (rig.saved(), { track, 1, 1 });
                const auto listed = rig.all<Library>();
                expectEquals (static_cast<int> (listed.size()), 1);
                if (listed.size() == 1)
                    expectTracks (listed.back(), { track, 1, 1 });
            }

            const auto song = rig.saved().songs[0];
            expectEquals (song.timesPlayed, 3);
            expectEquals (song.secondsPlayed, 40.5);
        }

        beginTest (utf8 ("Elegir la pista de una canción que no está no cambia nada"));
        {
            Rig rig (playedLibrary());

            rig.controller.handle (SetSongTrack { "no-existe", 2 });

            expectTracks (rig.saved(), { 1, 1, 1 });
            expect (rig.all<Library>().empty(), "No ha cambiado nada: no se manda la biblioteca");
        }

        beginTest (utf8 ("Si no se puede escribir el índice, elegir pista da writeFailed y no cambia"));
        {
            Rig rig (playedLibrary());
            const auto index = rig.temporary.library().getChildFile ("library.json");
            expect (index.deleteFile());
            expect (index.getChildFile ("ocupado").create().wasOk());

            rig.controller.handle (SetSongTrack { "uno", 2 });

            expectEquals (static_cast<int> (rig.all<WriteFailed>().size()), 1);
            for (const auto& listed : rig.all<Library>())
                expectTracks (listed, { 1, 1, 1 });

            // Tampoco aparece después, al cambiar algo que sí se puede guardar.
            expect (index.deleteRecursively());
            rig.controller.handle (CreateFolder { "Ensayo" });
            expectTracks (rig.saved(), { 1, 1, 1 });
        }

        beginTest (utf8 ("Lo practicado suma tiempo y veces y pone la última vez, solo en esa canción y sin mandar la biblioteca"));
        {
            Rig rig (playedLibrary());

            rig.controller.handle (RecordPractice { "uno", 1.0, 0, false });
            rig.now += 1000;
            rig.controller.handle (RecordPractice { "uno", 0.25, 2, false });
            expect (rig.all<Library>().empty(), "recordPractice no manda la biblioteca");

            rig.controller.handle (RequestLibrary {});
            const auto listed = rig.all<Library>();
            expectEquals (static_cast<int> (listed.size()), 1);
            if (listed.size() == 1 && listed.front().songs.size() == 3)
            {
                expectPractice (listed.front().songs[0], 41.75, 5, rig.now);
                expectPractice (listed.front().songs[1], 40.5, 3, 1'798'588'800'123);
            }
        }

        beginTest (utf8 ("Una vez contada sin segundos nuevos no cambia la última vez"));
        {
            Rig rig (playedLibrary());

            rig.controller.handle (RecordPractice { "uno", 0.0, 1, true });

            const auto library = rig.saved();
            if (library.songs.size() == 3)
                expectPractice (library.songs[0], 40.5, 4, 1'798'588'800'123);
        }

        beginTest (utf8 ("Con flush se escribe al momento"));
        {
            Rig rig (playedLibrary());

            rig.controller.handle (RecordPractice { "uno", 2.0, 0, false });
            expectSeconds (rig.saved(), 40.5);

            rig.controller.handle (RecordPractice { "uno", 1.0, 1, true });
            const auto library = rig.saved();
            if (library.songs.size() == 3)
                expectPractice (library.songs[0], 43.5, 4, rig.now);
            expect (rig.all<Library>().empty(), "recordPractice no manda la biblioteca");
        }

        beginTest (utf8 ("Sin flush se escribe a los 5 segundos de haber cambios, aunque sigan llegando"));
        {
            Rig rig (playedLibrary());

            for (int second = 0; second < 5; ++second)
            {
                rig.controller.handle (RecordPractice { "uno", 1.0, 0, false });
                rig.controller.tick();
                expectSeconds (rig.saved(), 40.5);
                rig.now += second < 4 ? 1000 : 999;
            }

            rig.controller.tick(); // a los 4999 ms
            expectSeconds (rig.saved(), 40.5);
            rig.now += 1;
            rig.controller.tick();
            expectSeconds (rig.saved(), 45.5);

            // Y otra vez con los siguientes cambios.
            rig.controller.handle (RecordPractice { "uno", 1.0, 0, false });
            rig.now += 5000;
            rig.controller.tick();
            expectSeconds (rig.saved(), 46.5);
        }

        beginTest (utf8 ("Al cerrar se escribe lo que faltaba"));
        {
            const TemporaryFolder temporary;
            expect (LibraryStore (temporary.library()).save (playedLibrary()));
            {
                LibraryController controller (temporary.library(), [] { return juce::int64 { 1'800'000'000'000 }; });
                controller.handle (RecordPractice { "uno", 2.0, 1, false });
            }

            const auto library = LibraryStore (temporary.library()).load();
            if (library.songs.size() == 3)
                expectPractice (library.songs[0], 42.5, 4, 1'800'000'000'000);
        }

        beginTest (utf8 ("Otro cambio posterior conserva y escribe lo practicado"));
        {
            Rig rig (playedLibrary());
            rig.controller.handle (RecordPractice { "uno", 2.0, 1, false });

            rig.controller.handle (CreateFolder { "Ensayo" });

            const auto library = rig.saved();
            if (library.songs.size() == 3)
                expectPractice (library.songs[0], 42.5, 4, rig.now);
            const auto listed = rig.all<Library>();
            expectEquals (static_cast<int> (listed.size()), 1);
            if (listed.size() == 1)
                expectSeconds (listed.front(), 42.5);
        }

        beginTest (utf8 ("Lo practicado de una canción que no está no cambia nada"));
        {
            Rig rig (playedLibrary());

            rig.controller.handle (RecordPractice { "no-existe", 2.0, 1, true });

            expectSeconds (rig.saved(), 40.5);
            expect (rig.all<WriteFailed>().empty(), "writeFailed");
        }

        beginTest (utf8 ("Si no se puede escribir lo practicado, da writeFailed y no se pierde"));
        {
            Rig rig (playedLibrary());
            const auto index = rig.temporary.library().getChildFile ("library.json");
            expect (index.deleteFile());
            expect (index.getChildFile ("ocupado").create().wasOk());

            rig.controller.handle (RecordPractice { "uno", 2.0, 0, true });
            expectEquals (static_cast<int> (rig.all<WriteFailed>().size()), 1);

            expect (index.deleteRecursively());
            rig.controller.handle (RecordPractice { "uno", 1.0, 0, true });
            expectSeconds (rig.saved(), 43.5);
        }

        beginTest (utf8 ("Un índice que no se pudo leer al arrancar nunca se pisa"));
        {
            const TemporaryFolder temporary;
            const auto index = temporary.library().getChildFile ("library.json");
            expect (index.getChildFile ("ocupado").create().wasOk());

            LibraryController controller (temporary.library());
            std::vector<LibraryEvent> events;
            controller.onEvent = [&events] (const LibraryEvent& event) { events.push_back (event); };

            expect (index.deleteRecursively());
            expect (LibraryStore (temporary.library()).save (playedLibrary()));
            controller.handle (CreateFolder { "Ensayo" });

            expectData (LibraryStore (temporary.library()).load());
            expect (! events.empty() && std::holds_alternative<WriteFailed> (events.back()), "writeFailed");
        }

       #if ! JUCE_WINDOWS
        beginTest (utf8 ("Un índice sin permiso de lectura, al arrancar o al escribir, ni se pisa ni se aparta"));
        {
            for (const auto lockedAtStart : { true, false })
            {
                const TemporaryFolder temporary;
                expect (LibraryStore (temporary.library()).save (playedLibrary()));
                const auto index = temporary.library().getChildFile ("library.json");
                const auto path = index.getFullPathName();
                if (lockedAtStart)
                    expectEquals (chmod (path.toRawUTF8(), 0), 0);

                LibraryController controller (temporary.library());
                if (lockedAtStart)
                    expectEquals (chmod (path.toRawUTF8(), 0600), 0);
                else
                    expectEquals (chmod (path.toRawUTF8(), 0), 0);

                controller.handle (CreateFolder { "Ensayo" });
                expectEquals (chmod (path.toRawUTF8(), 0600), 0);

                const auto library = LibraryStore (temporary.library()).load();
                expectData (library);
                if (lockedAtStart)
                    expectNames (library, { "Rock", "Directo" });
                expect (! index.getSiblingFile ("library.json.damaged").exists(), utf8 ("No está dañado"));
            }
        }

        beginTest (utf8 ("Una copia que no cabe entera en el disco da failed y no deja nada"));
        {
            Rig rig;
            juce::MemoryBlock data (100000, true);

            // Como un disco lleno: ningún archivo puede pasar de 4096 bytes.
            rlimit previous {};
            getrlimit (RLIMIT_FSIZE, &previous);
            const auto previousHandler = std::signal (SIGXFSZ, SIG_IGN);
            const rlimit limited { 4096, previous.rlim_max };
            expectEquals (setrlimit (RLIMIT_FSIZE, &limited), 0);
            rig.add ("larga.gp", data);
            setrlimit (RLIMIT_FSIZE, &previous);
            std::signal (SIGXFSZ, previousHandler);

            expectFailed (rig, "larga.gp");
            expectEquals (static_cast<int> (rig.saved().songs.size()), 0);
            expectEquals (rig.temporary.library().getChildFile ("songs").getNumberOfChildFiles (juce::File::findFiles), 0);
        }
       #endif

        beginTest (utf8 ("Con el índice sin poder escribirse, los reintentos avisan una sola vez hasta que una escritura sale bien"));
        {
            Rig rig (playedLibrary());
            const auto index = rig.temporary.library().getChildFile ("library.json");
            const auto block = [this, &index]
            {
                expect (index.deleteFile());
                expect (index.getChildFile ("ocupado").create().wasOk());
            };
            const auto retry = [&rig]
            {
                rig.now += 5000;
                rig.controller.tick();
            };

            block();
            rig.controller.handle (RecordPractice { "uno", 2.0, 0, false });
            retry();
            retry();
            retry();
            expectEquals (static_cast<int> (rig.all<WriteFailed>().size()), 1);

            expect (index.deleteRecursively());
            retry();
            expectSeconds (rig.saved(), 42.5);

            block();
            rig.controller.handle (RecordPractice { "uno", 1.0, 0, false });
            retry();
            retry();
            expectEquals (static_cast<int> (rig.all<WriteFailed>().size()), 2);
        }

        beginTest (utf8 ("Si no se puede escribir la copia, da failed y no deja entrada"));
        {
            Rig rig;
            expect (rig.temporary.library().createDirectory().wasOk());
            const auto songs = rig.temporary.library().getChildFile ("songs");
            expect (songs.replaceWithText ("no es una carpeta"));

            rig.add ("ensayo.gp", bytes ("abc"));
            expectFailed (rig, "ensayo.gp");
            expectEquals (static_cast<int> (rig.saved().songs.size()), 0);

            // Tampoco aparece después, al añadir otra que sí se puede guardar.
            expect (songs.deleteFile());
            rig.add ("otra.gp", bytes ("otra"));
            const auto library = rig.saved();
            expectEquals (static_cast<int> (library.songs.size()), 1);
            if (library.songs.size() == 1)
                expectEquals (library.songs.front().fileName, juce::String ("otra.gp"));
        }

        beginTest (utf8 ("Si no se puede escribir el índice, da failed y no deja entrada"));
        {
            Rig rig;
            // Una carpeta con algo dentro donde va el índice: no se puede sustituir.
            const auto index = rig.temporary.library().getChildFile ("library.json");
            expect (index.getChildFile ("ocupado").create().wasOk());

            rig.add ("ensayo.gp", bytes ("abc"));
            expectFailed (rig, "ensayo.gp");
            for (const auto& library : rig.all<Library>())
                expectEquals (static_cast<int> (library.songs.size()), 0);
        }
    }

private:
    void expectCopy (const juce::File& file, const juce::MemoryBlock& expected)
    {
        juce::MemoryBlock data;
        expect (file.loadFileAsData (data), "No está " + file.getFullPathName());
        expect (data == expected, "El contenido no es el mismo");
    }

    void expectPractice (const LibrarySong& song, double seconds, int times, juce::int64 playedAt)
    {
        expectEquals (song.secondsPlayed, seconds);
        expectEquals (song.timesPlayed, times);
        expect (song.lastPlayedAt == playedAt, "lastPlayedAt");
    }

    // El tiempo tocado de la primera canción de `playedLibrary`.
    void expectSeconds (const Library& library, double seconds)
    {
        expectEquals (static_cast<int> (library.songs.size()), 3);
        if (library.songs.size() == 3)
            expectEquals (library.songs[0].secondsPlayed, seconds);
    }

    // La última pista de cada canción, en orden; -1 es ninguna.
    void expectTracks (const Library& library, const std::vector<int>& tracks)
    {
        std::vector<int> actual;
        for (const auto& song : library.songs)
            actual.push_back (song.lastTrack.value_or (-1));

        expect (actual == tracks, "lastTrack");
    }

    // La carpeta de cada canción, en orden; «-» es «Sin carpeta».
    void expectFolders (const Library& library, const juce::StringArray& folders)
    {
        juce::StringArray actual;
        for (const auto& song : library.songs)
            actual.add (song.folderId.value_or ("-"));

        expectEquals (actual.joinIntoString (" "), folders.joinIntoString (" "));
    }

    void expectLastListed (const Rig& rig, const juce::StringArray& folders)
    {
        const auto listed = rig.all<Library>();
        expect (! listed.empty(), "Falta el suceso con la biblioteca");
        if (! listed.empty())
            expectFolders (listed.back(), folders);
    }

    // Las canciones de `playedLibrary` siguen con todos sus datos.
    void expectData (const Library& library)
    {
        const auto wanted = playedLibrary().songs;
        expectEquals (static_cast<int> (library.songs.size()), static_cast<int> (wanted.size()));
        if (library.songs.size() != wanted.size())
            return;

        for (size_t i = 0; i < wanted.size(); ++i)
        {
            expectEquals (library.songs[i].id, wanted[i].id);
            expectEquals (library.songs[i].title, wanted[i].title);
            expectEquals (library.songs[i].sha256, wanted[i].sha256);
            expectEquals (library.songs[i].timesPlayed, wanted[i].timesPlayed);
            expectEquals (library.songs[i].secondsPlayed, wanted[i].secondsPlayed);
            expect (library.songs[i].lastPlayedAt == wanted[i].lastPlayedAt, "lastPlayedAt");
            expect (library.songs[i].lastTrack == wanted[i].lastTrack, "lastTrack");
        }
    }

    void expectNames (const Library& library, const juce::StringArray& names)
    {
        juce::StringArray actual;
        for (const auto& folder : library.folders)
            actual.add (folder.name);

        expectEquals (actual.joinIntoString (" | "), names.joinIntoString (" | "));
    }

    std::vector<juce::String> folderIds (const Rig& rig, int count)
    {
        std::vector<juce::String> ids;
        for (const auto& folder : rig.saved().folders)
            ids.push_back (folder.id);

        expectEquals (static_cast<int> (ids.size()), count);
        return ids;
    }

    juce::String onlyId (const Rig& rig)
    {
        const auto library = rig.saved();
        expectEquals (static_cast<int> (library.songs.size()), 1);
        return library.songs.empty() ? juce::String() : library.songs.front().id;
    }

    void expectContent (const std::vector<SongContent>& contents, const juce::String& id, const juce::MemoryBlock& data)
    {
        expectEquals (static_cast<int> (contents.size()), 1);
        if (contents.size() == 1)
        {
            expectEquals (contents.front().id, id);
            expect (contents.front().data == data, "El contenido no es el mismo");
        }
    }

    void expectDuplicate (const std::vector<AddResult>& results, const juce::String& fileName)
    {
        expectEquals (static_cast<int> (results.size()), 1);
        if (results.size() == 1)
        {
            expectEquals (results.front().fileName, fileName);
            expect (results.front().result == AddOutcome::duplicate, "duplicate");
        }
    }

    void expectFailed (const Rig& rig, const juce::String& fileName)
    {
        const auto results = rig.all<AddResult>();
        expectEquals (static_cast<int> (results.size()), 1);
        if (results.size() == 1)
        {
            expectEquals (results.front().fileName, fileName);
            expect (results.front().result == AddOutcome::failed, "failed");
        }
    }
};

LibraryControllerTests libraryControllerTests;
}
