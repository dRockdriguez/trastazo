#include "PageServer.h"

#include <PageData.h>
#include <PagePaths.h>

#include <iterator>

namespace trastazo
{
namespace
{
juce::String mimeTypeFor (const juce::String& path)
{
    if (path.endsWith (".html")) return "text/html";
    if (path.endsWith (".js"))   return "text/javascript";
    if (path.endsWith (".css"))  return "text/css";
    if (path.endsWith (".txt"))  return "text/plain";
    if (path.endsWith (".jpg"))  return "image/jpeg";
    if (path.endsWith (".woff2")) return "font/woff2";
    return "application/octet-stream";
}
}

std::optional<PageFile> findPageFile (const juce::String& path)
{
    static_assert (std::size (PageData::paths) == PageData::namedResourceListSize);

    auto wanted = path.upToFirstOccurrenceOf ("?", false, false);
    if (wanted == "/")
        wanted = "/index.html";

    for (size_t index = 0; index < std::size (PageData::paths); ++index)
    {
        if (wanted != "/" + juce::String::fromUTF8 (PageData::paths[index]))
            continue;

        PageFile file;
        file.data = PageData::getNamedResource (PageData::namedResourceList[index], file.size);
        file.mimeType = mimeTypeFor (wanted);
        return file;
    }
    return std::nullopt;
}
}
