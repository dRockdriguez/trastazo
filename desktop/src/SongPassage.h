#pragma once

#include <optional>
#include <span>
#include <vector>

namespace trastazo
{
/** Lo que comparten los jueces: qué notas de la partitura entran con cada trozo de canción y qué
    pasa al volver atrás. */
class SongPassage
{
public:
    /** Una nota puede empezar esto antes del punto al que se salta, por el redondeo. Como en SongPlayer. */
    static constexpr double edgeMargin = 0.0005;

    struct Chunk
    {
        std::optional<double> rewoundFrom; // con vuelta atrás, hasta dónde se había llegado
        std::span<const int> notes;        // índices, por orden de inicio
    };

    /** Empieza de cero: no admite trozos anteriores a la hora `since`. `newStarts` es el segundo
        de cada nota, en el orden de la lista. */
    void restart (std::vector<double> newStarts, double since);
    /** La canción va de `from` a `to` desde la hora `time`. Sin valor si el trozo no cuenta. */
    std::optional<Chunk> advance (double time, double from, double to);
    /** Si un trozo que empieza a la hora `time` es posterior a la de `restart`. */
    bool admits (double time) const;
    /** Las notas que empiezan desde `from` y antes de `to`. */
    std::span<const int> between (double from, double to) const;
    /** Como si no hubiera sonado nada. */
    void forget() { songEnd.reset(); }

private:
    std::vector<double> starts;
    std::vector<int> byStart;
    std::optional<double> songEnd; // hasta dónde llegó el último trozo
    double songSince = 0.0;        // hora antes de la cual los trozos son de antes de empezar de cero
};

/** Tras volver atrás desde `end`: lo ya recorrido se decide igual, y lo demás se descarta. Una
    nota justo en el final del trozo es del compás siguiente y no ha llegado a sonar. */
template <typename Pending>
void rewindPending (std::vector<Pending>& pending, double end)
{
    std::erase_if (pending, [end] (const Pending& note) { return ! note.reached && note.start >= end - SongPassage::edgeMargin; });
    // Su segundo ya no se compara con los trozos que vengan, que son de otra pasada.
    for (auto& note : pending)
        note.reached = true;
}
}
