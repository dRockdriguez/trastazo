#pragma once

#include "SoundController.h"

#include <juce_gui_extra/juce_gui_extra.h>

namespace trastazo
{
/** La página, dentro de la ventana. Pasa los mensajes entre ella y SoundController. */
class Bridge final : public juce::Component, private juce::Timer
{
public:
    explicit Bridge (SoundController&);
    ~Bridge() override;

    void resized() override;
    void parentHierarchyChanged() override;

private:
    void timerCallback() override;

    SoundController& controller;
    juce::WebBrowserComponent page;
    bool frameRateChecked = false;

    JUCE_DECLARE_NON_COPYABLE (Bridge)
};
}
