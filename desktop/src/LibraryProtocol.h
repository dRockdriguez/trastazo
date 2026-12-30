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

using LibraryCommand = std::variant<AddSong>;

enum class AddOutcome { added, duplicate, failed };

struct AddResult
{
    juce::String fileName;
    AddOutcome result;
};

// Library es el suceso con todas las carpetas y canciones.
using LibraryEvent = std::variant<Library, AddResult>;
}
