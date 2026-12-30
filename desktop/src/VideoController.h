#pragma once

#include "OutputTap.h"
#include "SoundConverter.h"
#include "VideoFile.h"
#include "VideoProtocol.h"
#include "VideoServer.h"

#include <juce_core/juce_core.h>

#include <deque>
#include <functional>
#include <future>
#include <memory>
#include <optional>

namespace trastazo
{
/** El estado del vídeo: su sonido, su archivo y lo que se decide con él. Se usa solo desde el hilo de mensajes. */
class VideoController
{
public:
    struct Dependencies
    {
        OutputTap& tap;
        VideoFile& file; // tiene que durar hasta que acabe lo que esté en segundo plano
        VideoServer& server;
        /** Abre el diálogo de guardar y vuelve. Responde más tarde, sin valor si se cancela. */
        std::function<void (std::function<void (std::optional<juce::File>)> respond)> chooseDestination;
        /** Hace el trabajo en otro hilo. */
        std::function<void (std::function<void()> work)> runInBackground;
    };

    explicit VideoController (Dependencies);

    std::function<void (const VideoEvent&)> onEvent;

    void handle (const VideoCommand&);
    /** Se llama cada 60 ms: vacía la copia de la salida, manda el sonido y mira si ya se ha guardado el vídeo. */
    void tick();

private:
    struct Video
    {
        juce::int64 id;
        SoundConverter sound;
        bool isRecording = true; // si no, está por decidir
        bool hasFailed = false;
    };

    void apply (const ResetVideo&);
    void apply (const ArmVideo&);
    void apply (const StartVideo&);
    void apply (const WriteVideo&);
    void apply (const FinishVideo&);
    void apply (const SaveVideo&);
    void apply (const DiscardVideo&);

    /** El vídeo actual, si es ese y no se está moviendo. */
    Video* find (juce::int64 id);
    /** Deja de haber vídeo. Suelta el archivo, pero no lo borra. */
    void closeVideo();
    void moveTo (const juce::File& destination);
    void finishMoving();

    bool isRecording() const { return video.has_value() && video->isRecording; }
    void updateCopying();
    void collectSound();
    void sendSound (VideoSound);
    void send (const VideoEvent&);

    const Dependencies dependencies;

    bool isArmed = false;
    bool isCopying = false;
    /** Lo último que ha sonado sin grabar, por si la orden de empezar llega tarde. */
    std::deque<VideoSound> recentSound;

    std::optional<Video> video;
    /** Existe mientras se espera la respuesta del diálogo. La de uno anterior ya no lo encuentra. */
    std::shared_ptr<bool> dialog;
    /** Es válido mientras se mueve el vídeo. Dice si se ha podido. */
    std::future<bool> moving;

    JUCE_DECLARE_NON_COPYABLE (VideoController)
};
}
