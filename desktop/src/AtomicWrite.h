#pragma once

#include <juce_core/juce_core.h>

namespace trastazo
{
// Escribe en un archivo temporal y sustituye con él el anterior; crea la carpeta si falta.
// Al volver, el texto ya está en disco. Si falla, queda el archivo anterior.
bool writeTextAtomically (const juce::File& file, const juce::String& text);

// Lo mismo con bytes tal cual.
bool writeDataAtomically (const juce::File& file, const juce::MemoryBlock& data);
}
