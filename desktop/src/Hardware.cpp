#include "Hardware.h"

#include <algorithm>

namespace trastazo
{
int chooseBlockSize (const std::vector<int>& supported)
{
    constexpr int preferred = 64;

    int next = 0, largest = 0;
    for (const auto size : supported)
    {
        largest = std::max (largest, size);
        if (size >= preferred && (next == 0 || size < next))
            next = size;
    }
    return next > 0 ? next : largest;
}
}
