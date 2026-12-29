#pragma once

#include "BankVoice.h"
#include "SongSynth.h"

#include <array>
#include <vector>

namespace trastazo
{
/** Toca una pista con los sonidos de un banco. Varias pistas pueden compartirlo. */
class BankSynth final : public SongSynth
{
public:
    /** El banco tiene que durar más que este objeto. */
    explicit BankSynth (SoundBank& bankToUse) : bank (bankToUse) {}

    void prepare (double sampleRate, int maximumBlock, const std::vector<int>& programs, bool isPercussion) override;
    void noteOn (int program, int key, int velocity) override;
    void noteOff (int key) override;
    void silence() override;
    void addTo (juce::AudioBuffer<float>& stereo, int start, int numSamples) override;

private:
    struct Instrument
    {
        int program;
        std::vector<SoundZone> zones;
    };

    struct Slot
    {
        bool isReleased() const { return releasedAt > 0; }

        BankVoice voice;
        int program = 0;
        int key = 0;
        int exclusiveClass = 0;
        // Orden en que han pasado las cosas, no tiempo.
        juce::int64 startedAt = 0;
        juce::int64 releasedAt = 0;
    };

    Slot& slotForNewVoice();
    void cut (Slot& slot);

    SoundBank& bank;
    std::vector<Instrument> instruments;
    std::array<Slot, 64> slots;
    double rate = 0.0;
    juce::int64 events = 0;

    JUCE_DECLARE_NON_COPYABLE (BankSynth)
};
}
