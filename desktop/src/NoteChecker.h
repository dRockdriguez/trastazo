#pragma once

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
    los resultados en el de mensajes. `input` y `song` se llaman desde el hilo de audio, y no
    reservan memoria ni esperan; lo demás, desde el de mensajes. */
class NoteChecker final : public NoteFeed, private juce::Thread
{
public:
    /** Deja un trabajo para el hilo de mensajes. Se llama desde el de análisis. */
    using Post = std::function<void (std::function<void()>)>;
    using Results = std::function<void (int target, const std::vector<Verdict>& verdicts)>;

    static void callOnMessageThread (std::function<void()> work);

    explicit NoteChecker (Post postToUse = callOnMessageThread);
    ~NoteChecker() override;

    void onResults (Results results);
    /** Lo que hay que comprobar a partir de ahora. `target` vuelve con sus resultados. Sin notas,
        no se comprueba nada. Lo que suena antes de la hora `since` no cuenta. */
    void setNotes (int target, std::vector<int> strings, std::vector<ExpectedNote> notes, double since = 0.0);

    void input (double time, double sampleRate, const float* samples, int count) override;
    void song (double time, double from, double to, double speed) override;

    /** Lo que no ha cabido en la cola desde el principio. */
    int droppedItems() const { return dropped; }

private:
    static constexpr int samplesPerItem = 64;
    static constexpr int capacity = 8192; // más de un segundo de entrada a 192 kHz

    /** Un trozo de entrada o de canción, en el orden en que llegan. */
    struct Item
    {
        int count = 0;           // muestras; 0 es un trozo de canción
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
    };

    /** A quién dar los resultados. Solo del hilo de mensajes; los trabajos pendientes no lo
        alargan más allá del comprobador. */
    struct Receiver
    {
        Results results;
        int target = 0;
    };

    void run() override;
    void push (const Item& item);
    void applyRequest();
    void judgeNext (const Item& item);

    const Post post;
    std::shared_ptr<Receiver> receiver = std::make_shared<Receiver>();
    std::atomic<bool> active { false };
    std::atomic<int> dropped { 0 };

    juce::AbstractFifo queue { capacity };
    std::vector<Item> items = std::vector<Item> (capacity);

    juce::CriticalSection requestLock; // nunca lo toma el hilo de audio
    std::unique_ptr<Request> requested;

    // Del hilo de análisis.
    NoteJudge judge;
    int target = 0;
    std::vector<Verdict> verdicts;
};
}
