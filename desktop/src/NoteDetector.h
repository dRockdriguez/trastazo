#pragma once

#include <juce_dsp/juce_dsp.h>

#include <array>
#include <cstdint>
#include <map>
#include <memory>
#include <span>
#include <vector>

namespace trastazo
{
/** Los ajustes del detector, medidos en prototipos/001-deteccion-notas. Los tiempos, en segundos. */
struct DetectorSettings
{
    double window = 0.12;       // audio que se usa tras el ataque
    double wait = 0.008;        // lo que se salta: el golpe de púa no tiene tono
    int lowest = 38;            // nota más grave que se tiene en cuenta
    double chordWindow = 0.16;  // un rasgueo tarda más en completarse
    double chordWait = 0.03;
    float minFlux = 0.1f;       // sensibilidad del detector de ataques
    float floor = 0.03f;        // nivel, respecto a lo más fuerte reciente, que se trata como ruido
};

/** Los ajustes para las cuerdas al aire (MIDI) de una pista: de bajo o de guitarra. */
DetectorSettings settingsFor (const std::vector<int>& strings);

/** Baja a la mitad la frecuencia de muestreo, las veces que haga falta, hasta los 48 kHz. */
class Decimator
{
public:
    explicit Decimator (double sampleRate);

    double outputRate() const { return rate; }
    /** Añade a `out` las muestras que salen. */
    void process (const float* samples, int count, std::vector<float>& out);

private:
    static constexpr int taps = 31;

    /** Un paso a la mitad: filtra lo que no cabría y se queda con una muestra de cada dos. */
    struct Stage
    {
        std::array<float, taps> history {};
        std::int64_t received = 0;
    };

    double rate;
    std::vector<Stage> stages;
    std::array<float, taps> kernel {};
};

/** Diferencia normalizada de YIN hasta el periodo más largo: 0 es periódica, 1 no lo es. La FFT
    tiene que dar para `x.size()` más lo que queda al quitarle `maximumLag`. */
std::vector<double> normalisedDifference (std::span<const float> x, int maximumLag, juce::dsp::FFT& fft);

// Parte de las notas pedidas que tienen que sonar para darlas por tocadas.
inline constexpr double requiredShare = 0.7;

struct Onset
{
    double time = 0.0;     // en segundos desde la primera muestra
    float strength = 0.0f; // cuánta novedad espectral trae
};

/** Encuentra cuándo empieza algo nuevo, a medida que llega la señal. */
class OnsetTracker
{
public:
    OnsetTracker (double sampleRate, const DetectorSettings& settings);

    /** Añade a `found` los ataques que ya se pueden dar por seguros. */
    void push (const float* samples, int count, std::vector<Onset>& found);

    /** Hasta qué segundo se sabe ya si ha habido ataques. */
    double confirmedUntil() const;

private:
    static constexpr int frameSize = 1024;
    static constexpr int hop = 128;
    static constexpr int lag = 4; // marcos con los que se compara cada uno

    void analyseFrame (std::vector<Onset>& found);
    void pickPeak (std::int64_t peakFrame, std::vector<Onset>& found);
    float flux (std::int64_t index) const { return fluxes[static_cast<std::size_t> (index - firstFlux)]; }

    const double sampleRate;
    const float floorLevel, minFlux;
    const int bins, framesBefore, framesAfter;
    const float decay;
    juce::dsp::FFT fft { 10 };
    std::vector<float> window, frame, spectrum;
    std::array<std::vector<float>, lag> previous; // espectros de los marcos anteriores
    int filled = frameSize - hop;                 // empieza con silencio delante
    float top = 1.0e-3f;
    std::vector<float> fluxes;
    std::int64_t firstFlux = 0, frames = 0;
    double lastPeak = -1.0;
};

std::vector<Onset> findOnsets (const std::vector<float>& signal, double sampleRate, const DetectorSettings& settings);

/** Comprueba si tras un ataque suena lo que se pide. No transcribe. */
class NoteDetector
{
public:
    /** ¿Suena la nota suelta `key` (MIDI) tras el ataque en el segundo `onset` de la señal? */
    bool hasNote (std::span<const float> signal, double sampleRate, double onset, const DetectorSettings& settings, int key);
    /** Para cada nota del acorde, si está presente. */
    std::vector<bool> chordNotes (std::span<const float> signal, double sampleRate, double onset,
                                  const DetectorSettings& settings, const std::vector<int>& keys);

    /** La parte de `keys` que suena. Una sola nota se comprueba por su periodo: 0 o 1. */
    double share (std::span<const float> signal, double sampleRate, double onset,
                  const DetectorSettings& settings, const std::vector<int>& keys);

private:
    /** Los armónicos de cada nota como los vería una ventana de un largo dado. */
    struct Templates
    {
        int firstKey = 0, firstBin = 0, bins = 0, notes = 0;
        std::vector<double> columns; // una columna por nota, seguidas
        std::vector<double> gram;    // el producto de las columnas entre sí
        std::vector<float> window;
    };

    /** Cuánto del espectro tras el ataque corresponde a cada nota MIDI, hasta `highest`. Vacío si
        no hay audio suficiente o es casi silencio. */
    std::vector<double> weights (std::span<const float> signal, double sampleRate, double onset,
                                 const DetectorSettings& settings, double wait, double window, int highest);
    const Templates& templatesFor (double sampleRate, int length, int firstKey, int highest);
    juce::dsp::FFT& fftOfOrder (int order);

    std::map<std::array<int, 4>, Templates> templates;
    std::map<int, std::unique_ptr<juce::dsp::FFT>> ffts;
};
}
