#pragma once

#include "Hardware.h"

#include <juce_audio_devices/juce_audio_devices.h>

namespace trastazo
{
/** Cuenta los bloques que el sistema da por perdidos mientras los aparatos están abiertos. */
class OverloadCounter
{
public:
    virtual ~OverloadCounter() = default;
    virtual int count() const = 0;
};

/** Aparatos que se usan de la misma manera. Las funciones reciben los nombres que da JUCE, que numera los repetidos, sin el sufijo. */
struct DeviceFamily
{
    /** Se añade al nombre de sus aparatos, para distinguirlos de los de otra familia. */
    juce::String suffix;
    /** Formas de abrir los mismos aparatos, por orden de preferencia. Hay al menos una. */
    std::vector<std::unique_ptr<juce::AudioIODeviceType>> modes;
    /**
        La entrada y la salida son el mismo aparato, como en ASIO. JUCE da los drivers instalados, estén
        conectados o no: hay que abrirlos para saberlo, y no se usan las funciones que los describen.
    */
    bool sharesBothSides = false;
    std::function<InputDevice (const juce::String& name)> describeInput;
    std::function<OutputDevice (const juce::String& name)> describeOutput;
    /** Sin entrada, solo los de la salida. Vacío si basta con lo que cuenta el aparato abierto. */
    std::function<std::unique_ptr<OverloadCounter> (const std::optional<juce::String>& input, const juce::String& output)> countOverloads;
};
}
