#pragma once

#include "AudioEngine.h"
#include "DeviceFamily.h"

#include <cstddef>

namespace trastazo
{
/**
    Los aparatos de audio del ordenador. No usa AudioDeviceManager, porque al desenchufar un
    aparato abre otro por su cuenta, y aquí nunca se cambia sin que lo elija el usuario.
*/
class JuceAudioDevices final : public AudioDevices,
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

    /**
        Comprueba otra vez los drivers instalados que no se han podido abrir, y avisa si aparece alguno.
        Si había un cambio pendiente, los comprueba todos y avisa siempre.
        Se llama sola, pocas veces, después de un cambio: una interfaz recién enchufada tarda en estar lista.
    */
    void checkMissingDrivers();

private:
    /** Dice qué familia avisa de un cambio. */
    class FamilyListener final : private juce::AudioIODeviceType::Listener
    {
    public:
        FamilyListener (JuceAudioDevices&, const DeviceFamily&);
        ~FamilyListener() override;

    private:
        void audioDeviceListChanged() override { owner.familyChanged (family); }

        JuceAudioDevices& owner;
        const DeviceFamily& family;

        JUCE_DECLARE_NON_COPYABLE (FamilyListener)
    };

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

    enum class DriverCheck
    {
        all,
        /** Solo los que no están en la última comprobación. */
        missing,
        /** Solo el abierto, si se ha parado. */
        stopped
    };

    void familyChanged (const DeviceFamily&);
    void timerCallback() override { checkRunning(); }

    juce::StringArray connectedNames (const DeviceFamily&, bool isInput) const;
    std::optional<FamilyDevice> findDevice (const juce::String& listedName, bool isInput) const;
    bool isConnected (const DeviceFamily&, const juce::String& name) const;
    /** Abre un momento los aparatos compartidos que se pidan, menos el que está en uso. Si el abierto se ha parado, antes lo cierra. */
    void updateSharedDevices (DriverCheck);
    bool hasMissingDrivers() const;
    void startDriverRetries();
    void scheduleDriverRetry();
    std::optional<Side> tryToOpen (std::optional<SavedInput> input, const juce::String& output);

    AudioEngine& engine;
    const std::vector<DeviceFamily> families;
    std::vector<std::unique_ptr<FamilyListener>> listeners;
    /** Los de la última comprobación. */
    std::vector<SharedDevice> sharedDevices;
    // Al abrir un aparato puede llegar un aviso de cambio.
    bool updatingSharedDevices = false;
    bool opening = false;
    /** Ha llegado uno mientras tanto, y no se repetirá: lo atiende la próxima comprobación. Solo si hay drivers que comprobar. */
    bool changePending = false;
    std::unique_ptr<juce::AudioIODevice> device;
    const DeviceFamily* deviceFamily = nullptr;
    std::unique_ptr<OverloadCounter> overloads;
    /** Los cortes de lo último que se cerró, para poder leerlos después de que se pare. */
    int xRunsAtClose = 0;
    juce::TimedCallback driverRetryTimer { [this] { checkMissingDrivers(); } };
    /** Cuántas veces se comprueban aún los drivers que faltan. */
    std::size_t driverRetriesLeft = 0;
    /** Los bloques que había recibido el motor en la última comprobación. */
    juce::uint32 lastBlockCount = 0;
    juce::uint32 blockCountAtOpen = 0;
    int checksSinceOpen = 0;
    bool stalled = false;
    bool hasInput = false;
    /**
        Lo que se abre, pero no manda nada: abrirlo otra vez enseguida daría lo mismo, sin fin. Con
        los dos abiertos se da por muda la entrada, y se puede probar la salida sola, salvo si son el mismo driver.
    */
    std::optional<Side> silentSide;

    JUCE_DECLARE_NON_COPYABLE (JuceAudioDevices)
};
}
