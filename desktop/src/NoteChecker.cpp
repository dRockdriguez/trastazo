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

void NoteChecker::setNotes (int newTarget, std::vector<int> strings, std::vector<ExpectedNote> notes, double since)
{
    receiver->target = newTarget;
    active = ! notes.empty();
    {
        const juce::ScopedLock scoped (requestLock);
        requested = std::make_unique<Request> (Request { newTarget, std::move (strings), std::move (notes), since });
    }
    if (active && ! isThreadRunning())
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
    if (! active)
        return;

    Item item;
    item.time = time;
    item.from = from;
    item.to = to;
    item.speed = speed;
    push (item);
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
        while (queue.getNumReady() > 0 && ! threadShouldExit())
        {
            // Antes de cada trozo: si no, con la cola sin vaciar, las notas nuevas llegarían tarde.
            applyRequest();
            const auto reading = queue.read (1);
            judgeNext (items[static_cast<std::size_t> (reading.startIndex1)]);
        }

        wait (active ? pollMilliseconds : -1);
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
        judge.setNotes (next->strings, std::move (next->notes), next->since);
    }
}

void NoteChecker::judgeNext (const Item& item)
{
    if (item.count == 0)
    {
        judge.song (item.time, item.from, item.to, item.speed);
        return;
    }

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
}
