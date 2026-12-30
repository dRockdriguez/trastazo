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
    explicit LibraryController (const juce::File& folderToUse);

    std::function<void (const LibraryEvent&)> onEvent;

    void handle (const LibraryCommand&);

private:
    void apply (const AddSong&);
    void apply (const OpenSong&);
    void apply (const RemoveSong&);
    void apply (const CreateFolder&);
    void apply (const RenameFolder&);
    void apply (const DeleteFolder&);
    void apply (const MoveSongs&);
    void apply (const SetSongTrack&);
    /** Si no está ya, guarda la copia y después el índice. Si algo falla, no queda ni entrada ni copia. */
    AddOutcome add (const AddSong&);
    /** Escribe el índice y, solo si se ha podido, se queda con él. */
    bool keep (Library updated);
    /** `keep` y después manda la biblioteca, o `WriteFailed` si no se ha podido. */
    bool publish (Library updated);
    /** Ni vacío, ni reservado, ni el de otra carpeta que no sea `id`. */
    bool isFreeName (const juce::String& name, const juce::String& id) const;
    /** La de ese identificador, o el final de `library.songs`. */
    std::vector<LibrarySong>::const_iterator find (const juce::String& id) const;
    juce::File copyOf (const LibrarySong&) const;
    void send (const LibraryEvent&);

    const juce::File songs;
    const LibraryStore store;
    Library library; // lo que hay en el índice

    JUCE_DECLARE_NON_COPYABLE (LibraryController)
};
}
