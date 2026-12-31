#pragma once

#include <juce_core/juce_core.h>

#include <optional>
#include <vector>

namespace trastazo
{
struct LibraryFolder
{
    juce::String id;
    juce::String name;
    std::optional<juce::String> parentId {}; // sin él, es del primer nivel
};

struct LibrarySong
{
    juce::String id;
    juce::String fileName; // el del original
    juce::String extension;
    juce::String title;
    juce::String artist;
    juce::StringArray instruments;
    juce::int64 size = 0;
    juce::String sha256;
    std::optional<juce::String> folderId;
    int timesPlayed = 0;
    double secondsPlayed = 0.0;
    std::optional<juce::int64> lastPlayedAt; // milisegundos desde 1970
    std::optional<int> lastTrack;
};

struct Library
{
    std::vector<LibraryFolder> folders;
    std::vector<LibrarySong> songs;
};

// Cómo se escriben en el índice.
juce::var toVar (const LibraryFolder& folder);
juce::var toVar (const LibrarySong& song);

// El índice de la biblioteca: library.json, dentro de su carpeta.
class LibraryStore
{
public:
    explicit LibraryStore (const juce::File& folderToUse);

    // Sin índice, o con uno que no se entiende, está vacía.
    Library load();

    // Un índice que no se entiende se aparta antes como library.json.damaged, para no perderlo.
    // Uno que no se puede leer, ahora o cuando se cargó, no se toca: devuelve false.
    bool save (const Library& library) const;

private:
    const juce::File index;
    bool wasUnreadable = false; // lo cargado no es lo que había: no se puede escribir encima
};
}
