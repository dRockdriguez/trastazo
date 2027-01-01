#pragma once

#include "UpdateController.h"

#include <memory>

namespace trastazo
{
/** Las actualizaciones del sistema. Nulo donde no las hay: Linux, Windows con ASIO y una app compilada sin la
    clave pública. */
std::unique_ptr<UpdateSource> createUpdateSource();

/** Se llama al final del cierre, con todo ya destruido. En Windows abre el instalador descargado; en Mac lo
    hace Sparkle. */
#if JUCE_WINDOWS
void finishUpdates();
#else
inline void finishUpdates() {}
#endif
}
