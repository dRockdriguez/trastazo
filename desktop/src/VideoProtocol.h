#pragma once

#include <juce_core/juce_core.h>

#include <optional>
#include <variant>
#include <vector>

// Mensajes del vídeo entre la app y la página. Los ejemplos están en desktop/protocol.
namespace trastazo
{
struct ResetVideo {};
struct ArmVideo { bool on; };
struct StartVideo { juce::int64 id; double from; }; // from, en la hora del motor
struct WriteVideo { juce::int64 id; juce::int64 position; juce::MemoryBlock data; };
struct FinishVideo { juce::int64 id; };
struct SaveVideo { juce::int64 id; };
struct DiscardVideo { juce::int64 id; };

using VideoCommand = std::variant<ResetVideo, ArmVideo, StartVideo, WriteVideo, FinishVideo, SaveVideo, DiscardVideo>;

enum class VideoFailure { diskFull, writeFailed };

struct VideoSound
{
    double seconds; // la hora en la que se oye la primera muestra
    double sampleRate;
    std::vector<float> samples; // estéreo intercalado
};
struct VideoWritten { juce::int64 id; juce::int64 position; };
struct VideoFailed { juce::int64 id; VideoFailure reason; };
struct VideoReady { juce::int64 id; juce::String url; };
struct VideoSaved { juce::int64 id; };
struct VideoSaveCancelled { juce::int64 id; };
struct VideoSaveFailed { juce::int64 id; };
struct VideoDiscarded { juce::int64 id; };
struct VideoFinishRequested {};

using VideoEvent = std::variant<VideoSound, VideoWritten, VideoFailed, VideoReady, VideoSaved, VideoSaveCancelled,
                                VideoSaveFailed, VideoDiscarded, VideoFinishRequested>;

juce::var toVar (const VideoSound& event);
juce::var toVar (const VideoWritten& event);
juce::var toVar (const VideoFailed& event);
juce::var toVar (const VideoReady& event);
juce::var toVar (const VideoSaved& event);
juce::var toVar (const VideoSaveCancelled& event);
juce::var toVar (const VideoSaveFailed& event);
juce::var toVar (const VideoDiscarded& event);
juce::var toVar (const VideoFinishRequested& event);

// Sin valor si la orden no se conoce o no está bien formada.
std::optional<VideoCommand> parseVideoCommand (const juce::var& message);
}
