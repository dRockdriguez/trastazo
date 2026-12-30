#include "LibraryController.h"

#include <juce_cryptography/juce_cryptography.h>

#include <algorithm>

namespace trastazo
{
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
    song.sha256 = juce::SHA256 (command.data.getData(), command.data.getSize()).toHexString();
    if (std::any_of (library.songs.begin(), library.songs.end(), [&song] (const LibrarySong& other)
                     { return other.size == song.size && other.sha256 == song.sha256; }))
        return AddOutcome::duplicate;

    const auto copy = songs.getChildFile (song.id + "." + song.extension);
    if (songs.createDirectory().failed() || ! copy.replaceWithData (command.data.getData(), command.data.getSize()))
        return AddOutcome::failed;

    auto updated = library;
    updated.songs.push_back (std::move (song));
    if (! store.save (updated))
    {
        copy.deleteFile();
        return AddOutcome::failed;
    }

    library = std::move (updated);
    return AddOutcome::added;
}

void LibraryController::send (const LibraryEvent& event)
{
    if (onEvent != nullptr)
        onEvent (event);
}
}
