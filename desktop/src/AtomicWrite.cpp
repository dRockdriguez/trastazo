#include "AtomicWrite.h"

#include <functional>

namespace trastazo
{
namespace
{
bool writeAtomically (const juce::File& file, const std::function<bool (juce::OutputStream&)>& write)
{
    if (file.getParentDirectory().createDirectory().failed())
        return false;

    const juce::TemporaryFile temporary (file);
    {
        juce::FileOutputStream stream (temporary.getFile());
        if (stream.failedToOpen() || ! write (stream))
            return false;

        // Aquí se escribe en el disco: si está lleno, se nota ahora.
        stream.flush();
        // Al vaciar, JUCE no avisa si solo ha cabido una parte: se mira lo que ha quedado.
        if (stream.getStatus().failed() || temporary.getFile().getSize() != stream.getPosition())
            return false;
    }

    return temporary.overwriteTargetFileWithTemporary();
}
}

bool writeTextAtomically (const juce::File& file, const juce::String& text)
{
    return writeAtomically (file, [&text] (juce::OutputStream& stream)
                            { return stream.writeText (text, false, false, "\n"); });
}

bool writeDataAtomically (const juce::File& file, const juce::MemoryBlock& data)
{
    return writeAtomically (file, [&data] (juce::OutputStream& stream)
                            { return stream.write (data.getData(), data.getSize()); });
}
}
