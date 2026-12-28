#include "AudioEngine.h"

#include <algorithm>
#include <cmath>
#include <utility>

namespace trastazo
{
namespace
{
constexpr double rampSeconds = 0.01;

bool chooseLayout (juce::AudioProcessor& processor)
{
    if (processor.getBusCount (true) == 0 || processor.getBusCount (false) == 0)
        return false;

    const auto mono = juce::AudioChannelSet::mono();
    const auto stereo = juce::AudioChannelSet::stereo();

    for (const auto& [input, output] : { std::pair (stereo, stereo), std::pair (mono, stereo), std::pair (mono, mono) })
    {
        auto layout = processor.getBusesLayout();
        layout.inputBuses.getReference (0) = input;
        layout.outputBuses.getReference (0) = output;
        if (processor.setBusesLayout (layout))
            return true;
    }

    return false;
}
}

struct AudioEngine::Plugin
{
    explicit Plugin (std::unique_ptr<juce::AudioProcessor> processorToUse) : processor (std::move (processorToUse)) {}
    ~Plugin() { processor->releaseResources(); }

    void prepare (double sampleRate, int maximumBlock)
    {
        processor->releaseResources();
        processor->setRateAndBufferSizeDetails (sampleRate, maximumBlock);
        processor->prepareToPlay (sampleRate, maximumBlock);

        // El plugin usa los mismos canales para entrar y salir, incluidos los de
        // buses secundarios.
        buffer.setSize (juce::jmax (processor->getTotalNumInputChannels(), processor->getTotalNumOutputChannels()), maximumBlock);
        midi.ensureSize (2048);
    }

    // Deja el resultado en buffer. Devuelve false si ahora no se puede usar o si da
    // valores que no son números.
    bool process (const float* guitar, int numSamples)
    {
        const juce::ScopedTryLock processing (processor->getCallbackLock());
        if (! processing.isLocked() || processor->isSuspended())
            return false;

        // Cabe en lo reservado al preparar, así que no pide memoria.
        buffer.setSize (buffer.getNumChannels(), numSamples, false, false, true);
        buffer.clear();
        for (int channel = 0; channel < processor->getMainBusNumInputChannels(); ++channel)
            buffer.copyFrom (channel, 0, guitar, numSamples);

        midi.clear();
        processor->processBlock (buffer, midi);
        return hasValidOutput();
    }

    bool hasValidOutput() const
    {
        for (int channel = 0; channel < processor->getMainBusNumOutputChannels(); ++channel)
        {
            const auto* samples = buffer.getReadPointer (channel);
            if (! std::all_of (samples, samples + buffer.getNumSamples(), [] (float sample) { return std::isfinite (sample); }))
                return false;
        }
        return true;
    }

    const std::unique_ptr<juce::AudioProcessor> processor;
    juce::AudioBuffer<float> buffer;
    juce::MidiBuffer midi;
};

AudioEngine::AudioEngine (std::function<double()> clockToUse) : clock (std::move (clockToUse)), audioClock (clock) {}
AudioEngine::~AudioEngine() = default;

double AudioEngine::systemClock() { return juce::Time::getMillisecondCounterHiRes() * 0.001; }

void AudioEngine::prepare (double newSampleRate, int newMaximumBlock)
{
    {
        const juce::SpinLock::ScopedLockType scoped (lock);
        maximumBlock = 0;
    }

    // Desde aquí el callback no usa el plugin: se puede preparar sin el cerrojo.
    if (plugin != nullptr)
        plugin->prepare (newSampleRate, newMaximumBlock);

    const juce::SpinLock::ScopedLockType scoped (lock);
    gain.reset (newSampleRate, rampSeconds);
    gain.setCurrentAndTargetValue (0.0f);
    sampleRate = newSampleRate;
    maximumBlock = newMaximumBlock;
}

bool AudioEngine::setPlugin (std::unique_ptr<juce::AudioProcessor> processor)
{
    std::unique_ptr<Plugin> next;
    if (processor != nullptr)
    {
        if (! chooseLayout (*processor))
            return false;

        next = std::make_unique<Plugin> (std::move (processor));
        if (maximumBlock > 0)
            next->prepare (sampleRate, maximumBlock);
    }

    {
        const juce::SpinLock::ScopedLockType scoped (lock);
        std::swap (plugin, next);
        gain.setCurrentAndTargetValue (0.0f);
    }

    // El anterior se borra al salir, ya sin el cerrojo.
    return true;
}

juce::AudioProcessor* AudioEngine::getPlugin() const { return plugin != nullptr ? plugin->processor.get() : nullptr; }

void AudioEngine::audioDeviceAboutToStart (juce::AudioIODevice* device)
{
    const auto rate = device->getCurrentSampleRate();
    const auto block = device->getCurrentBufferSizeSamples();
    prepare (rate, block);
    audioClock.open (rate, block, device->getOutputLatencyInSamples());
}

void AudioEngine::audioDeviceIOCallbackWithContext (const float* const* inputs, int numInputs,
                                                    float* const* outputs, int numOutputs, int numSamples,
                                                    const juce::AudioIODeviceCallbackContext&)
{
    const juce::ScopedNoDenormals noDenormals;
    audioClock.beginBlock (numSamples);
    const auto start = clock();
    ++blockCount;

    for (int channel = 0; channel < numOutputs; ++channel)
        juce::FloatVectorOperations::clear (outputs[channel], numSamples);

    if (numInputs == 0)
    {
        inputPeak = 0.0f;
        return;
    }

    const auto* guitar = inputs[0];
    updateInputPeak (guitar, numSamples);

    const juce::SpinLock::ScopedTryLockType scoped (lock);
    if (! scoped.isLocked() || numSamples > maximumBlock)
        return;

    render (guitar, outputs, numOutputs, numSamples);

    if (listening && clock() - start > numSamples / sampleRate)
        ++lateBlockCount;
}

void AudioEngine::updateInputPeak (const float* guitar, int numSamples)
{
    const auto range = juce::FloatVectorOperations::findMinAndMax (guitar, numSamples);
    const auto peak = juce::jmax (-range.getStart(), range.getEnd());

    // Si se lee justo entre las dos líneas, el máximo ya leído cuenta otra vez.
    inputPeak = juce::jmax (inputPeak.load(), peak);
}

void AudioEngine::render (const float* guitar, float* const* outputs, int numOutputs, int numSamples)
{
    const float* sources[] { guitar, guitar };

    // También con la guitarra apagada: así, al encenderla, no sale el eco que el
    // plugin tuviera a medias.
    if (plugin != nullptr)
    {
        if (! plugin->process (guitar, numSamples))
            return;

        const auto lastChannel = plugin->processor->getMainBusNumOutputChannels() - 1;
        for (int side = 0; side < 2; ++side)
            sources[side] = plugin->buffer.getReadPointer (juce::jmin (side, lastChannel));
    }

    gain.setTargetValue (listening ? volume.load() : 0.0f);
    if (! gain.isSmoothing() && ! (gain.getTargetValue() > 0.0f))
        return;

    const auto usedOutputs = juce::jmin (2, numOutputs);
    for (int i = 0; i < numSamples; ++i)
    {
        const auto currentGain = gain.getNextValue();
        for (int side = 0; side < usedOutputs; ++side)
            outputs[side][i] = juce::jlimit (-1.0f, 1.0f, sources[side][i] * currentGain);
    }
}
}
