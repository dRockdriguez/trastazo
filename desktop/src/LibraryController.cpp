#include "LibraryController.h"

#include "AtomicWrite.h"

#include <juce_cryptography/juce_cryptography.h>

#include <algorithm>
#include <atomic>
#include <map>
#include <set>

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

// La carpeta de una ruta relativa, vacía para la elegida, y su último nombre.
juce::String parentOf (const juce::String& path)
{
    return path.containsChar ('/') ? path.upToLastOccurrenceOf ("/", false, false) : juce::String();
}

juce::String nameOf (const juce::String& path)
{
    return path.fromLastOccurrenceOf ("/", false, false);
}

// La raíz de un disco no tiene nombre.
juce::String folderName (const juce::File& folder)
{
    const auto name = folder.getFileName();
    return name.isNotEmpty() ? name : folder.getFullPathName();
}

/** Encaja las carpetas del disco que comparten sitio con las que ya hay en `parentId`: primero las que se
    llaman igual, después sin mayúsculas ni tildes, y las que sigan sin pareja se crean. Devuelve sus
    identificadores, en el mismo orden. */
std::vector<juce::String> matchFolders (std::vector<LibraryFolder>& folders, const std::optional<juce::String>& parentId,
                                        juce::StringArray names)
{
    for (auto& name : names)
        if (name.trim().isNotEmpty())
            name = name.trim();

    std::vector<juce::String> ids (static_cast<size_t> (names.size()));
    std::set<juce::String> taken;
    const auto pairUp = [&] (const auto& same)
    {
        for (size_t i = 0; i < ids.size(); ++i)
        {
            if (ids[i].isNotEmpty())
                continue;

            const auto found = std::find_if (folders.begin(), folders.end(), [&] (const LibraryFolder& folder)
            {
                return folder.parentId == parentId && taken.count (folder.id) == 0
                    && same (folder.name, names[static_cast<int> (i)]);
            });
            if (found != folders.end())
            {
                ids[i] = found->id;
                taken.insert (found->id);
            }
        }
    };

    pairUp ([] (const juce::String& a, const juce::String& b) { return a == b; });
    pairUp ([] (const juce::String& a, const juce::String& b) { return folded (a) == folded (b); });

    // Se crean al final, para que ninguna se empareje con una recién creada.
    for (size_t i = 0; i < ids.size(); ++i)
        if (ids[i].isEmpty())
        {
            ids[i] = juce::Uuid().toDashedString();
            folders.push_back ({ ids[i], names[static_cast<int> (i)], parentId });
        }

    return ids;
}
}

struct LibraryController::Import
{
    ~Import() { *cancelled = true; }

    // La comparte el hilo que busca, que puede sobrevivir a la importación.
    const std::shared_ptr<std::atomic<bool>> cancelled = std::make_shared<std::atomic<bool>> (false);
    juce::File root;
    juce::StringArray files;                      // vacía hasta que termina la búsqueda
    std::map<juce::String, juce::String> folders; // ruta relativa a identificador
    std::optional<std::pair<int, juce::MemoryBlock>> read; // la partitura que la página está leyendo
    std::set<juce::String> imported;              // huellas ya guardadas en esta importación
};

LibraryController::LibraryController (const juce::File& folderToUse, std::function<juce::int64()> millisecondsNow,
                                      FolderChooser folderChooser, Executor executor)
    : now (std::move (millisecondsNow)), chooseFolder (std::move (folderChooser)), execute (std::move (executor)),
      songs (folderToUse.getChildFile ("songs")), store (folderToUse), library (store.load())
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
    const auto outcome = add (command, std::nullopt);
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

void LibraryController::apply (const ChooseImportFolder&)
{
    current = std::make_shared<Import>();
    chooseFolder ([this, waiting = std::weak_ptr (current)] (const juce::File& root)
    {
        // Sin ella, la importación ha terminado o ya no existe el controlador.
        if (const auto import = waiting.lock())
            scan (import, root);
    });
}

void LibraryController::scan (const std::shared_ptr<Import>& import, const juce::File& root)
{
    import->root = root;
    send (ImportScanning { folderName (root) });

    const auto found = std::make_shared<std::optional<FolderScan>>();
    execute ([found, root, cancelled = import->cancelled] { *found = scanFolder (root, [&cancelled] { return cancelled->load(); }); },
             [this, found, waiting = std::weak_ptr (import)]
             {
                 if (const auto alive = waiting.lock(); alive != nullptr && found->has_value())
                     finishScan (**found);
             });
}

void LibraryController::finishScan (const FolderScan& found)
{
    if (! found.files.isEmpty())
    {
        auto updated = library;
        auto& folders = current->folders;
        folders[{}] = matchFolders (updated.folders, std::nullopt, { folderName (current->root) }).front();

        // Cada carpeta va antes que las de dentro: al llegar a ella, ya tiene identificador.
        juce::StringArray sites { juce::String() };
        sites.addArray (found.folders);
        for (const auto& site : sites)
        {
            juce::StringArray paths, names;
            for (const auto& path : found.folders)
                if (parentOf (path) == site)
                {
                    paths.add (path);
                    names.add (nameOf (path));
                }

            const auto ids = matchFolders (updated.folders, folders.at (site), names);
            for (int i = 0; i < paths.size(); ++i)
                folders[paths[i]] = ids[static_cast<size_t> (i)];
        }

        if (! keep (std::move (updated)))
        {
            current.reset();
            reportWriteFailure();
            return;
        }

        current->files = found.files;
    }

    send (ImportScanned { found.files, found.unreadable });
}

void LibraryController::apply (const ReadImportFile& command)
{
    if (current == nullptr || ! juce::isPositiveAndBelow (command.index, current->files.size()))
        return;

    // Sin getChildFile, como en FolderScan.
    const juce::File file (juce::File::addTrailingSeparator (current->root.getFullPathName()) + current->files[command.index]);
    juce::MemoryBlock data;
    if (! file.loadFileAsData (data))
    {
        current->read.reset();
        send (ImportFileFailed { command.index });
        return;
    }

    current->read.emplace (command.index, data);
    send (ImportFile { command.index, std::move (data) });
}

void LibraryController::apply (const ImportSong& command)
{
    if (current == nullptr || ! current->read.has_value() || current->read->first != command.index)
        return;

    const auto path = current->files[command.index];
    const AddSong song { nameOf (path), std::move (current->read->second), command.title, command.artist,
                         command.instruments };
    current->read.reset();
    send (ImportResult { command.index, importSong (song, current->folders.at (parentOf (path))) });
}

void LibraryController::apply (const EndImport&)
{
    current.reset();
    send (library);
}

ImportOutcome LibraryController::importSong (const AddSong& command, const std::optional<juce::String>& folderId)
{
    const auto hash = sha256Of (command.data);
    if (current->imported.count (hash) > 0)
        return ImportOutcome::repeated;

    auto outcome = ImportOutcome::added;
    const auto added = add (command, folderId);
    if (added == AddOutcome::failed)
        return ImportOutcome::failed;

    if (added == AddOutcome::duplicate)
    {
        outcome = ImportOutcome::present;
        const auto song = findContent (command.data);
        if (! song->folderId.has_value())
        {
            auto updated = library;
            updated.songs[static_cast<size_t> (song - library.songs.begin())].folderId = folderId;
            if (! keep (std::move (updated)))
                return ImportOutcome::failed;
        }
    }

    current->imported.insert (hash);
    return outcome;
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

std::vector<LibrarySong>::const_iterator LibraryController::findContent (const juce::MemoryBlock& data) const
{
    const auto size = static_cast<juce::int64> (data.getSize());
    const auto hash = sha256Of (data);
    return std::find_if (library.songs.begin(), library.songs.end(), [&] (const LibrarySong& song)
                         { return song.size == size && song.sha256 == hash; });
}

AddOutcome LibraryController::add (const AddSong& command, const std::optional<juce::String>& folderId)
{
    if (findContent (command.data) != library.songs.end())
        return AddOutcome::duplicate;

    LibrarySong song;
    song.id = juce::Uuid().toDashedString();
    song.fileName = command.fileName;
    song.extension = command.fileName.fromLastOccurrenceOf (".", false, false).toLowerCase();
    song.title = command.title;
    song.artist = command.artist;
    song.instruments = command.instruments;
    song.size = static_cast<juce::int64> (command.data.getSize());
    song.sha256 = sha256Of (command.data);
    song.folderId = folderId;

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
