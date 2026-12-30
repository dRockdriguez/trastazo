#pragma once

#include "SoundController.h"
#include "VideoController.h"

#include <juce_gui_extra/juce_gui_extra.h>

namespace trastazo
{
/** La página, dentro de la ventana. Pasa los mensajes entre ella y los dos controladores. */
class Bridge final : public juce::Component, private juce::Timer
{
public:
    Bridge (SoundController&, VideoController&);
    ~Bridge() override;

    void resized() override;
    void parentHierarchyChanged() override;

private:
    void timerCallback() override;

    SoundController& sound;
    VideoController& video;
    juce::WebBrowserComponent page;
    bool viewPrepared = false;

    JUCE_DECLARE_NON_COPYABLE (Bridge)
};
}
