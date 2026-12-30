#include "SettingsStore.h"

#include "JsonValues.h"

namespace trastazo
{
namespace
{
juce::var toVar (const std::optional<SavedInput>& input)
{
    return input.has_value() ? makeObject ({ { "device", input->device }, { "channel", input->channel } }) : juce::var();
}

juce::var toVar (const std::optional<juce::String>& output)
{
    return output.has_value() ? makeObject ({ { "device", *output } }) : juce::var();
}

juce::var toVar (const std::optional<SavedPlugin>& plugin)
{
    if (! plugin.has_value())
        return {};

    return makeObject ({ { "id", plugin->id },
                         { "name", plugin->name },
                         { "state", juce::Base64::toBase64 (plugin->state.getData(), plugin->state.getSize()) } });
}

juce::var toVar (const std::optional<PendingPlugin>& plugin)
{
    return plugin.has_value() ? makeObject ({ { "id", plugin->id }, { "name", plugin->name } }) : juce::var();
}

std::optional<SavedInput> readInput (const juce::var& value)
{
    const auto device = readString (value["device"]);
    const auto channel = readCount (value["channel"]);
    if (! device.has_value() || ! channel.has_value())
        return std::nullopt;

    return SavedInput { *device, *channel };
}

std::optional<int> readVolume (const juce::var& value) { return readWithin (value, 0, 100); }

std::optional<PendingPlugin> readPendingPlugin (const juce::var& value)
{
    const auto id = readString (value["id"]);
    const auto name = readString (value["name"]);
    if (! id.has_value() || ! name.has_value())
        return std::nullopt;

    return PendingPlugin { *id, *name };
}

std::optional<SavedPlugin> readPlugin (const juce::var& value)
{
    const auto identity = readPendingPlugin (value);
    const auto encodedState = readString (value["state"]);
    juce::MemoryOutputStream state;
    if (! identity.has_value() || ! encodedState.has_value() || ! juce::Base64::convertFromBase64 (state, *encodedState))
        return std::nullopt;

    return SavedPlugin { identity->id, identity->name, state.getMemoryBlock() };
}
}

SettingsStore::SettingsStore (const juce::File& fileToUse) : file (fileToUse) {}

Settings SettingsStore::load() const
{
    const auto json = juce::JSON::parse (file);

    Settings settings;
    settings.input = readInput (json["input"]);
    settings.output = readString (json["output"]["device"]);
    settings.plugin = readPlugin (json["plugin"]);
    settings.pendingPlugin = readPendingPlugin (json["pendingPlugin"]);

    settings.pluginBlocked = readBool (json["pluginBlocked"]).value_or (false);

    settings.volume = readVolume (json["volume"]).value_or (settings.volume);
    settings.masterVolume = readVolume (json["masterVolume"]).value_or (settings.masterVolume);
    settings.metronomeVolume = readVolume (json["metronomeVolume"]).value_or (settings.metronomeVolume);
    settings.noteSpacing = readWithin (json["noteSpacing"], 100, 200).value_or (settings.noteSpacing);

    settings.tracksPanelOpen = readBool (json["tracksPanelOpen"]).value_or (settings.tracksPanelOpen);
    return settings;
}

bool SettingsStore::save (const Settings& settings) const
{
    const auto json = makeObject ({ { "version", 1 },
                                    { "input", toVar (settings.input) },
                                    { "output", toVar (settings.output) },
                                    { "plugin", toVar (settings.plugin) },
                                    { "pendingPlugin", toVar (settings.pendingPlugin) },
                                    { "pluginBlocked", settings.pluginBlocked },
                                    { "volume", settings.volume },
                                    { "masterVolume", settings.masterVolume },
                                    { "metronomeVolume", settings.metronomeVolume },
                                    { "noteSpacing", settings.noteSpacing },
                                    { "tracksPanelOpen", settings.tracksPanelOpen } });

    if (file.getParentDirectory().createDirectory().failed())
        return false;

    const juce::TemporaryFile temporary (file);
    {
        juce::FileOutputStream stream (temporary.getFile());
        if (stream.failedToOpen() || ! stream.writeText (juce::JSON::toString (json), false, false, "\n"))
            return false;

        // Aquí se escribe en el disco: si está lleno, se nota ahora.
        stream.flush();
        if (stream.getStatus().failed())
            return false;
    }

    return temporary.overwriteTargetFileWithTemporary();
}
}
