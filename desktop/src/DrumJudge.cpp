#include "DrumJudge.h"

#include <algorithm>
#include <cmath>

namespace trastazo
{
namespace
{
// Lo que puede separarse el golpe del momento de la nota, en segundos reales.
constexpr double margin = 0.15;
// Lo que se espera de más antes de dar una nota por fallada, por un golpe que esté por llegar.
constexpr double grace = 0.02;
// Lo que puede moverse una nota entre que se anuncia y se publica si cambia la velocidad: lo que se
// anuncia por delante, a la cuarta parte.
constexpr double samePass = margin / 0.25;
// El redondeo de las horas.
constexpr double slack = 1.0e-6;
}

void DrumJudge::setNotes (std::vector<ExpectedHit> newNotes, double since)
{
    notes = std::move (newNotes);
    std::vector<double> starts;
    starts.reserve (notes.size());
    for (const auto& note : notes)
        starts.push_back (note.start);
    passage.restart (std::move (starts), since);
    pending.clear();
    announced.clear();
    early.clear();
    decided.clear();
}

void DrumJudge::discard()
{
    passage.forget();
    pending.clear();
    announced.clear();
    early.clear();
    unused.clear();
    decided.clear();
}

void DrumJudge::song (double time, double from, double to, double speed)
{
    const auto chunk = passage.advance (time, from, to);
    if (! chunk.has_value())
        return;
    if (chunk->rewoundFrom.has_value())
        rewindPending (pending, *chunk->rewoundFrom);

    for (const auto index : chunk->notes)
    {
        const auto start = notes[static_cast<std::size_t> (index)].start;
        const auto at = time + (start - from) / speed;
        if (const auto known = findAnnounced (index, at); known != announced.end())
        {
            const auto hit = known->hit;
            announced.erase (known);
            if (hit)
            {
                decided.push_back ({ index, true });
                continue;
            }
        }
        pending.push_back ({ at, start, index });
    }

    std::erase_if (unused, [this] (const Hit& hit) { return spend (hit); });
}

void DrumJudge::ahead (double time, double from, double to, double speed)
{
    if (! passage.admits (time))
        return;

    for (const auto index : passage.between (from - SongPassage::edgeMargin, to))
    {
        const auto at = time + (notes[static_cast<std::size_t> (index)].start - from) / speed;
        const auto published = std::any_of (pending.begin(), pending.end(), [&] (const Pending& note)
        {
            return note.index == index && std::abs (note.time - at) <= margin;
        });
        if (published)
            continue;
        if (const auto known = findAnnounced (index, at); known != announced.end())
            known->time = at;
        else
            announced.push_back ({ at, index, false });
    }

    std::erase_if (unused, [this] (const Hit& hit) { return spend (hit); });
}

std::vector<DrumJudge::Announced>::iterator DrumJudge::findAnnounced (int index, double time)
{
    return std::find_if (announced.begin(), announced.end(), [&] (const Announced& note)
    {
        return note.index == index && std::abs (note.time - time) <= samePass;
    });
}

bool DrumJudge::fits (const Hit& hit, int index, double time) const
{
    return notes[static_cast<std::size_t> (index)].piece == hit.piece && std::abs (hit.time - time) <= margin + slack;
}

void DrumJudge::hit (double time, Piece piece)
{
    if (const Hit hit { time, piece }; ! spend (hit))
        unused.push_back (hit);
}

bool DrumJudge::spend (const Hit& hit)
{
    for (auto note = pending.begin(); note != pending.end(); ++note)
        if (fits (hit, note->index, note->time))
        {
            decided.push_back ({ note->index, true });
            pending.erase (note);
            return true;
        }

    // Las anunciadas van por orden de anuncio, que es el de la canción.
    for (auto& note : announced)
        if (! note.hit && fits (hit, note.index, note.time))
        {
            note.hit = true;
            early.push_back (note.index);
            return true;
        }
    return false;
}

void DrumJudge::takeVerdicts (double now, std::vector<Verdict>& out, std::vector<int>& earlyOut)
{
    std::erase_if (pending, [&] (const Pending& note)
    {
        if (now <= note.time + margin + grace)
            return false;
        decided.push_back ({ note.index, false });
        return true;
    });
    std::erase_if (announced, [&] (const Announced& note) { return now > note.time + margin + grace; });
    std::erase_if (unused, [&] (const Hit& hit) { return now > hit.time + margin + grace; });
    out.insert (out.end(), decided.begin(), decided.end());
    decided.clear();
    earlyOut.insert (earlyOut.end(), early.begin(), early.end());
    early.clear();
}
}
