#pragma once

#include "NoteDetector.h"

#include <cstddef>
#include <memory>
#include <optional>
#include <vector>

namespace trastazo
{
/** Lo que la partitura pide en un instante: una nota o un acorde. */
struct ExpectedNote
{
    double start = 0.0; // segundo de la canción
    std::vector<int> keys;
};

struct Verdict
{
    int index = 0; // posición en la lista de notas
    bool hit = false;
};

/** Decide si cada nota de la partitura se ha tocado. No usa hilos ni reloj: la hora la dan el
    audio y los trozos de canción que recibe. */
class NoteJudge
{
public:
    /** Empieza de cero: descarta las pendientes y no admite trozos de canción anteriores a la hora
        `since`. Con las mismas cuerdas, la detección de ataques sigue. */
    void setNotes (const std::vector<int>& newStrings, std::vector<ExpectedNote> newNotes, double since = 0.0);
    /** La canción va de `from` a `to` desde la hora `time`. */
    void song (double time, double from, double to, double speed);
    /** Entrada limpia. `time` es la hora de la primera muestra. */
    void audio (double time, double sampleRate, const float* samples, int count);
    /** Añade a `out` lo que ya se puede decidir. */
    void takeVerdicts (std::vector<Verdict>& out);

private:
    struct Pending
    {
        double time = 0.0;  // hora a la que se oye
        double start = 0.0; // segundo de la canción
        int index = 0;
        int failed = 0;    // el último ataque que no la acertó
        bool reached = false; // ya sonó antes de una vuelta atrás
    };

    struct Attack
    {
        Onset onset;
        int number = 0; // creciente
        bool used = false;
    };

    void restartAudio (double time, double sampleRate);
    bool passes (const Onset& attack, const std::vector<int>& keys);
    /** Gasta el ataque en la nota pendiente más antigua que acierte. */
    void spend (Attack& attack, std::vector<Verdict>& out);
    /** El ataque mucho más fuerte que llega justo después: este puede ser el roce de la púa. */
    const Attack* strongerAfter (const Attack& attack, double window) const;
    bool mayStillHit (const Pending& note) const;
    double audioEnd() const; // en segundos desde que empezó el audio

    std::vector<ExpectedNote> notes;
    std::vector<int> byStart; // índices de `notes`, por orden
    std::vector<Pending> pending;
    std::optional<double> songEnd; // hasta dónde llegó el último trozo
    double songSince = 0.0;        // hora antes de la cual los trozos son de antes de empezar de cero
    std::vector<int> strings;
    DetectorSettings settings;
    NoteDetector detector;

    double deviceRate = 0.0, audioStart = 0.0, nextAudioTime = 0.0, analysisRate = 0.0;
    std::unique_ptr<Decimator> decimator;
    std::unique_ptr<OnsetTracker> tracker;
    std::vector<float> history;      // la señal que aún puede hacer falta
    std::size_t historyStart = 0;    // cuántas muestras se han quitado de delante
    std::vector<Attack> attacks;
    std::vector<Onset> found; // para no pedir memoria en cada bloque
    int lastAttack = 0;
};
}
