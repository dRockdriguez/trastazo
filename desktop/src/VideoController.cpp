#include "VideoController.h"

#include <chrono>
#include <utility>
#include <variant>

namespace trastazo
{
namespace
{
constexpr double recentSeconds = 0.5;
constexpr double defaultSampleRate = 48000.0;

/** La del aparato, si es de las habituales en un vídeo. */
double videoSampleRate (const std::deque<VideoSound>& recentSound)
{
    if (! recentSound.empty() && juce::exactlyEqual (recentSound.back().sampleRate, 44100.0))
        return 44100.0;
    return defaultSampleRate;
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

    // Tras recargar la página puede quedar un vídeo moviéndose, y solo hay sitio para uno.
    const auto failure = moving.valid() ? VideoFailure::writeFailed : dependencies.file.start();
    if (failure.has_value())
    {
        send (VideoFailed { command.id, *failure });
        return;
    }

    collectSound();
    video.emplace (Video { command.id, SoundConverter (command.from, videoSampleRate (recentSound)) });
    updateCopying();
    for (auto& sound : std::exchange (recentSound, {}))
        sendSound (std::move (sound));
}

void VideoController::apply (const WriteVideo& command)
{
    auto* const current = find (command.id);
    if (current == nullptr || ! current->isRecording)
        return;

    const auto outcome = dependencies.file.write (command.position, command.data);
    if (outcome.failure.has_value() && ! std::exchange (current->hasFailed, true))
        send (VideoFailed { command.id, *outcome.failure });
    if (outcome.stored)
        send (VideoWritten { command.id, command.position });
}

void VideoController::apply (const FinishVideo& command)
{
    auto* const current = find (command.id);
    if (current == nullptr || ! current->isRecording)
        return;

    current->isRecording = false;
    updateCopying();
    if (const auto url = dependencies.server.serve (dependencies.file.file()))
    {
        send (VideoReady { command.id, *url });
        return;
    }

    closeVideo();
    dependencies.file.discard();
    send (VideoFailed { command.id, VideoFailure::writeFailed });
}

void VideoController::apply (const SaveVideo& command)
{
    const auto* const current = find (command.id);
    if (current == nullptr || current->isRecording || dialog != nullptr)
        return;

    dialog = std::make_shared<bool> (true);
    dependencies.chooseDestination ([this, id = command.id, asked = std::weak_ptr<bool> (dialog)] (std::optional<juce::File> destination)
    {
        if (asked.expired())
            return;

        dialog.reset();
        if (destination.has_value())
            moveTo (*destination);
        else
            send (VideoSaveCancelled { id });
    });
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
    dependencies.server.stop();
    updateCopying();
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
    if (! video.has_value())
    {
        // La página se recargó mientras tanto: ya no hay a quién avisar.
        if (! moved)
            dependencies.file.discard();
        return;
    }

    const auto id = video->id;
    if (moved)
    {
        closeVideo();
        send (VideoSaved { id });
    }
    else
    {
        dependencies.server.serve (dependencies.file.file()); // en la misma dirección
        send (VideoSaveFailed { id });
    }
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

void VideoController::collectSound()
{
    for (auto& sound : dependencies.tap.take())
    {
        if (isRecording())
        {
            sendSound (std::move (sound));
            continue;
        }

        recentSound.push_back (std::move (sound));
        while (recentSound.front().seconds < recentSound.back().seconds - recentSeconds)
            recentSound.pop_front();
    }
}

void VideoController::sendSound (VideoSound sound)
{
    if (auto converted = video->sound.convert (std::move (sound)))
        send (std::move (*converted));
}

void VideoController::send (const VideoEvent& event)
{
    if (onEvent)
        onEvent (event);
}
}
