#pragma once

#include <juce_gui_basics/juce_gui_basics.h>

// WebKit limita las páginas a unas 60 imágenes por segundo aunque la pantalla dé 120.
// Quitar ese límite usa funciones privadas de WebKit: vale para una app propia, no para el App Store.
// Devuelve false si no se ha podido cambiar.
#if JUCE_MAC
bool usarRitmoDePantalla (juce::Component& web, bool activado);
juce::String estadoDelMac();
#else
inline bool usarRitmoDePantalla (juce::Component&, bool) { return false; }
inline juce::String estadoDelMac() { return {}; }
#endif
