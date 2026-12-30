#include "Bridge.h"

#include "PageServer.h"
#include "Platform.h"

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

Bridge::Bridge (SoundController& controllerToUse)
    : controller (controllerToUse),
      page (systemOptions()
                .withKeepPageLoadedWhenBrowserIsHidden()
                .withNativeIntegrationEnabled()
                .withResourceProvider (serve)
                .withEventListener ("soundCommand", [this] (const juce::var& message)
                {
                    if (const auto command = parseCommand (message))
                        controller.handle (*command);
                }))
{
    controller.onState = [this] (const SoundState& state) { page.emitEventIfBrowserIsVisible ("soundState", toVar (state)); };
    controller.onInputLevel = [this] (float peak) { page.emitEventIfBrowserIsVisible ("inputLevel", levelMessage (peak)); };
    controller.onAudioClock = [this] (const AudioClockState& clock) { page.emitEventIfBrowserIsVisible ("audioClock", toVar (clock)); };
    // Al momento, sin esperar al siguiente `tick`.
    controller.onNoteMarks = [this] (const NoteMarks& marks) { page.emitEventIfBrowserIsVisible ("noteMarks", toVar (marks)); };

    addAndMakeVisible (page);
    page.goToURL (juce::WebBrowserComponent::getResourceProviderRoot());
    startTimer (tickMilliseconds);
}

Bridge::~Bridge()
{
    stopTimer();
    controller.onState = nullptr;
    controller.onInputLevel = nullptr;
    controller.onAudioClock = nullptr;
    controller.onNoteMarks = nullptr;
}

void Bridge::resized() { page.setBounds (getLocalBounds()); }

void Bridge::parentHierarchyChanged() { frameRateChecked = false; }

void Bridge::timerCallback()
{
    // La vista de la página no existe hasta que la ventana está en la pantalla.
    if (! frameRateChecked && isShowing())
    {
        frameRateChecked = true;
        platform::removeFrameRateLimit (page);
    }
    controller.tick();
}
}
