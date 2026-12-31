#include "UpdateProtocol.h"

#include <juce_core/juce_core.h>

#include <variant>

namespace
{
using namespace trastazo;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

juce::var readExample (const juce::String& name)
{
    return juce::JSON::parse (juce::File (TRASTAZO_PROTOCOL_DIR).getChildFile (name));
}

class UpdateProtocolTests final : public juce::UnitTest
{
public:
    UpdateProtocolTests() : juce::UnitTest ("UpdateProtocol", "trastazo") {}

    void runTest() override
    {
        beginTest (utf8 ("Se leen todas las órdenes de update-commands.json"));
        {
            const auto commands = readExample ("update-commands.json");
            expectEquals (commands.size(), 2);

            if (commands.size() == 2)
            {
                const auto request = parseUpdateCommand (commands[0]);
                const auto show = parseUpdateCommand (commands[1]);
                expect (request.has_value() && std::holds_alternative<RequestUpdateState> (*request));
                expect (show.has_value() && std::holds_alternative<ShowUpdate> (*show));
            }
        }

        beginTest (utf8 ("Todos los estados salen igual que en update-state.json"));
        {
            const UpdateState states[] { { std::nullopt, false }, { juce::String ("0.3.0"), false }, { std::nullopt, true } };
            const auto expected = readExample ("update-state.json");
            expectEquals (expected.size(), 3);

            for (int i = 0; i < expected.size() && i < 3; ++i)
                expectEquals (juce::JSON::toString (toVar (states[i]), true), juce::JSON::toString (expected[i], true));
        }

        beginTest (utf8 ("Una orden de actualización desconocida se ignora"));
        {
            for (const auto* json : { R"({"type":"install"})", R"({"type":7})", R"({})", R"([{"type":"showUpdate"}])" })
                expect (! parseUpdateCommand (juce::JSON::parse (json)).has_value(), json);

            expect (! parseUpdateCommand (juce::var()).has_value(), "null");
        }
    }
};

UpdateProtocolTests updateProtocolTests;
}
