#pragma once

#include "NoteChecker.h"

#include <juce_events/juce_events.h>

#include <atomic>
#include <functional>
#include <mutex>
#include <utility>
#include <vector>

namespace trastazo::fakes
{
/** El hilo de mensajes de mentira: guarda los trabajos hasta que el test los hace. */
struct Messages
{
    NoteChecker::Post post()
    {
        return [this] (std::function<void()> work)
        {
            {
                const std::scoped_lock scoped (mutex);
                jobs.push_back (std::move (work));
            }
            arrived.signal();
            if (stall)
                resume.wait (10000);
        };
    }

    void deliver()
    {
        std::vector<std::function<void()>> pending;
        {
            const std::scoped_lock scoped (mutex);
            pending.swap (jobs);
        }
        for (auto& job : pending)
            job();
    }

    std::mutex mutex;
    std::vector<std::function<void()>> jobs;
    juce::WaitableEvent arrived, resume;
    std::atomic<bool> stall { false };
};

/** El hilo de fondo de mentira: no hace nada hasta que el test lo pide. */
struct Background
{
    // El trabajo, fuera del hilo de mensajes; lo de después, de vuelta en él.
    std::function<void (std::function<void()>, std::function<void()>)> executor()
    {
        return [this] (std::function<void()> work, std::function<void()> then)
        { jobs.emplace_back (std::move (work), std::move (then)); };
    }

    void run()
    {
        for (auto& [work, then] : std::exchange (jobs, {}))
        {
            work();
            then();
        }
    }

    std::vector<std::pair<std::function<void()>, std::function<void()>>> jobs;
};
}
