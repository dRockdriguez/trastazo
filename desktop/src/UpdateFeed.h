#pragma once

#include <juce_core/juce_core.h>

#include <optional>

// El anuncio de la versión de Windows. El ejemplo está en desktop/protocol/appcast-windows.xml.
namespace trastazo
{
struct FeedAnswer
{
    std::optional<juce::String> newVersion; // sin valor si no hay ninguna más nueva
};

/** Sin valor si el anuncio no se entiende. */
std::optional<FeedAnswer> readUpdateFeed (const juce::String& feed, const juce::String& currentVersion);
}
