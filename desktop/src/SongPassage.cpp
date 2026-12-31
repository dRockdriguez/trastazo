#include "SongPassage.h"

#include <algorithm>
#include <cmath>
#include <numeric>

namespace trastazo
{
namespace
{
// El redondeo de las horas.
constexpr double slack = 1.0e-6;
// Lo que un trozo puede adelantarse a la hora desde la que se empieza de cero, por el redondeo.
constexpr double sinceSlack = 0.001;
}

void SongPassage::restart (std::vector<double> newStarts, double since)
{
    starts = std::move (newStarts);
    byStart.resize (starts.size());
    std::iota (byStart.begin(), byStart.end(), 0);
    std::stable_sort (byStart.begin(), byStart.end(), [this] (int a, int b)
    {
        return starts[static_cast<std::size_t> (a)] < starts[static_cast<std::size_t> (b)];
    });
    songSince = since;
    songEnd.reset();
}

std::optional<SongPassage::Chunk> SongPassage::advance (double time, double from, double to)
{
    if (! admits (time))
        return std::nullopt;
    songSince = 0.0;

    const auto follows = songEnd.has_value() && std::abs (from - *songEnd) <= slack;
    const auto lower = follows ? from : from - edgeMargin;
    Chunk chunk;
    if (songEnd.has_value() && from < *songEnd - slack)
        chunk.rewoundFrom = songEnd;
    songEnd = to;
    chunk.notes = between (lower, to);
    return chunk;
}

bool SongPassage::admits (double time) const { return time >= songSince - sinceSlack; }

std::span<const int> SongPassage::between (double from, double to) const
{
    const auto startsBefore = [this] (int index, double value) { return starts[static_cast<std::size_t> (index)] < value; };
    const auto first = std::lower_bound (byStart.begin(), byStart.end(), from, startsBefore);
    const auto last = std::lower_bound (first, byStart.end(), to, startsBefore);
    return { byStart.data() + (first - byStart.begin()), static_cast<std::size_t> (last - first) };
}
}
