#include "VideoFile.h"

#include <utility>

#if JUCE_WINDOWS
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#else
#include <cerrno>
#include <cstdio>
#include <fcntl.h>
#include <unistd.h>
#endif

namespace trastazo
{
namespace
{
constexpr std::size_t reserveSize = 16 * 1024 * 1024;

#if JUCE_WINDOWS
VideoFailure failureFrom (DWORD error)
{
    return error == ERROR_DISK_FULL || error == ERROR_HANDLE_DISK_FULL ? VideoFailure::diskFull : VideoFailure::writeFailed;
}

std::optional<VideoFailure> writeAt (HANDLE handle, juce::int64 position, const char* data, std::size_t size)
{
    while (size > 0)
    {
        // Así se da la posición de cada escritura, con 64 bits.
        OVERLAPPED target {};
        target.Offset = static_cast<DWORD> (position & 0xffffffff);
        target.OffsetHigh = static_cast<DWORD> (position >> 32);

        DWORD written = 0;
        const auto part = static_cast<DWORD> (juce::jmin (size, std::size_t { 1 } << 30));
        if (! WriteFile (handle, data, part, &written, &target))
            return failureFrom (GetLastError());
        if (written == 0)
            return VideoFailure::writeFailed;

        position += written;
        data += written;
        size -= written;
    }
    return std::nullopt;
}

bool renameReplacing (const juce::File& from, const juce::File& to)
{
    return MoveFileExW (from.getFullPathName().toWideCharPointer(), to.getFullPathName().toWideCharPointer(),
                        MOVEFILE_REPLACE_EXISTING) != 0;
}
#else
VideoFailure failureFrom (int error)
{
    return error == ENOSPC || error == EDQUOT ? VideoFailure::diskFull : VideoFailure::writeFailed;
}

std::optional<VideoFailure> writeAt (int handle, juce::int64 position, const char* data, std::size_t size)
{
    static_assert (sizeof (off_t) == 8, "Un vídeo puede pasar de 4 GB");

    while (size > 0)
    {
        const auto written = pwrite (handle, data, size, static_cast<off_t> (position));
        if (written < 0 && errno == EINTR)
            continue;
        if (written < 0)
            return failureFrom (errno);
        if (written == 0)
            return VideoFailure::writeFailed;

        position += written;
        data += written;
        size -= static_cast<std::size_t> (written);
    }
    return std::nullopt;
}

bool renameReplacing (const juce::File& from, const juce::File& to)
{
    return std::rename (from.getFullPathName().toRawUTF8(), to.getFullPathName().toRawUTF8()) == 0;
}
#endif
}

std::optional<VideoFailure> DiskStorage::write (const juce::File& file, juce::int64 position, const void* data, std::size_t size)
{
   #if JUCE_WINDOWS
    const auto handle = CreateFileW (file.getFullPathName().toWideCharPointer(), GENERIC_WRITE, FILE_SHARE_READ, nullptr,
                                     OPEN_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
    if (handle == INVALID_HANDLE_VALUE)
        return failureFrom (GetLastError());

    const auto failure = writeAt (handle, position, static_cast<const char*> (data), size);
    CloseHandle (handle);
    return failure;
   #else
    const auto handle = open (file.getFullPathName().toRawUTF8(), O_WRONLY | O_CREAT | O_CLOEXEC, 0644);
    if (handle < 0)
        return failureFrom (errno);

    const auto failure = writeAt (handle, position, static_cast<const char*> (data), size);
    // Una carpeta de red puede no avisar del disco lleno hasta aquí.
    if (close (handle) != 0 && ! failure.has_value())
        return failureFrom (errno);
    return failure;
   #endif
}

bool DiskStorage::rename (const juce::File& from, const juce::File& to) { return renameReplacing (from, to); }

bool DiskStorage::copy (const juce::File& from, const juce::File& to)
{
    // En Linux, JUCE da por buena una copia cortada por falta de sitio.
    return from.copyFileTo (to) && to.getSize() == from.getSize();
}

bool DiskStorage::remove (const juce::File& file) { return file.deleteFile(); }

VideoFile::VideoFile (const juce::File& folderToUse, VideoStorage& storageToUse)
    : storage (storageToUse),
      folder (folderToUse)
{
    folder.deleteRecursively();
}

std::optional<VideoFailure> VideoFile::start()
{
    discard();
    if (folder.createDirectory().failed())
        return VideoFailure::writeFailed;

    const auto id = juce::Uuid().toString();
    recording = folder.getChildFile ("recording-" + id + ".mp4");
    reserve = folder.getChildFile ("reserve-" + id);

    const juce::MemoryBlock space (reserveSize, true);
    const auto failure = storage.write (reserve, 0, space.getData(), space.getSize());
    if (failure.has_value())
        discard();
    return failure;
}

VideoFile::WriteOutcome VideoFile::write (juce::int64 position, const juce::MemoryBlock& data)
{
    const auto writeData = [&] { return storage.write (recording, position, data.getData(), data.getSize()); };

    const auto failure = writeData();
    if (failure != VideoFailure::diskFull)
        return { ! failure.has_value(), failure };

    reserve.deleteFile();
    return { ! writeData().has_value(), failure };
}

bool VideoFile::moveTo (const juce::File& destination)
{
    if (! storage.rename (recording, destination))
    {
        // Se copia junto al destino, que no se toca hasta tener la copia entera. Si algo falla, el temporal se borra solo.
        const juce::TemporaryFile temporary (destination);
        if (! storage.copy (recording, temporary.getFile()) || ! renameReplacing (temporary.getFile(), destination))
            return false;
    }

    // El vídeo ya está guardado: que no se pueda borrar algo de aquí no es un fallo.
    discard();
    return true;
}

void VideoFile::discard()
{
    for (auto* file : { &recording, &reserve })
        if (*file != juce::File())
            discarded.push_back (std::exchange (*file, {}));
    deleteDiscarded();
}

void VideoFile::deleteDiscarded()
{
    std::erase_if (discarded, [this] (const auto& file) { return storage.remove (file); });
}
}
