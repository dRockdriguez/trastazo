#include "OutputTap.h"
#include "VideoController.h"
#include "VideoFile.h"
#include "VideoProtocol.h"
#include "VideoServer.h"

#include <juce_core/juce_core.h>

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <functional>
#include <memory>
#include <optional>
#include <utility>
#include <variant>
#include <vector>

// Las órdenes de la página, con la copia de la salida, el archivo y el servidor de verdad. Son falsos
// el diálogo de guardar, la pregunta de cierre, el fallo del disco y lo que se hace en segundo plano, que aquí se hace cuando
// lo dice el test. Las horas las pone el test: no se espera a nada.
//
// VideoController, solo desde el hilo de mensajes:
//   Dependencies { OutputTap& tap; VideoFile& file; VideoServer& server; chooseDestination; runInBackground;
//                  askBeforeClosing; quit; secondsNow; }
//     chooseDestination (respuesta)  Abre el diálogo y vuelve. Responde más tarde, sin valor si se cancela.
//     runInBackground (trabajo)      Lo hace en otro hilo. Que ha terminado se ve en el siguiente tick().
//     askBeforeClosing (respuesta)   Abre la pregunta y vuelve. Responde más tarde, con un CloseChoice: save, discard o cancel.
//     quit()                         Cierra la app sin preguntar nada más.
//     secondsNow()                   Un reloj que no se para, para el plazo de la página.
//   std::function<void (const VideoEvent&)> onEvent
//   void handle (const VideoCommand&)
//   void requestClose()              Quieren cerrar la app: llama a quit() ya, más tarde o nunca.
//   void tick()                      Cada 60 ms: vacía la copia de la salida y manda lo que toque.
//
// VideoEvent es un std::variant con los avisos de VideoProtocol.h.
namespace
{
using namespace trastazo;

constexpr double tickSeconds = 0.06;
constexpr int blockSize = 512;
/** La hora del motor alrededor de la que pasa todo. */
constexpr double noon = 1000.0;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }
juce::MemoryBlock text (const juce::String& characters) { return { characters.toRawUTF8(), characters.getNumBytesAsUTF8() }; }

//==============================================================================
/** El disco de verdad, que falla las veces que se le pida. `beforeWrite` y `beforeRename` corren justo antes de escribir y de mover el vídeo. */
class TestDisk final : public VideoStorage
{
public:
    void failNextWrites (int count, VideoFailure reason) { failuresLeft = count; failure = reason; }

    std::optional<VideoFailure> write (const juce::File& file, juce::int64 position, const void* data, std::size_t size) override
    {
        if (beforeWrite)
            beforeWrite();
        if (failuresLeft > 0)
        {
            --failuresLeft;
            return failure;
        }
        return disk.write (file, position, data, size);
    }

    bool rename (const juce::File& from, const juce::File& to) override
    {
        if (beforeRename)
            beforeRename();
        return disk.rename (from, to);
    }

    bool copy (const juce::File& from, const juce::File& to) override { return disk.copy (from, to); }

    bool remove (const juce::File& file) override { return ! isInUse && disk.remove (file); }

    /** Otro programa tiene abiertos los archivos y no se pueden borrar. */
    bool isInUse = false;
    std::function<void()> beforeWrite, beforeRename;

private:
    DiskStorage disk;
    int failuresLeft = 0;
    VideoFailure failure = VideoFailure::writeFailed;
};

struct Folders
{
    Folders() { destination.createDirectory(); }
    ~Folders() { root.deleteRecursively(); }

    const juce::File root = juce::File::getSpecialLocation (juce::File::tempDirectory)
                                .getChildFile ("trastazo-tests-" + juce::Uuid().toString());
    const juce::File video = root.getChildFile ("video");
    const juce::File destination = root.getChildFile (utf8 ("Vídeos"));
};

struct Page
{
    int status = 0; // 0 si no hay nadie escuchando
    juce::String body;
};

/** Pide el vídeo como la ventana web. El plazo solo sirve para no quedarse esperando si algo falla. */
Page open (const juce::String& url)
{
    constexpr int timeoutMs = 3000;
    const auto host = url.fromFirstOccurrenceOf ("http://", false, false).upToFirstOccurrenceOf ("/", false, false);
    juce::StreamingSocket socket;
    if (! socket.connect ("127.0.0.1", host.fromFirstOccurrenceOf (":", false, false).getIntValue(), timeoutMs))
        return {};

    const auto request = "GET " + url.fromFirstOccurrenceOf (host, false, false) + " HTTP/1.1\r\nHost: " + host + "\r\nConnection: close\r\n\r\n";
    socket.write (request.toRawUTF8(), static_cast<int> (request.getNumBytesAsUTF8()));

    juce::MemoryOutputStream received;
    char buffer[4096];
    while (socket.waitUntilReady (true, timeoutMs) == 1)
    {
        const auto count = socket.read (buffer, sizeof (buffer), false);
        if (count <= 0)
            break;
        received.write (buffer, static_cast<std::size_t> (count));
    }
    const auto response = received.toUTF8();
    return { response.fromFirstOccurrenceOf (" ", false, false).getIntValue(), response.fromFirstOccurrenceOf ("\r\n\r\n", false, false) };
}

/** El controlador con todo lo que usa. */
struct Rig
{
    Rig()
    {
        controller.onEvent = [this] (const VideoEvent& event)
        {
            // El vídeo tiene que poderse ver en cuanto se dice que está listo.
            if (const auto* ready = std::get_if<VideoReady> (&event))
                seenWhenReady = open (ready->url).body;
            events.push_back (event);
        };
    }

    void arm (bool on = true) { controller.handle (ArmVideo { on }); }
    void start (juce::int64 id, double from = noon) { controller.handle (StartVideo { id, from }); }
    void write (juce::int64 id, juce::int64 position, const juce::String& data) { controller.handle (WriteVideo { id, position, text (data) }); }
    void finish (juce::int64 id) { controller.handle (FinishVideo { id }); }
    void save (juce::int64 id) { controller.handle (SaveVideo { id }); }
    void discard (juce::int64 id) { controller.handle (DiscardVideo { id }); }

    /** Graba un vídeo con ese contenido y lo deja por decidir. */
    void record (juce::int64 id, const juce::String& content)
    {
        start (id);
        write (id, 0, content);
        finish (id);
    }

    /** Contesta al último diálogo abierto. */
    void answer (std::optional<juce::File> chosen)
    {
        if (! dialogs.empty())
            dialogs.back() (std::move (chosen));
    }

    /** Contesta a la última pregunta de cierre. */
    void decide (CloseChoice choice)
    {
        if (! questions.empty())
            questions.back() (choice);
        controller.tick();
    }

    void close()
    {
        controller.requestClose();
        controller.tick();
    }

    /** Hace lo que estaba en segundo plano, sin que el controlador lo sepa aún. */
    void runBackground()
    {
        for (const auto& work : std::exchange (background, {}))
            work();
    }

    void finishBackground()
    {
        runBackground();
        controller.tick();
    }

    template <typename Event>
    std::vector<Event> all() const
    {
        std::vector<Event> found;
        for (const auto& event : events)
            if (const auto* match = std::get_if<Event> (&event))
                found.push_back (*match);
        return found;
    }

    template <typename Event>
    int count (juce::int64 id) const
    {
        const auto found = all<Event>();
        return static_cast<int> (std::count_if (found.begin(), found.end(), [id] (const auto& event) { return event.id == id; }));
    }

    juce::String url() const
    {
        const auto ready = all<VideoReady>();
        return ready.empty() ? juce::String() : ready.back().url;
    }

    int filesLeft() const { return folders.video.getNumberOfChildFiles (juce::File::findFilesAndDirectories); }

    const Folders folders;
    TestDisk disk;
    OutputTap tap;
    VideoFile file { folders.video, disk };
    VideoServer server;
    std::vector<std::function<void (std::optional<juce::File>)>> dialogs;
    std::vector<std::function<void()>> background;
    std::vector<std::function<void (CloseChoice)>> questions;
    int quits = 0;
    int filesWhenQuitting = -1;
    double seconds = 0.0; // la del plazo, no la del audio
    std::vector<VideoEvent> events;
    juce::String seenWhenReady;
    VideoController controller { { tap, file, server,
                                   [this] (std::function<void (std::optional<juce::File>)> respond) { dialogs.push_back (std::move (respond)); },
                                   [this] (std::function<void()> work) { background.push_back (std::move (work)); },
                                   [this] (std::function<void (CloseChoice)> respond) { questions.push_back (std::move (respond)); },
                                   [this]
                                   {
                                       ++quits;
                                       filesWhenQuitting = filesLeft();
                                   },
                                   [this] { return seconds; } } };
};

//==============================================================================
struct Frame { float left, right; };
/** Lo que suena, según la hora y el número de muestra desde que se abrió el aparato. */
using Signal = std::function<Frame (double seconds, int sample)>;

/** Cada muestra es distinta y exacta: 1, 2, 3... Por la derecha, en negativo. */
Frame numbered (double, int sample) { return { static_cast<float> (sample + 1), static_cast<float> (-sample - 1) }; }

constexpr double leftPitch = 440.0, rightPitch = 330.0;

/** Una nota en cada lado, atada a la hora: sigue igual aunque cambie el aparato. */
Frame tones (double seconds, int)
{
    const auto wave = [&] (double pitch) { return static_cast<float> (0.5 * std::sin (juce::MathConstants<double>::twoPi * pitch * (seconds - noon))); };
    return { wave (leftPitch), wave (rightPitch) };
}

/** Un aparato de salida: llena la copia y deja que el controlador la vacíe cada 60 ms. */
class Device
{
public:
    Device (Rig& rigToUse, double sampleRate, double firstSample, Signal signalToPlay, int samplesPerBlock = blockSize)
        : rig (rigToUse), rate (sampleRate), start (firstSample), signal (std::move (signalToPlay)), block (samplesPerBlock)
    {
        rig.tap.prepare (rate);
    }

    /** Copia bloques hasta esa hora. Sin `ticking`, nadie los recoge. */
    void playUntil (double end, bool ticking = true)
    {
        std::vector<float> left (static_cast<std::size_t> (block)), right (left);
        while (now() < end - 1.0e-9)
        {
            for (std::size_t i = 0; i < left.size(); ++i)
            {
                const auto sample = played + static_cast<int> (i);
                const auto frame = signal (start + sample / rate, sample);
                left[i] = frame.left;
                right[i] = frame.right;
            }
            rig.tap.push (left.data(), right.data(), block, now());
            played += block;
            sinceTick += block / rate;
            if (ticking && sinceTick >= tickSeconds)
                tick();
        }
        if (ticking)
            tick();
    }

    /** La hora de la próxima muestra. */
    double now() const { return start + played / rate; }

    /** Las muestras hasta esa hora se pierden. */
    void skipUntil (double seconds) { played = juce::roundToInt ((seconds - start) * rate); }

private:
    void tick()
    {
        sinceTick = 0.0;
        rig.controller.tick();
    }

    Rig& rig;
    const double rate, start;
    const Signal signal;
    const int block;
    int played = 0;
    double sinceTick = 0.0;
};

/** El sonido del vídeo, colocado como lo coloca la página (createSoundTimes): silencio en los huecos y
    sin lo repetido. Un hueco o un recorte de una sola muestra entre dos trozos ya es un chasquido. */
struct Track
{
    Track (const std::vector<VideoSound>& sounds, double from)
    {
        for (const auto& sound : sounds)
        {
            if (juce::exactlyEqual (rate, 0.0))
                rate = sound.sampleRate;
            if (! juce::exactlyEqual (rate, sound.sampleRate))
                problem = "la frecuencia cambia a mitad";
            if (sound.samples.empty() || sound.samples.size() % 2 != 0)
                problem = utf8 ("un trozo vacío o sin los dos canales");

            const auto count = static_cast<juce::int64> (sound.samples.size() / 2);
            const auto first = static_cast<juce::int64> (std::llround ((sound.seconds - from) * rate));
            if (first + count <= 0)
                problem = utf8 ("un trozo entero de antes de empezar");
            const auto written = size();
            const auto begin = std::max (first, written);
            if (first + count <= begin)
                continue;

            if (begin > written)
                gaps.push_back (static_cast<double> (begin - written) / rate);
            if (written > 0)
                trimmed += static_cast<int> (begin - first);
            left.resize (static_cast<std::size_t> (begin), 0.0f);
            right.resize (static_cast<std::size_t> (begin), 0.0f);
            for (auto i = static_cast<std::size_t> (begin - first); i < static_cast<std::size_t> (count); ++i)
            {
                left.push_back (sound.samples[2 * i]);
                right.push_back (sound.samples[2 * i + 1]);
            }
        }
        if (! sounds.empty() && ! juce::exactlyEqual (rate, 48000.0))
            problem = "sale a " + juce::String (rate) + " Hz";
    }

    juce::int64 size() const { return static_cast<juce::int64> (left.size()); }
    double seconds() const { return size() == 0 ? 0.0 : static_cast<double> (size()) / rate; }

    double rate = 0.0;
    std::vector<float> left, right;
    std::vector<double> gaps; // en segundos, también el del principio
    int trimmed = 0;
    juce::String problem;
};

/** Cuánto se aparta de una nota pura. Un salto de una muestra se nota; un retraso fijo, no. */
double roughness (const std::vector<float>& samples, double rate, double pitch, double from, double to)
{
    const auto twice = 2.0 * std::cos (juce::MathConstants<double>::twoPi * pitch / rate);
    const auto end = std::min (static_cast<std::size_t> (to * rate), samples.size() - 1);
    double worst = 0.0;
    for (auto i = static_cast<std::size_t> (from * rate) + 1; i < end; ++i)
        worst = std::max (worst, std::abs (static_cast<double> (samples[i - 1]) + samples[i + 1] - twice * samples[i]));
    return worst;
}

struct Tone { double delay, level; };

/** El retraso de una nota, en segundos, y su nivel, medidos en un segundo. */
Tone measure (const std::vector<float>& samples, double rate, double pitch, double from)
{
    double sine = 0.0, cosine = 0.0;
    const auto first = static_cast<std::size_t> (std::llround (from * rate));
    const auto count = static_cast<std::size_t> (rate);
    for (std::size_t i = first; i < first + count && i < samples.size(); ++i)
    {
        const auto angle = juce::MathConstants<double>::twoPi * pitch * static_cast<double> (i) / rate;
        sine += samples[i] * std::sin (angle);
        cosine += samples[i] * std::cos (angle);
    }
    return { std::atan2 (-cosine, sine) / (juce::MathConstants<double>::twoPi * pitch),
             2.0 * std::hypot (sine, cosine) / static_cast<double> (count) };
}

//==============================================================================
class VideoControllerTests final : public juce::UnitTest
{
public:
    VideoControllerTests() : juce::UnitTest ("VideoController", "trastazo") {}

    void runTest() override
    {
        testArming();
        testSoundFromTheStart();
        testUnplugged();
        testSoundUntilTheEnd();
        testLeftovers();
        testSmallBlocks();
        testConversion();
        testDeviceChanges();
        testFiveMinutes();
        testFile();
        testFailures();
        testNothingWritten();
        testSaving();
        testDiscarding();
        testFilesInUse();
        testReset();
        testOutOfOrder();
        testClosing();
        testSavingWhenClosing();
        testClosingWhileChoosing();
        testClosingWhileMoving();
    }

private:
    void testArming()
    {
        beginTest (utf8 ("Botón apagado: no se copia el sonido ni se manda nada; al encenderlo se copia, y al apagarlo deja de copiarse"));
        Rig rig;
        Device device (rig, 48000.0, noon, numbered);
        const auto copies = [&]
        {
            device.playUntil (device.now() + 0.1, false);
            return ! rig.tap.take().empty();
        };

        expect (! copies(), "Copia antes de encenderlo");
        rig.arm();
        expect (copies(), "No copia encendido");
        rig.arm (false);
        expect (! copies(), "Copia apagado");

        rig.arm();
        device.playUntil (device.now() + 1.0);
        expect (rig.events.empty(), "Manda algo sin estar grabando");
        expectEquals (rig.filesLeft(), 0, "Crea un archivo sin estar grabando");
    }

    void testSoundFromTheStart()
    {
        beginTest (utf8 ("Igual que la salida: las mismas muestras desde `from`, sin perder ninguna, aunque `start` llegue 300 ms tarde"));
        for (const auto late : { 0.0, 0.3 })
        {
            Rig rig;
            rig.arm();
            Device device (rig, 48000.0, noon - 3.0, numbered);
            device.playUntil (noon + late);
            rig.start (1);
            device.playUntil (noon + 2.0);

            const Track track (rig.all<VideoSound>(), noon);
            const auto setting = juce::String (late) + " s tarde";
            expect (track.problem.isEmpty(), track.problem + ", " + setting);
            expectNumbered (track, 3 * 48000, 2 * 48000, setting);
        }

        beginTest (utf8 ("Si reservar el sitio en el disco tarda, no falta nada del sonido desde `from`, ni de antes ni de mientras tanto"));
        {
            Rig rig;
            rig.arm();
            Device device (rig, 48000.0, noon - 1.0, numbered);
            device.playUntil (noon);
            device.playUntil (noon + 1.2, false); // la orden llega tarde y sin ningún tick
            rig.disk.beforeWrite = [&] { device.playUntil (noon + 2.7, false); };
            rig.start (1);
            rig.disk.beforeWrite = nullptr;
            device.playUntil (noon + 3.0);

            const Track track (rig.all<VideoSound>(), noon);
            expect (track.problem.isEmpty(), track.problem);
            expectNumbered (track, 48000, 3 * 48000, "con el disco lento");
        }

        beginTest (utf8 ("Solo guarda unos cientos de milisegundos: si `start` pide sonido más antiguo, no lo hay"));
        {
            Rig rig;
            rig.arm();
            Device device (rig, 48000.0, noon, numbered);
            device.playUntil (noon + 10.0);
            rig.start (1);
            device.playUntil (noon + 10.1);

            const auto sounds = rig.all<VideoSound>();
            expect (! sounds.empty(), "No manda sonido");
            if (! sounds.empty())
            {
                expect (sounds.front().seconds <= noon + 9.7, "Guarda menos de 300 ms");
                expect (sounds.front().seconds >= noon + 9.0, utf8 ("Guarda más de un segundo"));
            }
        }
    }

    void testUnplugged()
    {
        beginTest (utf8 ("Al desenchufar el aparato, lo último que sonó deja de guardarse aunque no llegue nada nuevo"));
        for (const auto waited : { 0.3, 0.6 })
        {
            Rig rig;
            rig.arm();
            Device device (rig, 48000.0, noon, numbered);
            device.playUntil (noon + 0.3);
            rig.seconds += waited;
            rig.controller.tick();
            rig.start (1);
            expect (rig.all<VideoSound>().empty() == (waited > 0.5), "A los " + juce::String (waited) + " s");
        }
    }

    void testSoundUntilTheEnd()
    {
        beginTest (utf8 ("El sonido se manda hasta `finish`, aunque el botón se apague antes; después, no se copia"));
        {
            Rig rig;
            rig.arm();
            Device device (rig, 48000.0, noon - 1.0, numbered);
            device.playUntil (noon);
            rig.start (1);
            device.playUntil (noon + 1.0);
            rig.arm (false);
            device.playUntil (noon + 2.0);

            const Track track (rig.all<VideoSound>(), noon);
            expect (track.problem.isEmpty(), track.problem);
            expectNumbered (track, 48000, 96000, utf8 ("al apagar el botón"));

            rig.write (1, 0, "video");
            rig.finish (1);
            expectNoMoreSound (rig, device);
            device.playUntil (device.now() + 0.1, false);
            expect (rig.tap.take().empty(), utf8 ("Sigue copiando después de terminar, con el botón apagado"));
        }

        beginTest (utf8 ("Con el botón encendido, después de `finish` no se manda sonido y la siguiente grabación lleva el suyo"));
        {
            Rig rig;
            rig.arm();
            Device device (rig, 48000.0, noon - 1.0, numbered);
            device.playUntil (noon);
            rig.record (1, "uno");
            expectNoMoreSound (rig, device);
            rig.discard (1);
            expectNoMoreSound (rig, device);

            const auto from = device.now();
            device.playUntil (from + 0.3);
            rig.events.clear();
            rig.start (2, from);
            device.playUntil (from + 1.0);
            const Track track (rig.all<VideoSound>(), from);
            expect (track.problem.isEmpty(), track.problem);
            expectNumbered (track, juce::roundToInt ((from - noon + 1.0) * 48000.0), 48000, "la segunda");
        }

        beginTest (utf8 ("Sin salida de audio no se manda sonido, y el vídeo se graba igual"));
        {
            Rig rig;
            rig.arm();
            for (int i = 0; i < 20; ++i)
                rig.controller.tick();
            rig.start (1);
            for (int i = 0; i < 20; ++i)
                rig.controller.tick();
            rig.write (1, 0, "mudo");
            rig.finish (1);
            expect (rig.all<VideoSound>().empty(), "Manda sonido sin salida");
            expectWatchable (rig, "mudo");
        }
    }

    void testLeftovers()
    {
        beginTest (utf8 ("Lo que se copió antes de volver a encender el botón no se manda, lo haya recogido ya o no"));
        for (const auto afterRecording : { false, true })
            for (const auto collected : { false, true })
            {
                Rig rig;
                rig.arm();
                Device device (rig, 48000.0, noon, numbered);
                if (afterRecording)
                {
                    rig.start (1);
                    device.playUntil (noon + 0.1, collected);
                    rig.discard (1);
                }
                device.playUntil (noon + 0.2, collected);
                rig.arm (false);
                device.playUntil (noon + 0.25, false); // apagado: esto no se copia
                rig.arm();
                const auto armedAt = device.now();
                rig.events.clear();
                rig.start (2, noon);
                device.playUntil (noon + 0.5);

                const auto sounds = rig.all<VideoSound>();
                const juce::String setting (juce::String (afterRecording ? utf8 ("después de grabar") : "sin grabar")
                                         + (collected ? ", ya recogido" : ", sin recoger"));
                expect (! sounds.empty(), "No manda sonido " + setting);
                if (! sounds.empty())
                    expectWithinAbsoluteError (sounds.front().seconds, armedAt, 1.0e-6, "Manda sonido de antes, " + setting);
            }
    }

    void testSmallBlocks()
    {
        constexpr int smallBlock = 64;
        // Unos 100 ms, con margen para el último bloque.
        constexpr double longestSound = 0.11;
        const auto secondsOf = [] (const VideoSound& sound) { return static_cast<double> (sound.samples.size() / 2) / sound.sampleRate; };

        beginTest (utf8 ("Con bloques de 64 muestras, los trozos seguidos se juntan en un solo aviso por cada tick, sin perder ni mover ninguna muestra"));
        for (const auto rate : { 44100.0, 48000.0, 96000.0 })
        {
            Rig rig;
            rig.arm();
            const auto converted = ! juce::exactlyEqual (rate, 48000.0);
            Device device (rig, rate, noon - 1.0, converted ? Signal (tones) : Signal (numbered), smallBlock);
            device.playUntil (noon);
            rig.start (1);
            const auto setting = juce::String (rate) + " Hz";
            constexpr int ticks = 40;
            int wrongTicks = 0;
            for (int i = 0; i < ticks; ++i)
            {
                device.playUntil (device.now() + tickSeconds, false);
                const auto before = rig.all<VideoSound>().size();
                rig.controller.tick();
                if (rig.all<VideoSound>().size() != before + 1)
                    ++wrongTicks;
            }
            expectEquals (wrongTicks, 0, utf8 ("Ticks que no mandan un solo aviso, de 40, ") + setting + ". Avisos en total: " + juce::String (rig.all<VideoSound>().size()));

            const Track track (rig.all<VideoSound>(), noon);
            expect (track.problem.isEmpty(), track.problem + ", " + setting);
            expect (track.gaps.empty(), "Hay huecos, " + setting);
            expectEquals (track.trimmed, 0, "Trozos que se pisan, " + setting);
            if (converted)
                expectTones (track, 0.02, 2.3, setting);
            else
                expectNumbered (track, juce::roundToInt (rate), juce::roundToInt ((device.now() - noon) * rate), setting);
        }

        beginTest (utf8 ("Lo acumulado, al empezar o si un tick llega tarde, sale en avisos de unos 100 ms como mucho"));
        {
            Rig rig;
            rig.arm();
            Device device (rig, 48000.0, noon - 1.0, numbered, smallBlock);
            device.playUntil (noon + 0.3);
            rig.start (1);
            const auto atStart = static_cast<int> (rig.all<VideoSound>().size());
            // Medio segundo guardado, en trozos de un tick.
            expect (atStart >= 3 && atStart <= 12, "Al empezar manda " + juce::String (atStart) + " avisos");

            device.playUntil (noon + 1.3, false);
            rig.controller.tick();
            const auto late = static_cast<int> (rig.all<VideoSound>().size()) - atStart;
            expect (late >= 9 && late <= 20, "Un segundo de retraso sale en " + juce::String (late) + " avisos");

            for (const auto& sound : rig.all<VideoSound>())
                if (secondsOf (sound) > longestSound)
                {
                    expect (false, "Un aviso dura " + juce::String (secondsOf (sound)) + " s");
                    break;
                }
            const Track track (rig.all<VideoSound>(), noon);
            expect (track.problem.isEmpty(), track.problem);
            expectNumbered (track, 48000, juce::roundToInt (1.3 * 48000.0), "con retraso");
        }

        beginTest (utf8 ("Un bloque perdido entre dos trozos no se junta: son dos avisos, y lo de después sigue a su hora"));
        {
            Rig rig;
            rig.arm();
            Device device (rig, 48000.0, noon, numbered, smallBlock);
            rig.start (1);
            device.playUntil (noon + 0.02, false);
            const auto lostFrom = device.now();
            device.skipUntil (lostFrom + smallBlock / 48000.0);
            const auto resumedAt = device.now();
            device.playUntil (noon + 0.05, false);
            rig.controller.tick();

            const auto sounds = rig.all<VideoSound>();
            expectEquals (static_cast<int> (sounds.size()), 2);
            if (sounds.size() == 2)
                expectWithinAbsoluteError (sounds[1].seconds, resumedAt, 1.0e-6);
            const Track track (sounds, noon);
            expect (track.problem.isEmpty(), track.problem);
            expectEquals (static_cast<int> (track.gaps.size()), 1, "Tiene que haber un solo hueco");
            const auto resumed = static_cast<std::size_t> (juce::roundToInt ((resumedAt - noon) * 48000.0));
            expect (track.left.size() > resumed && juce::exactlyEqual (track.left[resumed], static_cast<float> (resumed + 1)),
                    utf8 ("Lo de después del hueco no está a su hora"));
        }

        beginTest (utf8 ("Al cambiar la frecuencia entre dos ticks, lo de antes y lo de después no se juntan"));
        {
            Rig rig;
            rig.arm();
            Device before (rig, 48000.0, noon, tones, smallBlock);
            rig.start (1);
            before.playUntil (noon + 1.5);
            before.playUntil (noon + 1.53, false);
            Device after (rig, 44100.0, before.now(), tones, smallBlock);
            after.playUntil (after.now() + 0.03, false);
            rig.controller.tick();
            after.playUntil (noon + 3.0);

            const Track track (rig.all<VideoSound>(), noon);
            expect (track.problem.isEmpty(), track.problem);
            expect (track.gaps.empty(), "Hay huecos: el sonido de un aparato va con la frecuencia del otro");
            expectTones (track, 0.02, 1.5, "antes");
            expectTones (track, 1.535, 2.9, utf8 ("después"));
        }
    }

    void testConversion()
    {
        beginTest (utf8 ("Con cualquier otra frecuencia, el sonido sale a 48000 Hz, a su hora y sin saltos entre trozos"));
        for (const auto rate : { 16000.0, 44100.0, 88200.0, 96000.0, 192000.0 })
        {
            Rig rig;
            rig.arm();
            Device device (rig, rate, noon - 1.024, tones);
            device.playUntil (noon + 0.3);
            rig.start (1);
            device.playUntil (noon + 5.0);

            const Track track (rig.all<VideoSound>(), noon);
            const auto setting = juce::String (rate) + " Hz";
            expect (track.problem.isEmpty(), track.problem + ", " + setting);
            expect (track.seconds() >= 4.98, "Falta sonido al final, " + setting);
            expect (track.gaps.empty() || (track.gaps.size() == 1 && track.gaps[0] < 0.002), "Huecos entre trozos, " + setting);
            expectEquals (track.trimmed, 0, "Trozos que se pisan, " + setting);
            expectTones (track, 0.02, 4.9, setting);
        }

        beginTest (utf8 ("Si se pierde un trozo mientras se convierte, lo de después sigue a su hora"));
        {
            Rig rig;
            rig.arm();
            Device device (rig, 96000.0, noon - 1.024, tones);
            device.playUntil (noon);
            rig.start (1);
            device.playUntil (noon + 2.0);
            const auto lostFrom = device.now();
            device.skipUntil (noon + 2.5);
            device.playUntil (noon + 5.0);

            const Track track (rig.all<VideoSound>(), noon);
            expect (track.problem.isEmpty(), track.problem);
            expectGap (track, noon + 2.5 - lostFrom);
            expectTones (track, 0.02, 1.9, "antes del hueco");
            expectTones (track, 2.55, 4.9, utf8 ("después del hueco"));
        }
    }

    void testDeviceChanges()
    {
        beginTest (utf8 ("Al cambiar de aparato a mitad, el sonido sigue a 48000 Hz y a su hora, y al volver a un aparato de 48000 son las mismas muestras"));
        for (const auto first : { 44100.0, 48000.0 })
            for (const auto second : { 44100.0, 48000.0, 96000.0 })
            {
                Rig rig;
                rig.arm();
                Device before (rig, first, noon - 1.0, tones);
                before.playUntil (noon);
                rig.start (1);
                before.playUntil (noon + 2.0);
                Device other (rig, second, noon + 2.5, tones);
                other.playUntil (noon + 5.0);
                const auto unchanged = juce::exactlyEqual (first, 48000.0);
                Device back (rig, first, noon + 5.5, unchanged ? Signal (numbered) : Signal (tones));
                back.playUntil (noon + 7.0);
                rig.write (1, 0, "video");
                rig.finish (1);

                const auto setting = juce::String (first) + " y " + juce::String (second) + " Hz";
                const Track track (rig.all<VideoSound>(), noon);
                expect (track.problem.isEmpty(), track.problem + ", " + setting);
                expectEquals (static_cast<int> (track.gaps.size()), 2, "Solo hay silencio entre un aparato y otro, " + setting);
                expectTones (track, 0.02, 1.95, setting + ", antes");
                expectTones (track, 2.55, 4.95, setting + utf8 (", después"));
                constexpr std::size_t returned = 55 * 4800;
                if (unchanged)
                    expect (track.left.size() > returned + 1000
                                && juce::exactlyEqual (track.left[returned], 1.0f)
                                && juce::exactlyEqual (track.right[returned + 999], -1000.0f),
                            "Al volver, no son las muestras de la salida, " + setting);
                else
                    expectTones (track, 5.55, 6.95, setting + ", al volver");
                expectWatchable (rig, "video");
            }

        beginTest (utf8 ("Si el aparato nuevo empieza un poco antes de donde acabó el anterior, no se rompe nada"));
        {
            Rig rig;
            rig.arm();
            Device before (rig, 48000.0, noon - 1.0, tones);
            before.playUntil (noon);
            rig.start (1);
            before.playUntil (noon + 2.0);
            Device after (rig, 96000.0, before.now() - 0.01, tones);
            after.playUntil (noon + 4.0);

            const Track track (rig.all<VideoSound>(), noon);
            expect (track.problem.isEmpty(), track.problem);
            expect (track.gaps.empty(), "Hay huecos");
            expectTones (track, 0.02, 1.9, "antes");
            expectTones (track, 2.1, 3.9, utf8 ("después"));
        }

        beginTest (utf8 ("Al cambiar de aparato justo antes de empezar, la frecuencia es una sola"));
        {
            Rig rig;
            rig.arm();
            Device before (rig, 44100.0, noon - 1.0, tones);
            before.playUntil (noon + 0.1);
            Device after (rig, 48000.0, noon + 0.15, tones);
            after.playUntil (noon + 0.3);
            rig.start (1);
            after.playUntil (noon + 2.0);

            const Track track (rig.all<VideoSound>(), noon);
            expect (track.problem.isEmpty(), track.problem);
            expect (track.seconds() >= 1.98, "Falta sonido");
            expectTones (track, 0.2, 1.9, utf8 ("después"));
        }

        beginTest (utf8 ("Si se empieza sin salida y luego se enchufa una de 44100, el sonido sale a 48000"));
        {
            Rig rig;
            rig.arm();
            rig.start (1);
            for (int i = 0; i < 30; ++i)
                rig.controller.tick();
            Device device (rig, 44100.0, noon + 2.0, tones);
            device.playUntil (noon + 4.0);

            const Track track (rig.all<VideoSound>(), noon);
            expect (track.problem.isEmpty(), track.problem);
            expectTones (track, 2.05, 3.9, "al enchufarla");
        }
    }

    void testFiveMinutes()
    {
        beginTest (utf8 ("Cinco minutos convirtiendo: un clic cada 10 segundos sigue a su hora, sin huecos ni recortes"));
        Rig rig;
        rig.arm();
        Device before (rig, 48000.0, noon - 0.512, [] (double, int) { return Frame { 0.0f, 0.0f }; });
        before.playUntil (noon);
        rig.start (1);

        // Un clic de 2 ms, centrado en cada decena de segundos.
        Device after (rig, 44100.0, before.now(), [] (double seconds, int)
        {
            const auto distance = std::remainder (seconds - noon, 10.0);
            if (std::abs (distance) >= 0.001)
                return Frame { 0.0f, 0.0f };
            const auto level = static_cast<float> (0.5 + 0.5 * std::cos (juce::MathConstants<double>::pi * distance / 0.001));
            return Frame { level, level };
        });
        after.playUntil (noon + 300.5);

        const Track track (rig.all<VideoSound>(), noon);
        expect (track.problem.isEmpty(), track.problem);
        expect (track.gaps.empty(), "Hay " + juce::String (track.gaps.size()) + " huecos");
        // Al cambiar de frecuencia se puede recortar alguna muestra; entre trozos, no.
        expect (track.trimmed <= 2, "Se recortan " + juce::String (track.trimmed) + " muestras");
        for (int second = 10; second <= 300; second += 10)
        {
            const auto heard = clickNear (track, second);
            expect (heard.has_value() && std::abs (*heard - second) < 0.001,
                    "El clic del segundo " + juce::String (second) + (heard.has_value() ? " suena en " + juce::String (*heard, 4) : juce::String (" no suena")));
        }
    }

    void testFile()
    {
        beginTest (utf8 ("Cada trozo se escribe en su posición y se contesta con `written`; `ready` llega solo al terminar, con todo escrito y la dirección para verlo"));
        Rig rig;
        rig.arm();
        rig.start (7);
        expect (rig.events.empty(), utf8 ("Avisa de algo al empezar"));
        rig.write (7, 0, "cabecera----");
        rig.write (7, 12, "imagen");
        rig.write (7, 8, "1234");
        for (int i = 0; i < 10; ++i)
            rig.controller.tick();

        std::vector<juce::int64> positions;
        for (const auto& written : rig.all<VideoWritten>())
        {
            expectEquals (written.id, juce::int64 { 7 });
            positions.push_back (written.position);
        }
        expect (positions == std::vector<juce::int64> { 0, 12, 8 }, "No contesta a cada trozo una vez y en orden");
        expect (rig.all<VideoReady>().empty(), "Listo antes de terminar");

        rig.finish (7);
        expectEquals (rig.count<VideoReady> (7), 1);
        expectEquals (rig.seenWhenReady, juce::String ("cabecera1234imagen"), utf8 ("Al decir que está listo, no se ve entero"));
        expectWatchable (rig, "cabecera1234imagen");
        expectEquals (static_cast<int> (rig.events.size()), 4, "Sobran avisos");
    }

    void testFailures()
    {
        beginTest (utf8 ("Se llena el disco: avisa una sola vez, sigue admitiendo el cierre y lo escrito se puede ver"));
        {
            Rig rig;
            rig.arm();
            rig.start (1);
            rig.write (1, 0, "antes ");
            rig.disk.failNextWrites (1, VideoFailure::diskFull); // al soltar la reserva, cabe
            rig.write (1, 6, "lleno ");
            expectFailedOnce (rig, 1, VideoFailure::diskFull);
            expectEquals (rig.count<VideoWritten> (1), 2, utf8 ("El trozo que ha cabido también se contesta"));

            rig.disk.failNextWrites (1, VideoFailure::diskFull);
            rig.write (1, 12, "cierre");
            expectFailedOnce (rig, 1, VideoFailure::diskFull);
            expectEquals (rig.count<VideoWritten> (1), 3);
            rig.finish (1);
            expectFailedOnce (rig, 1, VideoFailure::diskFull);
            expectWatchable (rig, "antes lleno cierre");
        }

        beginTest (utf8 ("Una escritura que falla: avisa una sola vez, no dice que la ha escrito y, como al vídeo le falta un trozo, `finish` contesta solo con `failed` y lo borra"));
        {
            Rig rig;
            rig.arm();
            Device device (rig, 48000.0, noon - 1.0, numbered);
            device.playUntil (noon);
            rig.start (1);
            rig.write (1, 0, "antes");
            rig.disk.failNextWrites (2, VideoFailure::writeFailed);
            rig.write (1, 5, "perdido");
            rig.write (1, 12, "perdido");
            expectFailedOnce (rig, 1, VideoFailure::writeFailed);
            expectEquals (rig.count<VideoWritten> (1), 1, "Dice que ha escrito lo que no");

            // El botón se apaga, pero falta el sonido hasta que la página termina.
            rig.arm (false);
            device.playUntil (noon + 1.0);
            const Track track (rig.all<VideoSound>(), noon);
            expectNumbered (track, 48000, 48000, utf8 ("después del fallo"));

            rig.write (1, 0, "cabecera"); // la página cierra el vídeo sin el trozo
            rig.events.clear();
            rig.finish (1);
            rig.controller.tick();
            expectFailedOnce (rig, 1, VideoFailure::writeFailed);
            expectEquals (static_cast<int> (rig.events.size()), 1, "Sobran avisos");
            expectEquals (rig.filesLeft(), 0, "Quedan archivos");

            rig.start (2);
            rig.disk.failNextWrites (1, VideoFailure::writeFailed);
            rig.write (2, 0, "otro");
            expectFailedOnce (rig, 2, VideoFailure::writeFailed);
        }

        beginTest (utf8 ("Disco lleno, y un trozo no cabe ni con la reserva: `finish` contesta solo con `failed` y borra el vídeo"));
        {
            Rig rig;
            rig.start (1);
            rig.write (1, 0, "antes");
            rig.disk.failNextWrites (2, VideoFailure::diskFull);
            rig.write (1, 5, "perdido");
            expectFailedOnce (rig, 1, VideoFailure::diskFull);
            rig.events.clear();
            rig.finish (1);
            expectFailedOnce (rig, 1, VideoFailure::diskFull);
            expectEquals (static_cast<int> (rig.events.size()), 1, "Sobran avisos");
            expectEquals (rig.filesLeft(), 0, "Quedan archivos");
        }

        beginTest (utf8 ("Sin sitio para empezar: avisa, no graba ni deja nada, y después se puede grabar"));
        {
            Rig rig;
            rig.arm();
            rig.disk.failNextWrites (1, VideoFailure::diskFull);
            rig.start (1);
            expectFailedOnce (rig, 1, VideoFailure::diskFull);
            rig.write (1, 0, "nada");
            rig.finish (1);
            expectFailedOnce (rig, 1, VideoFailure::diskFull);
            expect (rig.all<VideoWritten>().empty() && rig.all<VideoReady>().empty(), "Graba sin haber podido empezar");
            expectEquals (rig.filesLeft(), 0, "Deja archivos");

            rig.record (2, "ahora cabe");
            expectWatchable (rig, "ahora cabe");
        }
    }

    void testNothingWritten()
    {
        beginTest (utf8 ("Si no se ha podido escribir nada, `finish` contesta solo con `failed`: no hay vídeo que ver ni queda ningún archivo, y se puede grabar otra vez"));
        for (const auto reason : { VideoFailure::writeFailed, VideoFailure::diskFull })
            for (const auto emptyFile : { false, true })
            {
                Rig rig;
                rig.start (1);
                rig.disk.failNextWrites (2, reason); // también al repetirlo sin la reserva
                rig.write (1, 0, "perdido");
                // Con el disco lleno, el archivo se llega a crear.
                if (emptyFile)
                    expect (rig.file.file().create().wasOk());
                rig.events.clear();
                rig.finish (1);
                rig.controller.tick();

                const juce::String setting (juce::String (reason == VideoFailure::diskFull ? "disco lleno" : "no deja escribir")
                                            + (emptyFile ? utf8 (", con un archivo vacío") : juce::String (", sin archivo")));
                expectEquals (rig.count<VideoReady> (1), 0, utf8 ("Dice que está listo, ") + setting);
                expectEquals (rig.count<VideoFailed> (1), 1, "No contesta con el fallo, " + setting);
                expectEquals (static_cast<int> (rig.events.size()), 1, "Sobran o faltan avisos, " + setting);
                expectEquals (rig.filesLeft(), 0, "Quedan archivos, " + setting);

                rig.disk.failNextWrites (0, reason);
                rig.record (2, utf8 ("ahora sí"));
                expectWatchable (rig, utf8 ("ahora sí"));
            }
    }

    void testSaving()
    {
        beginTest (utf8 ("Elegir nombre y carpeta: suelta el vídeo, lo mueve en segundo plano y avisa al terminar, sin dejar otra copia"));
        {
            Rig rig;
            rig.record (1, "mi solo");
            const auto url = rig.url();
            const auto chosen = rig.folders.destination.getChildFile ("solo.mp4");
            int statusWhileMoving = -1;
            rig.disk.beforeRename = [&] { statusWhileMoving = open (url).status; };

            rig.save (1);
            expectEquals (static_cast<int> (rig.dialogs.size()), 1, utf8 ("No abre el diálogo una vez"));
            rig.answer (chosen);
            rig.controller.tick();
            expect (! chosen.exists(), "Lo mueve en el hilo de mensajes");
            expectNoDecision (rig, "antes de moverlo");

            rig.runBackground();
            expectNoDecision (rig, "desde el otro hilo");
            rig.controller.tick();
            rig.controller.tick();
            expectEquals (rig.count<VideoSaved> (1), 1);
            expectEquals (chosen.loadFileAsString(), juce::String ("mi solo"));
            expect (statusWhileMoving != -1 && statusWhileMoving != 200, utf8 ("El servidor aún daba el vídeo al moverlo"));
            expectEquals (rig.filesLeft(), 0, "Queda otra copia");
            expectEquals (open (url).status, 0, utf8 ("El servidor sigue abierto sin ningún vídeo por decidir"));

            rig.record (2, "otro");
            expectWatchable (rig, "otro");
        }

        beginTest (utf8 ("Cancelar: se sigue viendo y se puede guardar después"));
        {
            Rig rig;
            rig.record (1, "mi solo");
            rig.save (1);
            rig.answer (std::nullopt);
            rig.finishBackground();
            expectEquals (rig.count<VideoSaveCancelled> (1), 1);
            expectWatchable (rig, "mi solo");
            expectCanBeSaved (rig, "mi solo");
        }

        beginTest (utf8 ("No se puede guardar: avisa, se sigue viendo en la misma dirección y se puede elegir otra carpeta"));
        {
            Rig rig;
            rig.record (1, "mi solo");
            const auto notAFolder = rig.folders.root.getChildFile ("archivo");
            expect (notAFolder.replaceWithText ("contenido"));
            rig.save (1);
            rig.answer (notAFolder.getChildFile ("solo.mp4"));
            rig.finishBackground();
            expectEquals (rig.count<VideoSaveFailed> (1), 1);
            expectEquals (rig.count<VideoReady> (1), 1, utf8 ("La página ya tiene la dirección"));
            expect (rig.all<VideoFailed>().empty(), utf8 ("No ha fallado la grabación"));
            expectWatchable (rig, "mi solo");
            expectCanBeSaved (rig, "mi solo");
        }
    }

    void testDiscarding()
    {
        beginTest (utf8 ("Descartar un vídeo: no queda ningún archivo suyo y deja de servirse, también si se descarta a mitad"));
        for (const auto finished : { true, false })
        {
            Rig rig;
            rig.start (1);
            rig.write (1, 0, "malo");
            if (finished)
                rig.finish (1);
            rig.discard (1);
            expectEquals (rig.count<VideoDiscarded> (1), 1);
            expectEquals (rig.filesLeft(), 0, "Quedan archivos");
            if (finished)
                expectEquals (open (rig.url()).status, 0, utf8 ("El servidor sigue abierto"));

            rig.record (2, "bueno");
            expectWatchable (rig, "bueno");
        }
    }

    void testFilesInUse()
    {
        beginTest (utf8 ("Si al descartar no se puede borrar, avisa igual, el vídeo siguiente se graba y se guarda aparte, y se borra en cuanto se puede"));
        {
            Rig rig;
            rig.record (1, "malo");
            const auto discarded = rig.file.file();
            rig.disk.isInUse = true;
            rig.discard (1);
            rig.controller.tick();
            expectEquals (rig.count<VideoDiscarded> (1), 1);

            rig.record (2, "bueno");
            expectWatchable (rig, "bueno");
            expectEquals (discarded.loadFileAsString(), juce::String ("malo"), "El vídeo nuevo usa el archivo del descartado");

            rig.disk.isInUse = false;
            rig.controller.tick();
            expect (! discarded.exists(), "No vuelve a intentar borrarlo");
            expectWatchable (rig, "bueno");
            expectCanBeSaved (rig, "bueno");
        }

        beginTest (utf8 ("Lo que no se pudo borrar se vuelve a intentar al cerrar la app, y si sigue sin poderse, se cierra igual"));
        for (const auto freed : { true, false })
        {
            Rig rig;
            rig.record (1, "malo");
            rig.disk.isInUse = true;
            rig.discard (1);
            rig.disk.isInUse = ! freed;
            rig.controller.requestClose();
            expectEquals (rig.quits, 1);
            expect ((rig.filesWhenQuitting == 0) == freed, "Quedan " + juce::String (rig.filesWhenQuitting) + " archivos al cerrarse");
        }

        beginTest (utf8 ("Cerrar mientras se guarda, si el original no se puede borrar hasta entonces: se borra antes de cerrarse"));
        {
            Rig rig;
            rig.record (1, "mi solo");
            rig.save (1);
            const auto chosen = rig.folders.destination.getChildFile ("solo.mp4");
            rig.answer (chosen);
            rig.close();
            rig.disk.isInUse = true;
            rig.runBackground();
            rig.disk.isInUse = false;
            rig.controller.tick();
            expectEquals (rig.quits, 1);
            expectEquals (rig.filesWhenQuitting, 0, "Quedan archivos al cerrarse");
            expectEquals (chosen.loadFileAsString(), juce::String ("mi solo"));
        }
    }

    void testReset()
    {
        beginTest (utf8 ("Al recargarse la página, `reset` borra lo que hubiera, apaga la copia y admite otra vez los mismos id"));
        for (const auto finished : { true, false })
        {
            Rig rig;
            rig.arm();
            Device device (rig, 48000.0, noon - 1.0, numbered);
            device.playUntil (noon);
            rig.start (1);
            rig.disk.failNextWrites (1, VideoFailure::diskFull);
            rig.write (1, 0, "viejo y largo");
            if (finished)
                rig.finish (1);
            const auto url = rig.url();
            rig.events.clear();

            rig.controller.handle (ResetVideo {});
            device.playUntil (device.now() + 0.2);
            device.playUntil (device.now() + 0.1, false);
            expect (rig.tap.take().empty(), utf8 ("Sigue copiando el sonido"));
            expectEquals (rig.filesLeft(), 0, "Quedan archivos");
            if (finished)
                expectEquals (open (url).status, 0, utf8 ("El servidor sigue abierto"));
            rig.write (1, 0, "tarde");
            rig.finish (1);
            expect (rig.events.empty(), utf8 ("La página nueva recibe avisos del vídeo anterior"));

            rig.arm();
            rig.start (1);
            rig.disk.failNextWrites (1, VideoFailure::diskFull);
            rig.write (1, 0, "nuevo");
            rig.finish (1);
            expectFailedOnce (rig, 1, VideoFailure::diskFull);
            expectWatchable (rig, "nuevo");
        }

        beginTest (utf8 ("`reset` sin nada que borrar no hace nada"));
        {
            Rig rig;
            rig.controller.handle (ResetVideo {});
            rig.controller.tick();
            expect (rig.events.empty());
        }

        beginTest (utf8 ("Si la página se recarga con el diálogo abierto, lo que se elija después no guarda nada, tampoco el vídeo siguiente"));
        {
            Rig rig;
            rig.record (1, "viejo");
            rig.save (1);
            rig.controller.handle (ResetVideo {});
            rig.events.clear();
            rig.record (1, "nuevo");
            const auto chosen = rig.folders.destination.getChildFile ("solo.mp4");
            rig.answer (chosen);
            rig.finishBackground();
            expect (! chosen.exists(), utf8 ("Ha guardado otro vídeo"));
            expectNoDecision (rig, utf8 ("de un diálogo anterior"));
            expectWatchable (rig, "nuevo");
            expectCanBeSaved (rig, "nuevo");
        }
    }

    void testOutOfOrder()
    {
        beginTest (utf8 ("Órdenes sin ningún vídeo: no hacen nada, y después se puede grabar"));
        {
            Rig rig;
            rig.write (1, 0, "nada");
            rig.finish (1);
            rig.save (1);
            rig.discard (1);
            rig.finishBackground();
            expect (rig.events.empty(), "Contesta a algo");
            expect (rig.dialogs.empty(), utf8 ("Abre el diálogo"));
            expectEquals (rig.filesLeft(), 0, "Crea archivos");
            rig.record (1, "bien");
            expectWatchable (rig, "bien");
        }

        beginTest (utf8 ("Ignora un id que no es el del vídeo actual, grabando y por decidir"));
        {
            Rig rig;
            rig.record (1, "antiguo");
            rig.discard (1);
            rig.start (2);
            rig.write (2, 0, "actual");
            const auto sendOthers = [&]
            {
                const auto before = rig.events.size();
                for (const juce::int64 id : { 1, 3 })
                {
                    rig.write (id, 0, "XXXXXXXXXX");
                    rig.finish (id);
                    rig.save (id);
                    rig.discard (id);
                }
                rig.finishBackground();
                expectEquals (static_cast<int> (rig.events.size()), static_cast<int> (before), "Contesta a otro id");
                expect (rig.dialogs.empty(), utf8 ("Abre el diálogo con otro id"));
            };
            sendOthers();
            rig.finish (2);
            sendOthers();
            expectWatchable (rig, "actual");
        }

        beginTest (utf8 ("`start` dos veces, con el mismo id o con otro, no toca el vídeo que hay, grabando o por decidir"));
        for (const juce::int64 second : { 1, 2 })
        {
            Rig rig;
            rig.start (1);
            rig.write (1, 0, "uno ");
            rig.start (second);
            rig.write (1, 4, "dos");
            rig.finish (1);
            expectEquals (rig.count<VideoWritten> (1), 2);
            expectEquals (rig.count<VideoReady> (1), 1);
            expectWatchable (rig, "uno dos");
            rig.start (second);
            expectWatchable (rig, "uno dos");
            expectCanBeSaved (rig, "uno dos");
        }

        beginTest (utf8 ("Grabando no se puede guardar, y con el vídeo terminado no se escribe ni se termina otra vez"));
        {
            Rig rig;
            rig.start (1);
            rig.write (1, 0, "entero");
            rig.save (1);
            expect (rig.dialogs.empty(), utf8 ("Abre el diálogo mientras graba"));
            rig.finish (1);
            rig.write (1, 0, "XXXXXX");
            rig.finish (1);
            expectEquals (rig.count<VideoReady> (1), 1);
            expectWatchable (rig, "entero");
        }

        beginTest (utf8 ("Mientras se guarda, otro `save`, `discard` o `start` no estropean la copia"));
        {
            Rig rig;
            rig.record (1, "entero");
            const auto chosen = rig.folders.destination.getChildFile ("solo.mp4");
            rig.save (1);
            rig.save (1);
            expectEquals (static_cast<int> (rig.dialogs.size()), 1, utf8 ("Abre dos diálogos"));
            rig.answer (chosen);
            rig.save (1);
            rig.discard (1);
            rig.start (2);
            rig.finishBackground();
            expectEquals (static_cast<int> (rig.dialogs.size()), 1, utf8 ("Abre otro diálogo mientras lo mueve"));
            expectEquals (rig.count<VideoSaved> (1), 1);
            expectEquals (rig.count<VideoDiscarded> (1), 0);
            expectEquals (chosen.loadFileAsString(), juce::String ("entero"));

            rig.save (1);
            rig.discard (1);
            rig.finishBackground();
            expectEquals (static_cast<int> (rig.dialogs.size()), 1, utf8 ("Se puede guardar otra vez algo ya guardado"));
            expect (chosen.existsAsFile(), "Borra lo guardado");
        }
    }

    void testClosing()
    {
        beginTest (utf8 ("Cerrar sin nada pendiente: se cierra sin preguntar"));
        {
            const auto expectClosesAtOnce = [this] (Rig& rig, const juce::String& setting)
            {
                rig.close();
                expect (rig.questions.empty(), "Pregunta " + setting);
                expectEquals (rig.quits, 1, "No se cierra " + setting);
            };
            Rig untouched;
            expectClosesAtOnce (untouched, "sin haber grabado");
            Rig armed;
            armed.arm();
            expectClosesAtOnce (armed, utf8 ("con el botón encendido"));
            Rig discarded;
            discarded.record (1, "malo");
            discarded.discard (1);
            expectClosesAtOnce (discarded, utf8 ("con el vídeo descartado"));
            Rig saved;
            saved.record (1, "bueno");
            expectCanBeSaved (saved, "bueno");
            expectClosesAtOnce (saved, utf8 ("con el vídeo guardado"));
            Rig neverStarted;
            neverStarted.disk.failNextWrites (1, VideoFailure::diskFull);
            neverStarted.start (1);
            expectClosesAtOnce (neverStarted, utf8 ("si no se pudo empezar a grabar"));
        }

        beginTest (utf8 ("Seguir en la app: con «Cancelar» sigue abierta, grabando o con el vídeo a la vista, y al cerrar otra vez vuelve a preguntar"));
        for (const auto finished : { true, false })
        {
            Rig rig;
            rig.start (1);
            rig.write (1, 0, "mi ");
            if (finished)
                rig.finish (1);
            for (int times = 1; times <= 2; ++times)
            {
                rig.close();
                expectEquals (static_cast<int> (rig.questions.size()), times, "No pregunta una vez");
                rig.decide (CloseChoice::cancel);
            }
            expect (rig.all<VideoFinishRequested>().empty(), utf8 ("Termina la grabación"));
            expect (rig.dialogs.empty(), utf8 ("Abre el diálogo"));

            if (! finished)
            {
                rig.write (1, 3, "solo");
                rig.finish (1);
                rig.controller.tick();
                expect (rig.dialogs.empty(), utf8 ("Abre el diálogo al terminar"));
            }
            expectWatchable (rig, finished ? "mi " : "mi solo");
            expectCanBeSaved (rig, finished ? "mi " : "mi solo");
            expectEquals (rig.quits, 0, "Se cierra");
        }

        beginTest (utf8 ("Descartar al cerrar: se cierra y no queda ningún archivo del vídeo, grabando o por decidir"));
        for (const auto finished : { true, false })
        {
            Rig rig;
            rig.start (1);
            rig.write (1, 0, "malo");
            if (finished)
                rig.finish (1);
            rig.close();
            expectEquals (rig.quits, 0, "Se cierra sin esperar la respuesta");
            rig.decide (CloseChoice::discard);
            expectEquals (rig.quits, 1);
            expectEquals (rig.filesWhenQuitting, 0, "Quedan archivos al cerrarse");
            expect (rig.dialogs.empty(), utf8 ("Abre el diálogo"));
            expect (rig.all<VideoFinishRequested>().empty(), utf8 ("Espera al vídeo"));
        }

        beginTest (utf8 ("Mientras pregunta, se sigue grabando; si la grabación termina entonces, «Guardar» abre el diálogo directamente"));
        {
            Rig rig;
            rig.arm();
            Device device (rig, 48000.0, noon - 1.0, numbered);
            device.playUntil (noon);
            rig.start (1);
            rig.write (1, 0, "mi ");
            rig.close();
            device.playUntil (noon + 1.0);
            rig.write (1, 3, "solo");
            const Track track (rig.all<VideoSound>(), noon);
            expect (track.problem.isEmpty(), track.problem);
            expectNumbered (track, 48000, 48000, "mientras pregunta");
            rig.finish (1);
            rig.controller.tick();
            expect (rig.dialogs.empty(), utf8 ("Abre el diálogo antes de contestar"));

            rig.decide (CloseChoice::save);
            expect (rig.all<VideoFinishRequested>().empty(), utf8 ("Pide terminar un vídeo ya terminado"));
            expectSavesAndCloses (rig, "mi solo");
        }
    }

    void testSavingWhenClosing()
    {
        beginTest (utf8 ("Guardar al cerrar con un vídeo por decidir: elige nombre y carpeta, y se cierra con el vídeo guardado"));
        {
            Rig rig;
            rig.record (1, "mi solo");
            rig.close();
            expect (rig.dialogs.empty(), utf8 ("Abre el diálogo antes de contestar"));
            rig.decide (CloseChoice::save);
            expect (rig.all<VideoFinishRequested>().empty(), utf8 ("Pide terminar un vídeo ya terminado"));
            expectSavesAndCloses (rig, "mi solo");
        }

        beginTest (utf8 ("Guardar al cerrar mientras graba: pide terminar, espera al vídeo y se cierra al guardarlo, aunque se tarde en contestar y en elegir la carpeta"));
        {
            Rig rig;
            rig.start (1);
            rig.write (1, 0, "mi ");
            rig.close();
            rig.seconds += 60.0; // el plazo es para la página, no para quien contesta
            rig.controller.tick();
            rig.decide (CloseChoice::save);
            expectEquals (static_cast<int> (rig.all<VideoFinishRequested>().size()), 1);
            rig.seconds += 9.9;
            rig.controller.tick();
            expect (rig.dialogs.empty(), utf8 ("Abre el diálogo sin el vídeo terminado"));
            rig.write (1, 3, "solo");
            rig.finish (1);
            rig.controller.tick();
            rig.seconds += 3600.0;
            rig.controller.tick();
            expectEquals (static_cast<int> (rig.all<VideoFinishRequested>().size()), 1);
            expectSavesAndCloses (rig, "mi solo");
        }

        beginTest (utf8 ("Si la página no responde en 10 segundos, la app sigue abierta; si el vídeo termina después, se ve y no se cierra sola"));
        {
            Rig rig;
            rig.start (1);
            rig.write (1, 0, "mi solo");
            rig.close();
            rig.decide (CloseChoice::save);
            rig.seconds += 10.1;
            rig.controller.tick();
            expectEquals (rig.quits, 0, utf8 ("Se cierra sin el vídeo"));
            rig.close();
            expectEquals (static_cast<int> (rig.questions.size()), 2, utf8 ("No se puede volver a intentar"));
            rig.decide (CloseChoice::cancel);

            rig.finish (1);
            rig.controller.tick();
            expect (rig.dialogs.empty(), utf8 ("Abre el diálogo tarde"));
            expectWatchable (rig, "mi solo");
            expectCanBeSaved (rig, "mi solo");
            expectEquals (rig.quits, 0, utf8 ("Se cierra al guardar más tarde"));
        }

        beginTest (utf8 ("Si cancela la elección o no se puede guardar, la app sigue abierta con el vídeo a la vista; guardarlo después no la cierra, y se puede volver a cerrar"));
        for (const auto cancelled : { true, false })
            for (const auto closeAgain : { true, false })
            {
                Rig rig;
                rig.start (1);
                rig.write (1, 0, "mi solo");
                rig.close();
                rig.decide (CloseChoice::save);
                rig.finish (1);
                rig.controller.tick();
                const auto notAFolder = rig.folders.root.getChildFile ("archivo");
                expect (notAFolder.replaceWithText ("contenido"));
                rig.answer (cancelled ? std::nullopt : std::optional (notAFolder.getChildFile ("solo.mp4")));
                rig.finishBackground();

                expectEquals (rig.quits, 0, "Se cierra sin guardarlo");
                expectEquals (rig.count<VideoSaveCancelled> (1), cancelled ? 1 : 0);
                expectEquals (rig.count<VideoSaveFailed> (1), cancelled ? 0 : 1);
                expectWatchable (rig, "mi solo");
                if (closeAgain)
                {
                    rig.close();
                    expectEquals (static_cast<int> (rig.questions.size()), 2, "No vuelve a preguntar");
                    rig.decide (CloseChoice::save);
                    expectSavesAndCloses (rig, "mi solo", 2);
                }
                else
                {
                    expectCanBeSaved (rig, "mi solo");
                    expectEquals (rig.quits, 0, utf8 ("Se cierra al guardar desde la página"));
                }
            }

        beginTest (utf8 ("Con el disco lleno también pregunta, y «Guardar» conserva lo grabado, sin terminar o por decidir"));
        for (const auto finished : { true, false })
        {
            Rig rig;
            rig.start (1);
            rig.write (1, 0, "antes");
            rig.disk.failNextWrites (1, VideoFailure::diskFull); // al soltar la reserva, cabe
            rig.write (1, 5, " lleno");
            if (finished)
                rig.finish (1);
            rig.close();
            expectEquals (static_cast<int> (rig.questions.size()), 1, "No pregunta");
            rig.decide (CloseChoice::save);
            if (! finished)
            {
                expectEquals (static_cast<int> (rig.all<VideoFinishRequested>().size()), 1);
                rig.finish (1);
                rig.controller.tick();
            }
            expectSavesAndCloses (rig, "antes lleno");
        }

        beginTest (utf8 ("Si al terminar no hay vídeo que guardar, la app sigue abierta, y el vídeo siguiente no se guarda solo"));
        for (const auto* ending : { "sin nada escrito", "descartado", "recargada" })
        {
            const auto setting = juce::String (", ") + ending;
            Rig rig;
            rig.start (1);
            rig.disk.failNextWrites (1, VideoFailure::writeFailed);
            rig.write (1, 0, "perdido");
            rig.close();
            expectEquals (static_cast<int> (rig.questions.size()), 1, "No pregunta" + setting);
            rig.decide (CloseChoice::save);
            if (juce::String (ending) == "sin nada escrito")
                rig.finish (1);
            else if (juce::String (ending) == "descartado")
                rig.discard (1);
            else
                rig.controller.handle (ResetVideo {});
            rig.controller.tick();
            expectEquals (rig.quits, 0, "Se cierra sin guardar nada" + setting);

            rig.record (2, "otro");
            rig.controller.tick();
            expect (rig.dialogs.empty(), utf8 ("Abre el diálogo") + setting);
            expectWatchable (rig, "otro");
            rig.discard (2);
            rig.close();
            expectEquals (static_cast<int> (rig.questions.size()), 1, "Pregunta sin nada pendiente" + setting);
            expectEquals (rig.quits, 1, "No se puede cerrar" + setting);
        }

        beginTest (utf8 ("Pulsar cerrar otra vez no abre otra pregunta ni otro diálogo, en ningún momento del cierre"));
        {
            Rig rig;
            rig.start (1);
            rig.write (1, 0, "mi solo");
            rig.close();
            const auto closeAgain = [&] (const juce::String& when)
            {
                rig.close();
                expectEquals (static_cast<int> (rig.questions.size()), 1, "Otra pregunta " + when);
                expectEquals (rig.quits, 0, "Se cierra " + when);
            };
            closeAgain ("con la pregunta abierta");
            rig.decide (CloseChoice::save);
            closeAgain (utf8 ("mientras espera al vídeo"));
            expectEquals (static_cast<int> (rig.all<VideoFinishRequested>().size()), 1);
            rig.finish (1);
            rig.controller.tick();
            closeAgain (utf8 ("con el diálogo abierto"));
            expectEquals (static_cast<int> (rig.dialogs.size()), 1);
            rig.answer (rig.folders.destination.getChildFile ("solo.mp4"));
            closeAgain (utf8 ("mientras se mueve"));
            rig.finishBackground();
            expectEquals (rig.quits, 1);
        }
    }

    void testClosingWhileChoosing()
    {
        beginTest (utf8 ("Cerrar con el diálogo de guardar abierto desde la página: no pregunta; al guardar se cierra y al cancelar sigue abierta"));
        {
            Rig rig;
            rig.record (1, "mi solo");
            rig.save (1);
            rig.close();
            expect (rig.questions.empty(), "Pregunta por algo que ya se decide");
            expectSavesAndCloses (rig, "mi solo");
        }
        {
            Rig rig;
            rig.record (1, "mi solo");
            rig.save (1);
            rig.close();
            rig.answer (std::nullopt);
            rig.controller.tick();
            expectEquals (rig.count<VideoSaveCancelled> (1), 1);
            expect (rig.questions.empty(), "Pregunta por algo que ya se decide");
            expectWatchable (rig, "mi solo");
            expectCanBeSaved (rig, "mi solo");
            expectEquals (rig.quits, 0, "Se cierra tras cancelar");
        }
    }

    void testClosingWhileMoving()
    {
        beginTest (utf8 ("Cerrar mientras el vídeo se mueve a su sitio: no pregunta, espera a que acabe y entonces se cierra, también si la página se recarga"));
        for (const auto reloaded : { false, true })
        {
            Rig rig;
            rig.record (1, "mi solo");
            const auto chosen = rig.folders.destination.getChildFile ("solo.mp4");
            rig.save (1);
            rig.answer (chosen);
            if (reloaded)
                rig.controller.handle (ResetVideo {});
            rig.close();
            rig.seconds += 60.0; // a otro disco puede tardar
            rig.controller.tick();
            expect (rig.questions.empty(), "Pregunta por algo ya decidido");
            expectEquals (rig.quits, 0, utf8 ("Se cierra a mitad de la copia"));

            rig.finishBackground();
            expectEquals (rig.quits, 1);
            expectEquals (rig.filesWhenQuitting, 0, "Queda otra copia");
            expectEquals (chosen.loadFileAsString(), juce::String ("mi solo"));
        }

        beginTest (utf8 ("Si al final no se ha podido mover, la app sigue abierta con el vídeo a la vista, y guardarlo después no la cierra"));
        {
            Rig rig;
            rig.record (1, "mi solo");
            const auto notAFolder = rig.folders.root.getChildFile ("archivo");
            expect (notAFolder.replaceWithText ("contenido"));
            rig.save (1);
            rig.answer (notAFolder.getChildFile ("solo.mp4"));
            rig.close();
            rig.finishBackground();
            expectEquals (rig.count<VideoSaveFailed> (1), 1);
            expectWatchable (rig, "mi solo");
            expectCanBeSaved (rig, "mi solo");
            expect (rig.questions.empty(), "Pregunta por algo ya decidido");
            expectEquals (rig.quits, 0, "Se cierra sin guardarlo");
        }
    }

    //==============================================================================
    /** Con el diálogo de guardar recién abierto: al elegir, mueve el vídeo y solo entonces se cierra. */
    void expectSavesAndCloses (Rig& rig, const juce::String& content, int dialogsSoFar = 1)
    {
        const auto chosen = rig.folders.destination.getChildFile ("al cerrar.mp4");
        expectEquals (static_cast<int> (rig.dialogs.size()), dialogsSoFar, utf8 ("No abre el diálogo una vez"));
        expectEquals (rig.quits, 0, "Se cierra antes de elegir");
        rig.answer (chosen);
        rig.controller.tick();
        expectEquals (rig.quits, 0, "Se cierra antes de moverlo");
        rig.finishBackground();
        expectEquals (rig.quits, 1, "No se cierra al guardarlo");
        expectEquals (rig.filesWhenQuitting, 0, "Queda otra copia");
        expectEquals (chosen.loadFileAsString(), content);
    }

    /** El sonido tiene `count` muestras o alguna más del último bloque, y son las que sonaron desde la número `first`. */
    void expectNumbered (const Track& track, int first, int count, const juce::String& setting)
    {
        expect (track.size() >= count && track.size() < count + blockSize,
                "Hay " + juce::String (track.size()) + " muestras y tocaban " + juce::String (count) + ", " + setting);
        for (std::size_t i = 0; i < track.left.size(); ++i)
        {
            const auto expected = static_cast<float> (first + static_cast<int> (i) + 1);
            if (! juce::exactlyEqual (track.left[i], expected) || ! juce::exactlyEqual (track.right[i], -expected))
            {
                expect (false, "La muestra " + juce::String (i) + " no es la que ha salido, " + setting);
                return;
            }
        }
    }

    /** Entre esas horas del vídeo suenan las dos notas, cada una en su lado, a su hora y sin saltos. */
    void expectTones (const Track& track, double from, double to, const juce::String& setting)
    {
        if (track.seconds() < to)
        {
            expect (false, "El sonido dura " + juce::String (track.seconds()) + " s, " + setting);
            return;
        }
        for (const auto& [samples, pitch] : { std::pair { &track.left, leftPitch }, std::pair { &track.right, rightPitch } })
        {
            const auto side = setting + ", " + juce::String (pitch) + " Hz";
            const auto worst = roughness (*samples, track.rate, pitch, from, to);
            expect (worst < 0.005, "Hay un salto de " + juce::String (worst) + ", " + side);
            for (const auto start : { from, std::max (from, to - 1.0) })
            {
                // Solo se mide en segundos enteros de sonido.
                if (start + 1.0 > to + 1.0e-9)
                    continue;
                const auto tone = measure (*samples, track.rate, pitch, start);
                expectWithinAbsoluteError (tone.level, 0.5, 0.01, "Otro nivel, " + side);
                expect (std::abs (tone.delay) < 0.0005, "Suena " + juce::String (tone.delay * 1000.0) + " ms tarde, " + side);
            }
        }
    }

    void expectGap (const Track& track, double seconds)
    {
        expectEquals (static_cast<int> (track.gaps.size()), 1, "Tiene que haber un solo hueco");
        if (track.gaps.size() == 1)
            expectWithinAbsoluteError (track.gaps[0], seconds, 0.003);
    }

    void expectNoMoreSound (Rig& rig, Device& device)
    {
        const auto before = rig.all<VideoSound>().size();
        device.playUntil (device.now() + 0.5);
        expectEquals (static_cast<int> (rig.all<VideoSound>().size()), static_cast<int> (before), utf8 ("Manda sonido después de terminar"));
    }

    /** La hora del vídeo en la que suena el clic que toca en `second`. */
    static std::optional<double> clickNear (const Track& track, int second)
    {
        const auto centre = static_cast<juce::int64> (second * track.rate);
        const auto margin = static_cast<juce::int64> (0.1 * track.rate);
        double sum = 0.0, weighted = 0.0;
        for (auto i = centre - margin; i < std::min (centre + margin, track.size()); ++i)
        {
            const auto level = std::abs (static_cast<double> (track.left[static_cast<std::size_t> (i)]));
            sum += level;
            weighted += level * static_cast<double> (i);
        }
        return sum > 1.0 ? std::optional (weighted / sum / track.rate) : std::nullopt;
    }

    void expectFailedOnce (const Rig& rig, juce::int64 id, VideoFailure reason)
    {
        int count = 0;
        for (const auto& failed : rig.all<VideoFailed>())
            if (failed.id == id)
            {
                ++count;
                expect (failed.reason == reason, "Otro motivo");
            }
        expectEquals (count, 1, "Tiene que avisar del fallo una sola vez");
    }

    void expectWatchable (const Rig& rig, const juce::String& content)
    {
        const auto page = open (rig.url());
        expectEquals (page.status, 200, utf8 ("No se puede ver el vídeo"));
        expectEquals (page.body, content);
    }

    void expectNoDecision (const Rig& rig, const juce::String& when)
    {
        expect (rig.all<VideoSaved>().empty() && rig.all<VideoSaveFailed>().empty() && rig.all<VideoSaveCancelled>().empty(),
                "Avisa de lo guardado " + when);
    }

    void expectCanBeSaved (Rig& rig, const juce::String& content)
    {
        const auto another = rig.folders.destination.getChildFile ("otra.mp4");
        const auto id = rig.all<VideoReady>().empty() ? 0 : rig.all<VideoReady>().back().id;
        rig.save (id);
        rig.answer (another);
        rig.finishBackground();
        expectEquals (rig.count<VideoSaved> (id), 1, "No se puede guardar");
        expectEquals (another.loadFileAsString(), content);
        expectEquals (rig.filesLeft(), 0, "Queda otra copia");
    }
};

VideoControllerTests videoControllerTests;
}
