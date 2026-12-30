#include "LibraryController.h"

#include <juce_cryptography/juce_cryptography.h>

#include <algorithm>

namespace trastazo
{
namespace
{
juce::String sha256Of (const juce::MemoryBlock& data)
{
    return juce::SHA256 (data.getData(), data.getSize()).toHexString();
}
}

LibraryController::LibraryController (const juce::File& folderToUse)
    : songs (folderToUse.getChildFile ("songs")), store (folderToUse), library (store.load())
{
}

void LibraryController::handle (const LibraryCommand& command)
{
    std::visit ([this] (const auto& specific) { apply (specific); }, command);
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
    if (! keep (std::move (updated)))
    {
        send (WriteFailed {});
        return;
    }

    copy.deleteFile();
    send (library);
}

bool LibraryController::keep (Library updated)
{
    if (! store.save (updated))
        return false;

    library = std::move (updated);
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
    if (songs.createDirectory().failed() || ! copy.replaceWithData (command.data.getData(), command.data.getSize()))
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
