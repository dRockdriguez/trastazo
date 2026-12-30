#include "VideoFile.h"

#include <juce_core/juce_core.h>

#include <algorithm>
#include <cstddef>
#include <optional>

// El archivo temporal del vídeo, con archivos de verdad. Solo se simula lo que no se puede provocar
// en cualquier ordenador: un disco lleno y otra unidad.
namespace
{
using namespace trastazo;

constexpr juce::int64 megabyte = 1024 * 1024;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

// Carpetas propias de cada caso, que se borran al terminar.
struct TemporaryFolders
{
    TemporaryFolders() { destination.createDirectory(); }
    ~TemporaryFolders() { root.deleteRecursively(); }

    const juce::File root = juce::File::getSpecialLocation (juce::File::tempDirectory)
                                .getChildFile ("trastazo-tests-" + juce::Uuid().toString());
    const juce::File video = root.getChildFile ("video"); // la de la app: no existe hasta que la crea
    const juce::File destination = root.getChildFile (utf8 ("Vídeos"));
};

juce::int64 usedBytes (const juce::File& folder)
{
    juce::int64 total = 0;
    for (const auto& file : folder.findChildFiles (juce::File::findFiles, true))
        total += file.getSize();
    return total;
}

/** Un disco en el que solo caben `capacity` bytes dentro de `folder`. Como los de verdad, escribe
    lo que cabe antes de fallar. */
class SmallDisk final : public VideoStorage
{
public:
    SmallDisk (const juce::File& folderToMeasure, juce::int64 bytes) : folder (folderToMeasure), capacity (bytes) {}

    std::optional<VideoFailure> write (const juce::File& file, juce::int64 position, const void* data, std::size_t size) override
    {
        const auto end = position + static_cast<juce::int64> (size);
        const auto free = capacity - usedBytes (folder);
        const auto missing = end - file.getSize() - free;
        const auto fitting = static_cast<juce::int64> (size) - std::max (juce::int64 { 0 }, missing);
        bytesWritten += std::max (juce::int64 { 0 }, fitting);

        if (fitting > 0)
            if (const auto failure = disk.write (file, position, data, static_cast<std::size_t> (fitting)))
                return failure;

        return missing > 0 ? std::optional (VideoFailure::diskFull) : std::nullopt;
    }

    bool rename (const juce::File& from, const juce::File& to) override { return disk.rename (from, to); }
    bool copy (const juce::File& from, const juce::File& to) override { return disk.copy (from, to); }
    bool remove (const juce::File& file) override { return disk.remove (file); }

    juce::int64 bytesWritten = 0;

private:
    DiskStorage disk;
    const juce::File folder;
    const juce::int64 capacity;
};

/** El destino está en otra unidad: cambiar de nombre no vale y hay que copiar. */
class OtherDrive final : public VideoStorage
{
public:
    std::optional<VideoFailure> write (const juce::File& file, juce::int64 position, const void* data, std::size_t size) override
    {
        return disk.write (file, position, data, size);
    }

    bool rename (const juce::File&, const juce::File&) override { return false; }

    bool copy (const juce::File& from, const juce::File& to) override
    {
        if (hasSpace)
            return disk.copy (from, to);

        to.replaceWithText ("a medias");
        return false;
    }

    bool remove (const juce::File& file) override { return disk.remove (file); }

    bool hasSpace = true;

private:
    DiskStorage disk;
};

/** Una escritura que falla sin que el disco esté lleno. */
class BrokenDisk final : public VideoStorage
{
public:
    std::optional<VideoFailure> write (const juce::File& file, juce::int64 position, const void* data, std::size_t size) override
    {
        return broken ? std::optional (VideoFailure::writeFailed) : disk.write (file, position, data, size);
    }

    bool rename (const juce::File& from, const juce::File& to) override { return disk.rename (from, to); }
    bool copy (const juce::File& from, const juce::File& to) override { return disk.copy (from, to); }
    bool remove (const juce::File& file) override { return disk.remove (file); }

    bool broken = false;

private:
    DiskStorage disk;
};

juce::MemoryBlock text (const char* characters) { return { characters, juce::String (characters).getNumBytesAsUTF8() }; }

/** Un trozo de vídeo en el que cada posición y cada `seed` dan bytes distintos. */
juce::MemoryBlock chunk (juce::int64 size, int seed)
{
    juce::MemoryBlock data (static_cast<std::size_t> (size));
    for (std::size_t i = 0; i < data.getSize(); ++i)
        data[i] = static_cast<char> ((i * 31 + i / 251 + static_cast<std::size_t> (seed) * 97) & 0xff);
    return data;
}

juce::MemoryBlock contentOf (const juce::File& file)
{
    juce::MemoryBlock data;
    file.loadFileAsData (data);
    return data;
}

class VideoFileTests final : public juce::UnitTest
{
public:
    VideoFileTests() : juce::UnitTest ("VideoFile", "trastazo") {}

    void runTest() override
    {
        testWriting();
        testStartingTheApp();
        testFullDisk();
        testSaving();
        testDiscarding();
    }

private:
    void testWriting()
    {
        beginTest (utf8 ("Escribe trozos en cualquier posición: desordenados y encima de lo ya escrito, sin tocar lo demás"));
        {
            const TemporaryFolders folders;
            DiskStorage disk;
            VideoFile video (folders.video, disk);
            expect (! video.start().has_value(), "No ha podido empezar");

            expectWritten (video.write (0, text ("cabecera----")));
            expectWritten (video.write (18, text ("cierre")));
            expectWritten (video.write (12, text ("imagen")));
            expectWritten (video.write (8, text ("1234")));

            expect (contentOf (video.file()) == text ("cabecera1234imagencierre"),
                    "Contenido: " + video.file().loadFileAsString());
        }

        beginTest (utf8 ("Si no se puede crear el archivo, avisa y no graba"));
        {
            const TemporaryFolders folders;
            expect (folders.video.replaceWithText ("no es una carpeta"));
            DiskStorage disk;
            VideoFile video (folders.video.getChildFile ("dentro"), disk);
            expect (video.start() == VideoFailure::writeFailed);
        }

        beginTest (utf8 ("Una escritura que falla con sitio en el disco no se confunde con el disco lleno, y conserva lo anterior"));
        {
            const TemporaryFolders folders;
            BrokenDisk disk;
            VideoFile video (folders.video, disk);
            expect (! video.start().has_value(), "No ha podido empezar");
            expectWritten (video.write (0, text ("antes")));

            disk.broken = true;
            const auto outcome = video.write (5, text ("fallo"));
            expect (! outcome.stored);
            expect (outcome.failure == VideoFailure::writeFailed);
            expect (contentOf (video.file()) == text ("antes"));
        }
    }

    void testStartingTheApp()
    {
        beginTest (utf8 ("La app se cierra sola: al volver a abrirla, el vídeo a medias ya no está, y lo de fuera de su carpeta sigue"));
        {
            const TemporaryFolders folders;
            const auto outside = folders.root.getChildFile ("ajustes.json");
            expect (outside.replaceWithText ("ajustes"));
            expect (folders.video.getChildFile ("a medias.mp4").create().wasOk());
            expect (folders.video.getChildFile ("a medias.mp4").replaceWithText ("medio"));
            expect (folders.video.getChildFile ("reserva").replaceWithText ("reserva"));
            expect (folders.video.getChildFile ("otra").getChildFile ("resto").create().wasOk());

            DiskStorage disk;
            const VideoFile video (folders.video, disk);

            expectNothingLeft (folders.video);
            expectEquals (outside.loadFileAsString(), juce::String ("ajustes"));
        }
    }

    void testFullDisk()
    {
        beginTest (utf8 ("Se llena el disco: avisa, guarda el trozo que no cabía y queda sitio para cerrar el vídeo"));
        {
            const TemporaryFolders folders;
            SmallDisk disk (folders.video, 16 * megabyte + 5 * megabyte / 2);
            VideoFile video (folders.video, disk);
            expect (! video.start().has_value(), "No ha podido empezar");
            expect (disk.bytesWritten >= 16'000'000, utf8 ("La reserva tiene que ocupar el disco de verdad, no solo anotar su tamaño"));

            juce::MemoryBlock expected;
            VideoFile::WriteOutcome outcome;
            for (int i = 0; i < 10 && ! outcome.failure.has_value(); ++i)
            {
                const auto data = chunk (megabyte, i);
                outcome = video.write (static_cast<juce::int64> (expected.getSize()), data);
                expect (outcome.stored, "Falta el trozo " + juce::String (i));
                expected.append (data.getData(), data.getSize());
            }

            expect (outcome.failure == VideoFailure::diskFull, "Tiene que avisar del disco lleno");
            expect (expected.getSize() > static_cast<std::size_t> (2 * megabyte), "Ha avisado con sitio de sobra");

            // El índice de una hora de vídeo ocupa unos 5 MB. Después se corrige la cabecera.
            const auto index = chunk (5 * megabyte, 50);
            expect (video.write (static_cast<juce::int64> (expected.getSize()), index).stored, "No cabe el cierre");
            expected.append (index.getData(), index.getSize());
            const auto header = chunk (16, 51);
            expect (video.write (0, header).stored, "No se puede corregir la cabecera");
            expected.copyFrom (header.getData(), 0, header.getSize());

            expect (contentOf (video.file()) == expected, utf8 ("Lo grabado no es lo que se mandó"));
        }

        beginTest (utf8 ("Sin sitio ni para la reserva, avisa, no graba y no deja nada"));
        {
            const TemporaryFolders folders;
            SmallDisk disk (folders.video, 15 * megabyte);
            VideoFile video (folders.video, disk);
            expect (video.start() == VideoFailure::diskFull);
            expectNothingLeft (folders.video);
        }
    }

    void testSaving()
    {
        beginTest (utf8 ("Elegir nombre y carpeta: el vídeo queda ahí y no queda otra copia, en la misma unidad y en otra"));
        {
            DiskStorage sameDrive;
            OtherDrive otherDrive;
            for (auto* storage : { static_cast<VideoStorage*> (&sameDrive), static_cast<VideoStorage*> (&otherDrive) })
            {
                const TemporaryFolders folders;
                VideoFile video (folders.video, *storage);
                const auto recorded = record (video);
                const auto chosen = folders.destination.getChildFile (utf8 ("Mi canción.mp4"));

                expect (video.moveTo (chosen));
                expect (contentOf (chosen) == recorded, utf8 ("El vídeo guardado no es el grabado"));
                expectNothingLeft (folders.video);
                expectOnlyFile (chosen);
            }
        }

        beginTest (utf8 ("Guardar encima de un archivo que existe lo sustituye, en la misma unidad y en otra"));
        {
            DiskStorage sameDrive;
            OtherDrive otherDrive;
            for (auto* storage : { static_cast<VideoStorage*> (&sameDrive), static_cast<VideoStorage*> (&otherDrive) })
            {
                const TemporaryFolders folders;
                VideoFile video (folders.video, *storage);
                const auto recorded = record (video);
                const auto chosen = folders.destination.getChildFile ("solo.mp4");
                const auto older = chunk (3 * megabyte, 9); // más largo que el nuevo
                expect (chosen.replaceWithData (older.getData(), older.getSize()));

                expect (video.moveTo (chosen));
                expect (contentOf (chosen) == recorded, utf8 ("El vídeo guardado no es el grabado"));
                expectNothingLeft (folders.video);
                expectOnlyFile (chosen);
            }
        }

        beginTest (utf8 ("No se puede guardar en la carpeta elegida: conserva el vídeo y se puede elegir otra"));
        {
            const TemporaryFolders folders;
            DiskStorage disk;
            VideoFile video (folders.video, disk);
            const auto recorded = record (video);
            // Falla igual que una carpeta sin permiso, y también si los tests los ejecuta un administrador.
            const auto notAFolder = folders.root.getChildFile ("archivo");
            expect (notAFolder.replaceWithText ("contenido"));

            expect (! video.moveTo (notAFolder.getChildFile ("solo.mp4")));
            expectStillThere (video, recorded, folders);
        }

        beginTest (utf8 ("Sin espacio en la otra unidad, a mitad de la copia: conserva el vídeo y se puede elegir otra"));
        {
            const TemporaryFolders folders;
            OtherDrive drive;
            VideoFile video (folders.video, drive);
            const auto recorded = record (video);

            drive.hasSpace = false;
            expect (! video.moveTo (folders.destination.getChildFile ("no cabe.mp4")));
            drive.hasSpace = true;
            expectStillThere (video, recorded, folders);
        }
    }

    void testDiscarding()
    {
        beginTest (utf8 ("Descartar un vídeo no deja ningún archivo suyo, y el siguiente empieza vacío"));
        {
            const TemporaryFolders folders;
            DiskStorage disk;
            VideoFile video (folders.video, disk);
            record (video);

            video.discard();
            expectNothingLeft (folders.video);

            expect (! video.start().has_value(), "No ha podido empezar otra vez");
            expectWritten (video.write (0, text ("nuevo")));
            expect (contentOf (video.file()) == text ("nuevo"));
        }
    }

    /** Graba un vídeo corto y devuelve lo que tiene que haber en él. */
    juce::MemoryBlock record (VideoFile& video)
    {
        const auto data = chunk (megabyte + 123, 1);
        expect (! video.start().has_value(), "No ha podido empezar");
        expectWritten (video.write (0, data));
        return data;
    }

    void expectWritten (const VideoFile::WriteOutcome& outcome)
    {
        expect (outcome.stored && ! outcome.failure.has_value(), "No se ha escrito");
    }

    void expectNothingLeft (const juce::File& folder)
    {
        for (const auto& file : folder.findChildFiles (juce::File::findFilesAndDirectories, true))
            expect (false, "Queda " + file.getFullPathName());
    }

    void expectOnlyFile (const juce::File& file)
    {
        expectEquals (file.getParentDirectory().getNumberOfChildFiles (juce::File::findFilesAndDirectories), 1,
                      utf8 ("Solo debe estar el vídeo guardado"));
    }

    void expectStillThere (VideoFile& video, const juce::MemoryBlock& recorded, const TemporaryFolders& folders)
    {
        expect (contentOf (video.file()) == recorded, utf8 ("El vídeo ya no está entero"));

        const auto another = folders.destination.getChildFile ("otra.mp4");
        expect (video.moveTo (another), "No se puede guardar en otra carpeta");
        expect (contentOf (another) == recorded, utf8 ("El vídeo guardado no es el grabado"));
        expectNothingLeft (folders.video);
    }
};

VideoFileTests videoFileTests;
}
