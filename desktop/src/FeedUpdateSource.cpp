#include "FeedUpdateSource.h"

#include "UpdateFeed.h"

namespace trastazo
{
FeedUpdateSource::FeedUpdateSource (juce::String currentVersionToUse,
                                    Download downloadToUse,
                                    std::function<void()> showWindowToUse)
    : currentVersion (std::move (currentVersionToUse)),
      download (std::move (downloadToUse)),
      showWindow (std::move (showWindowToUse))
{
}

void FeedUpdateSource::checkForInformation()
{
    download ([this, stillAlive = std::weak_ptr (alive)] (const juce::String& feed)
    {
        if (stillAlive.expired())
            return;

        const auto answer = readUpdateFeed (feed, currentVersion);
        if (! answer)
            onFailure (UpdateFailure::other);
        else if (answer->newVersion)
            onVersion (*answer->newVersion);
        else
            onNoVersion();
    });
}

void FeedUpdateSource::showUpdate()
{
    showWindow();
    checkForInformation();
}
}
