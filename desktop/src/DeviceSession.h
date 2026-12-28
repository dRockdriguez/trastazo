#pragma once

#include "Hardware.h"
#include "SettingsStore.h"

namespace trastazo
{
/** Mantiene abiertos la entrada y la salida de los ajustes mientras estén conectadas y haya permiso. */
class DeviceSession
{
public:
    struct Callbacks
    {
        /** Lo abierto se va a cerrar. */
        std::function<void()> closing;
        /** El estado puede ser otro sin que nadie lo haya pedido desde aquí. */
        std::function<void()> changed;
    };

    DeviceSession (AudioDevices&, MicrophonePermission&, const Settings&, Callbacks);

    void start();
    /** Cierra los aparatos y deja de atender a sus avisos. */
    void shutDown();

    /** Abre lo que digan ahora los ajustes, aunque sea lo mismo que ya estaba abierto. */
    void reopen();

    bool isOpen() const { return opened; }
    DeviceChoice inputChoice() const;
    DeviceChoice outputChoice() const;
    void addNotices (std::vector<Notice>&) const;

    /** Sin valor si no está en la lista. */
    std::optional<SavedInput> findInput (const juce::String& id) const;
    std::optional<juce::String> findOutput (const juce::String& id) const;

private:
    void updateAndNotify();
    void update();
    void openOrClose();
    void open();
    void close();
    void askPermission();
    void permissionAnswered (bool granted);

    const InputDevice* selectedInput() const;
    const OutputDevice* selectedOutput() const;

    AudioDevices& devices;
    MicrophonePermission& permission;
    const Settings& settings;
    const Callbacks callbacks;

    std::vector<InputDevice> inputs;
    std::vector<OutputDevice> outputs;
    std::optional<bool> permissionGranted;
    bool askingPermission = false;
    bool opened = false;
    bool mustReopen = false;
    /** El que no se ha podido abrir. No se reintenta hasta que se elija o se enchufe otra vez. */
    std::optional<AudioDevices::Side> failedSide;

    // Los aparatos pueden avisar de un cambio mientras se abren o se cierran.
    bool updating = false;
    bool updateAgain = false;

    // Caduca al borrar este objeto: así no lo toca una respuesta que llegue tarde.
    const std::shared_ptr<bool> alive = std::make_shared<bool> (true);

    JUCE_DECLARE_NON_COPYABLE (DeviceSession)
};
}
