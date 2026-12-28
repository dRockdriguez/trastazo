#include "BankSynth.h"

#include <algorithm>

namespace trastazo
{
namespace
{
constexpr int melodicBank = 0;
constexpr int percussionBank = 128;
}

void BankSynth::prepare (double sampleRate, int, int program, bool isPercussion)
{
    for (auto& slot : slots)
        slot.voice.stop();

    rate = sampleRate;
    zones = bank.load (isPercussion ? percussionBank : melodicBank, program);
    if (isPercussion && zones.empty())
        zones = bank.load (percussionBank, 0);
}

void BankSynth::noteOn (int key, int velocity)
{
    const auto now = ++events;
    for (const auto& zone : zones)
    {
        if (! zone.matches (key, velocity))
            continue;

        const auto group = zone.values[exclusiveClass];
        if (group > 0)
            for (auto& slot : slots)
                if (slot.voice.isActive() && slot.exclusiveClass == group && slot.startedAt != now)
                    cut (slot);

        auto& slot = slotForNewVoice();
        slot.voice.start (zone, key, velocity, rate);
        slot.key = key;
        slot.exclusiveClass = group;
        slot.startedAt = now;
        slot.releasedAt = 0;
    }
}

void BankSynth::noteOff (int key)
{
    const auto now = ++events;
    for (auto& slot : slots)
        if (slot.voice.isActive() && slot.key == key && ! slot.isReleased())
        {
            slot.voice.release();
            slot.releasedAt = now;
        }
}

void BankSynth::silence()
{
    ++events;
    for (auto& slot : slots)
        if (slot.voice.isActive())
            cut (slot);
}

void BankSynth::cut (Slot& slot)
{
    slot.voice.cut();
    if (! slot.isReleased())
        slot.releasedAt = events;
}

BankSynth::Slot& BankSynth::slotForNewVoice()
{
    // Primero una libre; si no hay, la que más lleve apagándose y, si no, la más antigua.
    return *std::min_element (slots.begin(), slots.end(), [] (const Slot& a, const Slot& b)
    {
        if (a.voice.isActive() != b.voice.isActive())
            return ! a.voice.isActive();
        if (a.isReleased() != b.isReleased())
            return a.isReleased();
        return a.isReleased() ? a.releasedAt < b.releasedAt : a.startedAt < b.startedAt;
    });
}

void BankSynth::addTo (juce::AudioBuffer<float>& stereo, int start, int numSamples)
{
    for (auto& slot : slots)
        slot.voice.addTo (stereo.getWritePointer (0, start), stereo.getWritePointer (1, start), numSamples);
}
}
