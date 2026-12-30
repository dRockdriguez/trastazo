#pragma once

#include "DeviceFamily.h"

#include <juce_gui_basics/juce_gui_basics.h>

/** Lo que hay que preguntar directamente a cada sistema. */
namespace trastazo::platform
{
/** Los aparatos de audio del sistema. */
std::vector<DeviceFamily> createDeviceFamilies();

/** Puede responder desde cualquier hilo. */
void requestMicrophone (std::function<void (bool granted)> done);

/** Deja que la página pinte al ritmo de la pantalla. Falso si el sistema no lo permite: la app funciona igual. */
bool removeFrameRateLimit (juce::Component& webView);

/** Evitan que la ventana web pregunte por la cámara además del sistema. En Windows se pide antes de crearla;
    en Mac, cuando ya está en la pantalla. Donde no hace falta, no hacen nada. */
void allowCameraBeforeCreatingWebView();
void allowCamera (juce::Component& webView);
}
