#include "JucePluginHost.h"

#include <algorithm>
#include <utility>

#if JUCE_WINDOWS
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#endif

namespace trastazo
{
namespace
{
const juce::String vst3 ("VST3");

/** Sin valor si el archivo no contiene ningún plugin. */
std::optional<juce::PluginDescription> describe (juce::AudioPluginFormat& format, const juce::String& id)
{
    if (format.getName() != vst3)
    {
        // A un AudioUnit le basta su identificador, y buscar más datos lo abriría sin poder esperar.
        juce::PluginDescription description;
        description.pluginFormatName = format.getName();
        description.fileOrIdentifier = id;
        return description;
    }

    juce::OwnedArray<juce::PluginDescription> found;
    format.findAllTypesForFile (found, id);
    if (found.isEmpty())
        return std::nullopt;

    // Un archivo puede traer varios.
    const auto effect = std::find_if (found.begin(), found.end(), [] (const auto* plugin) { return ! plugin->isInstrument; });
    return effect != found.end() ? **effect : *found.getFirst();
}

PluginLoad checkAndRestore (std::unique_ptr<juce::AudioPluginInstance> plugin, const juce::MemoryBlock& state)
{
    if (plugin == nullptr)
        return { nullptr, PluginLoad::Failure::failed };
    if (plugin->getTotalNumInputChannels() == 0 || plugin->getPluginDescription().isInstrument)
        return { nullptr, PluginLoad::Failure::notEffect };

    if (! state.isEmpty())
        plugin->setStateInformation (state.getData(), static_cast<int> (state.getSize()));
    return { std::move (plugin), std::nullopt };
}

juce::AudioProcessorEditor* createEditor (juce::AudioProcessor& plugin)
{
    if (plugin.hasEditor())
        if (auto* editor = plugin.createEditorAndMakeActive())
            return editor;
    return new juce::GenericAudioProcessorEditor (plugin);
}
}

bool isUsefulPluginIdentifier (const juce::String& format, const juce::String& id)
{
    return format == vst3 || (id.startsWith ("AudioUnit:Effects/") && ! id.endsWith (",appl"));
}

class JucePluginHost::PluginWindow final : public juce::DocumentWindow
{
public:
    PluginWindow (juce::AudioProcessor& pluginToShow, std::function<void()> closeRequested)
        : DocumentWindow (pluginToShow.getName(),
                          juce::LookAndFeel::getDefaultLookAndFeel().findColour (backgroundColourId),
                          closeButton),
          plugin (pluginToShow),
          onCloseRequested (std::move (closeRequested))
    {
        setUsingNativeTitleBar (true);
        auto* editor = createEditor (plugin);
        setContentOwned (editor, true);
        setResizable (editor->isResizable(), false);
        centreWithSize (getWidth(), getHeight());
        setVisible (true);
    }

    ~PluginWindow() override { clearContentComponent(); }

    bool shows (const juce::AudioProcessor& other) const { return &plugin == &other; }

    void closeButtonPressed() override
    {
        // Al atenderlo se borra esta ventana, así que no puede ser dentro de su propia llamada.
        juce::MessageManager::callAsync ([self = SafePointer<PluginWindow> (this), close = onCloseRequested]
        {
            if (self != nullptr)
                close();
        });
    }

private:
    juce::AudioProcessor& plugin;
    const std::function<void()> onCloseRequested;

    JUCE_DECLARE_NON_COPYABLE (PluginWindow)
};

JucePluginHost::JucePluginHost (std::optional<juce::FileSearchPath> folders) : vst3Folders (std::move (folders))
{
   #if JUCE_WINDOWS
    // Sin esto, con un plugin roto Windows abre una ventana de error y la app se queda parada hasta que se cierra.
    SetErrorMode (GetErrorMode() | SEM_FAILCRITICALERRORS);
   #endif
    juce::addDefaultFormatsToManager (formats);
}

JucePluginHost::~JucePluginHost() = default;

std::vector<PluginOption> JucePluginHost::list()
{
    std::vector<PluginOption> plugins;
    for (auto* format : formats.getFormats())
    {
        const auto name = format->getName();
        const auto folders = vst3Folders.value_or (format->getDefaultLocationsToSearch());
        for (const auto& id : format->searchPathsForPlugins (folders, true, true))
            if (isUsefulPluginIdentifier (name, id))
                plugins.push_back ({ { id, name == vst3 ? juce::File (id).getFileNameWithoutExtension()
                                                        : format->getNameOfPluginFromIdentifier (id) },
                                     name });
    }
    return plugins;
}

void JucePluginHost::load (const juce::String& id, const juce::MemoryBlock& state, std::function<void (PluginLoad)> done)
{
    juce::MessageManager::callAsync ([this, stillAlive = std::weak_ptr (alive), id, state, answer = std::move (done)]
    {
        if (! stillAlive.expired())
            create (id, state, answer);
    });
}

void JucePluginHost::create (const juce::String& id, const juce::MemoryBlock& state, std::function<void (PluginLoad)> done)
{
    const auto all = formats.getFormats();
    const auto format = std::find_if (all.begin(), all.end(), [&id] (auto* candidate) { return candidate->fileMightContainThisPluginType (id); });
    if (format == all.end())
        return done ({ nullptr, PluginLoad::Failure::missing });

    const auto description = describe (**format, id);
    if (! description.has_value())
        return done ({ nullptr, PluginLoad::Failure::failed });

    // Provisionales: el motor lo prepara con los de la interfaz.
    constexpr double sampleRate = 44100.0;
    constexpr int blockSize = 512;
    formats.createPluginInstanceAsync (*description, sampleRate, blockSize,
        [stillAlive = std::weak_ptr (alive), state, answer = std::move (done)] (std::unique_ptr<juce::AudioPluginInstance> plugin, const juce::String&)
        {
            // Algunos AudioUnit responden desde otro hilo.
            auto created = std::make_shared<std::unique_ptr<juce::AudioPluginInstance>> (std::move (plugin));
            juce::MessageManager::callAsync ([stillAlive, state, answer, created]
            {
                if (! stillAlive.expired())
                    answer (checkAndRestore (std::move (*created), state));
            });
        });
}

void JucePluginHost::openWindow (juce::AudioProcessor& plugin, std::function<void()> onClosed)
{
    if (window == nullptr || ! window->shows (plugin))
    {
        closeWindow();
        window = std::make_unique<PluginWindow> (plugin, [this] { closedByUser(); });
    }
    onWindowClosed = std::move (onClosed);
    window->toFront (true);
}

void JucePluginHost::closeWindow()
{
    window.reset();
    onWindowClosed = nullptr;
}

void JucePluginHost::closedByUser()
{
    const auto onClosed = std::exchange (onWindowClosed, nullptr);
    window.reset();
    if (onClosed != nullptr)
        onClosed();
}
}
