#include "VideoProtocol.h"

#include "JsonValues.h"

#include <cmath>
#include <memory>
#include <utility>

namespace trastazo
{
namespace
{
/** Un objeto cuyos textos no llevan nada que escapar. JUCE lo mira letra a letra, y con el sonido
    tarda más que todo lo demás junto. */
class UnescapedObject final : public juce::DynamicObject
{
public:
    void writeAsJSON (juce::OutputStream& out, const juce::JSON::FormatOptions& format) override
    {
        const char* separator = "{";
        for (const auto& property : getProperties())
        {
            out << separator << "\"" << property.name.toString() << "\": ";
            if (property.value.isString())
                out << "\"" << property.value.toString() << "\"";
            else
                juce::JSON::writeToStream (out, property.value, format);
            separator = ", ";
        }
        out << "}";
    }
};

juce::String toString (VideoFailure reason)
{
    switch (reason)
    {
        case VideoFailure::diskFull:    return "diskFull";
        case VideoFailure::writeFailed: return "writeFailed";
    }

    jassertfalse;
    return {};
}

// Un entero que no es negativo, menor que 2^53: desde ahí la página ya no distingue cada uno del siguiente.
std::optional<juce::int64> readInteger (const juce::var& value)
{
    constexpr double limit = 9007199254740992.0;
    const auto number = readMeasure (value);
    if (! number.has_value() || *number >= limit || ! juce::exactlyEqual (*number, std::floor (*number)))
        return std::nullopt;

    return static_cast<juce::int64> (*number);
}

std::optional<juce::MemoryBlock> readBase64 (const juce::var& value)
{
    const auto text = readString (value);
    if (! text.has_value())
        return std::nullopt;

    juce::MemoryOutputStream bytes;
    if (! juce::Base64::convertFromBase64 (bytes, *text))
        return std::nullopt;

    return bytes.getMemoryBlock();
}
}

juce::var toVar (const VideoSound& event)
{
    // Float de 32 bits, como están en memoria: Mac y Windows usan el orden que espera la página.
    const auto data = juce::Base64::toBase64 (event.samples.data(), event.samples.size() * sizeof (float));
    auto message = std::make_unique<UnescapedObject>();
    message->setProperty ("type", "sound");
    message->setProperty ("seconds", event.seconds);
    message->setProperty ("sampleRate", event.sampleRate);
    message->setProperty ("data", data);
    return message.release();
}

juce::var toVar (const VideoWritten& event)
{
    return makeObject ({ { "type", "written" }, { "id", event.id }, { "position", event.position } });
}

juce::var toVar (const VideoFailed& event)
{
    return makeObject ({ { "type", "failed" }, { "id", event.id }, { "reason", toString (event.reason) } });
}

juce::var toVar (const VideoReady& event)
{
    return makeObject ({ { "type", "ready" }, { "id", event.id }, { "url", event.url } });
}

juce::var toVar (const VideoSaved& event)
{
    return makeObject ({ { "type", "saved" }, { "id", event.id } });
}

juce::var toVar (const VideoSaveCancelled& event)
{
    return makeObject ({ { "type", "saveCancelled" }, { "id", event.id } });
}

juce::var toVar (const VideoSaveFailed& event)
{
    return makeObject ({ { "type", "saveFailed" }, { "id", event.id } });
}

juce::var toVar (const VideoDiscarded& event)
{
    return makeObject ({ { "type", "discarded" }, { "id", event.id } });
}

juce::var toVar (const VideoFinishRequested&)
{
    return makeObject ({ { "type", "finishRequested" } });
}

std::optional<VideoCommand> parseVideoCommand (const juce::var& message)
{
    const auto type = readString (message["type"]);
    if (! type.has_value())
        return std::nullopt;

    if (*type == "reset")
        return ResetVideo {};

    if (*type == "arm")
    {
        if (const auto on = readBool (message["on"]))
            return ArmVideo { *on };

        return std::nullopt;
    }

    // Las demás órdenes son de un vídeo concreto.
    const auto id = readInteger (message["id"]);
    if (! id.has_value())
        return std::nullopt;

    if (*type == "start")
    {
        if (const auto from = readNumber (message["from"]))
            return StartVideo { *id, *from };
    }
    else if (*type == "write")
    {
        const auto position = readInteger (message["position"]);
        auto data = readBase64 (message["data"]);

        if (position.has_value() && data.has_value())
            return WriteVideo { *id, *position, std::move (*data) };
    }
    else if (*type == "finish")
    {
        return FinishVideo { *id };
    }
    else if (*type == "save")
    {
        return SaveVideo { *id };
    }
    else if (*type == "discard")
    {
        return DiscardVideo { *id };
    }

    return std::nullopt;
}
}
