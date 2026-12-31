#pragma once

#include "SoundProtocol.h"

#include <array>
#include <atomic>
#include <cstddef>
#include <cstdint>

namespace trastazo
{
/** Dice qué trozos de canción y de cuenta atrás hay en cada bloque, según los estados que manda la
    página. Repite el cálculo de `advance`, en ui/src/player.ts. `process` se llama desde el hilo de
    audio; lo demás, desde el de mensajes, también con el audio en marcha. */
class Transport
{
public:
    /** Recibe, en orden, lo que pasa en un bloque. Las muestras se cuentan desde su principio. */
    class Sink
    {
    public:
        virtual ~Sink() = default;

        /** Hay que apagar lo que sonaba. */
        virtual void cut (int sample) = 0;
        /** La canción va de `from` a `to`. Con `count` 0, es lo atrasado: va todo en esa muestra. */
        virtual void song (int start, int count, double from, double to, double speed) = 0;
        /** Los pulsos que faltan van de `beatsBefore` a `beatsAfter`. */
        virtual void countIn (int start, int count, double beatsBefore, double beatsAfter, const CountIn& whole) = 0;
        /** La canción ha terminado. */
        virtual void ended (int sample) = 0;
    };

    /** Un tramo de canción que aún no se ha pedido: empieza a la hora `time`. */
    struct Stretch
    {
        double time = 0.0;
        double from = 0.0, to = 0.0;
        double speed = 1.0;
    };

    struct Stretches
    {
        // Con un bucle diminuto se dan las primeras vueltas, que bastan.
        std::array<Stretch, 8> items;
        std::size_t size = 0;
    };

    /** Canción nueva: en pausa y sin los estados de la anterior. */
    void reset (double newDuration);
    void send (const SetTransport& state);
    /** Al abrir un aparato: solo vale el último estado. */
    void restartQueue();

    /** `blockTime` es la hora de la primera muestra. */
    void process (double blockTime, int numSamples, double sampleRate, Sink& sink);

    /** La canción que viene en los `seconds` reales que siguen a `time`, el final del último
        bloque. Se llama desde el hilo de audio. */
    Stretches lookAhead (double time, double seconds) const;

    /** El segundo de la canción en el que se da la vuelta, o infinito si no se repite nada. Para
        usar desde `Sink::song`. */
    double endOfPass() const;

private:
    struct Order
    {
        std::int64_t number = 0; // creciente: dice cuáles se han aplicado ya
        SetTransport state {};
    };

    /** Todo lo que el hilo de audio necesita saber del de mensajes. */
    struct Orders
    {
        int song = 0;
        int restarts = 0;
        double duration = 0.0;
        std::size_t size = 0;
        std::array<Order, 64> last; // los últimos, por orden de llegada
    };

    /** Un punto del recorrido. La vuelta 0 va desde el punto de partida; las demás, desde el
        principio del trozo. Es un double porque un trozo diminuto da más vueltas que un entero. */
    struct Point
    {
        double pass = 0.0;
        bool counting = false;
        double value = 0.0; // pulsos que faltan o segundos de la canción
    };

    /** El recorrido que marca un estado. Los tiempos se cuentan al 100 % desde `startsAt`. */
    struct Route
    {
        Route() = default;
        Route (const SetTransport& stateToUse, double duration);

        /** Solo cuenta la vuelta 0: las demás empiezan al acabar la anterior. */
        CountIn countIn (double pass) const { return pass > 0.0 ? CountIn {} : state.countIn; }
        double from (double pass) const { return pass > 0.0 ? state.loop->from : state.seconds; }
        double passStart (double pass) const;
        double passLength() const;
        double passAt (double time) const;
        double valueAt (const Point& point, double time) const;
        Point pointAt (double time) const;
        /** La hora en la que acaba la cuenta o la canción de esa vuelta. */
        double endOf (const Point& point) const;

        SetTransport state {};
        double end = 0.0; // hasta dónde llega la canción en cada vuelta
        bool loops = false;
    };

    struct Block
    {
        double timeAt (int sample) const { return time + sample / sampleRate; }
        /** Puede caer fuera del bloque. */
        double sampleAt (double when) const;

        double time;
        int size;
        double sampleRate;
        Sink& sink;
    };

    Order& nextOrder();
    void publish();
    void receive();

    void apply (const SetTransport& state, double latest, const Block& block);
    bool continues (const Route& next, double when, Point& start) const;
    void advance (int toSample, double toTime, const Block& block);
    void follow (int toSample, double toTime, const Block& block);
    void moveTo (int toSample, double value, const Block& block);
    void stop (const Block& block);

    // Del hilo de mensajes.
    Orders orders;
    std::int64_t lastNumber = 0;
    int writing = 0;

    // Tres copias: una es del que escribe, otra del que lee y la tercera se intercambia con un
    // solo atómico. Ninguno toca nunca la copia del otro, ni lo espera.
    static constexpr int fresh = 4; // se suma al índice de una copia que aún no se ha leído
    std::array<Orders, 3> copies;
    std::atomic<int> shared { 1 };
    static_assert (std::atomic<int>::is_always_lock_free);

    // Del hilo de audio.
    int reading = 2;
    int song = 0;
    int restarts = 0;
    std::int64_t applied = 0;
    bool playing = false;
    bool behind = false; // hay que ponerse al día antes de seguir
    Route route;
    Point position;
    CountIn currentCountIn;
    int cursor = 0; // muestra del bloque hasta la que se ha avanzado
};
}
