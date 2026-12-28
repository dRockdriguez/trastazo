#include "SoundProtocol.h"

#include "JsonValues.h"

namespace trastazo
{
namespace
{
juce::String toString (PluginStatus status)
{
    switch (status)
    {
        case PluginStatus::none:        return "none";
        case PluginStatus::loading:     return "loading";
        case PluginStatus::ready:       return "ready";
        case PluginStatus::unavailable: return "unavailable";
    }

    jassertfalse;
    return {};
}

juce::String toString (NoticeCode code)
{
    switch (code)
    {
        case NoticeCode::chooseDevices:    return "chooseDevices";
        case NoticeCode::permissionDenied: return "permissionDenied";
        case NoticeCode::inputMissing:     return "inputMissing";
        case NoticeCode::outputMissing:    return "outputMissing";
        case NoticeCode::deviceFailed:     return "deviceFailed";
        case NoticeCode::feedbackRisk:     return "feedbackRisk";
        case NoticeCode::pluginMissing:    return "pluginMissing";
        case NoticeCode::pluginFailed:     return "pluginFailed";
        case NoticeCode::pluginCrashed:    return "pluginCrashed";
        case NoticeCode::pluginNotEffect:  return "pluginNotEffect";
    }

    jassertfalse;
    return {};
}

juce::var toVar (const Option& option)
{
    return makeObject ({ { "id", option.id }, { "name", option.name } });
}

juce::var toVar (const PluginOption& option)
{
    return makeObject ({ { "id", option.id }, { "name", option.name }, { "format", option.format } });
}

juce::var toVar (const Notice& notice)
{
    auto result = makeObject ({ { "code", toString (notice.code) } });
    if (notice.name.has_value())
        result.getDynamicObject()->setProperty ("name", *notice.name);

    return result;
}

template <typename Item>
juce::var toVar (const std::vector<Item>& items)
{
    juce::Array<juce::var> result;
    for (const auto& item : items)
        result.add (toVar (item));

    return result;
}

juce::var toVar (const DeviceChoice& choice)
{
    return makeObject ({ { "selected", choice.selected.has_value() ? toVar (*choice.selected) : juce::var() },
                         { "connected", choice.connected },
                         { "options", toVar (choice.options) } });
}

juce::var toVar (const PluginChoice& choice)
{
    return makeObject ({ { "selected", choice.selected.has_value() ? juce::var (*choice.selected) : juce::var() },
                         { "status", toString (choice.status) } });
}
}

juce::var toVar (const SoundState& state)
{
    return makeObject ({ { "input", toVar (state.input) },
                         { "output", toVar (state.output) },
                         { "plugins", toVar (state.plugins) },
                         { "plugin", toVar (state.plugin) },
                         { "canListen", state.canListen },
                         { "guitarOn", state.guitarOn },
                         { "volume", state.volume },
                         { "tracksPanelOpen", state.tracksPanelOpen },
                         { "notices", toVar (state.notices) } });
}

std::optional<SoundCommand> parseCommand (const juce::var& message)
{
    const auto type = readString (message["type"]);
    if (! type.has_value())
        return std::nullopt;

    if (*type == "ready")
        return Ready {};

    if (*type == "openPluginWindow")
        return OpenPluginWindow {};

    if (*type == "setInput")
    {
        if (const auto id = readString (message["id"]))
            return SetInput { *id };
    }
    else if (*type == "setOutput")
    {
        if (const auto id = readString (message["id"]))
            return SetOutput { *id };
    }
    else if (*type == "setGuitarOn")
    {
        if (const auto on = readBool (message["on"]))
            return SetGuitarOn { *on };
    }
    else if (*type == "setVolume")
    {
        if (const auto volume = readNumber (message["volume"]))
            return SetVolume { juce::roundToInt (juce::jlimit (0.0, 100.0, *volume)) };
    }
    else if (*type == "selectPlugin")
    {
        if (const auto id = readString (message["id"]))
            return SelectPlugin { *id };

        // null quita el plugin; si falta el campo, la orden no vale.
        if (message.hasProperty ("id") && message["id"].isVoid())
            return SelectPlugin { std::nullopt };
    }
    else if (*type == "setTracksPanelOpen")
    {
        if (const auto open = readBool (message["open"]))
            return SetTracksPanelOpen { *open };
    }
    else if (*type == "reportFrames")
    {
        const auto frames = readCount (message["frames"]);
        const auto milliseconds = readMeasure (message["milliseconds"]);
        const auto slowFrames = readCount (message["slowFrames"]);

        if (frames.has_value() && milliseconds.has_value() && slowFrames.has_value())
            return ReportFrames { *frames, *milliseconds, *slowFrames };
    }

    return std::nullopt;
}
}
