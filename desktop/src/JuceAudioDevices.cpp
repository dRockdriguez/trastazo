#include "JuceAudioDevices.h"

#include <algorithm>
#include <cmath>
#include <utility>

namespace trastazo
{
namespace
{
constexpr int runningCheckMilliseconds = 1000;
constexpr int checksToStart = 5;

std::unique_ptr<juce::AudioIODeviceType> createSystemType()
{
   #if JUCE_MAC
    return std::unique_ptr<juce::AudioIODeviceType> (juce::AudioIODeviceType::createAudioIODeviceType_CoreAudio());
   #else
    return std::unique_ptr<juce::AudioIODeviceType> (juce::AudioIODeviceType::createAudioIODeviceType_ALSA());
   #endif
}

/** Se queda con la frecuencia a la que ya trabaja el aparato, si la admite. */
double chooseSampleRate (juce::AudioIODevice& device)
{
    const auto supported = device.getAvailableSampleRates();
    const auto current = device.getCurrentSampleRate();
    if (supported.isEmpty())
        return current;

    const auto wanted = current > 0 ? current : 44100.0;
    return *std::min_element (supported.begin(), supported.end(),
                              [wanted] (double a, double b) { return std::abs (a - wanted) < std::abs (b - wanted); });
}

std::vector<int> toVector (const juce::Array<int>& sizes) { return { sizes.begin(), sizes.end() }; }
}

JuceAudioDevices::JuceAudioDevices (AudioEngine& engineToUse)
    : engine (engineToUse), type (createSystemType())
{
    if (type == nullptr)
        return;

    type->scanForDevices();
    type->addListener (this);
}

JuceAudioDevices::~JuceAudioDevices()
{
    if (type != nullptr)
        type->removeListener (this);
    close();
}

std::vector<InputDevice> JuceAudioDevices::inputs()
{
    std::vector<InputDevice> list;
    if (type != nullptr)
        for (const auto& name : type->getDeviceNames (true))
            list.push_back (platform::describeInput (name));
    return list;
}

std::vector<OutputDevice> JuceAudioDevices::outputs()
{
    std::vector<OutputDevice> list;
    if (type != nullptr)
        for (const auto& name : type->getDeviceNames (false))
            list.push_back (platform::describeOutput (name));
    return list;
}

std::optional<AudioDevices::Side> JuceAudioDevices::open (std::optional<SavedInput> input, const juce::String& output)
{
    close();
    if (silentSide == Side::output || type == nullptr)
        return Side::output;
    if (input.has_value() && (silentSide == Side::input || ! type->getDeviceNames (true).contains (input->device)))
        return Side::input;
    if (! type->getDeviceNames (false).contains (output))
        return Side::output;

    hasInput = input.has_value();
    device.reset (type->createDevice (output, hasInput ? input->device : juce::String()));
    if (device == nullptr)
        return hasInput ? Side::input : Side::output;

    juce::BigInteger inputChannels, outputChannels;
    if (hasInput)
        inputChannels.setBit (input->channel);
    outputChannels.setRange (0, juce::jlimit (1, 2, device->getOutputChannelNames().size()), true);

    if (device->open (inputChannels, outputChannels, chooseSampleRate (*device),
                      chooseBlockSize (toVector (device->getAvailableBufferSizes()))).isEmpty())
        device->start (&engine);

    if (! device->isPlaying())
    {
        close();
        return hasInput && canOpenAlone (output) ? Side::input : Side::output;
    }

    overloads = std::make_unique<platform::OverloadCounter> (hasInput ? std::optional (input->device) : std::nullopt, output);
    lastBlockCount = blockCountAtOpen = engine.receivedBlocks();
    checksSinceOpen = 0;
    stalled = false;
    startTimer (runningCheckMilliseconds);
    return std::nullopt;
}

/** JUCE no dice cuál de los dos ha fallado al abrirlos juntos. */
bool JuceAudioDevices::canOpenAlone (const juce::String& output) const
{
    const std::unique_ptr<juce::AudioIODevice> alone (type->createDevice (output, {}));
    if (alone == nullptr)
        return false;

    const auto failed = alone->open ({}, 1, chooseSampleRate (*alone), chooseBlockSize (toVector (alone->getAvailableBufferSizes()))).isNotEmpty();
    alone->close();
    return ! failed;
}

void JuceAudioDevices::close()
{
    stopTimer();
    overloads.reset();
    if (device == nullptr)
        return;

    device->stop();
    device->close();
    device.reset();
}

bool JuceAudioDevices::isRunning() const { return device != nullptr && device->isPlaying() && ! stalled; }

int JuceAudioDevices::xRunCount() const { return overloads != nullptr ? overloads->count() : 0; }

void JuceAudioDevices::audioDeviceListChanged()
{
    if (onChange)
        onChange();
}

// Un aparato puede dejar de mandar audio sin que JUCE lo dé por parado ni cambie la lista.
void JuceAudioDevices::timerCallback()
{
    const auto blockCount = engine.receivedBlocks();
    const auto hasStarted = blockCount != blockCountAtOpen;
    const auto hasAdvanced = std::exchange (lastBlockCount, blockCount) != blockCount;

    // Algunos aparatos, como los Bluetooth, tardan en mandar el primer bloque.
    if (! hasStarted && ++checksSinceOpen < checksToStart && isRunning())
        return;

    stalled = ! hasAdvanced;
    if (isRunning())
        return;

    stopTimer();
    const auto side = hasInput ? Side::input : Side::output;
    const juce::ScopedValueSetter<std::optional<Side>> scoped (silentSide, hasStarted ? std::nullopt : std::optional (side));
    if (onChange)
        onChange();
}
}
