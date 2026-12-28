#include "JuceAudioDevices.h"

#include "Platform.h"

#include <algorithm>
#include <cmath>

namespace trastazo
{
namespace
{
constexpr int runningCheckMilliseconds = 500;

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

JuceAudioDevices::JuceAudioDevices (juce::AudioIODeviceCallback& callbackToUse)
    : callback (callbackToUse), type (createSystemType())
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

std::optional<AudioDevices::Side> JuceAudioDevices::open (const juce::String& input, int channel, const juce::String& output)
{
    close();
    if (type == nullptr || ! type->getDeviceNames (true).contains (input))
        return Side::input;
    if (! type->getDeviceNames (false).contains (output))
        return Side::output;

    device.reset (type->createDevice (output, input));
    if (device == nullptr)
        return Side::input;

    juce::BigInteger inputChannels, outputChannels;
    inputChannels.setBit (channel);
    outputChannels.setRange (0, juce::jlimit (1, 2, device->getOutputChannelNames().size()), true);

    // JUCE no dice cuál de los dos ha fallado. Se nombra la entrada, que es donde va la guitarra.
    if (device->open (inputChannels, outputChannels, chooseSampleRate (*device),
                      chooseBlockSize (toVector (device->getAvailableBufferSizes()))).isNotEmpty())
    {
        close();
        return Side::input;
    }

    device->start (&callback);
    if (! device->isPlaying())
    {
        close();
        return Side::input;
    }

    startTimer (runningCheckMilliseconds);
    return std::nullopt;
}

void JuceAudioDevices::close()
{
    stopTimer();
    if (device == nullptr)
        return;

    device->stop();
    device->close();
    device.reset();
}

bool JuceAudioDevices::isRunning() const { return device != nullptr && device->isPlaying(); }

int JuceAudioDevices::xRunCount() const { return device != nullptr ? juce::jmax (0, device->getXRunCount()) : 0; }

void JuceAudioDevices::audioDeviceListChanged()
{
    if (onChange)
        onChange();
}

// CoreAudio puede parar un aparato sin que cambie la lista.
void JuceAudioDevices::timerCallback()
{
    if (isRunning())
        return;

    stopTimer();
    if (onChange)
        onChange();
}
}
