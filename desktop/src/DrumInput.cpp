#include "DrumInput.h"

namespace trastazo
{
// Los números de General MIDI, más los de aro habituales de las baterías electrónicas: 22, 26 y 58.
std::optional<Pad> DrumInput::initialPad (int note)
{
    switch (note)
    {
        case 35: case 36:                   return Pad::kick;
        case 37: case 38: case 40:          return Pad::snare;
        case 22: case 42:                   return Pad::hiHatClosed;
        case 26: case 46:                   return Pad::hiHatOpen;
        case 44:                            return Pad::hiHatPedal;
        case 48: case 50:                   return Pad::highTom;
        case 45: case 47:                   return Pad::midTom;
        case 41: case 43: case 58:          return Pad::floorTom;
        case 49: case 52: case 55: case 57: return Pad::crash;
        case 51: case 53: case 59:          return Pad::ride;
        default:                            return std::nullopt;
    }
}

DrumInput::DrumInput (Outputs outputsToUse) : outputs (std::move (outputsToUse)) { assign ({}); }

void DrumInput::assign (const std::map<int, Pad>& changed)
{
    for (int note = 0; note < static_cast<int> (pads.size()); ++note)
    {
        const auto found = changed.find (note);
        const auto pad = found != changed.end() ? std::optional (found->second) : initialPad (note);
        pads[static_cast<std::size_t> (note)] = pad.has_value() ? static_cast<int> (*pad) : noPad;
    }
}

std::optional<Pad> DrumInput::padFor (int note) const
{
    if (! juce::isPositiveAndBelow (note, static_cast<int> (pads.size())))
        return std::nullopt;

    const auto pad = pads[static_cast<std::size_t> (note)].load();
    return pad != noPad ? std::optional (static_cast<Pad> (pad)) : std::nullopt;
}

void DrumInput::hit (int note, int velocity)
{
    // Sin esperar: solo se repite si justo se ha recogido entre medias.
    auto previous = strongest.load();
    while (velocity > previous && ! strongest.compare_exchange_weak (previous, velocity))
    {
    }

    if (const auto pad = padFor (note))
    {
        outputs.score (outputs.heardNow(), pieceOf (*pad));
        outputs.sound (soundKey (*pad), velocity);
    }

    const auto writing = queue.write (1);
    if (writing.blockSize1 > 0)
        notes[static_cast<std::size_t> (writing.startIndex1)] = note;
    else
        ++dropped;
}

std::optional<int> DrumInput::takeNote()
{
    if (queue.getNumReady() == 0)
        return std::nullopt;

    const auto reading = queue.read (1);
    return notes[static_cast<std::size_t> (reading.startIndex1)];
}
}
