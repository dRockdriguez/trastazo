#include "SettingsStore.h"

#include "AtomicWrite.h"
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

juce::var toVar (const std::optional<SavedDrums>& drums)
{
    return drums.has_value() ? makeObject ({ { "id", drums->id }, { "name", drums->name } }) : juce::var();
}

juce::var toVar (const std::map<int, Pad>& pads)
{
    auto object = std::make_unique<juce::DynamicObject>();
    for (const auto& [note, pad] : pads)
        object->setProperty (juce::String (note), juce::String (std::string (nameOf (pad))));
    return object.release();
}

juce::var toVar (const std::optional<InputKind>& kind)
{
    if (! kind.has_value())
        return {};

    return juce::String (*kind == InputKind::midi ? "midi" : "audio");
}

// Los ajustes de antes no lo dicen: la de audio si la había y, si no, la batería.
std::optional<InputKind> readInputKind (const juce::var& value, const Settings& settings)
{
    if (value == juce::var ("audio"))
        return InputKind::audio;
    if (value == juce::var ("midi"))
        return InputKind::midi;
    if (settings.input.has_value())
        return InputKind::audio;
    return settings.drums.has_value() ? std::optional (InputKind::midi) : std::nullopt;
}

std::optional<SavedDrums> readDrums (const juce::var& value)
{
    const auto id = readString (value["id"]);
    const auto name = readString (value["name"]);
    if (! id.has_value() || ! name.has_value())
        return std::nullopt;

    return SavedDrums { *id, *name };
}

std::map<int, Pad> readDrumPads (const juce::var& value)
{
    std::map<int, Pad> pads;
    if (const auto* object = value.getDynamicObject())
        for (const auto& property : object->getProperties())
        {
            const auto key = property.name.toString();
            const auto note = key.getIntValue();
            const auto name = readString (property.value);
            const auto pad = name.has_value() ? padNamed (name->toStdString()) : std::nullopt;
            if (pad.has_value() && juce::isPositiveAndBelow (note, 128) && juce::String (note) == key)
                pads[note] = *pad;
        }
    return pads;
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
    settings.drums = readDrums (json["drums"]);
    settings.drumPads = readDrumPads (json["drumPads"]);
    settings.inputKind = readInputKind (json["inputKind"], settings);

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
                                    { "inputKind", toVar (settings.inputKind) },
                                    { "input", toVar (settings.input) },
                                    { "output", toVar (settings.output) },
                                    { "plugin", toVar (settings.plugin) },
                                    { "pendingPlugin", toVar (settings.pendingPlugin) },
                                    { "pluginBlocked", settings.pluginBlocked },
                                    { "drums", toVar (settings.drums) },
                                    { "drumPads", toVar (settings.drumPads) },
                                    { "volume", settings.volume },
                                    { "masterVolume", settings.masterVolume },
                                    { "metronomeVolume", settings.metronomeVolume },
                                    { "noteSpacing", settings.noteSpacing },
                                    { "tracksPanelOpen", settings.tracksPanelOpen } });

    return writeTextAtomically (file, juce::JSON::toString (json));
}
}
