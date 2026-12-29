#pragma once

#include "AudioEngine.h"
#include "DeviceFamily.h"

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
    JuceAudioDevices (AudioEngine& engine, std::vector<DeviceFamily> families);
    ~JuceAudioDevices() override;

    std::vector<InputDevice> inputs() override;
    std::vector<OutputDevice> outputs() override;
    std::optional<Side> open (std::optional<SavedInput> input, const juce::String& output) override;
    void close() override;
    bool isRunning() const override;
    int xRunCount() const override;

    /** Avisa si lo abierto se ha parado. Se llama sola cada segundo. */
    void checkRunning();

private:
    /** Un aparato de las listas: su familia y el nombre que le da JUCE. */
    struct FamilyDevice
    {
        const DeviceFamily& family;
        juce::String name;
    };

    /** Un aparato conectado de una familia con la entrada y la salida juntas. */
    struct SharedDevice
    {
        const DeviceFamily* family;
        juce::String name;
        int inputChannelCount;
    };

    void audioDeviceListChanged() override;
    void timerCallback() override { checkRunning(); }

    juce::StringArray connectedNames (const DeviceFamily&, bool isInput) const;
    std::optional<FamilyDevice> findDevice (const juce::String& listedName, bool isInput) const;
    /** Abre un momento cada aparato compartido, menos el que está en uso. Si el abierto se ha parado, antes lo cierra. */
    void updateSharedDevices();

    AudioEngine& engine;
    const std::vector<DeviceFamily> families;
    /** Los de la última comprobación. */
    std::vector<SharedDevice> sharedDevices;
    // Al abrir un aparato puede llegar un aviso de cambio.
    bool updatingSharedDevices = false;
    bool opening = false;
    std::unique_ptr<juce::AudioIODevice> device;
    const DeviceFamily* deviceFamily = nullptr;
    std::unique_ptr<OverloadCounter> overloads;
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
