#pragma once

#include "Hardware.h"

#include <juce_gui_basics/juce_gui_basics.h>

/** Lo que hay que preguntar directamente a cada sistema. */
namespace trastazo::platform
{
/** Los nombres son los que da JUCE, que numera los repetidos. */
InputDevice describeInput (const juce::String& name);
OutputDevice describeOutput (const juce::String& name);

/** Cuenta los bloques que el sistema da por perdidos mientras los aparatos están abiertos. Sin entrada, solo los de la salida. */
class OverloadCounter
{
public:
    OverloadCounter (const std::optional<juce::String>& input, const juce::String& output);
    ~OverloadCounter();
    int count() const;

private:
    struct Listeners;
    const std::unique_ptr<Listeners> listeners;

    JUCE_DECLARE_NON_COPYABLE (OverloadCounter)
};

/** Puede responder desde cualquier hilo. */
void requestMicrophone (std::function<void (bool granted)> done);

/** Deja que la página pinte al ritmo de la pantalla. Falso si el sistema no lo permite: la app funciona igual. */
bool removeFrameRateLimit (juce::Component& webView);
}
