#include "Transport.h"

#include <algorithm>
#include <cmath>
#include <limits>

namespace trastazo
{
namespace
{
// Con más retraso, lo pasado ya no se suelta.
constexpr double maximumLateness = 0.1;
// Lo que pueden separarse dos estados que siguen la misma canción.
constexpr double sameness = 0.001;

double durationOf (const CountIn& countIn) { return countIn.beats * countIn.secondsPerBeat; }

bool isSame (const Loop& a, const Loop& b)
{
    return juce::exactlyEqual (a.from, b.from) && juce::exactlyEqual (a.to, b.to);
}
}

Transport::Route::Route (const SetTransport& stateToUse, double duration)
    : state (stateToUse), loops (state.loop.has_value() && state.seconds < state.loop->to)
{
    end = loops ? state.loop->to : duration;
}

double Transport::Route::passLength() const { return end - state.loop->from; }

double Transport::Route::passStart (double pass) const
{
    // Sin sumar vuelta a vuelta, para que no se acumule el error.
    return pass > 0.0 ? durationOf (state.countIn) + end - state.seconds + (pass - 1.0) * passLength() : 0.0;
}

double Transport::Route::passAt (double time) const
{
    if (! loops)
        return 0.0;

    const auto sinceFirst = (time - state.startsAt) * state.speed - passStart (1.0);
    return sinceFirst < 0.0 ? 0.0 : 1.0 + std::floor (sinceFirst / passLength());
}

double Transport::Route::valueAt (const Point& point, double time) const
{
    const auto elapsed = (time - state.startsAt) * state.speed - passStart (point.pass);
    const auto& count = countIn (point.pass);
    return point.counting ? count.beats - elapsed / count.secondsPerBeat
                          : from (point.pass) + (elapsed - durationOf (count));
}

Transport::Point Transport::Route::pointAt (double time) const
{
    Point point { passAt (time), false, 0.0 };
    const auto elapsed = (time - state.startsAt) * state.speed - passStart (point.pass);
    // En el límite de una vuelta, `elapsed` puede salir apenas negativo: sin cuenta, no se cuenta.
    const auto countDuration = durationOf (countIn (point.pass));
    point.counting = countDuration > 0.0 && elapsed < countDuration;
    point.value = valueAt (point, time);
    return point;
}

double Transport::Route::endOf (const Point& point) const
{
    const auto songStart = passStart (point.pass) + durationOf (countIn (point.pass));
    return state.startsAt + (point.counting ? songStart : songStart + end - from (point.pass)) / state.speed;
}

double Transport::Block::sampleAt (double when) const { return std::round ((when - time) * sampleRate); }

void Transport::reset (double newDuration)
{
    ++orders.song;
    orders.duration = newDuration;
    orders.size = 0;
    publish();
}

void Transport::send (const SetTransport& state)
{
    nextOrder() = { ++lastNumber, state };
    publish();
}

void Transport::restartQueue()
{
    ++orders.restarts;
    if (orders.size > 0)
    {
        // Con número nuevo, para que se aplique aunque ya se hubiera aplicado.
        orders.last[0] = { ++lastNumber, orders.last[orders.size - 1].state };
        orders.size = 1;
    }
    publish();
}

Transport::Order& Transport::nextOrder()
{
    if (orders.size == orders.last.size())
        std::move (orders.last.begin() + 1, orders.last.end(), orders.last.begin());
    else
        ++orders.size;
    return orders.last[orders.size - 1];
}

void Transport::publish()
{
    copies[static_cast<std::size_t> (writing)] = orders;
    writing = shared.exchange (writing | fresh, std::memory_order_acq_rel) & ~fresh;
}

void Transport::receive()
{
    if ((shared.load (std::memory_order_relaxed) & fresh) != 0)
        reading = shared.exchange (reading, std::memory_order_acq_rel) & ~fresh;
}

void Transport::process (double blockTime, int numSamples, double sampleRate, Sink& sink)
{
    if (numSamples <= 0)
        return;

    const Block block { blockTime, numSamples, sampleRate, sink };
    cursor = 0;
    receive();

    const auto& received = copies[static_cast<std::size_t> (reading)];
    // Tras un hueco sin aparato, lo pasado no se suelta.
    const auto lateness = received.restarts != restarts ? sameness : maximumLateness;
    if (received.song != song || received.restarts != restarts)
        stop (block);
    song = received.song;
    restarts = received.restarts;

    for (std::size_t i = 0; i < received.size; ++i)
    {
        const auto& [number, state] = received.last[i];
        if (number <= applied)
            continue;

        // A la misma hora vale el último.
        const auto isReplaced = i + 1 < received.size && received.last[i + 1].state.startsAt <= state.startsAt;
        if (! isReplaced)
        {
            const auto sample = block.sampleAt (state.startsAt);
            if (sample >= numSamples)
                break;

            advance (std::max (cursor, static_cast<int> (std::max (sample, 0.0))), state.startsAt, block);
            apply (state, lateness, block);
        }
        applied = number;
    }

    advance (numSamples, block.timeAt (numSamples), block);
}

Transport::Stretches Transport::lookAhead (double time, double seconds) const
{
    Stretches found;
    if (! playing)
        return found;

    const auto until = time + seconds;
    const auto speed = route.state.speed;
    auto point = position;
    auto at = time;
    if (point.counting)
    {
        at = route.endOf (point);
        point = { point.pass, false, route.from (point.pass) };
    }

    while (at < until && found.size < found.items.size())
    {
        const auto to = std::min (route.end, point.value + (until - at) * speed);
        if (to > point.value)
            found.items[found.size++] = { at, point.value, to, speed };
        if (! route.loops || to < route.end)
            break;

        at += std::max (0.0, to - point.value) / speed;
        point = { point.pass + 1.0, false, route.from (point.pass + 1.0) };
    }
    return found;
}

double Transport::endOfPass() const { return route.loops ? route.end : std::numeric_limits<double>::infinity(); }

void Transport::apply (const SetTransport& state, double latest, const Block& block)
{
    const auto duration = copies[static_cast<std::size_t> (reading)].duration;
    if (! state.playing || state.seconds >= duration)
    {
        stop (block);
        return;
    }

    const Route next (state, duration);
    const auto when = block.time - state.startsAt > latest ? block.time : state.startsAt;
    auto start = next.pointAt (when);
    const auto continued = continues (next, when, start);
    if (! continued)
    {
        stop (block);
        currentCountIn = next.countIn (start.pass);
    }

    playing = true;
    behind = continued || block.sampleAt (when) < cursor;
    route = next;
    position = start;
}

/** Si `next` sigue lo que ya suena, deja en `start` el punto al que se ha llegado: desde ahí ni se
    repite ni se pierde nada, aunque el estado llegue tarde. */
bool Transport::continues (const Route& next, double when, Point& start) const
{
    if (! playing)
        return false;

    // Se compara a la hora del estado, porque desde entonces puede haber cambiado la velocidad.
    const auto common = std::max (when, route.state.startsAt);
    const auto before = route.pointAt (common);
    const auto after = next.pointAt (common);
    const auto secondsLeft = [] (const Route& r, const Point& p)
    {
        return p.counting ? p.value * r.countIn (p.pass).secondsPerBeat : 0.0;
    };
    const auto songPoint = [] (const Route& r, const Point& p) { return p.counting ? r.from (p.pass) : p.value; };
    if (std::abs (secondsLeft (route, before) - secondsLeft (next, after)) > sameness
        || std::abs (songPoint (route, before) - songPoint (next, after)) > sameness)
        return false;

    if (position.counting && after.counting
        && ! juce::exactlyEqual (currentCountIn.secondsPerBeat, next.countIn (after.pass).secondsPerBeat))
        return false;

    // Vueltas que ya se han dado desde la hora del estado: solo valen si él también las da.
    const auto passes = position.pass - before.pass;
    if (passes < 0.0 || (passes > 0.0 && ! (next.loops && isSame (*route.state.loop, *next.state.loop))))
        return false;

    start = { after.pass + passes, position.counting, position.value };
    return true;
}

void Transport::advance (int toSample, double toTime, const Block& block)
{
    if (playing && behind)
        follow (cursor, std::min (toTime, block.timeAt (cursor)), block);
    behind = false;
    if (playing)
        follow (toSample, toTime, block);
    cursor = toSample;
}

/** Sigue el recorrido hasta `toTime`, repartido entre las muestras que quedan hasta `toSample`. */
void Transport::follow (int toSample, double toTime, const Block& block)
{
    auto earliest = cursor;
    while (playing)
    {
        const auto end = route.endOf (position);
        const auto sample = std::max (static_cast<double> (earliest), block.sampleAt (end));
        // Lo que cae en la primera muestra del bloque siguiente es cosa suya.
        const auto endsHere = toSample == block.size ? sample < toSample : end <= toTime && earliest <= toSample;
        if (! endsHere)
            break;

        moveTo (std::min (toSample, static_cast<int> (sample)), position.counting ? 0.0 : route.end, block);
        if (position.counting)
        {
            position = { position.pass, false, route.from (position.pass) };
        }
        else if (route.loops)
        {
            block.sink.cut (cursor);
            // Si una vuelta dura menos que una muestra, se saltan las que no caben y se da una por muestra.
            const auto time = std::min (toTime, block.timeAt (cursor) + 0.5 / block.sampleRate);
            const auto pass = std::max (position.pass + 1.0, route.passAt (time));
            if (route.passLength() / route.state.speed * block.sampleRate < 1.0)
                earliest = cursor + 1;

            position = { pass, false, route.from (pass) };
        }
        else
        {
            playing = false;
            block.sink.ended (cursor);
        }
    }

    if (playing)
    {
        const auto value = route.valueAt (position, toTime);
        moveTo (toSample, position.counting ? std::max (value, 0.0) : std::min (value, route.end), block);
    }
}

/** Nunca retrocede: si ya se había pasado de `value`, espera quieta. */
void Transport::moveTo (int toSample, double value, const Block& block)
{
    const auto count = toSample - cursor;
    const auto before = position.value;
    position.value = position.counting ? std::min (before, value) : std::max (before, value);
    if (count > 0 || ! juce::exactlyEqual (before, position.value))
    {
        if (position.counting)
            block.sink.countIn (cursor, count, before, position.value, currentCountIn);
        else
            block.sink.song (cursor, count, before, position.value, route.state.speed);
    }
    cursor = toSample;
}

void Transport::stop (const Block& block)
{
    playing = false;
    block.sink.cut (cursor);
}
}
