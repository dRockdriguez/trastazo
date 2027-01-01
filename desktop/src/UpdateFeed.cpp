#include "UpdateFeed.h"

namespace trastazo
{
std::optional<FeedAnswer> readUpdateFeed (const juce::String& feed, const juce::String& currentVersion)
{
    const auto root = juce::parseXML (feed);
    const auto* channel = root != nullptr ? root->getChildByName ("channel") : nullptr;
    const auto* item = channel != nullptr ? channel->getChildByName ("item") : nullptr;
    const auto* download = item != nullptr ? item->getChildByName ("enclosure") : nullptr;
    if (download == nullptr
        || download->getStringAttribute ("sparkle:os") != "windows-x64"
        || download->getStringAttribute ("url").isEmpty()
        || download->getStringAttribute ("sparkle:edSignature").isEmpty())
        return std::nullopt;

    const auto version = item->getChildElementAllSubText ("sparkle:version", {});
    if (version.isEmpty() || ! version.containsOnly ("0123456789."))
        return std::nullopt;

    if (version.compareNatural (currentVersion) <= 0)
        return FeedAnswer {};

    return FeedAnswer { version };
}
}
