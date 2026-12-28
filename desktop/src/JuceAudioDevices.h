#pragma once

#include "Hardware.h"

#include <juce_audio_devices/juce_audio_devices.h>

namespace trastazo
{
/**
    Los aparatos de audio del ordenador. No usa AudioDeviceManager, porque al desenchufar un
    aparato abre otro por su cuenta, y aquí nunca se cambia sin que lo elija el usuario.
*/
class JuceAudioDevices final : public AudioDevices,
                               private juce::AudioIODeviceType::Listener,
                               private juce::Timer
{
public:
    explicit JuceAudioDevices (juce::AudioIODeviceCallback& callback);
    ~JuceAudioDevices() override;

    std::vector<InputDevice> inputs() override;
    std::vector<OutputDevice> outputs() override;
    std::optional<Side> open (const juce::String& input, int channel, const juce::String& output) override;
    void close() override;
    bool isRunning() const override;
    int xRunCount() const override;

private:
    void audioDeviceListChanged() override;
    void timerCallback() override;

    juce::AudioIODeviceCallback& callback;
    const std::unique_ptr<juce::AudioIODeviceType> type;
    std::unique_ptr<juce::AudioIODevice> device;

    JUCE_DECLARE_NON_COPYABLE (JuceAudioDevices)
};
}
