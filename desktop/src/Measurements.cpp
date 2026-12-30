#include "Measurements.h"

namespace trastazo
{
Measurements::Measurements (const AudioDevices& devicesToMeasure, AudioEngine& engineToMeasure)
    : devices (devicesToMeasure), engine (engineToMeasure)
{
}

void Measurements::addFrames (const ReportFrames& report)
{
    frames += report.frames;
    slowFrames += report.slowFrames;
    milliseconds += report.milliseconds;
}

void Measurements::startCountingCuts() { firstXRun = devices.xRunCount(); }

void Measurements::stopCountingCuts()
{
    previousXRuns = xRuns();
    firstXRun.reset();
}

void Measurements::reset()
{
    frames = 0;
    slowFrames = 0;
    milliseconds = 0.0;
    previousXRuns = 0;
    if (firstXRun.has_value())
        startCountingCuts();
    engine.resetLateBlocks();
    engine.outputTap().resetLostBlocks();
}

int Measurements::xRuns() const
{
    return previousXRuns + (firstXRun.has_value() ? juce::jmax (0, devices.xRunCount() - *firstXRun) : 0);
}

juce::String Measurements::toText (const juce::String& input, const juce::String& output, const juce::String& plugin) const
{
    const auto seconds = milliseconds / 1000.0;
    const auto framesPerSecond = seconds > 0.0 ? static_cast<double> (frames) / seconds : 0.0;
    const auto orNone = [] (const juce::String& name) { return name.isNotEmpty() ? name : juce::String ("ninguno"); };

    juce::StringArray lines;
    lines.add (juce::String::fromUTF8 ("Canción:   ") + juce::String (seconds, 1) + " s");
    lines.add (juce::String::fromUTF8 ("Autopista: ") + juce::String (framesPerSecond, 1)
               + juce::String::fromUTF8 (" imágenes/s, ") + juce::String (slowFrames) + " lentas");
    lines.add ("Audio:     " + juce::String (xRuns() + engine.lateBlocks()) + " cortes");
    if (const auto lost = engine.outputTap().lostBlocks(); lost > 0)
        lines.add (juce::String::fromUTF8 ("Vídeo:     ") + juce::String (lost) + " bloques de sonido perdidos");
    lines.add ("Interfaz:  " + orNone (input) + " -> " + orNone (output));
    lines.add ("Plugin:    " + orNone (plugin));
    return lines.joinIntoString ("\n");
}
}
