#pragma once

#include "UpdateController.h"

#include <memory>

namespace trastazo
{
/** Las actualizaciones del sistema. Nulo donde no las hay: Windows, Linux y un Mac compilado sin la clave pública. */
std::unique_ptr<UpdateSource> createUpdateSource();
}
