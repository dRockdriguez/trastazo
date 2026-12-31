#pragma once

#include "UpdateController.h"

#include <functional>
#include <memory>

namespace trastazo
{
/** Las actualizaciones que se miran en el anuncio de `desktop/protocol/appcast-windows.xml`, como en Windows. */
class FeedUpdateSource final : public UpdateSource
{
public:
    /** Recibe el anuncio descargado; vacío si no se ha podido descargar. */
    using Answer = std::function<void (const juce::String& feed)>;
    /** Descarga el anuncio sin parar el hilo de mensajes y llama a `answer` en él. */
    using Download = std::function<void (Answer answer)>;

    FeedUpdateSource (juce::String currentVersionToUse, Download downloadToUse, std::function<void()> showWindowToUse);

    void checkForInformation() override;
    void showUpdate() override;

private:
    const juce::String currentVersion;
    const Download download;
    const std::function<void()> showWindow;
    /** Una descarga que acaba después de destruir la fuente ya no la encuentra. */
    const std::shared_ptr<bool> alive = std::make_shared<bool> (true);

    JUCE_DECLARE_NON_COPYABLE (FeedUpdateSource)
};
}
