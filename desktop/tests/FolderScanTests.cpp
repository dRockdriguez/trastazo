#include "FolderScan.h"

#include <juce_core/juce_core.h>

#include <filesystem>
#include <system_error>

#if JUCE_WINDOWS
 #ifndef NOMINMAX
  #define NOMINMAX
 #endif
 #include <windows.h>
 #include <cstdlib>
#else
 #include <sys/stat.h>
 #include <unistd.h>
#endif

namespace
{
using namespace trastazo;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

std::filesystem::path pathOf (const juce::File& file)
{
   #if JUCE_WINDOWS
    return std::filesystem::path (file.getFullPathName().toWideCharPointer());
   #else
    return std::filesystem::path (file.getFullPathName().toRawUTF8());
   #endif
}

// Todo lo de cada caso, también lo que queda fuera de la carpeta elegida, se borra al terminar.
struct TemporaryFolder
{
    TemporaryFolder() { folder.createDirectory(); }
    ~TemporaryFolder() { folder.deleteRecursively(); } // no sigue los enlaces

    juce::File chosen() const { return folder.getChildFile ("elegida"); }

    const juce::File folder = juce::File::getSpecialLocation (juce::File::tempDirectory)
                                  .getChildFile ("trastazo-tests-" + juce::Uuid().toString());
};

bool makeFile (const juce::File& file)
{
    return file.getParentDirectory().createDirectory().wasOk() && file.replaceWithText (file.getFileName());
}

// Falso si el sistema no deja crearlo: en Windows pide permisos.
bool makeSymlink (const juce::File& link, const juce::File& target, bool toFolder)
{
    std::error_code error;
    if (toFolder)
        std::filesystem::create_directory_symlink (pathOf (target), pathOf (link), error);
    else
        std::filesystem::create_symlink (pathOf (target), pathOf (link), error);

    return ! error;
}

#if JUCE_WINDOWS
bool command (const juce::String& line) { return _wsystem ((line + " >nul 2>&1").toWideCharPointer()) == 0; }

// Las uniones no piden permisos.
bool makeJunction (const juce::File& link, const juce::File& target)
{
    return command ("mklink /J " + link.getFullPathName().quoted() + " " + target.getFullPathName().quoted());
}
#endif

// Las dos clases de enlace a carpeta que hay que seguir.
enum class LinkKind
{
    symlink,
   #if JUCE_WINDOWS
    junction,
   #endif
};

bool makeFolderLink (LinkKind kind, const juce::File& link, const juce::File& target)
{
   #if JUCE_WINDOWS
    if (kind == LinkKind::junction)
        return makeJunction (link, target);
   #endif
    juce::ignoreUnused (kind);
    return makeSymlink (link, target, true);
}

const LinkKind linkKinds[] = {
    LinkKind::symlink,
   #if JUCE_WINDOWS
    LinkKind::junction,
   #endif
};

#if JUCE_WINDOWS
// Con el privilegio de copia de seguridad encendido, como en las máquinas de GitHub, Windows lista una carpeta
// aunque se le haya quitado el permiso. Se apaga para el resto de los tests.
bool disableBackupPrivilege()
{
    HANDLE token = nullptr;
    if (! OpenProcessToken (GetCurrentProcess(), TOKEN_ADJUST_PRIVILEGES, &token))
        return false;

    TOKEN_PRIVILEGES privileges {};
    privileges.PrivilegeCount = 1;
    const auto done = LookupPrivilegeValueW (nullptr, L"SeBackupPrivilege", &privileges.Privileges[0].Luid)
                      && AdjustTokenPrivileges (token, FALSE, &privileges, 0, nullptr, nullptr);
    CloseHandle (token);
    return done;
}
#endif

// Quita o devuelve el permiso de listar una carpeta.
bool setListable (const juce::File& folder, bool listable)
{
   #if JUCE_WINDOWS
    if (! disableBackupPrivilege())
        return false;

    return command ("icacls " + folder.getFullPathName().quoted()
                    + (listable ? " /remove:d *S-1-1-0" : " /deny \"*S-1-1-0:(RD)\""));
   #else
    return chmod (folder.getFullPathName().toRawUTF8(), listable ? 0700 : 0) == 0;
   #endif
}

// La marca de oculto del sistema, en los que la tienen.
#if JUCE_WINDOWS || JUCE_MAC
bool hide (const juce::File& file)
{
   #if JUCE_WINDOWS
    return SetFileAttributesW (file.getFullPathName().toWideCharPointer(), FILE_ATTRIBUTE_HIDDEN) != 0;
   #else
    return chflags (file.getFullPathName().toRawUTF8(), UF_HIDDEN) == 0;
   #endif
}
#endif

// Todo lo que hay dentro, con contenido y fecha de cada archivo.
juce::String snapshot (const juce::File& folder)
{
    juce::StringArray entries;
    for (const auto& child : folder.findChildFiles (juce::File::findFilesAndDirectories, true))
        entries.add (child.getRelativePathFrom (folder)
                     + (child.isDirectory() ? juce::String ("/")
                                            : "=" + child.loadFileAsString() + "@"
                                                  + juce::String (child.getLastModificationTime().toMilliseconds())));

    entries.sort (false);
    return entries.joinIntoString ("\n");
}

class FolderScanTests final : public juce::UnitTest
{
public:
    FolderScanTests() : juce::UnitTest ("FolderScan", "trastazo") {}

    void runTest() override
    {
        beginTest (utf8 ("Tres niveles y una vacía: cada partitura en su carpeta, sin lo oculto ni lo que no es partitura"));
        {
            const TemporaryFolder temporary;
            const auto root = temporary.chosen();
            for (const auto* path : { "a.gp", "Directo/b.gp5", "Directo/2025/c.gpx", "notas.txt", ".oculta/d.gp" })
                expect (makeFile (root.getChildFile (path)));
            expect (root.getChildFile ("Ideas").createDirectory().wasOk());

            expectScan (root, "Directo | Directo/2025 | Ideas", "a.gp | Directo/b.gp5 | Directo/2025/c.gpx");
        }

        beginTest (utf8 ("Orden por nombre, los archivos de una carpeta antes que sus subcarpetas"));
        {
            const TemporaryFolder temporary;
            const auto root = temporary.chosen();
            for (const auto* path : { "beta/a.gp", "alfa/dentro/a.gp", "alfa/d.gp", "alfa/c.gp", "z.gp", "m.gp" })
                expect (makeFile (root.getChildFile (path)));

            expectScan (root, "alfa | alfa/dentro | beta",
                        "m.gp | z.gp | alfa/c.gp | alfa/d.gp | alfa/dentro/a.gp | beta/a.gp");
        }

        beginTest (utf8 ("Son partituras .gp3, .gp4, .gp5, .gpx y .gp, sin distinguir mayúsculas"));
        {
            const TemporaryFolder temporary;
            const auto root = temporary.chosen();
            for (const auto* path : { "a.GP3", "b.Gp4", "c.gp5", "d.GPX", "e.gP",
                                      "f.gp6", "g.gpx.bak", "h.pdf", "igp", "gp", "carpeta.gp/j.txt" })
                expect (makeFile (root.getChildFile (path)));

            expectScan (root, "carpeta.gp", "a.GP3 | b.Gp4 | c.gp5 | d.GPX | e.gP");
        }

        beginTest (utf8 ("Los nombres con tildes y otros alfabetos llegan enteros"));
        {
            const TemporaryFolder temporary;
            const auto root = temporary.folder.getChildFile (utf8 ("Canciones de Íñigo"));
            const auto folder = utf8 ("Ñandú 音楽");
            const auto file = utf8 ("Canción del árbol.gp");
            expect (makeFile (root.getChildFile (folder).getChildFile (file)));

            expectScan (root, folder, folder + "/" + file);
        }

        beginTest (utf8 ("Los archivos y carpetas que empiezan por punto se ignoran"));
        {
            const TemporaryFolder temporary;
            const auto root = temporary.chosen();
            for (const auto* path : { "a.gp", "._a.gp", ".b.gp", ".oculta/c.gp", "d/.e/f.gp", "d/g.gp" })
                expect (makeFile (root.getChildFile (path)));

            expectScan (root, "d", "a.gp | d/g.gp");
        }

       #if JUCE_WINDOWS || JUCE_MAC
        beginTest (utf8 ("Los archivos y carpetas con la marca de oculto del sistema se ignoran"));
        {
            const TemporaryFolder temporary;
            const auto root = temporary.chosen();
            for (const auto* path : { "a.gp", "b.gp", "tapada/c.gp" })
                expect (makeFile (root.getChildFile (path)));
            expect (hide (root.getChildFile ("b.gp")));
            expect (hide (root.getChildFile ("tapada")));

            expectScan (root, "", "a.gp");
        }
       #endif

        beginTest (utf8 ("La carpeta elegida se recorre aunque sea oculta"));
        {
            const TemporaryFolder temporary;
            const auto root = temporary.folder.getChildFile (".elegida");
            expect (makeFile (root.getChildFile ("a.gp")));
           #if JUCE_WINDOWS || JUCE_MAC
            expect (hide (root));
           #endif

            expectScan (root, "", "a.gp");
        }

        beginTest (utf8 ("Los enlaces a carpetas se siguen, con su nombre"));
        for (const auto kind : linkKinds)
        {
            const TemporaryFolder temporary;
            const auto root = temporary.chosen();
            const auto outside = temporary.folder.getChildFile ("fuera");
            expect (makeFile (root.getChildFile ("a.gp")));
            expect (makeFile (outside.getChildFile ("sub/b.gp")));
            if (! makeFolderLink (kind, root.getChildFile ("enlace"), outside))
            {
                logMessage (utf8 ("Saltado: no se pueden crear enlaces"));
                continue;
            }

            expectScan (root, "enlace | enlace/sub", "a.gp | enlace/sub/b.gp");
        }

        beginTest (utf8 ("Se salta el enlace a una carpeta que ya contiene el camino: ella misma o una de arriba"));
        for (const auto kind : linkKinds)
        {
            const TemporaryFolder temporary;
            const auto root = temporary.chosen();
            expect (makeFile (root.getChildFile ("a/b/c.gp")));
            expect (makeFile (temporary.folder.getChildFile ("ajena.gp")));
            if (! makeFolderLink (kind, root.getChildFile ("a/misma"), root.getChildFile ("a")))
            {
                logMessage (utf8 ("Saltado: no se pueden crear enlaces"));
                continue;
            }
            expect (makeFolderLink (kind, root.getChildFile ("a/b/elegida"), root));
            expect (makeFolderLink (kind, root.getChildFile ("arriba"), temporary.folder));

            expectScan (root, "a | a/b", "a/b/c.gp");
        }

        beginTest (utf8 ("Dos carpetas de fuera enlazadas entre sí no dan vueltas"));
        for (const auto kind : linkKinds)
        {
            const TemporaryFolder temporary;
            const auto root = temporary.chosen();
            const auto first = temporary.folder.getChildFile ("una");
            const auto second = temporary.folder.getChildFile ("otra");
            expect (root.createDirectory().wasOk());
            expect (makeFile (first.getChildFile ("a.gp")));
            expect (makeFile (second.getChildFile ("b.gp")));
            if (! makeFolderLink (kind, root.getChildFile ("x"), first))
            {
                logMessage (utf8 ("Saltado: no se pueden crear enlaces"));
                continue;
            }
            expect (makeFolderLink (kind, first.getChildFile ("y"), second));
            expect (makeFolderLink (kind, second.getChildFile ("z"), first));

            expectScan (root, "x | x/y", "x/a.gp | x/y/b.gp");
        }

        beginTest (utf8 ("Los enlaces rotos se ignoran sin avisar"));
        for (const auto kind : linkKinds)
        {
            const TemporaryFolder temporary;
            const auto root = temporary.chosen();
            expect (makeFile (root.getChildFile ("a.gp")));
            const auto gone = temporary.folder.getChildFile ("borrada");
            expect (gone.createDirectory().wasOk());
            if (! makeFolderLink (kind, root.getChildFile ("rota"), gone))
            {
                logMessage (utf8 ("Saltado: no se pueden crear enlaces"));
                continue;
            }
            expect (gone.deleteRecursively());
            makeSymlink (root.getChildFile ("roto.gp"), temporary.folder.getChildFile ("borrada.gp"), false);

            expectScan (root, "", "a.gp");
        }

       #if ! JUCE_WINDOWS
        if (geteuid() != 0) // root lista cualquier carpeta
       #endif
        {
            beginTest (utf8 ("Una subcarpeta sin permiso queda vacía, se nombra como no leída y el resto sigue"));
            const TemporaryFolder temporary;
            const auto root = temporary.chosen();
            const auto locked = root.getChildFile ("a/cerrada");
            expect (makeFile (locked.getChildFile ("secreta.gp")));
            expect (makeFile (root.getChildFile ("b/c.gp")));
            expect (setListable (locked, false));

            const auto result = scanFolder (root, [] { return false; });
            expect (setListable (locked, true));

            expectResult (result, "a | a/cerrada | b", "b/c.gp", "a/cerrada");
        }

        beginTest (utf8 ("Cancelar antes de empezar o a medias no devuelve nada"));
        {
            const TemporaryFolder temporary;
            const auto root = temporary.chosen();
            for (const auto* path : { "a/a.gp", "b/b.gp", "c/c.gp" })
                expect (makeFile (root.getChildFile (path)));

            expect (! scanFolder (root, [] { return true; }).has_value(), "antes de empezar");

            int asked = 0;
            expect (! scanFolder (root, [&asked] { return ++asked > 1; }).has_value(), "a medias");
        }

        beginTest (utf8 ("La original intacta: mismos nombres, contenido y fechas, y nada nuevo"));
        {
            const TemporaryFolder temporary;
            const auto root = temporary.chosen();
            for (const auto* path : { "a.gp", "b/c.gp5", "notas.txt", ".oculta/d.gp" })
            {
                const auto file = root.getChildFile (path);
                expect (makeFile (file));
                expect (file.setLastModificationTime (juce::Time (2020, 0, 1, 12, 0)));
            }
            expect (root.getChildFile ("vacia").createDirectory().wasOk());
            const auto before = snapshot (temporary.folder);

            expect (scanFolder (root, [] { return false; }).has_value());

            expectEquals (snapshot (temporary.folder), before);
        }
    }

private:
    void expectScan (const juce::File& root, const juce::String& folders, const juce::String& files)
    {
        expectResult (scanFolder (root, [] { return false; }), folders, files, {});
    }

    void expectResult (const std::optional<FolderScan>& result, const juce::String& folders,
                       const juce::String& files, const juce::String& unreadable)
    {
        expect (result.has_value(), "sin resultado");
        if (! result.has_value())
            return;

        expectEquals (result->folders.joinIntoString (" | "), folders, "carpetas");
        expectEquals (result->files.joinIntoString (" | "), files, "partituras");
        expectEquals (result->unreadable.joinIntoString (" | "), unreadable, utf8 ("no leídas"));
    }
};

FolderScanTests folderScanTests;
}
