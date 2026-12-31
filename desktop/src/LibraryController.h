#pragma once

#include "LibraryProtocol.h"
#include "LibraryStore.h"

#include <juce_core/juce_core.h>

#include <functional>

namespace trastazo
{
/** La biblioteca: las copias de las canciones y su índice. Se usa solo desde el hilo de mensajes. */
class LibraryController
{
public:
    explicit LibraryController (const juce::File& folderToUse,
                                // Desde 1970.
                                std::function<juce::int64()> millisecondsNow = &juce::Time::currentTimeMillis);
    /** Escribe lo practicado que falte. */
    ~LibraryController();

    std::function<void (const LibraryEvent&)> onEvent;

    void handle (const LibraryCommand&);
    /** Se llama a menudo: escribe lo practicado cuando lleva 5 segundos sin guardar. */
    void tick();

private:
    void apply (const RequestLibrary&);
    void apply (const AddSong&);
    void apply (const OpenSong&);
    void apply (const RemoveSong&);
    void apply (const CreateFolder&);
    void apply (const RenameFolder&);
    void apply (const DeleteFolder&);
    void apply (const MoveSongs&);
    void apply (const SetSongTrack&);
    void apply (const RecordPractice&);
    /** Escribe lo que falte, o vuelve a intentarlo más tarde; `WriteFailed` solo la primera vez. */
    void flush();
    /** Si no está ya, guarda la copia y después el índice. Si algo falla, no queda ni entrada ni copia. */
    AddOutcome add (const AddSong&);
    /** Escribe el índice y, solo si se ha podido, se queda con él. */
    bool keep (Library updated);
    /** `keep` y después manda la biblioteca, o `WriteFailed` si no se ha podido. */
    bool publish (Library updated);
    /** Ni vacío, ni reservado, ni el de otra carpeta de `parentId` que no sea `id`. */
    bool isFreeName (const juce::String& name, const std::optional<juce::String>& parentId, const juce::String& id) const;
    bool hasFolder (const juce::String& id) const;
    /** La de ese identificador, o el final de `library.songs`. */
    std::vector<LibrarySong>::const_iterator find (const juce::String& id) const;
    juce::File copyOf (const LibrarySong&) const;
    void reportWriteFailure();
    void send (const LibraryEvent&);

    const std::function<juce::int64()> now;
    const juce::File songs;
    LibraryStore store;
    Library library; // lo del índice, más lo practicado sin escribir
    std::optional<juce::int64> unsavedSince;
    bool writeFailureReported = false; // hasta que se escriba, los reintentos no avisan

    JUCE_DECLARE_NON_COPYABLE (LibraryController)
};
}
