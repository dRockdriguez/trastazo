#pragma once

#include "DrumPieces.h"
#include "NoteJudge.h"

#include <vector>

namespace trastazo
{
/** Un golpe que pide la partitura. */
struct ExpectedHit
{
    double start = 0.0; // segundo de la canción
    Piece piece = Piece::snare;
};

/** Decide si cada golpe de la partitura se ha tocado. No usa hilos ni reloj: la hora la recibe de
    fuera. */
class DrumJudge
{
public:
    /** Empieza de cero: descarta las pendientes y no admite trozos anteriores a la hora `since`. */
    void setNotes (std::vector<ExpectedHit> newNotes, double since = 0.0);
    /** Sin batería, lo pendiente no se puede tocar: se descarta sin contar. */
    void discard();
    /** La canción va de `from` a `to` desde la hora `time`. */
    void song (double time, double from, double to, double speed);
    /** La canción irá de `from` a `to` desde la hora `time`: deja acertar sus golpes antes de que
        se publiquen. */
    void ahead (double time, double from, double to, double speed);
    /** Un golpe de `piece` a la hora `time`. */
    void hit (double time, Piece piece);
    /** Añade a `out` lo que se puede decidir a la hora `now`, y a `early` los índices golpeados
        antes de publicarse. */
    void takeVerdicts (double now, std::vector<Verdict>& out, std::vector<int>& early);

private:
    struct Pending
    {
        double time = 0.0;  // hora a la que se oye
        double start = 0.0; // segundo de la canción
        int index = 0;
        bool reached = false; // ya sonó antes de una vuelta atrás
    };

    /** Una nota que va a sonar: todavía no cuenta. */
    struct Announced
    {
        double time = 0.0;
        int index = 0;
        bool hit = false;
    };

    struct Hit
    {
        double time = 0.0;
        Piece piece = Piece::snare;
    };

    /** Gasta el golpe en la nota más antigua que acierte, pendiente o anunciada. */
    bool spend (const Hit& hit);
    bool fits (const Hit& hit, int index, double time) const;
    /** La misma pasada de esa nota: se emparejan por índice y hora cercana. */
    std::vector<Announced>::iterator findAnnounced (int index, double time);

    std::vector<ExpectedHit> notes;
    SongPassage passage;
    std::vector<Pending> pending;
    std::vector<Announced> announced;
    std::vector<int> early;
    std::vector<Hit> unused; // por si su nota se publica después
    std::vector<Verdict> decided;
};
}
