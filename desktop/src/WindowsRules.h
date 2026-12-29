#pragma once

#include <juce_core/juce_core.h>

#include <optional>
#include <vector>

// Lo que se decide con lo que dice Windows. Leerlo es cosa de Platform_windows.cpp.
namespace trastazo::windows
{
/** El micrófono y los altavoces del propio PC. Recibe PKEY_Device_EnumeratorName y PKEY_AudioEndpoint_FormFactor. */
bool isBuiltIn (const juce::String& enumerator, int formFactor);

/** Recibe los permisos del micrófono que hay en el registro. Falta el que no está escrito. */
bool isMicrophoneDenied (const std::vector<std::optional<juce::String>>& values);
}
