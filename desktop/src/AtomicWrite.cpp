#include "AtomicWrite.h"

namespace trastazo
{
bool writeTextAtomically (const juce::File& file, const juce::String& text)
{
    if (file.getParentDirectory().createDirectory().failed())
        return false;

    const juce::TemporaryFile temporary (file);
    {
        juce::FileOutputStream stream (temporary.getFile());
        if (stream.failedToOpen() || ! stream.writeText (text, false, false, "\n"))
            return false;

        // Aquí se escribe en el disco: si está lleno, se nota ahora.
        stream.flush();
        if (stream.getStatus().failed())
            return false;
    }

    return temporary.overwriteTargetFileWithTemporary();
}
}
