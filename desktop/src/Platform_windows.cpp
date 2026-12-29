#include "Platform.h"

namespace trastazo::platform
{
InputDevice describeInput (const juce::String& name) { return { name, 1, false }; }
OutputDevice describeOutput (const juce::String& name) { return { name, false }; }
struct OverloadCounter::Listeners {};
OverloadCounter::OverloadCounter (const std::optional<juce::String>&, const juce::String&) {}
OverloadCounter::~OverloadCounter() = default;
int OverloadCounter::count() const { return 0; }
void requestMicrophone (std::function<void (bool)> done) { done (true); }

// WebView2 ya pinta al ritmo de la pantalla.
bool removeFrameRateLimit (juce::Component&) { return true; }
}
