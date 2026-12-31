#include "LibraryStore.h"

#include "AtomicWrite.h"
#include "JsonValues.h"

#include <map>

namespace trastazo
{
namespace
{
template <typename Value>
juce::var toVar (const std::optional<Value>& value)
{
    return value.has_value() ? juce::var (*value) : juce::var();
}
}

juce::var toVar (const LibraryFolder& folder)
{
    auto written = makeObject ({ { "id", folder.id }, { "name", folder.name } });
    if (folder.parentId.has_value())
        written.getDynamicObject()->setProperty ("parentId", *folder.parentId);

    return written;
}

juce::var toVar (const LibrarySong& song)
{
    juce::Array<juce::var> instruments;
    for (const auto& instrument : song.instruments)
        instruments.add (instrument);

    return makeObject ({ { "id", song.id },
                         { "fileName", song.fileName },
                         { "extension", song.extension },
                         { "title", song.title },
                         { "artist", song.artist },
                         { "instruments", instruments },
                         { "size", song.size },
                         { "sha256", song.sha256 },
                         { "folderId", toVar (song.folderId) },
                         { "timesPlayed", song.timesPlayed },
                         { "secondsPlayed", song.secondsPlayed },
                         { "lastPlayedAt", toVar (song.lastPlayedAt) },
                         { "lastTrack", toVar (song.lastTrack) } });
}

namespace
{
template <typename Item>
juce::Array<juce::var> toArray (const std::vector<Item>& items)
{
    juce::Array<juce::var> array;
    for (const auto& item : items)
        array.add (toVar (item));

    return array;
}

std::optional<LibraryFolder> readFolder (const juce::var& value)
{
    const auto id = readString (value["id"]);
    const auto name = readString (value["name"]);
    if (! id.has_value() || ! name.has_value())
        return std::nullopt;

    return LibraryFolder { *id, *name, readString (value["parentId"]) };
}

// Las que cuelgan de una carpeta que no existe, o de sí mismas dando un rodeo, pasan al primer nivel.
void detachLostFolders (std::vector<LibraryFolder>& folders)
{
    std::map<juce::String, std::optional<juce::String>> parents;
    for (const auto& folder : folders)
        parents.emplace (folder.id, folder.parentId);

    for (auto& folder : folders)
    {
        // Se sube por las madres: en un ciclo se vuelve a la de partida antes de dar más pasos que carpetas hay.
        auto above = folder.parentId;
        for (size_t step = 1; step < folders.size() && above.has_value() && *above != folder.id; ++step)
        {
            const auto parent = parents.find (*above);
            above = parent != parents.end() ? parent->second : std::nullopt;
        }

        if (folder.parentId.has_value() && (parents.count (*folder.parentId) == 0 || above == folder.id))
            folder.parentId.reset();
    }
}

// Sin identificador, extensión o huella no se puede llegar a la copia. Lo demás tiene valor por defecto.
std::optional<LibrarySong> readSong (const juce::var& value)
{
    const auto id = readString (value["id"]);
    const auto extension = readString (value["extension"]);
    const auto sha256 = readString (value["sha256"]);
    if (! id.has_value() || ! extension.has_value() || ! sha256.has_value())
        return std::nullopt;

    LibrarySong song;
    song.id = *id;
    song.extension = *extension;
    song.sha256 = *sha256;
    song.fileName = readString (value["fileName"]).value_or (juce::String());
    song.title = readString (value["title"]).value_or (juce::String());
    song.artist = readString (value["artist"]).value_or (juce::String());

    if (const auto* instruments = value["instruments"].getArray())
        for (const auto& instrument : *instruments)
            if (const auto name = readString (instrument))
                song.instruments.add (*name);

    song.size = static_cast<juce::int64> (readMeasure (value["size"]).value_or (0.0));
    song.folderId = readString (value["folderId"]);
    song.timesPlayed = readCount (value["timesPlayed"]).value_or (0);
    song.secondsPlayed = readMeasure (value["secondsPlayed"]).value_or (0.0);
    if (const auto playedAt = readMeasure (value["lastPlayedAt"]))
        song.lastPlayedAt = static_cast<juce::int64> (*playedAt);

    song.lastTrack = readCount (value["lastTrack"]);
    return song;
}

template <typename Item>
bool readAll (const juce::var& value, std::optional<Item> (*read) (const juce::var&), std::vector<Item>& items)
{
    const auto* array = value.getArray();
    if (array == nullptr)
        return false;

    for (const auto& element : *array)
    {
        auto item = read (element);
        if (! item.has_value())
            return false;

        items.push_back (std::move (*item));
    }

    return true;
}

struct Index
{
    enum class State { missing, unreadable, damaged, read };

    State state;
    Library library; // vacía salvo en `read`
};

// Con una sola entrada que no se entienda, no se entiende el índice: al guardar se perdería.
Index readIndex (const juce::File& file)
{
    if (! file.exists())
        return { Index::State::missing, {} };

    juce::MemoryBlock data;
    if (! file.loadFileAsData (data))
        return { Index::State::unreadable, {} };

    const auto json = juce::JSON::parse (data.toString());

    Library library;
    if (! readAll (json["folders"], readFolder, library.folders) || ! readAll (json["songs"], readSong, library.songs))
        return { Index::State::damaged, {} };

    detachLostFolders (library.folders);
    return { Index::State::read, std::move (library) };
}
}

LibraryStore::LibraryStore (const juce::File& folderToUse) : index (folderToUse.getChildFile ("library.json")) {}

Library LibraryStore::load()
{
    auto loaded = readIndex (index);
    wasUnreadable = loaded.state == Index::State::unreadable;
    return std::move (loaded.library);
}

bool LibraryStore::save (const Library& library) const
{
    const auto state = readIndex (index).state;
    if (wasUnreadable || state == Index::State::unreadable)
        return false;

    // Sin pisar uno apartado antes.
    if (state == Index::State::damaged && ! index.moveFileTo (index.getSiblingFile ("library.json.damaged").getNonexistentSibling()))
        return false;

    const auto json = makeObject ({ { "version", 1 },
                                    { "folders", toArray (library.folders) },
                                    { "songs", toArray (library.songs) } });

    return writeTextAtomically (index, juce::JSON::toString (json));
}
}
