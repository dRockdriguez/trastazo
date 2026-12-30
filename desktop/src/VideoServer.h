#pragma once

#include <juce_core/juce_core.h>

#include <memory>
#include <optional>
#include <vector>

namespace trastazo
{
/** Da el vídeo a la ventana web por HTTP, solo en este ordenador y en una ruta al azar.
    Se usa desde el hilo de mensajes. Un solo hilo propio atiende todas las conexiones, y se para
    antes de cambiar nada: así no hacen falta cerrojos y, al volver, el archivo ya está cerrado. */
class VideoServer final : private juce::Thread
{
public:
    VideoServer();
    ~VideoServer() override;

    /** Da la dirección, que no cambia hasta stop(). Sin valor si no puede escuchar. */
    std::optional<juce::String> serve (const juce::File& file);

    /** Suelta el archivo, también si lo está mandando. Hasta otro serve(), responde 404. */
    void release();

    /** Deja de escuchar y corta lo que haya abierto. */
    void stop();

private:
    struct Connection;

    bool listen();
    void run() override;
    void waitForActivity() const;
    void acceptConnection();
    bool advance (Connection& connection) const;
    void respond (Connection& connection, const juce::String& request) const;

    juce::StreamingSocket listener;
    juce::String host, path; // «127.0.0.1:1234» y «/ruta»
    std::optional<juce::File> video;
    std::vector<std::unique_ptr<Connection>> connections;
};
}
