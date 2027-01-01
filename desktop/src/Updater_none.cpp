#include "Updater.h"

namespace trastazo
{
std::unique_ptr<UpdateSource> createUpdateSource() { return nullptr; }

#if JUCE_WINDOWS
void finishUpdates() {}
#endif
}
