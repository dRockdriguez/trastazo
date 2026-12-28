#include "Platform.h"

// En Linux la app solo se usa para desarrollar.
namespace trastazo::platform
{
InputDevice describeInput (const juce::String& name) { return { name, 1, false }; }
OutputDevice describeOutput (const juce::String& name) { return { name, false }; }
struct OverloadCounter::Listeners {};
OverloadCounter::OverloadCounter (const std::optional<juce::String>&, const juce::String&) {}
OverloadCounter::~OverloadCounter() = default;
int OverloadCounter::count() const { return 0; }
void requestMicrophone (std::function<void (bool)> done) { done (true); }
bool removeFrameRateLimit (juce::Component&) { return false; }
}
