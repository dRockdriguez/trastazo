#pragma once

#include "Hardware.h"
#include "SettingsStore.h"

namespace trastazo
{
/**
    Mantiene abierta la salida de los ajustes mientras esté conectada y, con ella, la entrada de audio,
    si es la que está en uso, hay permiso y se deja abrir.
*/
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

    /** Hay salida, con entrada o sin ella. */
    bool isOpen() const { return opened; }
    /** También está abierta la entrada. */
    bool canListen() const { return opened && inputOpened; }
    DeviceChoice inputChoice() const;
    DeviceChoice outputChoice() const;
    void addNotices (std::vector<Notice>&) const;

    /** Sin valor si no está en la lista. */
    std::optional<SavedInput> findInput (const juce::String& id) const;
    std::optional<juce::String> findOutput (const juce::String& id) const;
    /** Si no está conectado, se sabe por el sufijo de su nombre. */
    bool sharesBothSides (const juce::String& device) const;

private:
    void updateAndNotify();
    void update();
    void openOrClose();
    void open (bool withInput);
    std::optional<AudioDevices::Side> tryToOpen (bool withInput);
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
    bool inputOpened = false;
    bool mustReopen = false;
    /**
        El que no se ha podido abrir. No se reintenta hasta que se elija o se enchufe otra vez.
        Si es la entrada, se usa solo la salida.
    */
    std::optional<AudioDevices::Side> failedSide;

    // Los aparatos pueden avisar de un cambio mientras se abren o se cierran.
    bool updating = false;
    bool updateAgain = false;

    // Caduca al borrar este objeto: así no lo toca una respuesta que llegue tarde.
    const std::shared_ptr<bool> alive = std::make_shared<bool> (true);

    JUCE_DECLARE_NON_COPYABLE (DeviceSession)
};
}
