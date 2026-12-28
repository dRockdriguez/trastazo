#pragma once

#include "AudioEngine.h"
#include "Hardware.h"
#include "Platform.h"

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
    explicit JuceAudioDevices (AudioEngine& engine);
    ~JuceAudioDevices() override;

    std::vector<InputDevice> inputs() override;
    std::vector<OutputDevice> outputs() override;
    std::optional<Side> open (std::optional<SavedInput> input, const juce::String& output) override;
    void close() override;
    bool isRunning() const override;
    int xRunCount() const override;

private:
    void audioDeviceListChanged() override;
    void timerCallback() override;

    bool canOpenAlone (const juce::String& output) const;

    AudioEngine& engine;
    const std::unique_ptr<juce::AudioIODeviceType> type;
    std::unique_ptr<juce::AudioIODevice> device;
    std::unique_ptr<platform::OverloadCounter> overloads;
    /** Los bloques que había recibido el motor en la última comprobación. */
    juce::uint32 lastBlockCount = 0;
    juce::uint32 blockCountAtOpen = 0;
    int checksSinceOpen = 0;
    bool stalled = false;
    bool hasInput = false;
    /**
        Lo que se abre, pero no manda nada: abrirlo otra vez enseguida daría lo mismo, sin fin. Con
        los dos abiertos se da por muda la entrada, y se puede probar la salida sola.
    */
    std::optional<Side> silentSide;

    JUCE_DECLARE_NON_COPYABLE (JuceAudioDevices)
};
}
