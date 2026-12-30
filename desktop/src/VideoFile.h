#pragma once

#include "VideoProtocol.h"

#include <juce_core/juce_core.h>

#include <cstddef>
#include <optional>
#include <vector>

namespace trastazo
{
/** Lo que hace falta del disco. Aparte, para simular en los tests un disco lleno u otra unidad. */
class VideoStorage
{
public:
    virtual ~VideoStorage() = default;

    /** Crea el archivo si no existe. Si falla, puede haber escrito una parte. Sin valor si ha ido bien. */
    virtual std::optional<VideoFailure> write (const juce::File& file, juce::int64 position, const void* data, std::size_t size) = 0;

    /** Sustituye el destino si existe. Falla si está en otra unidad. */
    virtual bool rename (const juce::File& from, const juce::File& to) = 0;

    /** Si falla, el destino puede quedar a medias. */
    virtual bool copy (const juce::File& from, const juce::File& to) = 0;

    /** Si no existe, no hace nada y va bien. En Windows falla si otro programa lo tiene abierto. */
    virtual bool remove (const juce::File& file) = 0;
};

class DiskStorage final : public VideoStorage
{
public:
    std::optional<VideoFailure> write (const juce::File& file, juce::int64 position, const void* data, std::size_t size) override;
    bool rename (const juce::File& from, const juce::File& to) override;
    bool copy (const juce::File& from, const juce::File& to) override;
    bool remove (const juce::File& file) override;
};

/** El vídeo que se graba, en una carpeta propia hasta que se guarda o se descarta. */
class VideoFile
{
public:
    struct WriteOutcome
    {
        bool stored = false;
        std::optional<VideoFailure> failure; // con el disco lleno, también si el trozo se ha guardado
    };

    /** Vacía la carpeta: lo que hubiera es de una vez en que la app se cerró sola. */
    VideoFile (const juce::File& folderToUse, VideoStorage& storageToUse);

    /** Empieza un vídeo vacío y reserva sitio para poder cerrarlo. Sin valor si ha ido bien. */
    std::optional<VideoFailure> start();

    WriteOutcome write (juce::int64 position, const juce::MemoryBlock& data);

    /** A otra unidad es una copia y puede tardar. Si falla, el vídeo y lo que hubiera en el destino siguen igual. */
    bool moveTo (const juce::File& destination);

    /** Lo que no se pueda borrar queda para `deleteDiscarded`. */
    void discard();

    /** Vuelve a intentar borrar lo descartado, si queda algo. */
    void deleteDiscarded();

    juce::File file() const { return recording; }

private:
    VideoStorage& storage;
    const juce::File folder;
    juce::File recording, reserve; // con otro nombre en cada vídeo, por si no se ha podido borrar el anterior
    std::vector<juce::File> discarded;
};
}
