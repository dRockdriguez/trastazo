#pragma once

#include <juce_core/juce_core.h>

#include <functional>
#include <optional>

namespace trastazo
{
/** Lo que hay en una carpeta elegida. Rutas relativas a ella, separadas por «/». */
struct FolderScan
{
    /** Cada carpeta va antes que las que tiene dentro. */
    juce::StringArray folders;
    /** Las partituras, en el orden en que se añaden. */
    juce::StringArray files;
    /** Carpetas que no se han podido listar. Si es la elegida, va su nombre. */
    juce::StringArray unreadable;
};

/** Solo lee. Sin valor si se cancela. */
std::optional<FolderScan> scanFolder (const juce::File& root, const std::function<bool()>& cancelled);
}
