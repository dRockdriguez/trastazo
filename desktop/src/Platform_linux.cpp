#include "Platform.h"

// En Linux la app solo se usa para desarrollar.
namespace trastazo::platform
{
std::vector<DeviceFamily> createDeviceFamilies()
{
    DeviceFamily alsa;
    alsa.modes.emplace_back (juce::AudioIODeviceType::createAudioIODeviceType_ALSA());
    alsa.describeInput = [] (const juce::String& name) { return InputDevice { name, 1, false }; };
    alsa.describeOutput = [] (const juce::String& name) { return OutputDevice { name, false }; };

    std::vector<DeviceFamily> families;
    families.push_back (std::move (alsa));
    return families;
}

void requestMicrophone (std::function<void (bool)> done) { done (true); }
bool removeFrameRateLimit (juce::Component&) { return false; }
void allowCameraBeforeCreatingWebView() {}
void allowCamera (juce::Component&) {}
}
