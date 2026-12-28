#include "PluginSession.h"

#include <algorithm>
#include <utility>

namespace trastazo
{
namespace
{
NoticeCode noticeFor (PluginLoad::Failure failure)
{
    switch (failure)
    {
        case PluginLoad::Failure::missing:   return NoticeCode::pluginMissing;
        case PluginLoad::Failure::notEffect: return NoticeCode::pluginNotEffect;
        case PluginLoad::Failure::failed:    break;
    }
    return NoticeCode::pluginFailed;
}
}

PluginSession::PluginSession (PluginHost& hostToUse, AudioEngine& engineToUse, Settings& settingsToUpdate, Callbacks callbacksToUse)
    : host (hostToUse), engine (engineToUse), settings (settingsToUpdate), callbacks (std::move (callbacksToUse))
{
}

void PluginSession::start()
{
    available = host.list();

    if (const auto crashed = settings.pendingPlugin)
    {
        if (settings.plugin.has_value() && settings.plugin->id == crashed->id)
            settings.pluginBlocked = true;
        else
            notices.push_back ({ NoticeCode::pluginCrashed, crashed->name });

        settings.pendingPlugin.reset();
        callbacks.save();
    }

    if (settings.plugin.has_value() && settings.pluginBlocked)
        notices.push_back ({ NoticeCode::pluginCrashed, settings.plugin->name });
    else if (settings.plugin.has_value())
        load (*settings.plugin);
}

void PluginSession::shutDown()
{
    host.closeWindow();
    updateSavedSound();
    // Cerrar la app a mitad de una carga no es que el plugin la haya cerrado.
    if (loading.has_value())
        cancelLoad();
    callbacks.save();
    engine.setPlugin (nullptr);
}

void PluginSession::choose (const juce::String& id)
{
    const auto option = std::find_if (available.begin(), available.end(), [&id] (const auto& plugin) { return plugin.id == id; });
    if (option == available.end())
        return;

    notices.clear();
    updateSavedSound();
    const auto isSaved = settings.plugin.has_value() && settings.plugin->id == id;
    load ({ option->id, option->name, isSaved ? settings.plugin->state : juce::MemoryBlock() });
}

void PluginSession::remove()
{
    notices.clear();
    cancelLoad();
    settings.plugin.reset();
    settings.pluginBlocked = false;
    callbacks.save();

    host.closeWindow();
    engine.setPlugin (nullptr);
    callbacks.replaced();
}

void PluginSession::load (SavedPlugin plugin)
{
    settings.pendingPlugin = PendingPlugin { plugin.id, plugin.name };
    callbacks.save();

    loading = plugin;
    host.load (plugin.id, plugin.state, [this, stillAlive = std::weak_ptr (alive), number = ++loadNumber] (PluginLoad result)
    {
        if (! stillAlive.expired() && number == loadNumber)
            loaded (std::move (result));
    });
}

void PluginSession::loaded (PluginLoad result)
{
    if (const auto failure = use (std::move (result)))
        notices.push_back ({ noticeFor (*failure), loading->name });
    else
    {
        settings.plugin = loading;
        settings.pluginBlocked = false;
    }

    cancelLoad();
    callbacks.save();
    callbacks.changed();
}

std::optional<PluginLoad::Failure> PluginSession::use (PluginLoad result)
{
    if (result.failure.has_value() || result.plugin == nullptr)
        return result.failure.value_or (PluginLoad::Failure::failed);

    // El motor suelta el anterior al cambiarlo. Si no acepta el nuevo, sigue el anterior con lo
    // que se le haya tocado mientras tanto.
    updateSavedSound();
    host.closeWindow();
    if (! engine.setPlugin (std::move (result.plugin)))
        return PluginLoad::Failure::notEffect;

    callbacks.replaced();
    return std::nullopt;
}

void PluginSession::cancelLoad()
{
    ++loadNumber;
    loading.reset();
    settings.pendingPlugin.reset();
}

void PluginSession::forgetNotices()
{
    if (engine.getPlugin() != nullptr)
        notices.clear();
}

void PluginSession::openWindow()
{
    if (choice().status != PluginStatus::ready)
        return;

    forgetNotices();

    host.openWindow (*engine.getPlugin(), [this, stillAlive = std::weak_ptr (alive)]
    {
        if (stillAlive.expired())
            return;

        updateSavedSound();
        callbacks.save();
    });
}

void PluginSession::updateSavedSound()
{
    if (auto* plugin = engine.getPlugin())
    {
        juce::MemoryBlock sound;
        plugin->getStateInformation (sound);
        settings.plugin->state = std::move (sound);
    }
}

PluginChoice PluginSession::choice() const
{
    if (loading.has_value())
        return { loading->id, PluginStatus::loading };
    if (engine.getPlugin() != nullptr)
        return { settings.plugin->id, PluginStatus::ready };
    return { std::nullopt, settings.plugin.has_value() ? PluginStatus::unavailable : PluginStatus::none };
}

juce::String PluginSession::currentName() const
{
    return engine.getPlugin() != nullptr ? settings.plugin->name : juce::String();
}

void PluginSession::addNotices (std::vector<Notice>& list) const
{
    list.insert (list.end(), notices.begin(), notices.end());
}
}
