#include "VideoController.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <iterator>
#include <utility>
#include <variant>

namespace trastazo
{
namespace
{
constexpr double recentSeconds = 0.5;
constexpr double longestSoundSeconds = 0.1;
constexpr double finishTimeoutSeconds = 10.0;

double secondsOf (const VideoSound& sound)
{
    return static_cast<double> (sound.samples.size() / 2) / sound.sampleRate;
}

/** Si `next` sigue a `sound` sin huecos y caben en un solo aviso. Los dos van a la misma frecuencia. */
bool canJoin (const VideoSound& sound, const VideoSound& next)
{
    const auto gap = next.seconds - (sound.seconds + secondsOf (sound));
    return std::abs (gap) * sound.sampleRate < 0.5 && secondsOf (sound) + secondsOf (next) <= longestSoundSeconds;
}
}

VideoController::VideoController (Dependencies dependenciesToUse) : dependencies (std::move (dependenciesToUse)) {}

void VideoController::handle (const VideoCommand& command)
{
    std::visit ([this] (const auto& known) { apply (known); }, command);
}

void VideoController::tick()
{
    collectSound();
    finishMoving();
    // Mientras se mueve, el archivo es del otro hilo.
    if (! moving.valid())
        dependencies.file.deleteDiscarded();
    giveUpFinishing();
}

void VideoController::requestClose()
{
    if (closing != Closing::none)
        return;

    if (isSaving())
    {
        closing = Closing::saving;
        return;
    }
    if (! video.has_value())
    {
        quit();
        return;
    }

    closing = Closing::asking;
    dependencies.askBeforeClosing ([this] (CloseChoice choice) { closeWith (choice); });
}

void VideoController::apply (const ResetVideo&)
{
    isArmed = false;
    closeVideo();
    // Si se está moviendo, se deja terminar.
    if (! moving.valid())
        dependencies.file.discard();
}

void VideoController::apply (const ArmVideo& command)
{
    isArmed = command.on;
    updateCopying();
}

void VideoController::apply (const StartVideo& command)
{
    if (video.has_value())
        return;

    // Reservar el sitio puede tardar: antes se vacía la cola, para que quepa lo que suene mientras tanto.
    keepSound();
    // Tras recargar la página puede quedar un vídeo moviéndose, y solo hay sitio para uno.
    const auto failure = moving.valid() ? VideoFailure::writeFailed : dependencies.file.start();
    if (failure.has_value())
    {
        send (VideoFailed { command.id, *failure });
        return;
    }

    video.emplace (Video { command.id, SoundConverter (command.from) });
    updateCopying();
    sendSound (std::exchange (recentSound, {}));
    collectSound();
}

void VideoController::apply (const WriteVideo& command)
{
    auto* const current = find (command.id);
    if (current == nullptr || ! current->isRecording)
        return;

    const auto outcome = dependencies.file.write (command.position, command.data);
    if (outcome.failure.has_value() && ! current->failure.has_value())
    {
        current->failure = outcome.failure;
        send (VideoFailed { command.id, *outcome.failure });
    }
    if (outcome.stored)
    {
        current->hasContent = true;
        send (VideoWritten { command.id, command.position });
    }
    else
    {
        current->isMissingData = true;
    }
}

void VideoController::apply (const FinishVideo& command)
{
    auto* const current = find (command.id);
    if (current == nullptr || ! current->isRecording)
        return;

    current->isRecording = false;
    updateCopying();
    const auto canBeOpened = current->hasContent && ! current->isMissingData;
    if (const auto url = canBeOpened ? dependencies.server.serve (dependencies.file.file()) : std::nullopt)
    {
        send (VideoReady { command.id, *url });
        if (closing == Closing::finishing)
        {
            closing = Closing::saving;
            chooseDestination();
        }
        return;
    }

    const auto reason = current->failure.value_or (VideoFailure::writeFailed);
    closeVideo();
    dependencies.file.discard();
    send (VideoFailed { command.id, reason });
}

void VideoController::apply (const SaveVideo& command)
{
    const auto* const current = find (command.id);
    if (current == nullptr || current->isRecording || dialog != nullptr)
        return;

    chooseDestination();
}

void VideoController::apply (const DiscardVideo& command)
{
    if (find (command.id) == nullptr)
        return;

    closeVideo();
    dependencies.file.discard();
    send (VideoDiscarded { command.id });
}

VideoController::Video* VideoController::find (juce::int64 id)
{
    return video.has_value() && video->id == id && ! moving.valid() ? &*video : nullptr;
}

void VideoController::closeVideo()
{
    video.reset();
    dialog.reset();
    // Ya no hay nada que esperar para cerrar la app, salvo la respuesta a la pregunta o que acabe de moverse.
    if (closing != Closing::asking && ! moving.valid())
        closing = Closing::none;
    dependencies.server.stop();
    updateCopying();
}

void VideoController::chooseDestination()
{
    dialog = std::make_shared<bool> (true);
    dependencies.chooseDestination ([this, id = video->id, asked = std::weak_ptr<bool> (dialog)] (std::optional<juce::File> destination)
    {
        if (asked.expired())
            return;

        dialog.reset();
        if (destination.has_value())
            moveTo (*destination);
        else
        {
            if (closing == Closing::saving)
                closing = Closing::none;
            send (VideoSaveCancelled { id });
        }
    });
}

void VideoController::moveTo (const juce::File& destination)
{
    // Windows no deja mover un archivo abierto.
    dependencies.server.release();
    const auto move = std::make_shared<std::packaged_task<bool()>> (
        [&file = dependencies.file, destination] { return file.moveTo (destination); });
    moving = move->get_future();
    dependencies.runInBackground ([move] { (*move)(); });
}

void VideoController::finishMoving()
{
    if (! moving.valid() || moving.wait_for (std::chrono::seconds (0)) != std::future_status::ready)
        return;

    const auto moved = moving.get();
    const auto shouldQuit = closing == Closing::saving && (moved || ! video.has_value());
    if (closing == Closing::saving)
        closing = Closing::none;

    if (! video.has_value())
    {
        // La página se recargó mientras tanto: ya no hay a quién avisar.
        if (! moved)
            dependencies.file.discard();
    }
    else if (const auto id = video->id; moved)
    {
        closeVideo();
        send (VideoSaved { id });
    }
    else
    {
        dependencies.server.serve (dependencies.file.file()); // en la misma dirección
        send (VideoSaveFailed { id });
    }

    if (shouldQuit)
        quit();
}

void VideoController::closeWith (CloseChoice choice)
{
    closing = Closing::none;
    if (choice == CloseChoice::cancel)
        return;

    if (choice == CloseChoice::discard)
    {
        if (video.has_value())
            apply (DiscardVideo { video->id });
        requestClose(); // si se estaba moviendo, espera a que acabe
        return;
    }

    if (isRecording())
    {
        closing = Closing::finishing;
        finishDeadline = dependencies.secondsNow() + finishTimeoutSeconds;
        send (VideoFinishRequested {});
    }
    else if (video.has_value())
    {
        closing = Closing::saving;
        // La página ha podido empezar a guardarlo mientras se preguntaba.
        if (! isSaving())
            chooseDestination();
    }
}

void VideoController::quit()
{
    dependencies.file.deleteDiscarded();
    dependencies.quit();
}

void VideoController::giveUpFinishing()
{
    if (closing == Closing::finishing && dependencies.secondsNow() >= finishDeadline)
        closing = Closing::none;
}

void VideoController::updateCopying()
{
    const auto shouldCopy = isArmed || isRecording();
    if (shouldCopy == isCopying)
        return;

    // Lo que quedara es de antes.
    dependencies.tap.take();
    recentSound.clear();
    isCopying = shouldCopy;
    dependencies.tap.setOn (shouldCopy);
}

void VideoController::keepSound()
{
    auto sounds = dependencies.tap.take();
    if (sounds.empty())
        return;

    lastSoundAt = dependencies.secondsNow();
    std::move (sounds.begin(), sounds.end(), std::back_inserter (recentSound));
}

void VideoController::collectSound()
{
    if (isRecording())
    {
        sendSound (dependencies.tap.take());
        return;
    }

    keepSound();
    // Sin aparato no llega nada que empuje lo anterior.
    if (dependencies.secondsNow() - lastSoundAt > recentSeconds)
        recentSound.clear();
    if (recentSound.empty())
        return;

    const auto oldest = recentSound.back().seconds - recentSeconds;
    recentSound.erase (recentSound.begin(), std::find_if (recentSound.begin(), recentSound.end(),
                                                          [oldest] (const auto& sound) { return sound.seconds >= oldest; }));
}

void VideoController::sendSound (std::vector<VideoSound> sounds)
{
    std::optional<VideoSound> joined;
    for (auto& sound : sounds)
    {
        auto converted = video->sound.convert (std::move (sound));
        if (! converted.has_value())
            continue;

        if (joined.has_value() && canJoin (*joined, *converted))
        {
            joined->samples.insert (joined->samples.end(), converted->samples.begin(), converted->samples.end());
            continue;
        }
        if (joined.has_value())
            send (std::move (*joined));
        joined = std::move (converted);
    }
    if (joined.has_value())
        send (std::move (*joined));
}

void VideoController::send (const VideoEvent& event)
{
    if (onEvent)
        onEvent (event);
}
}
