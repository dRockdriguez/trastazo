#include "WindowsRules.h"

#include <algorithm>

namespace trastazo::windows
{
bool isBuiltIn (const juce::String& enumerator, int formFactor)
{
    // De EndpointFormFactor, en mmdeviceapi.h.
    constexpr int speakers = 1, microphone = 4;

    const auto isExternal = enumerator.equalsIgnoreCase ("USB") || enumerator.startsWithIgnoreCase ("BTH");
    return ! isExternal && (formFactor == speakers || formFactor == microphone);
}

bool isMicrophoneDenied (const std::vector<std::optional<juce::String>>& values)
{
    return std::any_of (values.begin(), values.end(), [] (const auto& value) { return value == juce::String ("Deny"); });
}
}
