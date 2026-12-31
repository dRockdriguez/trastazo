#pragma once

#include "LibraryStore.h"

#include <juce_core/juce_core.h>

#include <optional>
#include <variant>

// Mensajes de la biblioteca entre la app y la página. Los ejemplos están en desktop/protocol.
namespace trastazo
{
struct RequestLibrary {};
struct AddSong
{
    juce::String fileName;
    juce::MemoryBlock data;
    juce::String title;
    juce::String artist;
    juce::StringArray instruments;
};

struct OpenSong { juce::String id; };
struct RemoveSong { juce::String id; };
struct CreateFolder { juce::String name; std::optional<juce::String> parentId; }; // sin ella, en el primer nivel
struct RenameFolder { juce::String id; juce::String name; };
struct DeleteFolder { juce::String id; };
struct MoveSongs { juce::StringArray ids; std::optional<juce::String> folderId; }; // sin carpeta, «Sin carpeta»
struct SetSongTrack { juce::String id; int track; };
struct RecordPractice { juce::String id; double seconds; int completed; bool flush; }; // lo nuevo desde la anterior

// Añadir una carpeta entera: la página pide sus partituras de una en una, por su posición en `ImportScanned`.
struct ChooseImportFolder {};
struct ReadImportFile { int index; };
struct ImportSong // lo que la página ha leído de los datos de `ImportFile`
{
    int index;
    juce::String title;
    juce::String artist;
    juce::StringArray instruments;
};

struct EndImport {}; // al terminar o al cancelar

using LibraryCommand = std::variant<RequestLibrary, AddSong, OpenSong, RemoveSong, CreateFolder, RenameFolder,
                                    DeleteFolder, MoveSongs, SetSongTrack, RecordPractice, ChooseImportFolder,
                                    ReadImportFile, ImportSong, EndImport>;

enum class AddOutcome { added, duplicate, failed };

struct AddResult
{
    juce::String fileName;
    AddOutcome result;
};

struct SongContent
{
    juce::String id;
    juce::MemoryBlock data;
};

struct SongUnavailable { juce::String id; }; // su copia falta o ha cambiado
struct WriteFailed {};                        // no se ha podido escribir el índice

struct ImportScanning { juce::String name; }; // el de la carpeta elegida

struct ImportScanned // rutas relativas a la carpeta elegida
{
    juce::StringArray files;
    juce::StringArray unreadable;
};

struct ImportFile
{
    int index;
    juce::MemoryBlock data;
};

struct ImportFileFailed { int index; };

// present: ya estaba en la biblioteca. repeated: igual que otra de esta importación. failed: no se ha podido guardar.
enum class ImportOutcome { added, present, repeated, failed };

struct ImportResult
{
    int index;
    ImportOutcome result;
};

// Library es el suceso con todas las carpetas y canciones.
using LibraryEvent = std::variant<Library, AddResult, SongContent, SongUnavailable, WriteFailed, ImportScanning,
                                  ImportScanned, ImportFile, ImportFileFailed, ImportResult>;

juce::var toVar (const Library& library);
juce::var toVar (const AddResult& event);
juce::var toVar (const SongContent& event);
juce::var toVar (const SongUnavailable& event);
juce::var toVar (const WriteFailed& event);
juce::var toVar (const ImportScanning& event);
juce::var toVar (const ImportScanned& event);
juce::var toVar (const ImportFile& event);
juce::var toVar (const ImportFileFailed& event);
juce::var toVar (const ImportResult& event);

// Sin valor si la orden no se conoce o no está bien formada.
std::optional<LibraryCommand> parseLibraryCommand (const juce::var& message);
}
