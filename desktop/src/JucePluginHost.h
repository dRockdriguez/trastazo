#pragma once

#include "Hardware.h"

namespace trastazo
{
/** Falso para lo que no sirve para la guitarra. Un VST3 no lo dice hasta que se abre, así que vale siempre. */
bool isUsefulPluginIdentifier (const juce::String& format, const juce::String& id);

/** Los plugins instalados en el ordenador. */
class JucePluginHost final : public PluginHost
{
public:
    /** Sin carpetas, busca los VST3 en las del sistema. Los AudioUnit los da siempre macOS. */
    explicit JucePluginHost (std::optional<juce::FileSearchPath> vst3Folders = std::nullopt);
    ~JucePluginHost() override;

    std::vector<PluginOption> list() override;
    /** Responde siempre después de volver de la llamada. Si antes se borra este objeto, no responde. */
    void load (const juce::String& id, const juce::MemoryBlock& state, std::function<void (PluginLoad)> done) override;
    void openWindow (juce::AudioProcessor& plugin, std::function<void()> onClosed) override;
    void closeWindow() override;

private:
    class PluginWindow;

    void create (const juce::String& id, const juce::MemoryBlock& state, std::function<void (PluginLoad)> done);
    void closedByUser();

    juce::AudioPluginFormatManager formats;
    const std::optional<juce::FileSearchPath> vst3Folders;

    std::unique_ptr<PluginWindow> window;
    std::function<void()> onWindowClosed;

    // Caduca al borrar este objeto: así no lo toca una carga que termine tarde.
    const std::shared_ptr<bool> alive = std::make_shared<bool> (true);

    JUCE_DECLARE_NON_COPYABLE (JucePluginHost)
};
}
