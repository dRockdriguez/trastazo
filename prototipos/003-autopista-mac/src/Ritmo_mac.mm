#include "Ritmo.h"

#import <WebKit/WebKit.h>
#import <objc/message.h>

static WKWebView* buscarWebView (NSView* vista)
{
    if ([vista isKindOfClass: [WKWebView class]])
        return (WKWebView*) vista;
    for (NSView* hija in [vista subviews])
        if (WKWebView* encontrada = buscarWebView (hija))
            return encontrada;
    return nil;
}

bool usarRitmoDePantalla (juce::Component& web, bool activado)
{
    auto* ventana = web.getPeer();
    WKWebView* vista = ventana != nullptr ? buscarWebView ((NSView*) ventana->getNativeHandle()) : nil;
    if (vista == nil)
        return false;

    WKPreferences* preferencias = [[vista configuration] preferences];
    const SEL listar = NSSelectorFromString (@"_features");
    const SEL cambiar = NSSelectorFromString (@"_setEnabled:forFeature:");
    if (! [WKPreferences respondsToSelector: listar] || ! [preferencias respondsToSelector: cambiar])
        return false;

    NSArray* funciones = reinterpret_cast<NSArray* (*) (id, SEL)> (objc_msgSend) ([WKPreferences class], listar);
    for (id funcion in funciones)
        if ([[funcion valueForKey: @"key"] isEqual: @"PreferPageRenderingUpdatesNear60FPSEnabled"])
        {
            reinterpret_cast<void (*) (id, SEL, BOOL, id)> (objc_msgSend) (preferencias, cambiar, activado ? NO : YES, funcion);
            return true;
        }
    return false;
}

juce::String estadoDelMac()
{
    NSProcessInfo* mac = [NSProcessInfo processInfo];
    juce::String s;
    s << "pantalla de hasta " << (int) [[NSScreen mainScreen] maximumFramesPerSecond] << " Hz, bajo consumo "
      << ([mac isLowPowerModeEnabled] ? juce::String::fromUTF8 ("ACTIVADO") : juce::String ("no")) << ", temperatura "
      << (int) [mac thermalState] << " de 3";
    return s;
}
