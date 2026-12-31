#pragma once

#include "Hardware.h"
#include "SettingsStore.h"
#include "SoundProtocol.h"

namespace trastazo
{
/** Mantiene abierta la batería de los ajustes mientras esté conectada. No elige ninguna por su
    cuenta. Todo se usa desde el hilo de mensajes. */
class DrumSession
{
public:
    struct Callbacks
    {
        /** La lista o el estado son otros sin que nadie lo haya pedido desde aquí. */
        std::function<void()> changed;
        /** Se ha abierto o se ha cerrado la batería. */
        std::function<void (bool connected)> connected;
        /** Un golpe. Se llama desde el hilo de MIDI. */
        MidiDevices::Receiver receive;
    };

    DrumSession (MidiDevices&, const Settings&, Callbacks);

    void start();
    /** Cierra la batería y deja de atender a sus avisos. */
    void shutDown();
    /** Se ha elegido otra, o la misma otra vez. */
    void reopen();

    bool isConnected() const { return openId.has_value(); }
    DeviceChoice choice() const;
    void addNotices (std::vector<Notice>&) const;
    /** Sin valor si no está en la lista. */
    std::optional<SavedDrums> find (const juce::String& id) const;

private:
    void update();
    void close();
    /** La de los ajustes: con su identificador o, si no está, la única con su nombre. */
    const MidiDevice* selected() const;

    MidiDevices& devices;
    const Settings& settings;
    const Callbacks callbacks;

    std::vector<MidiDevice> listed;
    std::optional<juce::String> openId;
    bool failed = false;  // no se ha dejado abrir: no se reintenta hasta elegirla o enchufarla otra vez
    bool missing = false; // se ha desconectado mientras se usaba
    bool updating = false;

    JUCE_DECLARE_NON_COPYABLE (DrumSession)
};
}
