// Las actualizaciones de Windows sin ASIO. Es el único archivo que conoce WinSparkle.
#include "Updater.h"

#include "FeedUpdateSource.h"

#include <juce_gui_basics/juce_gui_basics.h>

#include <winsparkle.h>

#include <vector>

namespace trastazo
{
namespace
{
/** Descarga el anuncio en un hilo propio. Se usa y se destruye en el hilo de mensajes. */
class FeedDownload final : private juce::Thread
{
public:
    FeedDownload() : Thread ("Trastazo appcast") { startThread(); }

    /** Corta la descarga en curso: cerrar la app no espera a la red. */
    ~FeedDownload() override
    {
        signalThreadShouldExit();
        {
            const juce::ScopedLock lock (mutex);
            if (stream != nullptr)
                stream->cancel();
        }
        stopThread (-1);
    }

    void request (FeedUpdateSource::Answer answer)
    {
        {
            const juce::ScopedLock lock (mutex);
            waiting.push_back (std::move (answer));
        }
        notify();
    }

private:
    void run() override
    {
        while (! threadShouldExit())
        {
            wait (-1);

            std::vector<FeedUpdateSource::Answer> answers;
            {
                const juce::ScopedLock lock (mutex);
                answers.swap (waiting);
            }
            if (answers.empty())
                continue;

            juce::MessageManager::callAsync ([answers = std::move (answers), feed = fetch()]
            {
                for (const auto& answer : answers)
                    answer (feed);
            });
        }
    }

    /** Vacío si no se ha podido descargar. */
    juce::String fetch()
    {
        {
            const juce::ScopedLock lock (mutex);
            if (threadShouldExit())
                return {};
            stream = std::make_unique<juce::WebInputStream> (juce::URL (TRASTAZO_FEED_URL), false);
            stream->withConnectionTimeout (10000);
        }

        juce::String feed;
        if (stream->connect (nullptr) && stream->getStatusCode() == 200)
            feed = stream->readEntireStreamAsString();

        const juce::ScopedLock lock (mutex);
        stream.reset();
        return feed;
    }

    juce::CriticalSection mutex;
    std::vector<FeedUpdateSource::Answer> waiting;
    std::unique_ptr<juce::WebInputStream> stream;

    JUCE_DECLARE_NON_COPYABLE (FeedDownload)
};

// WinSparkle llama a sus funciones desde sus propios hilos.
juce::CriticalSection installerMutex;
juce::File downloadedInstaller;
bool started = false;

/** La app abre el instalador al terminar de cerrarse, no WinSparkle. */
int __cdecl keepInstaller (const wchar_t* path)
{
    const juce::ScopedLock lock (installerMutex);
    downloadedInstaller = juce::File (juce::String (path));
    return 1;
}

/** Como al cerrar la ventana: con un vídeo sin guardar, se pregunta. */
void __cdecl requestQuit()
{
    juce::MessageManager::callAsync ([]
    {
        if (auto* app = juce::JUCEApplicationBase::getInstance())
            app->systemRequestedQuit();
    });
}
}

std::unique_ptr<UpdateSource> createUpdateSource()
{
    const auto version = juce::JUCEApplicationBase::getInstance()->getApplicationVersion();

    win_sparkle_set_lang ("es");
    // De estos dos nombres sale la clave del registro que borra Trastazo.iss.
    win_sparkle_set_app_details (L"trastazo", L"Trastazo", version.toWideCharPointer());
    win_sparkle_set_appcast_url (TRASTAZO_FEED_URL);
    // Sin clave, WinSparkle instalaría sin comprobar nada.
    if (win_sparkle_set_eddsa_public_key (TRASTAZO_SPARKLE_PUBLIC_KEY) != 1)
        return nullptr;
    // Ni mira por su cuenta ni pregunta si puede hacerlo.
    win_sparkle_set_automatic_check_for_updates (0);
    win_sparkle_set_user_run_installer_callback (keepInstaller);
    win_sparkle_set_shutdown_request_callback (requestQuit);
    win_sparkle_init();
    started = true;

    auto download = std::make_shared<FeedDownload>();
    return std::make_unique<FeedUpdateSource> (
        version,
        [download] (FeedUpdateSource::Answer answer) { download->request (std::move (answer)); },
        [] { win_sparkle_check_update_with_ui(); });
}

void finishUpdates()
{
    if (! started)
        return;

    win_sparkle_cleanup();

    const juce::ScopedLock lock (installerMutex);
    if (downloadedInstaller != juce::File()
        && ! downloadedInstaller.startAsProcess ("/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /RELAUNCH"))
        juce::Logger::writeToLog ("No se ha podido abrir el instalador de la actualización.");
}
}
