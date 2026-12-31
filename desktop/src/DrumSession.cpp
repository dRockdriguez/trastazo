#include "DrumSession.h"

#include <algorithm>

namespace trastazo
{
DrumSession::DrumSession (MidiDevices& devicesToUse, const Settings& settingsToFollow, Callbacks callbacksToUse)
    : devices (devicesToUse), settings (settingsToFollow), callbacks (std::move (callbacksToUse))
{
}

void DrumSession::start()
{
    devices.onChange = [this]
    {
        update();
        callbacks.changed();
    };
    update();
}

void DrumSession::shutDown()
{
    devices.onChange = nullptr;
    close();
}

void DrumSession::reopen()
{
    failed = false;
    missing = false;
    close();
    update();
}

void DrumSession::update()
{
    // Abrir o cerrar puede hacer que el sistema avise otra vez.
    if (updating)
        return;
    const juce::ScopedValueSetter<bool> scoped (updating, true);

    listed = devices.devices();
    const auto* chosen = selected();
    if (chosen == nullptr)
    {
        missing = missing || isConnected();
        failed = false;
        close();
        return;
    }

    if (failed || openId == chosen->id)
        return;

    close();
    if (devices.open (chosen->id, callbacks.receive))
    {
        openId = chosen->id;
        missing = false;
        callbacks.connected (true);
    }
    else
    {
        failed = true;
        missing = false;
    }
}

void DrumSession::close()
{
    if (! openId.has_value())
        return;

    devices.close();
    openId.reset();
    callbacks.connected (false);
}

const MidiDevice* DrumSession::selected() const
{
    if (! settings.drums.has_value())
        return nullptr;

    const auto byId = std::find_if (listed.begin(), listed.end(), [this] (const auto& device) { return device.id == settings.drums->id; });
    if (byId != listed.end())
        return &*byId;

    const auto hasName = [this] (const auto& device) { return device.name == settings.drums->name; };
    const auto byName = std::find_if (listed.begin(), listed.end(), hasName);
    return byName != listed.end() && std::count_if (listed.begin(), listed.end(), hasName) == 1 ? &*byName : nullptr;
}

DeviceChoice DrumSession::choice() const
{
    DeviceChoice choice;
    for (const auto& device : listed)
        choice.options.push_back ({ device.id, device.name });

    choice.connected = isConnected();
    if (const auto* chosen = selected())
        choice.selected = Option { chosen->id, chosen->name };
    else if (settings.drums.has_value())
        choice.selected = Option { settings.drums->id, settings.drums->name };
    return choice;
}

void DrumSession::addNotices (std::vector<Notice>& notices) const
{
    if (missing)
        notices.push_back ({ NoticeCode::drumsMissing, settings.drums->name });
    if (failed)
        notices.push_back ({ NoticeCode::drumsFailed, settings.drums->name });
}

std::optional<SavedDrums> DrumSession::find (const juce::String& id) const
{
    for (const auto& device : listed)
        if (device.id == id)
            return SavedDrums { device.id, device.name };
    return std::nullopt;
}
}
