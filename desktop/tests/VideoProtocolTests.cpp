#include "VideoProtocol.h"

#include <juce_audio_utils/juce_audio_utils.h>

#include <limits>
#include <optional>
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

// Los números de los ejemplos se pueden comparar con ==: todos son exactos en binario.
bool same (double a, double b) { return juce::exactlyEqual (a, b); }

bool sameValue (const juce::var& a, const juce::var& b)
{
    if (isNumber (a) && isNumber (b))
        return same (static_cast<double> (a), static_cast<double> (b));

    return a.hasSameTypeAs (b) && a == b;
}

// Los mensajes del vídeo no llevan objetos ni listas dentro: basta con comparar sus campos.
bool sameMessage (const juce::var& a, const juce::var& b)
{
    const auto* first = a.getDynamicObject();
    const auto* second = b.getDynamicObject();
    if (first == nullptr || second == nullptr || first->getProperties().size() != second->getProperties().size())
        return false;

    for (const auto& property : first->getProperties())
        if (! second->hasProperty (property.name) || ! sameValue (property.value, second->getProperty (property.name)))
            return false;

    return true;
}

// Lo que va en base64 en los ejemplos de write.
bool isExampleData (const juce::MemoryBlock& data)
{
    const juce::uint8 expected[] { 0, 1, 2, 253, 254, 255, 16 };
    return data.matches (expected, sizeof (expected));
}

const char* const validStart = R"({"type":"start","id":3,"from":1234.5})";
const char* const validWrite = R"({"type":"write","id":3,"position":1048576,"data":"AAEC/f7/EA=="})";

class VideoProtocolTests final : public juce::UnitTest
{
public:
    VideoProtocolTests() : juce::UnitTest ("VideoProtocol", "trastazo") {}

    void runTest() override
    {
        beginTest (utf8 ("Se leen todas las órdenes de video-commands.json, también un trozo pasados los 4 GB"));
        {
            const auto commands = readExample ("video-commands.json");
            expectEquals (commands.size(), 9);

            if (commands.size() == 9)
            {
                expectCommand<ResetVideo> (commands[0], [] (const auto&) { return true; });
                expectCommand<ArmVideo> (commands[1], [] (const auto& c) { return c.on; });
                expectCommand<ArmVideo> (commands[2], [] (const auto& c) { return ! c.on; });
                expectCommand<StartVideo> (commands[3], [] (const auto& c) { return c.id == 3 && same (c.from, 1234.5); });
                expectCommand<WriteVideo> (commands[4], [] (const auto& c)
                                           { return c.id == 3 && c.position == 0 && isExampleData (c.data); });
                expectCommand<WriteVideo> (commands[5], [] (const auto& c)
                                           { return c.id == 3 && c.position == 5000000000LL && isExampleData (c.data); });
                expectCommand<FinishVideo> (commands[6], [] (const auto& c) { return c.id == 3; });
                expectCommand<SaveVideo> (commands[7], [] (const auto& c) { return c.id == 3; });
                expectCommand<DiscardVideo> (commands[8], [] (const auto& c) { return c.id == 3; });
            }
        }

        beginTest (utf8 ("Todos los avisos salen igual que en video-events.json"));
        {
            const std::vector<juce::var> events {
                toVar (VideoSound { 1234.5, 48000.0, { 0.0f, 0.5f, -0.5f, 1.0f } }),
                toVar (VideoWritten { 3, 5000000000LL }),
                toVar (VideoFailed { 3, VideoFailure::diskFull }),
                toVar (VideoFailed { 3, VideoFailure::writeFailed }),
                toVar (VideoReady { 3, "http://127.0.0.1:49152/0123456789abcdef0123456789abcdef" }),
                toVar (VideoSaved { 3 }),
                toVar (VideoSaveCancelled { 3 }),
                toVar (VideoSaveFailed { 3 }),
                toVar (VideoDiscarded { 3 }),
                toVar (VideoFinishRequested {})
            };

            const auto expected = readExample ("video-events.json");
            expectEquals (expected.size(), static_cast<int> (events.size()));

            for (int i = 0; i < expected.size() && i < static_cast<int> (events.size()); ++i)
            {
                const auto& event = events[static_cast<size_t> (i)];
                expectSameMessage (event, expected[i]);
                // Y también ya escritos, que es como llegan a la página.
                expectSameMessage (juce::JSON::parse (juce::JSON::toString (event, true)), expected[i]);
            }
        }

        beginTest (utf8 ("Una orden de vídeo desconocida se ignora"));
        {
            expectIgnored (R"({"type":"explode"})");
            expectIgnored (R"({"type":"Reset"})");
            expectIgnored (R"({"type":7})");
            expectIgnored (R"({"id":3})");
            expectIgnored (R"([{"type":"reset"}])");
            expect (! parseVideoCommand (juce::var()).has_value(), "null");
            expect (! parseVideoCommand (juce::var ("reset")).has_value(), "texto suelto");
        }

        beginTest (utf8 ("Una orden de vídeo a la que le falta un campo, o con uno de otro tipo, se ignora"));
        {
            for (const auto* json : { R"({"type":"arm","on":true})", validStart, validWrite,
                                      R"({"type":"finish","id":3})", R"({"type":"save","id":3})",
                                      R"({"type":"discard","id":3})" })
                expectEveryFieldNeeded (json);

            expectIgnoredWith (R"({"type":"arm","on":true})", "on", 1);
            expectIgnoredWith (validWrite, "data", 7);
        }

        beginTest (utf8 ("Una orden de vídeo con un id o una position negativos o no enteros se ignora"));
        {
            for (const auto& value : { juce::var (-1), juce::var (2.5), juce::var (std::numeric_limits<double>::infinity()) })
            {
                for (const auto* json : { validStart, validWrite, R"({"type":"finish","id":3})",
                                          R"({"type":"save","id":3})", R"({"type":"discard","id":3})" })
                    expectIgnoredWith (json, "id", value);

                expectIgnoredWith (validWrite, "position", value);
            }
        }

        beginTest (utf8 ("Un start con una hora que no es finita se ignora"));
        {
            const auto infinity = std::numeric_limits<double>::infinity();
            for (const auto value : { infinity, -infinity, std::numeric_limits<double>::quiet_NaN() })
                expectIgnoredWith (validStart, "from", value);
        }

        beginTest (utf8 ("La hora de un start puede ser negativa"));
        {
            expectCommand<StartVideo> (juce::JSON::parse (R"({"type":"start","id":3,"from":-2.5})"),
                                       [] (const auto& c) { return same (c.from, -2.5); });
        }

        beginTest (utf8 ("Un write con datos que no son base64 se ignora"));
        {
            for (const auto* data : { "esto no es base64", "AAEC/f7/EA", "AAEC*f7/", "=AAA" })
                expectIgnoredWith (validWrite, "data", data);
        }
    }

private:
    void expectSameMessage (const juce::var& actual, const juce::var& expected)
    {
        expect (sameMessage (actual, expected),
                "Sale:\n" + juce::JSON::toString (actual) + "\nSe esperaba:\n" + juce::JSON::toString (expected));
    }

    template <typename Command, typename Check>
    void expectCommand (const juce::var& message, Check&& hasExpectedFields)
    {
        const auto text = juce::JSON::toString (message, true);
        const auto command = parseVideoCommand (message);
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
        expect (! parseVideoCommand (message).has_value(), "No se ha ignorado: " + json);
    }

    // El mensaje es válido y deja de serlo al poner ese valor en ese campo.
    void expectIgnoredWith (const juce::String& json, const juce::Identifier& field, const juce::var& replacement)
    {
        const auto message = juce::JSON::parse (json);
        expect (parseVideoCommand (message).has_value(), utf8 ("Antes de estropearla debe ser válida: ") + json);

        message.getDynamicObject()->setProperty (field, replacement);
        expect (! parseVideoCommand (message).has_value(),
                "No se ha ignorado con " + field.toString() + " = " + replacement.toString() + ": " + json);
    }

    // Se ignora si le falta cualquiera de sus campos, o si es de otro tipo o NaN.
    void expectEveryFieldNeeded (const juce::String& json)
    {
        const auto original = juce::JSON::parse (json);
        for (const auto& property : original.getDynamicObject()->getProperties())
        {
            const auto message = juce::JSON::parse (json);
            message.getDynamicObject()->removeProperty (property.name);
            expect (! parseVideoCommand (message).has_value(),
                    "No se ha ignorado sin " + property.name.toString() + ": " + json);

            expectIgnoredWith (json, property.name, "texto");
            if (isNumber (property.value))
                expectIgnoredWith (json, property.name, std::numeric_limits<double>::quiet_NaN());
        }
    }
};

VideoProtocolTests videoProtocolTests;
}
