#pragma once

#include "OutputTap.h"
#include "SoundConverter.h"
#include "VideoFile.h"
#include "VideoProtocol.h"
#include "VideoServer.h"

#include <juce_core/juce_core.h>

#include <functional>
#include <future>
#include <memory>
#include <optional>
#include <vector>

namespace trastazo
{
/** Lo que se contesta al cerrar la app con un vídeo sin guardar. */
enum class CloseChoice { save, discard, cancel };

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
        /** Abre la pregunta de cierre y vuelve. Responde más tarde. */
        std::function<void (std::function<void (CloseChoice)> respond)> askBeforeClosing;
        /** Cierra la app sin preguntar nada más. */
        std::function<void()> quit;
        /** Un reloj que no se para, para el plazo de la página. */
        std::function<double()> secondsNow;
    };

    explicit VideoController (Dependencies);

    std::function<void (const VideoEvent&)> onEvent;

    void handle (const VideoCommand&);
    /** Quieren cerrar la app: se cierra ya, más tarde o nunca, según lo que haya pendiente. */
    void requestClose();
    /** Se llama cada 60 ms: vacía la copia de la salida, manda el sonido y mira si ya se ha guardado el vídeo
        o si la página tarda demasiado en terminarlo, y borra lo descartado que no se dejó borrar. */
    void tick();

private:
    struct Video
    {
        juce::int64 id;
        SoundConverter sound;
        bool isRecording = true; // si no, está por decidir
        bool hasContent = false;
        bool isMissingData = false; // le falta algún trozo, y así un MP4 no se puede abrir
        std::optional<VideoFailure> failure = std::nullopt; // el primero, que es del que se avisa
    };

    /** En qué punto está el cierre de la app. */
    enum class Closing
    {
        none,
        asking,
        finishing, // se espera a que la página termine el vídeo
        saving     // se espera al diálogo de guardar o a que se mueva el vídeo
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
    void chooseDestination();
    void moveTo (const juce::File& destination);
    void finishMoving();
    void closeWith (CloseChoice);
    void giveUpFinishing();
    /** Cierra la app, tras un último intento de borrar lo descartado. */
    void quit();

    bool isRecording() const { return video.has_value() && video->isRecording; }
    bool isSaving() const { return dialog != nullptr || moving.valid(); }
    void updateCopying();
    /** Pasa lo copiado a `recentSound`, sin quitar nada. */
    void keepSound();
    /** Manda lo copiado si se está grabando; si no, guarda solo lo último. */
    void collectSound();
    /** Junta los trozos seguidos, para no mandar un aviso por cada bloque de audio. */
    void sendSound (std::vector<VideoSound>);
    void send (const VideoEvent&);

    const Dependencies dependencies;

    bool isArmed = false;
    bool isCopying = false;
    /** Lo último que ha sonado sin grabar, por si la orden de empezar llega tarde. */
    std::vector<VideoSound> recentSound;
    /** Cuándo llegó lo último de `recentSound`, según `secondsNow`. */
    double lastSoundAt = 0.0;

    std::optional<Video> video;
    /** Existe mientras se espera la respuesta del diálogo. La de uno anterior ya no lo encuentra. */
    std::shared_ptr<bool> dialog;
    /** Es válido mientras se mueve el vídeo. Dice si se ha podido. */
    std::future<bool> moving;

    Closing closing = Closing::none;
    /** Hasta cuándo se espera a la página, según `secondsNow`. */
    double finishDeadline = 0.0;

    JUCE_DECLARE_NON_COPYABLE (VideoController)
};
}
