#pragma once

#include "LibraryController.h"
#include "SoundController.h"
#include "UpdateController.h"
#include "VideoController.h"

#include <juce_gui_extra/juce_gui_extra.h>

namespace trastazo
{
/** La página, dentro de la ventana. Pasa los mensajes entre ella y los cuatro controladores. */
class Bridge final : public juce::Component, private juce::Timer
{
public:
    Bridge (SoundController&, VideoController&, LibraryController&, UpdateController&);
    ~Bridge() override;

    void resized() override;
    void parentHierarchyChanged() override;

private:
    void timerCallback() override;

    SoundController& sound;
    VideoController& video;
    LibraryController& library;
    UpdateController& updates;
    juce::WebBrowserComponent page;
    bool viewPrepared = false;

    JUCE_DECLARE_NON_COPYABLE (Bridge)
};
}
