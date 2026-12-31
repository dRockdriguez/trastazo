#include "UpdateProtocol.h"

#include "JsonValues.h"

namespace trastazo
{
juce::var toVar (const UpdateState& state)
{
    return makeObject ({ { "version", state.version.has_value() ? juce::var (*state.version) : juce::var() },
                         { "needsMove", state.needsMove } });
}

std::optional<UpdateCommand> parseUpdateCommand (const juce::var& message)
{
    const auto type = readString (message["type"]);
    if (type == "requestUpdateState")
        return RequestUpdateState {};
    if (type == "showUpdate")
        return ShowUpdate {};
    return std::nullopt;
}
}
