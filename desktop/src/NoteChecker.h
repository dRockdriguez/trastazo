#pragma once

#include "DrumJudge.h"
#include "NoteFeed.h"
#include "NoteJudge.h"

#include <juce_events/juce_events.h>

#include <array>
#include <atomic>
#include <functional>
#include <memory>
#include <vector>

namespace trastazo
{
/** Lleva la entrada y la canción del hilo de audio a un hilo de análisis, que las juzga, y devuelve
    los resultados en el de mensajes. Se comprueba la guitarra o la batería, según lo último que se
    pidiera. `input`, `song`, `ahead` y `now` se llaman desde el hilo de audio, y `hit` desde el de
    MIDI: ninguno reserva memoria ni espera. Lo demás, desde el de mensajes. */
class NoteChecker final : public NoteFeed, private juce::Thread
{
public:
    /** Deja un trabajo para el hilo de mensajes. Se llama desde el de análisis. */
    using Post = std::function<void (std::function<void()>)>;
    using Results = std::function<void (int target, const std::vector<Verdict>& verdicts)>;

    /** `early` son los golpes acertados antes de que su nota se publique. */
    using DrumResults = std::function<void (int target, const std::vector<Verdict>& verdicts, const std::vector<int>& early)>;

    static void callOnMessageThread (std::function<void()> work);

    explicit NoteChecker (Post postToUse = callOnMessageThread);
    ~NoteChecker() override;

    void onResults (Results results);
    /** Lo que hay que comprobar a partir de ahora. `target` vuelve con sus resultados. Sin notas,
        no se comprueba nada. Lo que suena antes de la hora `since` no cuenta. */
    void setNotes (int target, std::vector<int> strings, std::vector<ExpectedNote> notes, double since = 0.0);

    void onDrumResults (DrumResults results);
    /** Como `setNotes`, con los golpes de una pista de batería. */
    void setDrumNotes (int target, std::vector<ExpectedHit> notes, double since = 0.0);
    /** Sin batería no se comprueban sus golpes, y lo pendiente se descarta. */
    void setDrumsConnected (bool connected);

    void input (double time, double sampleRate, const float* samples, int count) override;
    void song (double time, double from, double to, double speed) override;
    void ahead (double time, double from, double to, double speed) override;
    void now (double time) override { heardNow = time; }
    bool wantsSong() const override { return drumsWanted && drumsConnected; }
    /** Un golpe de `piece` a la hora `time`. Solo lo llama un hilo, el de MIDI. */
    void hit (double time, Piece piece);

    /** Lo que no ha cabido en la cola desde el principio. */
    int droppedItems() const { return dropped; }

private:
    static constexpr int samplesPerItem = 64;
    static constexpr int capacity = 8192; // más de un segundo de entrada a 192 kHz
    static constexpr int hitCapacity = 256;

    /** Un trozo de entrada o de canción, en el orden en que llegan. */
    struct Item
    {
        int count = 0;           // muestras; 0 es un trozo de canción
        bool isAhead = false;    // canción que aún no ha llegado
        double time = 0.0;
        double sampleRate = 0.0; // de la entrada
        double from = 0.0, to = 0.0, speed = 0.0; // de la canción
        std::array<float, samplesPerItem> samples {};
    };

    /** Lo pedido desde el hilo de mensajes. */
    struct Request
    {
        int target = 0;
        std::vector<int> strings;
        std::vector<ExpectedNote> notes;
        double since = 0.0;
        std::vector<ExpectedHit> hits;
        bool isDrums = false;
    };

    struct Hit
    {
        double time = 0.0;
        Piece piece = Piece::snare;
    };

    /** A quién dar los resultados. Solo del hilo de mensajes; los trabajos pendientes no lo
        alargan más allá del comprobador. */
    struct Receiver
    {
        Results results;
        DrumResults drumResults;
        int target = 0;
    };

    void run() override;
    void push (const Item& item);
    void ask (std::unique_ptr<Request> next);
    void pushSong (double time, double from, double to, double speed, bool isAhead);
    void applyRequest();
    void judgeNext (const Item& item);
    void decideDrums (double time);

    const Post post;
    std::shared_ptr<Receiver> receiver = std::make_shared<Receiver>();
    std::atomic<bool> active { false };         // hay notas de guitarra o de bajo
    std::atomic<bool> drumsWanted { false };    // hay golpes de batería
    std::atomic<bool> drumsConnected { false };
    std::atomic<bool> mustDiscardDrums { false };
    std::atomic<double> heardNow { 0.0 };
    static_assert (std::atomic<double>::is_always_lock_free);
    std::atomic<int> dropped { 0 };

    juce::AbstractFifo queue { capacity };
    std::vector<Item> items = std::vector<Item> (capacity);
    juce::AbstractFifo hitQueue { hitCapacity };
    std::array<Hit, hitCapacity> hits {};

    juce::CriticalSection requestLock; // nunca lo toma el hilo de audio
    std::unique_ptr<Request> requested;

    // Del hilo de análisis.
    NoteJudge judge;
    DrumJudge drumJudge;
    bool isJudgingDrums = false;
    int target = 0;
    std::vector<Verdict> verdicts;
    std::vector<int> early;
};
}
