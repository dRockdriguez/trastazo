#pragma once

#include <juce_core/juce_core.h>

#include <initializer_list>
#include <optional>

// Crear y leer valores de JSON sin conversiones: un valor de otro tipo no se usa.
namespace trastazo
{
juce::var makeObject (std::initializer_list<juce::NamedValueSet::NamedValue> properties);

std::optional<juce::String> readString (const juce::var& value);
std::optional<bool> readBool (const juce::var& value);
std::optional<double> readNumber (const juce::var& value);

// Un número que no es negativo.
std::optional<double> readMeasure (const juce::var& value);
std::optional<int> readCount (const juce::var& value);

// Un entero que no es negativo, menor que 2^53: desde ahí la página ya no distingue cada uno del siguiente.
std::optional<juce::int64> readInteger (const juce::var& value);

// Los bytes de un texto en base64.
std::optional<juce::MemoryBlock> readBase64 (const juce::var& value);

// Un entero; fuera del margen se ajusta al extremo.
std::optional<int> readWithin (const juce::var& value, int lowest, int highest);
}
