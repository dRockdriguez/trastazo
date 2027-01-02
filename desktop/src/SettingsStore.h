#pragma once

#include "DrumPieces.h"

#include <juce_core/juce_core.h>

#include <map>
#include <optional>

namespace trastazo
{
struct SavedInput
{
    juce::String device;
    int channel = 0;
};

/** La clase de la entrada en uso: solo se usa una cada vez. */
enum class InputKind { audio, midi };

struct SavedPlugin
{
    juce::String id;
    juce::String name;
    juce::MemoryBlock state;
};

struct SavedDrums
{
    juce::String id;
    juce::String name;
};

struct PendingPlugin
{
    juce::String id;
    juce::String name;
};

// Los valores iniciales son los de la primera vez que se abre la app.
struct Settings
{
    std::optional<InputKind> inputKind;         // sin valor si no se ha elegido ninguna
    std::optional<SavedInput> input;            // la de audio, aunque no esté en uso
    std::optional<juce::String> output;
    std::optional<SavedPlugin> plugin;
    std::optional<PendingPlugin> pendingPlugin; // el que se estaba cargando
    std::optional<SavedDrums> drums;            // la batería MIDI, aunque no esté en uso
    std::map<int, Pad> drumPads;                // solo los pads cambiados, por su número MIDI
    bool pluginBlocked = false;                 // el guardado cerró la app: no se carga solo
    int volume = 50; // el del instrumento
    int masterVolume = 100;
    int metronomeVolume = 50;
    int noteSpacing = 150;
    bool tracksPanelOpen = true;
};

class SettingsStore
{
public:
    explicit SettingsStore (const juce::File& fileToUse);

    // Lo que falta o no se entiende toma el valor de la primera vez.
    Settings load() const;

    // Al volver, los ajustes ya están en disco. Si falla, queda el archivo anterior.
    bool save (const Settings& settings) const;

private:
    const juce::File file;
};
}
