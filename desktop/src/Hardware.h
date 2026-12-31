#pragma once

#include <juce_audio_processors/juce_audio_processors.h>

#include <functional>
#include <memory>
#include <optional>
#include <vector>

#include "SettingsStore.h"
#include "SoundProtocol.h"

// Lo que SoundController necesita del ordenador. Los tests ponen el suyo.
// Todo se llama, y responde, en el hilo de mensajes.
namespace trastazo
{
/** Al final del nombre de las interfaces ASIO. Con él se reconocen también las que no están conectadas. */
inline constexpr auto asioSuffix = " (ASIO)";

struct InputDevice
{
    juce::String name;
    int channelCount = 1;
    bool isBuiltInMicrophone = false;
    /** La entrada y la salida son el mismo aparato, y se eligen juntas. */
    bool sharesBothSides = false;
};

struct OutputDevice
{
    juce::String name;
    /** Los auriculares conectados al Mac no cuentan. */
    bool isBuiltInSpeakers = false;
    /** Como en InputDevice. */
    bool sharesBothSides = false;
};

class AudioDevices
{
public:
    virtual ~AudioDevices() = default;

    /** Solo lo que está conectado. */
    virtual std::vector<InputDevice> inputs() = 0;
    virtual std::vector<OutputDevice> outputs() = 0;

    enum class Side { input, output };
    /**
        Abre los dos aparatos, o solo la salida si no se da entrada, en lugar de lo que hubiera.
        Si falla devuelve cuál no se ha podido abrir, y no queda ninguno abierto.
    */
    virtual std::optional<Side> open (std::optional<SavedInput> input, const juce::String& output) = 0;
    virtual void close() = 0;

    /** Falso si no hay nada abierto o si lo abierto se ha parado, por ejemplo al desenchufarlo. */
    virtual bool isRunning() const = 0;

    /** Bloques que el sistema ha dado por perdidos desde que se abrió. */
    virtual int xRunCount() const = 0;

    /** Avisa cuando se conecta, se desconecta o se para un aparato. */
    std::function<void()> onChange;
};

struct MidiDevice
{
    juce::String id;
    juce::String name;
};

/** Los aparatos MIDI de entrada. */
class MidiDevices
{
public:
    /** Un golpe: el número MIDI y su fuerza, mayor que 0. Se llama desde un hilo del sistema. */
    using Receiver = std::function<void (int note, int velocity)>;

    virtual ~MidiDevices() = default;

    /** Solo lo que está conectado. */
    virtual std::vector<MidiDevice> devices() = 0;
    /** Abre ese en lugar del que hubiera. Si falla, no queda ninguno abierto. */
    virtual bool open (const juce::String& id, Receiver receiver) = 0;
    /** Al volver, el receptor ya no se llama. */
    virtual void close() = 0;

    /** Avisa cuando se conecta o se desconecta un aparato. */
    std::function<void()> onChange;
};

/** Para usar bloques de 64 muestras o, si no se puede, del tamaño admitido siguiente. Sin ninguno mayor, el más grande. */
int chooseBlockSize (const std::vector<int>& supported);

struct PluginLoad
{
    enum class Failure { missing, failed, notEffect };
    /** Vacío si ha fallado. */
    std::unique_ptr<juce::AudioProcessor> plugin;
    std::optional<Failure> failure;
};

class PluginHost
{
public:
    virtual ~PluginHost() = default;

    /** Sin abrirlos. */
    virtual std::vector<PluginOption> list() = 0;
    /** `state` es el sonido guardado, o vacío. Responde una vez, quizá antes de volver de la llamada. */
    virtual void load (const juce::String& id, const juce::MemoryBlock& state, std::function<void (PluginLoad)> done) = 0;
    virtual void openWindow (juce::AudioProcessor& plugin, std::function<void()> onClosed) = 0;
    /** No llama a `onClosed`. Hay que cerrarla antes de soltar el plugin. */
    virtual void closeWindow() = 0;
};

class MicrophonePermission
{
public:
    virtual ~MicrophonePermission() = default;
    /** Lo pide la primera vez. Después responde lo que decidiera el usuario. */
    virtual void request (std::function<void (bool granted)> done) = 0;
};
}
