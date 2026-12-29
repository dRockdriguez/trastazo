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

/** Un aparato de las listas: su familia y el nombre que le da JUCE. */
struct FamilyDevice
{
    const DeviceFamily& family;
    juce::String name;
};

juce::AudioIODeviceType& typeOf (const DeviceFamily& family) { return *family.modes.front(); }

std::optional<FamilyDevice> findDevice (const std::vector<DeviceFamily>& families, const juce::String& listedName, bool isInput)
{
    for (const auto& family : families)
        for (const auto& name : typeOf (family).getDeviceNames (isInput))
            if (name + family.suffix == listedName)
                return FamilyDevice { family, name };
    return std::nullopt;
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

/** JUCE no dice cuál de los dos ha fallado al abrirlos juntos. */
bool canOpenAlone (juce::AudioIODeviceType& type, const juce::String& output)
{
    const std::unique_ptr<juce::AudioIODevice> alone (type.createDevice (output, {}));
    if (alone == nullptr)
        return false;

    const auto failed = alone->open ({}, 1, chooseSampleRate (*alone), chooseBlockSize (toVector (alone->getAvailableBufferSizes()))).isNotEmpty();
    alone->close();
    return ! failed;
}
}

JuceAudioDevices::JuceAudioDevices (AudioEngine& engineToUse, std::vector<DeviceFamily> familiesToUse)
    : engine (engineToUse), families (std::move (familiesToUse))
{
    for (const auto& family : families)
    {
        typeOf (family).scanForDevices();
        typeOf (family).addListener (this);
    }
}

JuceAudioDevices::~JuceAudioDevices()
{
    for (const auto& family : families)
        typeOf (family).removeListener (this);
    close();
}

std::vector<InputDevice> JuceAudioDevices::inputs()
{
    std::vector<InputDevice> list;
    for (const auto& family : families)
        for (const auto& name : typeOf (family).getDeviceNames (true))
        {
            list.push_back (family.describeInput (name));
            list.back().name += family.suffix;
        }
    return list;
}

std::vector<OutputDevice> JuceAudioDevices::outputs()
{
    std::vector<OutputDevice> list;
    for (const auto& family : families)
        for (const auto& name : typeOf (family).getDeviceNames (false))
        {
            list.push_back (family.describeOutput (name));
            list.back().name += family.suffix;
        }
    return list;
}

std::optional<AudioDevices::Side> JuceAudioDevices::open (std::optional<SavedInput> input, const juce::String& output)
{
    close();
    if (silentSide == Side::output)
        return Side::output;

    hasInput = input.has_value();
    const auto from = hasInput ? findDevice (families, input->device, true) : std::nullopt;
    if (hasInput && (silentSide == Side::input || ! from.has_value()))
        return Side::input;
    const auto to = findDevice (families, output, false);
    if (! to.has_value())
        return Side::output;
    // JUCE solo abre juntos dos aparatos del mismo tipo.
    if (hasInput && &from->family != &to->family)
        return Side::input;

    auto& type = typeOf (to->family);
    device.reset (type.createDevice (to->name, hasInput ? from->name : juce::String()));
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
        return hasInput && canOpenAlone (type, to->name) ? Side::input : Side::output;
    }

    if (to->family.countOverloads)
        overloads = to->family.countOverloads (hasInput ? std::optional (from->name) : std::nullopt, to->name);
    lastBlockCount = blockCountAtOpen = engine.receivedBlocks();
    checksSinceOpen = 0;
    stalled = false;
    startTimer (runningCheckMilliseconds);
    return std::nullopt;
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

int JuceAudioDevices::xRunCount() const
{
    if (overloads != nullptr)
        return overloads->count();
    return device != nullptr ? device->getXRunCount() : 0;
}

void JuceAudioDevices::audioDeviceListChanged()
{
    if (onChange)
        onChange();
}

// Un aparato puede dejar de mandar audio sin que JUCE lo dé por parado ni cambie la lista.
void JuceAudioDevices::checkRunning()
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
