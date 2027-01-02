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

class SilentSynth final : public SongSynth
{
    void prepare (double, int, const std::vector<int>&, bool) override {}
    void noteOn (int, int, int) override {}
    void noteOff (int) override {}
    void silence() override {}
    void addTo (juce::AudioBuffer<float>&, int, int) override {}
};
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

AudioEngine::AudioEngine (std::function<double()> clockToUse, SongPlayer::SynthFactory createSynth, NoteFeed* noteFeedToUse)
    : clock (std::move (clockToUse)), noteFeed (noteFeedToUse), audioClock (clock), drumSynth (createSynth()), songPlayer (std::move (createSynth))
{
}

AudioEngine::~AudioEngine() = default;

double AudioEngine::systemClock() { return juce::Time::getMillisecondCounterHiRes() * 0.001; }
std::unique_ptr<SongSynth> AudioEngine::createSilentSynth() { return std::make_unique<SilentSynth>(); }

void AudioEngine::prepare (double newSampleRate, int newMaximumBlock)
{
    {
        const juce::SpinLock::ScopedLockType scoped (lock);
        maximumBlock = 0;
    }

    // Desde aquí el callback no usa el plugin: se puede preparar sin el cerrojo.
    if (plugin != nullptr)
        plugin->prepare (newSampleRate, newMaximumBlock);

    inputRate = newSampleRate;
    tunerListener.restart (newSampleRate);
    songPlayer.prepare (newSampleRate, newMaximumBlock);
    drumSynth->prepare (newSampleRate, newMaximumBlock, { 0 }, true);
    drumScratch.setSize (2, newMaximumBlock);
    // Con el callback parado: lo golpeado sin aparato no suena al abrirlo.
    drumQueue.read (drumQueue.getNumReady());
    juce::AudioBuffer<float> newMix (2, newMaximumBlock);
    {
        const juce::SpinLock::ScopedLockType scoped (mixLock);
        std::swap (mix, newMix);
        mixRate = newSampleRate;
        masterGain.reset (newSampleRate, rampSeconds);
        masterGain.setCurrentAndTargetValue (masterVolume);
    }

    const juce::SpinLock::ScopedLockType scoped (lock);
    gain.reset (newSampleRate, rampSeconds);
    gain.setCurrentAndTargetValue (0.0f);
    drumGain.reset (newSampleRate, rampSeconds);
    drumGain.setCurrentAndTargetValue (0.0f);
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
    tap.prepare (rate);
    audioClock.open (rate, block, device->getOutputLatencyInSamples());
    // Las dos cifras del aparato ya incluyen su bloque.
    inputDelay = (device->getOutputLatencyInSamples() + device->getInputLatencyInSamples()) / rate;
}

void AudioEngine::audioDeviceIOCallbackWithContext (const float* const* inputs, int numInputs,
                                                    float* const* outputs, int numOutputs, int numSamples,
                                                    const juce::AudioIODeviceCallbackContext&)
{
    const juce::ScopedNoDenormals noDenormals;
    const auto blockTime = audioClock.beginBlock (numSamples);
    const auto start = clock();
    ++blockCount;

    for (int channel = 0; channel < numOutputs; ++channel)
        juce::FloatVectorOperations::clear (outputs[channel], numSamples);

    const auto* guitar = numInputs > 0 ? inputs[0] : nullptr;
    if (guitar != nullptr)
        updateInputPeak (guitar, numSamples);
    else
        inputPeak = 0.0f;

    // La batería se puntúa con la guitarra apagada: la canción va también si quien comprueba la pide.
    auto* const songFeed = noteFeed != nullptr && (listening || noteFeed->wantsSong()) ? noteFeed : nullptr;
    if (songFeed != nullptr)
        songFeed->now (audioClock.heardAt (start));

    // La entrada limpia, antes del plugin, los volúmenes y la mezcla: nada de eso cambia el resultado.
    auto* const feed = listening ? noteFeed : nullptr;
    if (feed != nullptr && guitar != nullptr && inputRate > 0.0)
        feed->input (blockTime - inputDelay, inputRate, guitar, numSamples);
    if (guitar != nullptr && inputRate > 0.0)
        tunerListener.push (guitar, numSamples);

    const juce::SpinLock::ScopedTryLockType scoped (mixLock);
    if (! scoped.isLocked() || numSamples > mix.getNumSamples())
    {
        copyOutput (outputs, numOutputs, numSamples, blockTime);
        return;
    }

    mix.clear (0, numSamples);
    songPlayer.addTo (mix, numSamples, blockTime, songFeed);
    if (guitar != nullptr)
        addInstrument (guitar, numSamples);
    addDrums (numSamples);
    writeOutput (outputs, numOutputs, numSamples);
    copyOutput (outputs, numOutputs, numSamples, blockTime);

    if ((listening || drumsOn) && clock() - start > numSamples / mixRate)
        ++lateBlockCount;
}

void AudioEngine::updateInputPeak (const float* guitar, int numSamples)
{
    const auto range = juce::FloatVectorOperations::findMinAndMax (guitar, numSamples);
    const auto peak = juce::jmax (-range.getStart(), range.getEnd());

    // Si se lee justo entre las dos líneas, el máximo ya leído cuenta otra vez.
    inputPeak = juce::jmax (inputPeak.load(), peak);
}

void AudioEngine::addInstrument (const float* guitar, int numSamples)
{
    const juce::SpinLock::ScopedTryLockType scoped (lock);
    if (! scoped.isLocked() || numSamples > maximumBlock)
        return;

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

    // Con el afinador abierto no se oye; `listening` no cambia, así que al cerrar vuelve solo.
    gain.setTargetValue (listening && ! tunerListener.isOpen() ? volume.load() : 0.0f);
    if (! gain.isSmoothing() && ! (gain.getTargetValue() > 0.0f))
        return;

    for (int i = 0; i < numSamples; ++i)
    {
        const auto currentGain = gain.getNextValue();
        for (int side = 0; side < 2; ++side)
            mix.addSample (side, i, sources[side][i] * currentGain);
    }
}

void AudioEngine::hitDrum (int key, int velocity)
{
    const auto writing = drumQueue.write (1);
    if (writing.blockSize1 > 0)
        drumHits[static_cast<std::size_t> (writing.startIndex1)] = { key, velocity };
}

void AudioEngine::addDrums (int numSamples)
{
    const juce::SpinLock::ScopedTryLockType scoped (lock);
    if (! scoped.isLocked() || numSamples > maximumBlock)
        return;

    const bool on = drumsOn;
    drumQueue.read (drumQueue.getNumReady()).forEach ([&] (int index)
    {
        const auto& hit = drumHits[static_cast<std::size_t> (index)];
        if (on)
            drumSynth->noteOn (0, hit.key, hit.velocity);
    });

    drumScratch.clear (0, numSamples);
    drumSynth->addTo (drumScratch, 0, numSamples);
    drumGain.setTargetValue (on ? volume.load() * SongPlayer::trackMargin : 0.0f);
    drumGain.applyGain (drumScratch, numSamples);
    for (int side = 0; side < 2; ++side)
        mix.addFrom (side, 0, drumScratch, side, 0, numSamples);
}

void AudioEngine::writeOutput (float* const* outputs, int numOutputs, int numSamples)
{
    masterGain.setTargetValue (masterVolume);
    const auto* left = mix.getReadPointer (0);
    const auto* right = mix.getReadPointer (1);

    for (int i = 0; i < numSamples; ++i)
    {
        const auto currentGain = masterGain.getNextValue();
        if (numOutputs == 1)
        {
            outputs[0][i] = juce::jlimit (-1.0f, 1.0f, 0.5f * (left[i] + right[i]) * currentGain);
        }
        else if (numOutputs > 1)
        {
            outputs[0][i] = juce::jlimit (-1.0f, 1.0f, left[i] * currentGain);
            outputs[1][i] = juce::jlimit (-1.0f, 1.0f, right[i] * currentGain);
        }
    }
}

void AudioEngine::copyOutput (const float* const* outputs, int numOutputs, int numSamples, double blockTime)
{
    // Con una sola salida, el vídeo lleva lo mismo por los dos lados.
    if (numOutputs > 0)
        tap.push (outputs[0], outputs[numOutputs > 1 ? 1 : 0], numSamples, blockTime);
}
}
