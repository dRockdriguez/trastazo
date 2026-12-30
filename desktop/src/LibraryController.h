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
    /** Si no está ya, guarda la copia y después el índice. Si algo falla, no queda ni entrada ni copia. */
    AddOutcome add (const AddSong&);
    juce::File copyOf (const LibrarySong&) const;
    void send (const LibraryEvent&);

    const juce::File songs;
    const LibraryStore store;
    Library library; // lo que hay en el índice

    JUCE_DECLARE_NON_COPYABLE (LibraryController)
};
}
