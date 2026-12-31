#include "LibraryController.h"

#include "AtomicWrite.h"

#include <juce_cryptography/juce_cryptography.h>

#include <algorithm>

namespace trastazo
{
namespace
{
constexpr juce::int64 millisecondsBetweenWrites = 5000;

juce::String sha256Of (const juce::MemoryBlock& data)
{
    return juce::SHA256 (data.getData(), data.getSize()).toHexString();
}

// Para comparar nombres sin mayúsculas ni tildes, como la página. Las mayúsculas acentuadas se cambian
// aquí porque pasar a minúsculas fuera del ASCII depende del sistema.
juce::String folded (const juce::String& name)
{
    const auto plain = name.replaceCharacters (juce::String::fromUTF8 ("ÁÉÍÓÚÜÑáéíóúüñ"), "AEIOUUNaeiouun");

    juce::String result;
    for (auto character = plain.getCharPointer(); ! character.isEmpty();)
    {
        const auto next = character.getAndAdvance();
        if (next < 0x300 || next > 0x36f) // las tildes sueltas
            result << juce::String::charToString (next);
    }

    return result.toLowerCase();
}
}

LibraryController::LibraryController (const juce::File& folderToUse, std::function<juce::int64()> millisecondsNow)
    : now (std::move (millisecondsNow)), songs (folderToUse.getChildFile ("songs")), store (folderToUse),
      library (store.load())
{
}

LibraryController::~LibraryController()
{
    if (unsavedSince.has_value())
        store.save (library);
}

void LibraryController::tick()
{
    if (unsavedSince.has_value() && now() - *unsavedSince >= millisecondsBetweenWrites)
        flush();
}

void LibraryController::handle (const LibraryCommand& command)
{
    std::visit ([this] (const auto& specific) { apply (specific); }, command);
}

void LibraryController::apply (const RequestLibrary&)
{
    send (library);
}

void LibraryController::apply (const AddSong& command)
{
    const auto outcome = add (command);
    send (AddResult { command.fileName, outcome });
    if (outcome == AddOutcome::added)
        send (library);
}

void LibraryController::apply (const OpenSong& command)
{
    const auto song = find (command.id);
    juce::MemoryBlock data;
    if (song != library.songs.end() && copyOf (*song).loadFileAsData (data) && sha256Of (data) == song->sha256)
        send (SongContent { command.id, std::move (data) });
    else
        send (SongUnavailable { command.id });
}

void LibraryController::apply (const RemoveSong& command)
{
    const auto song = find (command.id);
    if (song == library.songs.end())
        return;

    // Primero el índice y después la copia: un corte a medias no deja una canción sin copia en la lista.
    const auto copy = copyOf (*song);
    auto updated = library;
    updated.songs.erase (updated.songs.begin() + (song - library.songs.begin()));
    if (publish (std::move (updated)))
        copy.deleteFile();
}

void LibraryController::apply (const CreateFolder& command)
{
    const auto name = command.name.trim();
    if ((command.parentId.has_value() && ! hasFolder (*command.parentId)) || ! isFreeName (name, command.parentId, {}))
        return;

    auto updated = library;
    updated.folders.push_back ({ juce::Uuid().toDashedString(), name, command.parentId });
    publish (std::move (updated));
}

void LibraryController::apply (const RenameFolder& command)
{
    const auto name = command.name.trim();
    auto updated = library;
    const auto folder = std::find_if (updated.folders.begin(), updated.folders.end(),
                                      [&command] (const LibraryFolder& other) { return other.id == command.id; });
    if (folder == updated.folders.end() || ! isFreeName (name, folder->parentId, command.id))
        return;

    folder->name = name;
    publish (std::move (updated));
}

void LibraryController::apply (const DeleteFolder& command)
{
    if (! hasFolder (command.id))
        return;

    // Ella y las que cuelgan de ella; una hija puede estar en la lista antes que su madre.
    juce::StringArray deleted { command.id };
    for (int i = 0; i < deleted.size(); ++i)
        for (const auto& folder : library.folders)
            if (folder.parentId == deleted[i])
                deleted.add (folder.id);

    auto updated = library;
    std::erase_if (updated.folders, [&deleted] (const LibraryFolder& folder) { return deleted.contains (folder.id); });
    for (auto& song : updated.songs)
        if (song.folderId.has_value() && deleted.contains (*song.folderId))
            song.folderId.reset();

    publish (std::move (updated));
}

void LibraryController::apply (const MoveSongs& command)
{
    if (command.folderId.has_value() && ! hasFolder (*command.folderId))
        return;

    auto updated = library;
    for (auto& song : updated.songs)
        if (command.ids.contains (song.id))
            song.folderId = command.folderId;

    publish (std::move (updated));
}

void LibraryController::apply (const SetSongTrack& command)
{
    const auto song = find (command.id);
    if (song == library.songs.end())
        return;

    auto updated = library;
    updated.songs[static_cast<size_t> (song - library.songs.begin())].lastTrack = command.track;
    publish (std::move (updated));
}

void LibraryController::apply (const RecordPractice& command)
{
    const auto found = find (command.id);
    if (found == library.songs.end())
        return;

    if (command.seconds > 0.0 || command.completed > 0)
    {
        auto& song = library.songs[static_cast<size_t> (found - library.songs.begin())];
        song.secondsPlayed += command.seconds;
        song.timesPlayed += command.completed;
        if (command.seconds > 0.0)
            song.lastPlayedAt = now();

        if (! unsavedSince.has_value())
            unsavedSince = now();
    }

    if (command.flush)
        flush();
}

void LibraryController::flush()
{
    if (! unsavedSince.has_value() || keep (library))
        return;

    unsavedSince = now();
    if (! writeFailureReported)
        reportWriteFailure();
}

void LibraryController::reportWriteFailure()
{
    writeFailureReported = true;
    send (WriteFailed {});
}

bool LibraryController::publish (Library updated)
{
    if (! keep (std::move (updated)))
    {
        reportWriteFailure();
        return false;
    }

    send (library);
    return true;
}

bool LibraryController::isFreeName (const juce::String& name, const std::optional<juce::String>& parentId,
                                    const juce::String& id) const
{
    const auto wanted = folded (name);
    return wanted.isNotEmpty() && wanted != "sin carpeta" && wanted != "todas"
           && std::none_of (library.folders.begin(), library.folders.end(), [&] (const LibraryFolder& folder)
                            { return folder.id != id && folder.parentId == parentId && folded (folder.name) == wanted; });
}

bool LibraryController::hasFolder (const juce::String& id) const
{
    return std::any_of (library.folders.begin(), library.folders.end(),
                        [&id] (const LibraryFolder& folder) { return folder.id == id; });
}

bool LibraryController::keep (Library updated)
{
    if (! store.save (updated))
        return false;

    library = std::move (updated);
    unsavedSince.reset();
    writeFailureReported = false;
    return true;
}

std::vector<LibrarySong>::const_iterator LibraryController::find (const juce::String& id) const
{
    return std::find_if (library.songs.begin(), library.songs.end(),
                         [&id] (const LibrarySong& song) { return song.id == id; });
}

juce::File LibraryController::copyOf (const LibrarySong& song) const
{
    return songs.getChildFile (song.id + "." + song.extension);
}

AddOutcome LibraryController::add (const AddSong& command)
{
    LibrarySong song;
    song.id = juce::Uuid().toDashedString();
    song.fileName = command.fileName;
    song.extension = command.fileName.fromLastOccurrenceOf (".", false, false).toLowerCase();
    song.title = command.title;
    song.artist = command.artist;
    song.instruments = command.instruments;
    song.size = static_cast<juce::int64> (command.data.getSize());
    song.sha256 = sha256Of (command.data);
    if (std::any_of (library.songs.begin(), library.songs.end(), [&song] (const LibrarySong& other)
                     { return other.size == song.size && other.sha256 == song.sha256; }))
        return AddOutcome::duplicate;

    const auto copy = copyOf (song);
    if (! writeDataAtomically (copy, command.data))
        return AddOutcome::failed;

    auto updated = library;
    updated.songs.push_back (std::move (song));
    if (! keep (std::move (updated)))
    {
        copy.deleteFile();
        return AddOutcome::failed;
    }

    return AddOutcome::added;
}

void LibraryController::send (const LibraryEvent& event)
{
    if (onEvent != nullptr)
        onEvent (event);
}
}
