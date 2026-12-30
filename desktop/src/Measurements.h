#pragma once

#include "AudioEngine.h"
#include "Hardware.h"
#include "SoundProtocol.h"

namespace trastazo
{
/** Imágenes de la página, cortes de audio con la guitarra encendida y sonido que ha perdido el vídeo, desde la última puesta a cero. */
class Measurements
{
public:
    Measurements (const AudioDevices&, AudioEngine&);

    void addFrames (const ReportFrames&);
    /** Al encender la guitarra. */
    void startCountingCuts();
    /** Al apagarla, antes de cerrar los aparatos: su cuenta se pierde con ellos. */
    void stopCountingCuts();
    void reset();

    juce::String toText (const juce::String& input, const juce::String& output, const juce::String& plugin) const;

private:
    int xRuns() const;

    const AudioDevices& devices;
    AudioEngine& engine;

    juce::int64 frames = 0;
    juce::int64 slowFrames = 0;
    double milliseconds = 0.0;
    int previousXRuns = 0;
    /** La cuenta de los aparatos al empezar. Sin valor con la guitarra apagada. */
    std::optional<int> firstXRun;

    JUCE_DECLARE_NON_COPYABLE (Measurements)
};
}
