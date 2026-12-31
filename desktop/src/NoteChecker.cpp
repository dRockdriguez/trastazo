#include "NoteChecker.h"

#include <algorithm>

namespace trastazo
{
namespace
{
// El hilo de audio no puede despertar a nadie sin esperar, así que la cola se mira cada poco.
constexpr int pollMilliseconds = 2;
constexpr int stopMilliseconds = 2000;
}

void NoteChecker::callOnMessageThread (std::function<void()> work) { juce::MessageManager::callAsync (std::move (work)); }

NoteChecker::NoteChecker (Post postToUse) : juce::Thread ("Comprobar notas"), post (std::move (postToUse)) {}

NoteChecker::~NoteChecker()
{
    active = false;
    stopThread (stopMilliseconds);
}

void NoteChecker::onResults (Results results) { receiver->results = std::move (results); }
void NoteChecker::onDrumResults (DrumResults results) { receiver->drumResults = std::move (results); }

void NoteChecker::setNotes (int newTarget, std::vector<int> strings, std::vector<ExpectedNote> notes, double since)
{
    active = ! notes.empty();
    drumsWanted = false;
    ask (std::make_unique<Request> (Request { newTarget, std::move (strings), std::move (notes), since, {}, false }));
}

void NoteChecker::setDrumNotes (int newTarget, std::vector<ExpectedHit> notes, double since)
{
    active = false;
    drumsWanted = ! notes.empty();
    ask (std::make_unique<Request> (Request { newTarget, {}, {}, since, std::move (notes), true }));
}

void NoteChecker::setDrumsConnected (bool connected)
{
    // Sin el hilo en marcha no hay nada pendiente, y el descarte se quedaría para después.
    if (drumsConnected.exchange (connected) && ! connected && isThreadRunning())
        mustDiscardDrums = true;
    notify();
}

void NoteChecker::ask (std::unique_ptr<Request> next)
{
    receiver->target = next->target;
    {
        const juce::ScopedLock scoped (requestLock);
        requested = std::move (next);
    }
    if ((active || drumsWanted) && ! isThreadRunning())
        startThread();
    notify();
}

void NoteChecker::input (double time, double sampleRate, const float* samples, int count)
{
    if (! active)
        return;

    for (int first = 0; first < count; first += samplesPerItem)
    {
        Item item;
        item.count = std::min (samplesPerItem, count - first);
        item.time = time + first / sampleRate;
        item.sampleRate = sampleRate;
        std::copy_n (samples + first, item.count, item.samples.begin());
        push (item);
    }
}

void NoteChecker::song (double time, double from, double to, double speed)
{
    if (active || wantsSong())
        pushSong (time, from, to, speed, false);
}

void NoteChecker::ahead (double time, double from, double to, double speed)
{
    if (wantsSong())
        pushSong (time, from, to, speed, true);
}

void NoteChecker::pushSong (double time, double from, double to, double speed, bool isAhead)
{
    Item item;
    item.isAhead = isAhead;
    item.time = time;
    item.from = from;
    item.to = to;
    item.speed = speed;
    push (item);
}

void NoteChecker::hit (double time, Piece piece)
{
    if (! wantsSong())
        return;

    const auto writing = hitQueue.write (1);
    if (writing.blockSize1 > 0)
        hits[static_cast<std::size_t> (writing.startIndex1)] = { time, piece };
    else
        ++dropped;
}

/** Si no cabe, se pierde: el juez nota que falta audio y no juzga lo que no ha oído. */
void NoteChecker::push (const Item& item)
{
    const auto writing = queue.write (1);
    if (writing.blockSize1 > 0)
        items[static_cast<std::size_t> (writing.startIndex1)] = item;
    else
        ++dropped;
}

void NoteChecker::run()
{
    while (! threadShouldExit())
    {
        applyRequest();
        // Antes de vaciar las colas: así no se falla una nota con su golpe todavía dentro.
        const auto discard = mustDiscardDrums.exchange (false);
        const auto time = heardNow.load();

        while (queue.getNumReady() > 0 && ! threadShouldExit())
        {
            // Antes de cada trozo: si no, con la cola sin vaciar, las notas nuevas llegarían tarde.
            applyRequest();
            const auto reading = queue.read (1);
            judgeNext (items[static_cast<std::size_t> (reading.startIndex1)]);
        }
        while (hitQueue.getNumReady() > 0 && ! threadShouldExit())
        {
            const auto reading = hitQueue.read (1);
            const auto& next = hits[static_cast<std::size_t> (reading.startIndex1)];
            if (isJudgingDrums)
                drumJudge.hit (next.time, next.piece);
        }

        if (discard)
            drumJudge.discard();
        else if (isJudgingDrums)
            decideDrums (time);

        wait (active || drumsWanted ? pollMilliseconds : -1);
    }
}

void NoteChecker::applyRequest()
{
    std::unique_ptr<Request> next;
    {
        const juce::ScopedLock scoped (requestLock);
        next = std::move (requested);
    }
    if (next != nullptr)
    {
        target = next->target;
        isJudgingDrums = next->isDrums;
        // Con la batería, el juez de la guitarra se queda como está: no le llega nada.
        if (isJudgingDrums)
        {
            drumJudge.setNotes (std::move (next->hits), next->since);
        }
        else
        {
            drumJudge.discard();
            judge.setNotes (next->strings, std::move (next->notes), next->since);
        }
    }
}

void NoteChecker::judgeNext (const Item& item)
{
    if (item.count == 0)
    {
        if (! isJudgingDrums)
        {
            if (! item.isAhead)
                judge.song (item.time, item.from, item.to, item.speed);
        }
        else if (item.isAhead)
        {
            drumJudge.ahead (item.time, item.from, item.to, item.speed);
        }
        else
        {
            drumJudge.song (item.time, item.from, item.to, item.speed);
        }
        return;
    }
    if (isJudgingDrums)
        return;

    judge.audio (item.time, item.sampleRate, item.samples.data(), item.count);
    verdicts.clear();
    judge.takeVerdicts (verdicts);
    if (verdicts.empty())
        return;

    post ([weak = std::weak_ptr (receiver), of = target, found = verdicts]
    {
        if (const auto to = weak.lock(); to != nullptr && to->target == of && to->results)
            to->results (of, found);
    });
}

void NoteChecker::decideDrums (double time)
{
    verdicts.clear();
    early.clear();
    drumJudge.takeVerdicts (time, verdicts, early);
    if (verdicts.empty() && early.empty())
        return;

    post ([weak = std::weak_ptr (receiver), of = target, found = verdicts, announced = early]
    {
        if (const auto to = weak.lock(); to != nullptr && to->target == of && to->drumResults)
            to->drumResults (of, found, announced);
    });
}
}
