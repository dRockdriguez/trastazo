#pragma once

#include <juce_core/juce_core.h>

#include <map>
#include <optional>
#include <vector>

// La medida del detector con las tomas del prototipo 001. No va en la app.
namespace trastazo::evaluation
{
struct TakeEvent
{
    double pulse = 0.0;    // contado desde el final de la cuenta atrás
    double duration = 0.0; // en pulsos
    juce::String name;     // el del acorde
    std::vector<int> keys; // MIDI
};

struct Take
{
    juce::String id, instrument, group;
    double bpm = 0.0;
    double countIn = 0.0; // pulsos
    std::vector<int> strings;
    std::vector<TakeEvent> events;

    double secondsOf (double pulse) const { return (countIn + pulse) * 60.0 / bpm; }
};

struct Chord
{
    juce::String name;
    std::vector<int> keys;
};

struct Takes
{
    std::vector<Take> takes;
    std::vector<Chord> chords;
};

std::optional<Takes> readTakes (const juce::File& file);

struct Rate
{
    int passed = 0, total = 0;

    void add (bool ok) { passed += ok ? 1 : 0; ++total; }
    double value() const { return total > 0 ? static_cast<double> (passed) / total : 0.0; }
};

/** Lo mismo que mide evaluar.py. Las aceptaciones falsas se piden a propósito. */
struct Report
{
    Rate notes, chords, wrongNotes, wrongChords, unrepeated, noise, techniques;
    std::map<juce::String, Rate> byTake;
    std::map<juce::String, double> offsets; // desfase de cada grabación, en segundos
    std::vector<double> analysisSeconds;    // lo que tarda cada análisis
    juce::StringArray missing;

    bool meetsLimits() const;
    juce::String text() const;
};

/** Mide las grabaciones de `folder`, llamadas como su toma: g1-notas.wav... */
Report measure (const Takes& takes, const juce::File& folder);
}
