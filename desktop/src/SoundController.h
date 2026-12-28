#pragma once

#include "AudioEngine.h"
#include "Hardware.h"
#include "SettingsStore.h"
#include "SoundProtocol.h"

namespace trastazo
{
/** Toda la lógica del sonido. Se usa solo desde el hilo de mensajes. */
class SoundController
{
public:
    struct Dependencies
    {
        AudioDevices& devices;
        PluginHost& plugins;
        MicrophonePermission& permission;
        SettingsStore& settings;
        AudioEngine& engine;
        /** Hora en segundos, desde cualquier origen. */
        std::function<double()> secondsNow;
    };

    explicit SoundController (Dependencies);
    /** Cierra los aparatos y la ventana del plugin, y guarda su sonido. */
    ~SoundController();

    /** Se ponen antes de `start`. */
    std::function<void (const SoundState&)> onState;
    std::function<void (float peak)> onInputLevel;

    /** Abre lo que se guardó la última vez. */
    void start();
    void handle (const SoundCommand&);
    /** Se llama cada 60 ms: manda el nivel y hace los guardados que estaban en espera. */
    void tick();

    SoundState state() const;

    /** Texto para el portapapeles, con lo medido desde la última vez. Pone la cuenta a cero. */
    juce::String takeMeasurements();
};
}
