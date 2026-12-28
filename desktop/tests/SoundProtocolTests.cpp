#include "SoundProtocol.h"

#include <juce_audio_utils/juce_audio_utils.h>

#include <limits>
#include <optional>
#include <utility>
#include <variant>
#include <vector>

namespace
{
using namespace trastazo;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

juce::var readExample (const juce::String& name)
{
    return juce::JSON::parse (juce::File (TRASTAZO_PROTOCOL_DIR).getChildFile (name));
}

bool isNumber (const juce::var& value) { return value.isInt() || value.isInt64() || value.isDouble(); }

// juce::var compara los objetos por puntero: aquí se compara el contenido, sin
// importar el orden de los campos y sin confundir tipos (true no es 1).
bool sameJson (const juce::var& a, const juce::var& b)
{
    if (const auto* first = a.getDynamicObject())
    {
        const auto* second = b.getDynamicObject();
        if (second == nullptr || first->getProperties().size() != second->getProperties().size())
            return false;

        for (const auto& property : first->getProperties())
            if (! second->hasProperty (property.name)
                || ! sameJson (property.value, second->getProperty (property.name)))
                return false;

        return true;
    }

    if (const auto* first = a.getArray())
    {
        const auto* second = b.getArray();
        if (second == nullptr || first->size() != second->size())
            return false;

        for (int i = 0; i < first->size(); ++i)
            if (! sameJson (first->getReference (i), second->getReference (i)))
                return false;

        return true;
    }

    if (isNumber (a) && isNumber (b))
        return juce::exactlyEqual (static_cast<double> (a), static_cast<double> (b));

    return a.hasSameTypeAs (b) && a == b;
}

Option option (const char* id, const char* name)
{
    Option result;
    result.id = utf8 (id);
    result.name = utf8 (name);
    return result;
}

PluginOption pluginOption (const char* id, const char* name, const char* format)
{
    PluginOption result;
    result.id = utf8 (id);
    result.name = utf8 (name);
    result.format = utf8 (format);
    return result;
}

Notice notice (NoticeCode code, std::optional<juce::String> name = std::nullopt)
{
    Notice result;
    result.code = code;
    result.name = std::move (name);
    return result;
}

SoundState exampleState()
{
    SoundState state;
    state.input.selected = option ("USB AUDIO  CODEC#1", "USB AUDIO  CODEC, entrada 2");
    state.input.connected = true;
    state.input.options = { option ("USB AUDIO  CODEC#0", "USB AUDIO  CODEC, entrada 1"),
                            option ("USB AUDIO  CODEC#1", "USB AUDIO  CODEC, entrada 2"),
                            option ("Micrófono del MacBook Pro#0", "Micrófono del MacBook Pro") };
    state.output.selected = option ("Interfaz desenchufada", "Interfaz desenchufada");
    state.output.connected = false;
    state.output.options = { option ("USB AUDIO  CODEC", "USB AUDIO  CODEC") };
    state.plugins = { pluginOption ("AudioUnit:Effects/aufx,tone,grid", "ToneGrid", "AudioUnit"),
                      pluginOption ("/Library/Audio/Plug-Ins/VST3/Neurontube.vst3", "Neurontube", "VST3") };
    state.plugin.selected = utf8 ("AudioUnit:Effects/aufx,tone,grid");
    state.plugin.status = PluginStatus::ready;
    state.canListen = false;
    state.guitarOn = false;
    state.volume = 50;
    state.tracksPanelOpen = true;
    state.notices = { notice (NoticeCode::chooseDevices),
                      notice (NoticeCode::permissionDenied),
                      notice (NoticeCode::inputMissing, utf8 ("Interfaz de entrada")),
                      notice (NoticeCode::outputMissing, utf8 ("Interfaz desenchufada")),
                      notice (NoticeCode::deviceFailed, utf8 ("USB AUDIO  CODEC")),
                      notice (NoticeCode::feedbackRisk),
                      notice (NoticeCode::pluginMissing, utf8 ("ToneGrid")),
                      notice (NoticeCode::pluginFailed, utf8 ("Neurontube")),
                      notice (NoticeCode::pluginCrashed, utf8 ("ToneGrid")),
                      notice (NoticeCode::pluginNotEffect, utf8 ("Sintetizador")) };
    return state;
}

class SoundProtocolTests final : public juce::UnitTest
{
public:
    SoundProtocolTests() : juce::UnitTest ("SoundProtocol", "trastazo") {}

    void runTest() override
    {
        beginTest (utf8 ("El estado de ejemplo sale igual que en sound-state.json, con todos los avisos"));
        {
            const auto expected = readExample ("sound-state.json");
            expect (expected.isObject(), "No se ha podido leer sound-state.json");
            expectSameJson (toVar (exampleState()), expected);
        }

        beginTest (utf8 ("Sin nada elegido, los campos selected salen como null"));
        {
            auto state = exampleState();
            state.input.selected = std::nullopt;
            state.plugin.selected = std::nullopt;
            state.plugin.status = PluginStatus::none;

            auto expected = readExample ("sound-state.json");
            expected["input"].getDynamicObject()->setProperty ("selected", juce::var());
            expected["plugin"].getDynamicObject()->setProperty ("selected", juce::var());
            expected["plugin"].getDynamicObject()->setProperty ("status", "none");
            expectSameJson (toVar (state), expected);
        }

        beginTest (utf8 ("Cada estado del plugin sale con su nombre"));
        {
            const std::vector<std::pair<PluginStatus, juce::String>> statuses {
                { PluginStatus::none, "none" },
                { PluginStatus::loading, "loading" },
                { PluginStatus::ready, "ready" },
                { PluginStatus::unavailable, "unavailable" }
            };

            for (const auto& [status, text] : statuses)
            {
                auto state = exampleState();
                state.plugin.status = status;
                expectEquals (toVar (state)["plugin"]["status"].toString(), text);
            }
        }

        beginTest (utf8 ("Se leen todas las órdenes de sound-commands.json"));
        {
            const auto commands = readExample ("sound-commands.json");
            expectEquals (commands.size(), 11);

            if (commands.size() == 11)
            {
                expectCommand<Ready> (commands[0], [] (const auto&) { return true; });
                expectCommand<SetInput> (commands[1], [] (const auto& c) { return c.id == "USB AUDIO  CODEC#1"; });
                expectCommand<SetOutput> (commands[2], [] (const auto& c) { return c.id == "USB AUDIO  CODEC"; });
                expectCommand<SetGuitarOn> (commands[3], [] (const auto& c) { return c.on; });
                expectCommand<SetGuitarOn> (commands[4], [] (const auto& c) { return ! c.on; });
                expectCommand<SetVolume> (commands[5], [] (const auto& c) { return c.volume == 80; });
                expectCommand<SelectPlugin> (commands[6], [] (const auto& c)
                                             { return c.id.has_value() && *c.id == "AudioUnit:Effects/aufx,tone,grid"; });
                expectCommand<SelectPlugin> (commands[7], [] (const auto& c) { return ! c.id.has_value(); });
                expectCommand<OpenPluginWindow> (commands[8], [] (const auto&) { return true; });
                expectCommand<SetTracksPanelOpen> (commands[9], [] (const auto& c) { return ! c.open; });
                expectCommand<ReportFrames> (commands[10], [] (const auto& c)
                                             { return c.frames == 118
                                                   && juce::approximatelyEqual (static_cast<double> (c.milliseconds), 1000.5)
                                                   && c.slowFrames == 2; });
            }
        }

        beginTest (utf8 ("Un volumen fuera de 0 a 100 se ajusta al extremo"));
        {
            expectCommand<SetVolume> (juce::JSON::parse (R"({"type":"setVolume","volume":150})"),
                                      [] (const auto& c) { return c.volume == 100; });
            expectCommand<SetVolume> (juce::JSON::parse (R"({"type":"setVolume","volume":-5})"),
                                      [] (const auto& c) { return c.volume == 0; });
        }

        beginTest (utf8 ("Una orden desconocida se ignora"));
        {
            expectIgnored (R"({"type":"explode"})");
            expectIgnored (R"({"type":"Ready"})");
            expectIgnored (R"({"type":7})");
            expectIgnored (R"({"id":"USB AUDIO  CODEC"})");
            expectIgnored (R"([{"type":"ready"}])");
            expect (! parseCommand (juce::var()).has_value(), "null");
            expect (! parseCommand (juce::var ("ready")).has_value(), "texto suelto");
        }

        beginTest (utf8 ("Una orden con campos que faltan se ignora"));
        {
            for (const auto* type : { "setInput", "setOutput", "setGuitarOn", "setVolume",
                                      "selectPlugin", "setTracksPanelOpen", "reportFrames" })
                expectIgnored (juce::String (R"({"type":")") + type + R"("})");

            expectIgnored (R"({"type":"reportFrames","milliseconds":1000.5,"slowFrames":2})");
            expectIgnored (R"({"type":"reportFrames","frames":118,"slowFrames":2})");
            expectIgnored (R"({"type":"reportFrames","frames":118,"milliseconds":1000.5})");
        }

        beginTest (utf8 ("Una orden con un campo de otro tipo se ignora"));
        {
            expectIgnored (R"({"type":"setInput","id":3})");
            expectIgnored (R"({"type":"setInput","id":null})");
            expectIgnored (R"({"type":"setOutput","id":true})");
            expectIgnored (R"({"type":"setOutput","id":null})");
            expectIgnored (R"({"type":"setGuitarOn","on":1})");
            expectIgnored (R"({"type":"setGuitarOn","on":"true"})");
            expectIgnored (R"({"type":"setVolume","volume":"80"})");
            expectIgnored (R"({"type":"setVolume","volume":true})");
            expectIgnored (R"({"type":"setVolume","volume":null})");
            expectIgnored (R"({"type":"selectPlugin","id":3})");
            expectIgnored (R"({"type":"setTracksPanelOpen","open":0})");
            expectIgnored (R"({"type":"reportFrames","frames":"118","milliseconds":1000.5,"slowFrames":2})");
            expectIgnored (R"({"type":"reportFrames","frames":118,"milliseconds":"1000.5","slowFrames":2})");
            expectIgnored (R"({"type":"reportFrames","frames":118,"milliseconds":1000.5,"slowFrames":true})");
        }

        beginTest (utf8 ("Una orden con un número que no es un número (NaN) se ignora"));
        {
            // JSON no puede escribir NaN: se pone a mano en una orden válida.
            expectIgnoredWithNaN (R"({"type":"setVolume","volume":80})", "volume");

            for (const auto* field : { "frames", "milliseconds", "slowFrames" })
                expectIgnoredWithNaN (R"({"type":"reportFrames","frames":118,"milliseconds":1000.5,"slowFrames":2})", field);
        }
    }

private:
    void expectSameJson (const juce::var& actual, const juce::var& expected)
    {
        expect (sameJson (actual, expected),
                "Sale:\n" + juce::JSON::toString (actual) + "\nSe esperaba:\n" + juce::JSON::toString (expected));
    }

    template <typename Command, typename Check>
    void expectCommand (const juce::var& message, Check&& hasExpectedFields)
    {
        const auto text = juce::JSON::toString (message, true);
        const auto command = parseCommand (message);
        expect (command.has_value(), "Se ha ignorado: " + text);

        if (! command.has_value())
            return;

        const auto* parsed = std::get_if<Command> (&*command);
        expect (parsed != nullptr, utf8 ("Se ha leído como otra orden: ") + text);

        if (parsed != nullptr)
            expect (hasExpectedFields (*parsed), "Campos distintos de los de: " + text);
    }

    void expectIgnored (const juce::String& json)
    {
        const auto message = juce::JSON::parse (json);
        expect (! message.isVoid(), utf8 ("El JSON del test no es válido: ") + json);
        expect (! parseCommand (message).has_value(), "No se ha ignorado: " + json);
    }

    void expectIgnoredWithNaN (const juce::String& json, const char* field)
    {
        auto message = juce::JSON::parse (json);
        expect (parseCommand (message).has_value(), utf8 ("Antes de poner NaN debe ser válida: ") + json);
        message.getDynamicObject()->setProperty (field, std::numeric_limits<double>::quiet_NaN());
        expect (! parseCommand (message).has_value(), juce::String ("No se ha ignorado NaN en ") + field);
    }
};

SoundProtocolTests soundProtocolTests;
}
