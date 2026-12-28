#pragma once

#include "AudioEngine.h"
#include "Hardware.h"
#include "SettingsStore.h"

namespace trastazo
{
/** Carga el plugin, lo pone en el motor y mantiene al día lo que se guarda de él en los ajustes. */
class PluginSession
{
public:
    struct Callbacks
    {
        /** Escribe los ajustes en disco. */
        std::function<void()> save;
        /** Ha terminado una carga, bien o mal. */
        std::function<void()> changed;
        /** El motor usa otro plugin, o ninguno. */
        std::function<void()> replaced;
    };

    PluginSession (PluginHost&, AudioEngine&, Settings&, Callbacks);

    /** Carga el plugin guardado, salvo que cerrara la app la última vez. */
    void start();
    /** Cierra la ventana, guarda el sonido y suelta el plugin. */
    void shutDown();

    /** Si no está en la lista, no hace nada. */
    void choose (const juce::String& id);
    void remove();
    void openWindow();
    /** El usuario sigue con el plugin que hay: ya no hace falta contarle que otro falló. */
    void forgetNotices();

    const std::vector<PluginOption>& options() const { return available; }
    PluginChoice choice() const;
    /** Vacío si no hay ninguno en uso. */
    juce::String currentName() const;
    void addNotices (std::vector<Notice>&) const;

private:
    void load (SavedPlugin);
    void loaded (PluginLoad);
    /** Devuelve por qué no se puede usar, si no se puede. */
    std::optional<PluginLoad::Failure> use (PluginLoad);
    void cancelLoad();
    void updateSavedSound();

    PluginHost& host;
    AudioEngine& engine;
    // Con un plugin en el motor, `settings.plugin` es ese. Sin él, es el guardado que no se ha podido usar.
    Settings& settings;
    const Callbacks callbacks;

    std::vector<PluginOption> available;
    std::optional<SavedPlugin> loading;
    /** Distingue la última carga de las que ya no interesan. */
    int loadNumber = 0;
    std::vector<Notice> notices;

    // Caduca al borrar este objeto: así no lo toca una respuesta que llegue tarde.
    const std::shared_ptr<bool> alive = std::make_shared<bool> (true);

    JUCE_DECLARE_NON_COPYABLE (PluginSession)
};
}
