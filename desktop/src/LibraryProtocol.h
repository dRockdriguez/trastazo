#pragma once

#include "LibraryStore.h"

#include <juce_core/juce_core.h>

#include <variant>

// Mensajes de la biblioteca entre la app y la página. Los ejemplos están en desktop/protocol.
namespace trastazo
{
struct AddSong
{
    juce::String fileName;
    juce::MemoryBlock data;
    juce::String title;
    juce::String artist;
    juce::StringArray instruments;
};

struct OpenSong { juce::String id; };

using LibraryCommand = std::variant<AddSong, OpenSong>;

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

// Library es el suceso con todas las carpetas y canciones.
using LibraryEvent = std::variant<Library, AddResult, SongContent, SongUnavailable>;
}
