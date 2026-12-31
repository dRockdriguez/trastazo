#pragma once

#include "FolderScan.h"
#include "LibraryProtocol.h"
#include "LibraryStore.h"

#include <juce_core/juce_core.h>

#include <functional>
#include <memory>

namespace trastazo
{
/** La biblioteca: las copias de las canciones y su índice. Se usa solo desde el hilo de mensajes. */
class LibraryController
{
public:
    /** Pide una carpeta y responde en el hilo de mensajes; si se cierra sin elegir, no responde. */
    using FolderChooser = std::function<void (std::function<void (const juce::File&)>)>;
    /** Hace `work` fuera del hilo de mensajes y después `then` en él. */
    using Executor = std::function<void (std::function<void()> work, std::function<void()> then)>;

    explicit LibraryController (const juce::File& folderToUse,
                                // Desde 1970.
                                std::function<juce::int64()> millisecondsNow = &juce::Time::currentTimeMillis,
                                FolderChooser folderChooser = [] (const auto&) {},
                                Executor executor = [] (const auto& work, const auto& then) { work(); then(); });
    /** Escribe lo practicado que falte y cancela la búsqueda en marcha. */
    ~LibraryController();

    std::function<void (const LibraryEvent&)> onEvent;

    void handle (const LibraryCommand&);
    /** Se llama a menudo: escribe lo practicado cuando lleva 5 segundos sin guardar. */
    void tick();

private:
    struct Import;

    void apply (const RequestLibrary&);
    void apply (const AddSong&);
    void apply (const OpenSong&);
    void apply (const RemoveSong&);
    void apply (const CreateFolder&);
    void apply (const RenameFolder&);
    void apply (const DeleteFolder&);
    void apply (const MoveSongs&);
    void apply (const SetSongTrack&);
    void apply (const RecordPractice&);
    void apply (const ChooseImportFolder&);
    void apply (const ReadImportFile&);
    void apply (const ImportSong&);
    void apply (const EndImport&);
    /** Recorre la carpeta elegida en segundo plano. */
    void scan (const std::shared_ptr<Import>&, const juce::File& root);
    /** Crea las carpetas que falten, si hay alguna partitura, y da la lista a la página. */
    void finishScan (const FolderScan&);
    /** Escribe lo que falte, o vuelve a intentarlo más tarde; `WriteFailed` solo la primera vez. */
    void flush();
    /** Si no está ya, guarda la copia y después el índice. Si algo falla, no queda ni entrada ni copia. */
    AddOutcome add (const AddSong&, const std::optional<juce::String>& folderId);
    /** La canción con ese contenido, o el final de `library.songs`. */
    std::vector<LibrarySong>::const_iterator findContent (const juce::MemoryBlock& data) const;
    /** `add`; si ya estaba en «Sin carpeta», la mueve a la suya. */
    ImportOutcome importSong (const AddSong&, const std::optional<juce::String>& folderId);
    /** Escribe el índice y, solo si se ha podido, se queda con él. */
    bool keep (Library updated);
    /** `keep` y después manda la biblioteca, o `WriteFailed` si no se ha podido. */
    bool publish (Library updated);
    /** Ni vacío, ni reservado, ni el de otra carpeta de `parentId` que no sea `id`. */
    bool isFreeName (const juce::String& name, const std::optional<juce::String>& parentId, const juce::String& id) const;
    bool hasFolder (const juce::String& id) const;
    /** La de ese identificador, o el final de `library.songs`. */
    std::vector<LibrarySong>::const_iterator find (const juce::String& id) const;
    juce::File copyOf (const LibrarySong&) const;
    void reportWriteFailure();
    void send (const LibraryEvent&);

    const std::function<juce::int64()> now;
    const FolderChooser chooseFolder;
    const Executor execute;
    const juce::File songs;
    LibraryStore store;
    Library library; // lo del índice, más lo practicado sin escribir
    std::optional<juce::int64> unsavedSince;
    bool writeFailureReported = false; // hasta que se escriba, los reintentos no avisan
    /** La importación en marcha. Solo aquí se guarda: lo que responde tarde la encuentra ya destruida. */
    std::shared_ptr<Import> current;

    JUCE_DECLARE_NON_COPYABLE (LibraryController)
};
}
