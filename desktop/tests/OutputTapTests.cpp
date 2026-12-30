#include "MemoryCounter.h"
#include "OutputTap.h"

#include <juce_core/juce_core.h>

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstddef>
#include <functional>
#include <thread>
#include <vector>

// La copia de la salida, sin el motor: lo que entra por un hilo y lo que se recoge en otro.
namespace
{
using namespace trastazo;

constexpr double sampleRate = 48000.0;
constexpr double firstTime = 1000.0;
constexpr int blockSize = 64;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

using TimeOf = std::function<double (int)>;

double steadyTime (int sample) { return firstTime + sample / sampleRate; }

/** Copia un bloque. Cada muestra vale su número de orden, y por la derecha, en negativo. */
void push (OutputTap& tap, int first, int count, double seconds)
{
    std::vector<float> left, right;
    for (int i = first; i < first + count; ++i)
    {
        left.push_back (static_cast<float> (i));
        right.push_back (static_cast<float> (-i));
    }

    const CountedCallback counted;
    tap.push (left.data(), right.data(), count, seconds);
}

/** Los números de orden de las muestras recogidas. Un trozo puede juntar varios bloques, pero
    solo si van seguidos: su hora y su frecuencia tienen que valer para todas sus muestras. */
struct Collected
{
    void add (const std::vector<VideoSound>& chunks, const TimeOf& timeOf, double rate = sampleRate)
    {
        for (const auto& chunk : chunks)
        {
            if (chunk.samples.empty() || chunk.samples.size() % 2 != 0)
            {
                problem = utf8 ("un trozo vacío o sin los dos canales");
                return;
            }
            if (! juce::exactlyEqual (chunk.sampleRate, rate))
                problem = "un trozo no lleva su frecuencia";

            const auto first = static_cast<int> (chunk.samples[0]);
            for (std::size_t i = 0; i < chunk.samples.size() / 2; ++i)
            {
                const auto sample = first + static_cast<int> (i);
                if (! juce::exactlyEqual (chunk.samples[2 * i], static_cast<float> (sample))
                    || ! juce::exactlyEqual (chunk.samples[2 * i + 1], static_cast<float> (-sample)))
                    problem = "las muestras de un trozo no van seguidas o se cruzan los canales";
                if (std::abs (chunk.seconds + static_cast<double> (i) / rate - timeOf (sample)) > 1.0e-6)
                    problem = "la hora de un trozo no es la de su primera muestra";
                if (! samples.empty() && sample <= samples.back())
                    problem = utf8 ("las muestras se repiten o llegan desordenadas");
                samples.push_back (sample);
            }
        }
    }

    /** Si están todas, de `first` a la anterior a `end`. */
    bool isWhole (int first, int end) const
    {
        return static_cast<int> (samples.size()) == end - first && ! samples.empty()
            && samples.front() == first && samples.back() == end - 1;
    }

    std::vector<int> samples;
    juce::String problem;
};

class OutputTapTests final : public juce::UnitTest
{
public:
    OutputTapTests() : juce::UnitTest ("OutputTap", "trastazo") {}

    void runTest() override
    {
        testOrder();
        testOff();
        testFull();
        testNewRate();
        testThreads();
    }

private:
    void testOrder()
    {
        beginTest (utf8 ("Lo copiado sale entero, en orden y con la hora de su primera muestra, con bloques de cualquier tamaño"));
        OutputTap tap;
        tap.prepare (sampleRate);
        tap.setOn (true);

        Collected collected;
        int next = 0;
        for (int round = 0; round < 100; ++round)
        {
            for (const int size : { 1, 480, 37, 512, 3, 129, 64, 7 })
            {
                push (tap, next, size, steadyTime (next));
                const auto operations = memoryOperations;
                expectEquals (operations, 0, "Copiar pide o libera memoria");
                next += size;
            }
            collected.add (tap.take(), steadyTime);
        }
        expect (collected.problem.isEmpty(), collected.problem);
        expect (collected.isWhole (0, next), "Faltan muestras");
        expectEquals (tap.lostBlocks(), 0);
        expect (tap.take().empty(), "Se recoge dos veces lo mismo");
    }

    void testOff()
    {
        beginTest (utf8 ("Apagado no copia nada ni cuenta pérdidas; está apagado al empezar"));
        OutputTap tap;
        tap.prepare (sampleRate);
        const auto pushSeconds = [&tap] (double seconds)
        {
            for (int first = 0; first < static_cast<int> (seconds * sampleRate); first += blockSize)
                push (tap, first, blockSize, steadyTime (first));
        };

        pushSeconds (3.0);
        expect (tap.take().empty(), utf8 ("Copia sin haberlo encendido"));

        tap.setOn (true);
        pushSeconds (0.1);
        expect (! tap.take().empty(), "No copia encendido");

        tap.setOn (false);
        pushSeconds (3.0);
        expect (tap.take().empty(), utf8 ("Sigue copiando después de apagarlo"));
        expectEquals (tap.lostBlocks(), 0);
    }

    void testFull()
    {
        beginTest (utf8 ("Con la cola llena pierde bloques enteros y los cuenta; al recogerla, sigue con la hora correcta"));
        OutputTap tap;
        tap.prepare (sampleRate);
        tap.setOn (true);

        // Caben 2 segundos. Se deja un margen por si la cola no se aprovecha hasta la última muestra.
        constexpr int fitting = static_cast<int> (1.9 * sampleRate) / blockSize;
        constexpr int total = static_cast<int> (3.0 * sampleRate) / blockSize;
        int operations = 0;
        for (int block = 0; block < total; ++block)
        {
            if (block == fitting)
                expectEquals (tap.lostBlocks(), 0, "No caben 2 segundos");
            push (tap, block * blockSize, blockSize, steadyTime (block * blockSize));
            operations += memoryOperations;
        }
        expectEquals (operations, 0, "Copiar pide o libera memoria con la cola llena");

        const auto lost = tap.lostBlocks();
        expectGreaterThan (lost, 0, utf8 ("No cuenta lo perdido"));
        Collected collected;
        collected.add (tap.take(), steadyTime);
        expect (collected.problem.isEmpty(), collected.problem);
        expect (collected.isWhole (0, (total - lost) * blockSize), "Lo recogido y lo perdido no suman todos los bloques");

        for (int block = total; block < total + 10; ++block)
            push (tap, block * blockSize, blockSize, steadyTime (block * blockSize));
        Collected after;
        after.add (tap.take(), steadyTime);
        expect (after.problem.isEmpty(), after.problem);
        expect (after.isWhole (total * blockSize, (total + 10) * blockSize), "No vuelve a copiar al recoger la cola");
        expectEquals (tap.lostBlocks(), lost);
    }

    void testNewRate()
    {
        beginTest (utf8 ("Al cambiar de aparato no se pierde lo que quedaba por recoger, y cada trozo lleva su frecuencia y su hora"));
        OutputTap tap;
        tap.prepare (sampleRate);
        tap.setOn (true);
        push (tap, 0, 480, 1000.0);

        // El aparato nuevo empieza 3 segundos después.
        tap.prepare (44100.0);
        push (tap, 480, 441, 1003.0);

        const auto chunks = tap.take();
        expectEquals (static_cast<int> (chunks.size()), 2);
        if (chunks.size() != 2)
            return;
        Collected before, after;
        before.add ({ chunks[0] }, steadyTime);
        after.add ({ chunks[1] }, [] (int sample) { return 1003.0 + (sample - 480) / 44100.0; }, 44100.0);
        expect (before.problem.isEmpty(), before.problem);
        expect (after.problem.isEmpty(), after.problem);
        expect (before.isWhole (0, 480) && after.isWhole (480, 921), "Faltan muestras");
    }

    void testThreads()
    {
        beginTest (utf8 ("Se recoge desde otro hilo mientras se copia: nada se mezcla, y lo recogido y lo perdido suman todo"));
        OutputTap tap;
        tap.prepare (sampleRate);
        tap.setOn (true);

        constexpr int total = 20000;
        std::atomic<bool> finished { false };
        std::atomic<int> operations { 0 };
        std::thread audio ([&]
        {
            for (int block = 0; block < total; ++block)
            {
                push (tap, block * blockSize, blockSize, steadyTime (block * blockSize));
                operations += memoryOperations;
            }
            finished = true;
        });

        Collected collected;
        while (! finished)
            collected.add (tap.take(), steadyTime);
        audio.join();
        collected.add (tap.take(), steadyTime);

        expectEquals (operations.load(), 0, "Copiar pide o libera memoria");
        expect (collected.problem.isEmpty(), collected.problem);
        expectEquals (static_cast<int> (collected.samples.size()), (total - tap.lostBlocks()) * blockSize);
    }
};

OutputTapTests outputTapTests;
}
