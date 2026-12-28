#pragma once

#include <juce_core/juce_core.h>

#include <optional>

namespace trastazo
{
struct PageFile
{
    /** Va dentro del ejecutable: no hay que borrarlo. */
    const char* data = nullptr;
    int size = 0;
    juce::String mimeType;
};

/** Busca lo que pide la ventana web, por ejemplo «/assets/index.js». Sin valor si no existe. */
std::optional<PageFile> findPageFile (const juce::String& path);
}
