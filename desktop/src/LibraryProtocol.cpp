#include "LibraryProtocol.h"

#include "JsonValues.h"

#include <limits>

namespace trastazo
{
namespace
{
juce::String toString (AddOutcome outcome)
{
    switch (outcome)
    {
        case AddOutcome::added:     return "added";
        case AddOutcome::duplicate: return "duplicate";
        case AddOutcome::failed:    return "failed";
    }

    jassertfalse;
    return {};
}

juce::String toString (ImportOutcome outcome)
{
    switch (outcome)
    {
        case ImportOutcome::added:    return "added";
        case ImportOutcome::present:  return "present";
        case ImportOutcome::repeated: return "repeated";
        case ImportOutcome::failed:   return "failed";
    }

    jassertfalse;
    return {};
}

juce::String toBase64 (const juce::MemoryBlock& data)
{
    return juce::Base64::toBase64 (data.getData(), data.getSize());
}

// Una lista en la que todo son textos.
std::optional<juce::StringArray> readStrings (const juce::var& value)
{
    const auto* array = value.getArray();
    if (array == nullptr)
        return std::nullopt;

    juce::StringArray strings;
    for (const auto& element : *array)
    {
        const auto text = readString (element);
        if (! text.has_value())
            return std::nullopt;

        strings.add (*text);
    }

    return strings;
}

// Un entero que no es negativo y cabe en un int: no se redondea.
std::optional<int> readIndex (const juce::var& value)
{
    const auto number = readInteger (value);
    if (! number.has_value() || *number > std::numeric_limits<int>::max())
        return std::nullopt;

    return static_cast<int> (*number);
}

// La carpeta de ese campo, o ninguna con null; sin valor si falta o es otra cosa.
std::optional<std::optional<juce::String>> readFolderId (const juce::var& message, const char* field)
{
    if (const auto id = readString (message[field]))
        return id;

    if (message.hasProperty (field) && message[field].isVoid())
        return std::optional<juce::String>();

    return std::nullopt;
}

std::optional<LibraryCommand> readAddSong (const juce::var& message)
{
    const auto fileName = readString (message["fileName"]);
    auto data = readBase64 (message["data"]);
    const auto title = readString (message["title"]);
    const auto artist = readString (message["artist"]);
    const auto instruments = readStrings (message["instruments"]);

    if (! fileName.has_value() || ! data.has_value() || ! title.has_value() || ! artist.has_value()
        || ! instruments.has_value())
        return std::nullopt;

    return AddSong { *fileName, std::move (*data), *title, *artist, *instruments };
}

std::optional<LibraryCommand> readImportSong (const juce::var& message)
{
    const auto index = readIndex (message["index"]);
    const auto title = readString (message["title"]);
    const auto artist = readString (message["artist"]);
    const auto instruments = readStrings (message["instruments"]);

    if (! index.has_value() || ! title.has_value() || ! artist.has_value() || ! instruments.has_value())
        return std::nullopt;

    return ImportSong { *index, *title, *artist, *instruments };
}

std::optional<LibraryCommand> readMoveSongs (const juce::var& message)
{
    const auto ids = readStrings (message["ids"]);
    const auto folderId = readFolderId (message, "folderId"); // null es «Sin carpeta»

    if (! ids.has_value() || ! folderId.has_value())
        return std::nullopt;

    return MoveSongs { *ids, *folderId };
}

std::optional<LibraryCommand> readRecordPractice (const juce::var& message, const juce::String& id)
{
    const auto seconds = readMeasure (message["seconds"]);
    const auto completed = readIndex (message["completed"]);
    const auto flush = readBool (message["flush"]);

    if (! seconds.has_value() || ! completed.has_value() || ! flush.has_value())
        return std::nullopt;

    return RecordPractice { id, *seconds, *completed, *flush };
}
}

juce::var toVar (const Library& library)
{
    juce::Array<juce::var> folders;
    for (const auto& folder : library.folders)
    {
        // A la página parentId le llega siempre, con null en el primer nivel.
        auto message = toVar (folder);
        if (! folder.parentId.has_value())
            message.getDynamicObject()->setProperty ("parentId", juce::var());

        folders.add (message);
    }

    juce::Array<juce::var> songs;
    for (const auto& song : library.songs)
    {
        // Como en el índice, sin lo que solo sirve para la copia.
        auto message = toVar (song);
        for (const auto* field : { "extension", "size", "sha256" })
            message.getDynamicObject()->removeProperty (field);

        songs.add (message);
    }

    return makeObject ({ { "type", "library" }, { "folders", folders }, { "songs", songs } });
}

juce::var toVar (const AddResult& event)
{
    return makeObject ({ { "type", "addResult" }, { "fileName", event.fileName }, { "result", toString (event.result) } });
}

juce::var toVar (const SongContent& event)
{
    return makeObject ({ { "type", "songContent" }, { "id", event.id }, { "data", toBase64 (event.data) } });
}

juce::var toVar (const SongUnavailable& event)
{
    return makeObject ({ { "type", "songUnavailable" }, { "id", event.id } });
}

juce::var toVar (const WriteFailed&)
{
    return makeObject ({ { "type", "writeFailed" } });
}

juce::var toVar (const ImportScanning& event)
{
    return makeObject ({ { "type", "importScanning" }, { "name", event.name } });
}

juce::var toVar (const ImportScanned& event)
{
    return makeObject ({ { "type", "importScanned" }, { "files", event.files }, { "unreadable", event.unreadable } });
}

juce::var toVar (const ImportFile& event)
{
    return makeObject ({ { "type", "importFile" }, { "index", event.index }, { "data", toBase64 (event.data) } });
}

juce::var toVar (const ImportFileFailed& event)
{
    return makeObject ({ { "type", "importFileFailed" }, { "index", event.index } });
}

juce::var toVar (const ImportResult& event)
{
    return makeObject ({ { "type", "importResult" }, { "index", event.index }, { "result", toString (event.result) } });
}

std::optional<LibraryCommand> parseLibraryCommand (const juce::var& message)
{
    const auto type = readString (message["type"]);
    if (! type.has_value())
        return std::nullopt;

    if (*type == "requestLibrary")
        return RequestLibrary {};

    if (*type == "addSong")
        return readAddSong (message);

    if (*type == "moveSongs")
        return readMoveSongs (message);

    if (*type == "chooseImportFolder")
        return ChooseImportFolder {};

    if (*type == "readImportFile")
    {
        if (const auto index = readIndex (message["index"]))
            return ReadImportFile { *index };

        return std::nullopt;
    }

    if (*type == "importSong")
        return readImportSong (message);

    if (*type == "endImport")
        return EndImport {};

    if (*type == "createFolder")
    {
        const auto name = readString (message["name"]);
        const auto parentId = readFolderId (message, "parentId"); // null es el primer nivel
        if (name.has_value() && parentId.has_value())
            return CreateFolder { *name, *parentId };

        return std::nullopt;
    }

    // Las demás órdenes son de una canción o una carpeta concreta.
    const auto id = readString (message["id"]);
    if (! id.has_value())
        return std::nullopt;

    if (*type == "openSong")
        return OpenSong { *id };

    if (*type == "removeSong")
        return RemoveSong { *id };

    if (*type == "deleteFolder")
        return DeleteFolder { *id };

    if (*type == "renameFolder")
    {
        if (const auto name = readString (message["name"]))
            return RenameFolder { *id, *name };
    }
    else if (*type == "setSongTrack")
    {
        if (const auto track = readIndex (message["track"]))
            return SetSongTrack { *id, *track };
    }
    else if (*type == "recordPractice")
    {
        return readRecordPractice (message, *id);
    }

    return std::nullopt;
}
}
