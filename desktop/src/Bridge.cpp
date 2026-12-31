#include "Bridge.h"

#include "PageServer.h"
#include "Platform.h"

#include <variant>

namespace trastazo
{
namespace
{
constexpr int tickMilliseconds = 60;

std::optional<juce::WebBrowserComponent::Resource> serve (const juce::String& path)
{
    const auto file = findPageFile (path);
    if (! file.has_value())
        return std::nullopt;

    const auto* start = reinterpret_cast<const std::byte*> (file->data);
    return juce::WebBrowserComponent::Resource { { start, start + file->size }, file->mimeType };
}

juce::WebBrowserComponent::Options systemOptions()
{
    using Options = juce::WebBrowserComponent::Options;
   #if JUCE_WINDOWS
    // Los datos de WebView2 van aparte, porque junto al programa puede no haber permiso para escribir.
    const auto data = juce::File::getSpecialLocation (juce::File::windowsLocalAppData).getChildFile ("trastazo/WebView2");
    return Options {}
        .withBackend (Options::Backend::webview2)
        .withWinWebView2Options (Options::WinWebView2 {}.withUserDataFolder (data)
                                                        .withBackgroundColour (juce::Colour (0xff0b0e17))
                                                        .withStatusBarDisabled());
   #else
    return Options {};
   #endif
}

juce::var levelMessage (float peak)
{
    auto message = std::make_unique<juce::DynamicObject>();
    message->setProperty ("peak", peak);
    return message.release();
}
}

Bridge::Bridge (SoundController& soundToUse, VideoController& videoToUse, LibraryController& libraryToUse, UpdateController& updatesToUse)
    : sound (soundToUse),
      video (videoToUse),
      library (libraryToUse),
      updates (updatesToUse),
      page (systemOptions()
                .withKeepPageLoadedWhenBrowserIsHidden()
                .withNativeIntegrationEnabled()
                .withResourceProvider (serve)
                .withEventListener ("soundCommand", [this] (const juce::var& message)
                {
                    if (const auto command = parseCommand (message))
                        sound.handle (*command);
                })
                .withEventListener ("videoCommand", [this] (const juce::var& message)
                {
                    if (const auto command = parseVideoCommand (message))
                        video.handle (*command);
                })
                .withEventListener ("libraryCommand", [this] (const juce::var& message)
                {
                    if (const auto command = parseLibraryCommand (message))
                        library.handle (*command);
                })
                .withEventListener ("updateCommand", [this] (const juce::var& message)
                {
                    if (const auto command = parseUpdateCommand (message))
                        updates.handle (*command);
                }))
{
    // A pesar del nombre, solo deja de mandar si se oculta este componente: con la ventana minimizada o tapada, llega.
    sound.onState = [this] (const SoundState& state) { page.emitEventIfBrowserIsVisible ("soundState", toVar (state)); };
    sound.onInputLevel = [this] (float peak) { page.emitEventIfBrowserIsVisible ("inputLevel", levelMessage (peak)); };
    sound.onAudioClock = [this] (const AudioClockState& clock) { page.emitEventIfBrowserIsVisible ("audioClock", toVar (clock)); };
    // Al momento, sin esperar al siguiente `tick`.
    sound.onNoteMarks = [this] (const NoteMarks& marks) { page.emitEventIfBrowserIsVisible ("noteMarks", toVar (marks)); };
    sound.onTunerReading = [this] (const TunerReading& reading) { page.emitEventIfBrowserIsVisible ("tunerReading", toVar (reading)); };
    sound.onDrumHit = [this] (const DrumHit& hit) { page.emitEventIfBrowserIsVisible ("drumHit", toVar (hit)); };
    video.onEvent = [this] (const VideoEvent& event)
    {
        page.emitEventIfBrowserIsVisible ("videoEvent", std::visit ([] (const auto& known) { return toVar (known); }, event));
    };
    library.onEvent = [this] (const LibraryEvent& event)
    {
        page.emitEventIfBrowserIsVisible ("libraryEvent", std::visit ([] (const auto& known) { return toVar (known); }, event));
    };

    updates.onState = [this] (const UpdateState& state) { page.emitEventIfBrowserIsVisible ("updateState", toVar (state)); };

    addAndMakeVisible (page);
    page.goToURL (juce::WebBrowserComponent::getResourceProviderRoot());
    startTimer (tickMilliseconds);
}

Bridge::~Bridge()
{
    stopTimer();
    sound.onState = nullptr;
    sound.onInputLevel = nullptr;
    sound.onAudioClock = nullptr;
    sound.onNoteMarks = nullptr;
    sound.onTunerReading = nullptr;
    sound.onDrumHit = nullptr;
    video.onEvent = nullptr;
    library.onEvent = nullptr;
    updates.onState = nullptr;
}

void Bridge::resized() { page.setBounds (getLocalBounds()); }

void Bridge::parentHierarchyChanged() { viewPrepared = false; }

void Bridge::timerCallback()
{
    // La vista de la página no existe hasta que la ventana está en la pantalla.
    if (! viewPrepared && isShowing())
    {
        viewPrepared = true;
        platform::removeFrameRateLimit (page);
        platform::allowCamera (page);
    }
    sound.tick();
    video.tick();
    library.tick();
}
}
