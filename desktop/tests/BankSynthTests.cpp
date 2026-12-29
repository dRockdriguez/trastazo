#include "BankSynth.h"
#include "MemoryCounter.h"
#include "SoundBank.h"
#include "SoundData.h"

#include <juce_audio_utils/juce_audio_utils.h>

#include <algorithm>
#include <cmath>
#include <vector>

namespace
{
using namespace trastazo;

constexpr double usualRate = 48000.0;
constexpr int maximumBlock = 512;

constexpr int piano = 0;
constexpr int organ = 16;
constexpr int nylonGuitar = 24;
constexpr int cleanGuitar = 27;
constexpr int distortionGuitar = 30;
constexpr int fingerBass = 33;
constexpr int violin = 40;
constexpr int trumpet = 56;
constexpr int fiddle = 110;

constexpr int standardKit = 0;
constexpr int roomKit = 8;

constexpr int snare = 38;
constexpr int closedHiHat = 42;
constexpr int openHiHat = 46;
constexpr int crash = 49;
constexpr int cowbell = 56;
constexpr int lowConga = 64;

constexpr float inaudible = 0.0001f;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

int samplesIn (double seconds, double rate = usualRate) { return juce::roundToInt (seconds * rate); }

// Lo que da el sintetizador, partido en bloques como los de la tarjeta de audio.
juce::AudioBuffer<float> render (SongSynth& synth, int samples)
{
    juce::AudioBuffer<float> sound (2, samples);
    sound.clear();
    for (int start = 0; start < samples; start += maximumBlock)
        synth.addTo (sound, start, std::min (maximumBlock, samples - start));
    return sound;
}

// Una nota sola, en un sintetizador recién preparado.
juce::AudioBuffer<float> renderNote (SoundBank& bank, int program, bool isPercussion, int key,
                                     double seconds, double rate = usualRate)
{
    BankSynth synth (bank);
    synth.prepare (rate, maximumBlock, { program }, isPercussion);
    synth.noteOn (program, key, 100);
    return render (synth, samplesIn (seconds, rate));
}

float peak (const juce::AudioBuffer<float>& sound, int start, int samples) { return sound.getMagnitude (start, samples); }
float peak (const juce::AudioBuffer<float>& sound) { return peak (sound, 0, sound.getNumSamples()); }

float loudness (const juce::AudioBuffer<float>& sound, int start, int samples)
{
    return std::max (sound.getRMSLevel (0, start, samples), sound.getRMSLevel (1, start, samples));
}

bool allFinite (const juce::AudioBuffer<float>& sound)
{
    for (int channel = 0; channel < sound.getNumChannels(); ++channel)
        for (int i = 0; i < sound.getNumSamples(); ++i)
            if (! std::isfinite (sound.getSample (channel, i)))
                return false;
    return true;
}

// La mayor diferencia entre dos sonidos, desde la muestra `start`.
float largestDifference (const juce::AudioBuffer<float>& a, const juce::AudioBuffer<float>& b, int start = 0)
{
    float largest = 0;
    for (int channel = 0; channel < 2; ++channel)
        for (int i = start; i < std::min (a.getNumSamples(), b.getNumSamples()); ++i)
            largest = std::max (largest, std::abs (a.getSample (channel, i) - b.getSample (channel, i)));
    return largest;
}

// El mayor salto entre dos muestras seguidas. Un chasquido lo hace crecer.
float largestStep (const juce::AudioBuffer<float>& sound, float before)
{
    float largest = 0;
    for (int i = 0; i < sound.getNumSamples(); ++i)
    {
        largest = std::max (largest, std::abs (sound.getSample (0, i) - before));
        before = sound.getSample (0, i);
    }
    return largest;
}

// 1 si los dos sonidos tienen la misma forma, aunque uno esté más alto que el otro.
double likeness (const juce::AudioBuffer<float>& a, const juce::AudioBuffer<float>& b)
{
    double product = 0, energyA = 0, energyB = 0;
    // Con una muestra de cada cinco basta para distinguirlos.
    for (int i = 0; i < std::min (a.getNumSamples(), b.getNumSamples()); i += 5)
    {
        const double x = a.getSample (0, i), y = b.getSample (0, i);
        product += x * y;
        energyA += x * x;
        energyB += y * y;
    }
    return energyA > 0 && energyB > 0 ? product / std::sqrt (energyA * energyB) : 0.0;
}

// La frecuencia, por autocorrelación, entre 200 y 1000 Hz. 0 si no hay un tono claro.
double frequencyOf (const juce::AudioBuffer<float>& sound, int start, double rate)
{
    constexpr int window = 2048;
    const int shortest = static_cast<int> (rate / 1000.0);
    const int longest = static_cast<int> (rate / 200.0);
    const float* data = sound.getReadPointer (0, start);

    std::vector<double> match (static_cast<size_t> (longest + 2), 0.0);
    double best = 0;
    for (int lag = shortest - 1; lag <= longest + 1; ++lag)
    {
        double product = 0, energyA = 0, energyB = 0;
        for (int i = 0; i < window; ++i)
        {
            product += data[i] * data[i + lag];
            energyA += data[i] * data[i];
            energyB += data[i + lag] * data[i + lag];
        }
        if (energyA > 0 && energyB > 0)
            match[static_cast<size_t> (lag)] = product / std::sqrt (energyA * energyB);
        best = std::max (best, match[static_cast<size_t> (lag)]);
    }
    if (best < 0.8)
        return 0.0;

    // El primer máximo alto: los siguientes son múltiplos del mismo periodo.
    for (int lag = shortest; lag <= longest; ++lag)
    {
        const auto left = match[static_cast<size_t> (lag - 1)];
        const auto middle = match[static_cast<size_t> (lag)];
        const auto right = match[static_cast<size_t> (lag + 1)];
        if (middle > 0.9 * best && middle >= left && middle > right)
            return rate / (lag + 0.5 * (left - right) / (left - 2.0 * middle + right));
    }
    return 0.0;
}

class BankSynthTests final : public juce::UnitTest
{
public:
    BankSynthTests() : juce::UnitTest ("SoundBank y BankSynth", "trastazo") {}

    void runTest() override
    {
        testBank();
        testBrokenBanks();
        testPitch();
        testPrograms();
        testPercussion();
        testHiHat();
        testLongNote();
        testNoteOff();
        testSeveralPrograms();
        testSilence();
        testPrepareAgain();
        testVoices();
        testMemory();
        testAddTo();
    }

private:
    SoundBank bank { SoundData::default_sf3, static_cast<size_t> (SoundData::default_sf3Size) };

    void testBank()
    {
        beginTest (utf8 ("La app incluye el banco de sonidos y su licencia"));
        expect (bank.isValid());
        const auto licence = juce::String::fromUTF8 (SoundData::defaultLICENSE_txt, SoundData::defaultLICENSE_txtSize);
        expect (licence.contains ("GeneralUser GS"));
        expect (licence.contains ("License of the complete work"));
    }

    // Toca con un banco que puede estar roto. Solo importa que no falle ni dé un sonido imposible.
    void expectHarmless (SoundBank& broken, const juce::String& which)
    {
        BankSynth synth (broken);
        synth.prepare (usualRate, maximumBlock, { fingerBass }, false);
        for (const int key : { 0, 40, 127 })
            synth.noteOn (fingerBass, key, 100);
        expect (allFinite (render (synth, samplesIn (0.05))), which);
        synth.noteOff (40);
        synth.silence();
        expect (allFinite (render (synth, samplesIn (0.05))), which);
    }

    void expectInvalid (const void* data, size_t size, const juce::String& which)
    {
        SoundBank broken (data, size);
        expect (! broken.isValid(), which);

        BankSynth synth (broken);
        for (const bool isPercussion : { false, true })
        {
            synth.prepare (usualRate, maximumBlock, { piano }, isPercussion);
            synth.noteOn (piano, 60, 100);
            expectEquals (peak (render (synth, samplesIn (0.02))), 0.0f, which + ", debe quedar en silencio");
            synth.noteOff (60);
            synth.silence();
        }
    }

    void testBrokenBanks()
    {
        juce::Random random (38);
        const auto* original = reinterpret_cast<const juce::uint8*> (SoundData::default_sf3);
        const auto size = static_cast<size_t> (SoundData::default_sf3Size);

        beginTest (utf8 ("Un banco vacío, cortado o con basura no vale, y no suena ni rompe nada"));
        {
            expectInvalid (nullptr, 0, utf8 ("vacío"));
            expectInvalid ("RIFF", 4, "solo RIFF");

            std::vector<juce::uint8> noise (5000);
            for (auto& byte : noise)
                byte = static_cast<juce::uint8> (random.nextInt (256));
            expectInvalid (noise.data(), noise.size(), "basura");
            std::copy_n (original, 12, noise.begin());
            expectInvalid (noise.data(), noise.size(), "basura tras una cabecera correcta");

            // Las tablas de instrumentos están en los últimos 90.000 bytes. Cada corte va en
            // memoria del tamaño justo, para que una lectura de más se note con un analizador.
            for (const int missing : { 1, 2, 45, 46, 47, 1000, 37306, 37314, 60000, 88000, 90000, 2000000, 4300000 })
            {
                const std::vector<juce::uint8> cut (original, original + (size - static_cast<size_t> (missing)));
                expectInvalid (cut.data(), cut.size(), "cortado: faltan " + juce::String (missing) + " bytes");
            }
        }

        beginTest (utf8 ("Unas tablas o unas muestras dañadas no rompen nada"));
        {
            for (int variant = 0; variant < 12; ++variant)
            {
                std::vector<juce::uint8> damaged (original, original + size);
                for (int i = 0; i < 2000; ++i)
                    damaged[size - 1 - static_cast<size_t> (random.nextInt (90000))] = static_cast<juce::uint8> (random.nextInt (256));
                SoundBank broken (damaged.data(), damaged.size());
                expectHarmless (broken, "tablas, variante " + juce::String (variant));
            }

            std::vector<juce::uint8> damaged (original, original + size);
            for (size_t i = 4000; i < size - 100000; i += 50)
                damaged[i] = static_cast<juce::uint8> (random.nextInt (256));
            SoundBank broken (damaged.data(), damaged.size());
            expectHarmless (broken, "muestras");
        }
    }

    void testPitch()
    {
        beginTest (utf8 ("Un La de 440 Hz mide 440 Hz a 44100 y a 48000 Hz"));
        for (const double rate : { 44100.0, 48000.0 })
            for (const int program : { piano, nylonGuitar, trumpet })
            {
                const auto sound = renderNote (bank, program, false, 69, 0.6, rate);
                expectWithinAbsoluteError (frequencyOf (sound, samplesIn (0.3, rate), rate), 440.0, 4.4,
                                           "instrumento " + juce::String (program) + " a " + juce::String (rate) + " Hz");
            }
    }

    void testPrograms()
    {
        beginTest (utf8 ("Suenan los 128 instrumentos, distintos entre sí"));
        std::vector<juce::AudioBuffer<float>> sounds;
        for (int program = 0; program < 128; ++program)
        {
            sounds.push_back (renderNote (bank, program, false, 60, 0.4));
            expect (allFinite (sounds.back()), "instrumento " + juce::String (program));
            expectGreaterThan (peak (sounds.back()), 0.001f, "no suena el instrumento " + juce::String (program));
        }
        for (size_t a = 0; a < sounds.size(); ++a)
            for (size_t b = a + 1; b < sounds.size(); ++b)
                // El banco usa las mismas muestras de violín para estos dos.
                if (! (a == violin && b == fiddle) && likeness (sounds[a], sounds[b]) > 0.999)
                    expect (false, "suenan igual el " + juce::String (static_cast<int> (a)) + " y el " + juce::String (static_cast<int> (b)));
    }

    void testPercussion()
    {
        beginTest (utf8 ("Suenan la caja, el cencerro y la conga grave, distintos entre sí"));
        {
            const std::vector<int> pieces { snare, cowbell, lowConga };
            std::vector<juce::AudioBuffer<float>> sounds;
            for (const int piece : pieces)
            {
                sounds.push_back (renderNote (bank, 0, true, piece, 0.3));
                expectGreaterThan (peak (sounds.back()), 0.01f, "no suena la pieza " + juce::String (piece));
                expectLessThan (likeness (sounds.back(), renderNote (bank, piano, false, piece, 0.3)), 0.9,
                                "la pieza " + juce::String (piece) + " suena como un piano");
            }
            expectLessThan (likeness (sounds[0], sounds[1]), 0.9, "caja y cencerro");
            expectLessThan (likeness (sounds[0], sounds[2]), 0.9, "caja y conga");
            expectLessThan (likeness (sounds[1], sounds[2]), 0.9, "cencerro y conga");
        }

        beginTest (utf8 ("Un juego de batería que no existe usa el estándar"));
        {
            const auto standard = renderNote (bank, 0, true, snare, 0.2);
            const auto missing = renderNote (bank, 77, true, snare, 0.2);
            expectGreaterThan (peak (missing), 0.01f);
            expectLessThan (largestDifference (standard, missing), inaudible);
        }
    }

    void testHiHat()
    {
        beginTest ("El charles cerrado corta el abierto");
        const auto open = renderNote (bank, 0, true, openHiHat, 1.0);

        BankSynth synth (bank);
        synth.prepare (usualRate, maximumBlock, { 0 }, true);
        synth.noteOn (0, openHiHat, 100);
        render (synth, samplesIn (0.3));
        synth.noteOn (0, closedHiHat, 100);
        const auto closed = render (synth, samplesIn (0.7));

        expectGreaterThan (peak (closed, 0, samplesIn (0.05)), 0.01f, "el cerrado no suena");
        // El cerrado dura menos de 0,2 segundos. Lo que quede después sería del abierto.
        const auto openAlone = loudness (open, samplesIn (0.7), samplesIn (0.2));
        expectGreaterThan (openAlone, 0.0005f, "el abierto solo debe seguir sonando");
        expectLessThan (loudness (closed, samplesIn (0.4), samplesIn (0.2)), openAlone * 0.05f);
    }

    void testLongNote()
    {
        beginTest (utf8 ("Una nota de órgano de 10 segundos suena sin huecos"));
        const auto sound = renderNote (bank, organ, false, 60, 10.0);
        const int window = samplesIn (0.05);
        const auto reference = loudness (sound, samplesIn (0.5), samplesIn (0.5));
        expectGreaterThan (reference, 0.001f);

        float quietest = reference;
        for (int start = samplesIn (0.5); start + window <= sound.getNumSamples(); start += window)
            quietest = std::min (quietest, loudness (sound, start, window));
        expectGreaterThan (quietest, reference * 0.5f);
    }

    void testNoteOff()
    {
        beginTest (utf8 ("Al apagar una nota, cae sola y se calla"));
        BankSynth synth (bank);
        synth.prepare (usualRate, maximumBlock, { organ }, false);
        synth.noteOn (organ, 60, 100);
        const auto held = render (synth, samplesIn (0.5));
        synth.noteOff (60);
        const auto released = render (synth, samplesIn (3.0));
        expectGreaterThan (peak (held), 0.001f);
        expectGreaterThan (peak (released, samplesIn (0.01), samplesIn (0.02)), peak (held) * 0.05f, "se corta en seco");
        expectLessThan (peak (released, samplesIn (2.5), samplesIn (0.5)), inaudible, "se queda colgada");
    }

    struct TestNote { int program; int key; };

    // Con los dos programas preparados: `first` desde el principio, `second` a los 0,3 segundos y,
    // a los 0,6, se apaga `first`. Sin una de ellas, lo demás se pide igual, muestra a muestra.
    juce::AudioBuffer<float> renderPair (bool isPercussion, TestNote first, TestNote second, bool withFirst, bool withSecond)
    {
        BankSynth synth (bank);
        synth.prepare (usualRate, maximumBlock, { std::min (first.program, second.program), std::max (first.program, second.program) },
                       isPercussion);
        juce::AudioBuffer<float> sound (2, samplesIn (2.0));
        sound.clear();
        for (int start = 0; start < sound.getNumSamples(); start += 480)
        {
            if (start == 0 && withFirst)
                synth.noteOn (first.program, first.key, 100);
            if (start == samplesIn (0.3) && withSecond)
                synth.noteOn (second.program, second.key, 100);
            if (start == samplesIn (0.6))
                synth.noteOff (first.key);
            synth.addTo (sound, start, 480);
        }
        return sound;
    }

    // Lo que se separan las dos notas juntas de la suma de cada una por su lado.
    float differenceFromSum (bool isPercussion, TestNote first, TestNote second)
    {
        auto sum = renderPair (isPercussion, first, second, true, false);
        const auto other = renderPair (isPercussion, first, second, false, true);
        expectGreaterThan (peak (sum, samplesIn (0.3), samplesIn (0.3)), 0.001f, "la primera ya no suena al llegar la segunda");
        expectGreaterThan (peak (other), 0.001f, "la segunda no suena");
        for (int channel = 0; channel < 2; ++channel)
            sum.addFrom (channel, 0, other, channel, 0, sum.getNumSamples());
        return largestDifference (renderPair (isPercussion, first, second, true, true), sum);
    }

    void testSeveralPrograms()
    {
        beginTest (utf8 ("Con dos programas preparados, cada nota suena con el suyo"));
        for (const int program : { cleanGuitar, distortionGuitar })
        {
            BankSynth synth (bank);
            synth.prepare (usualRate, maximumBlock, { cleanGuitar, distortionGuitar }, false);
            synth.noteOn (program, 52, 100);
            const auto expected = renderNote (bank, program, false, 52, 0.4);
            expectGreaterThan (peak (expected), 0.001f);
            expectLessThan (largestDifference (render (synth, samplesIn (0.4)), expected), inaudible,
                            "instrumento " + juce::String (program));
        }

        beginTest (utf8 ("Nota larga sobre el cambio: sigue igual, muestra a muestra, al encender otra de otro programa, y cae sola"));
        expectLessThan (differenceFromSum (false, { cleanGuitar, 52 }, { distortionGuitar, 59 }), 0.00001f);

        beginTest (utf8 ("Un grupo exclusivo solo corta notas del mismo programa"));
        expectGreaterThan (differenceFromSum (true, { roomKit, openHiHat }, { roomKit, closedHiHat }), 0.001f,
                           "en el mismo juego, el charles cerrado debe cortar el abierto");
        expectLessThan (differenceFromSum (true, { standardKit, openHiHat }, { roomKit, closedHiHat }), 0.00001f);

        beginTest (utf8 ("Un programa sin preparar no suena"));
        for (const auto& programs : { std::vector<int> {}, std::vector<int> { cleanGuitar } })
        {
            BankSynth synth (bank);
            synth.prepare (usualRate, maximumBlock, programs, false);
            synth.noteOn (distortionGuitar, 52, 100);
            expectEquals (peak (render (synth, samplesIn (0.1))), 0.0f);
        }
    }

    void testSilence()
    {
        struct Case { juce::String name; int program; bool isPercussion; int key; };
        const Case cases[] { { "bajo", fingerBass, false, 33 }, { "piano", piano, false, 45 },
                             { utf8 ("órgano"), organ, false, 45 }, { "plato", 0, true, crash } };

        beginTest (utf8 ("Callar todo deja en silencio en 20 ms"));
        for (const auto& test : cases)
        {
            BankSynth synth (bank);
            synth.prepare (usualRate, maximumBlock, { test.program }, test.isPercussion);
            synth.noteOn (test.program, test.key, 100);
            const auto before = render (synth, samplesIn (0.3));
            synth.silence();
            const auto after = render (synth, samplesIn (0.5));
            expectGreaterThan (peak (before, samplesIn (0.25), samplesIn (0.05)), 0.001f, test.name);
            expectLessThan (peak (after, samplesIn (0.02), samplesIn (0.48)), inaudible, test.name);
        }

        beginTest (utf8 ("Callar todo no da un chasquido"));
        {
            BankSynth synth (bank);
            synth.prepare (usualRate, maximumBlock, { fingerBass }, false);
            synth.noteOn (fingerBass, 33, 100);
            render (synth, samplesIn (0.3));
            const auto steady = render (synth, samplesIn (0.1));
            const auto step = largestStep (steady, steady.getSample (0, 0));

            // Se calla en una cresta de la onda, donde un corte en seco se notaría más.
            float last = 0;
            for (int i = 0; i < samplesIn (0.2) && std::abs (last) < 0.7f * steady.getMagnitude (0, 0, steady.getNumSamples()); ++i)
                last = render (synth, 1).getSample (0, 0);
            expectGreaterThan (std::abs (last), 3.0f * step, utf8 ("la prueba no distinguiría un corte en seco"));

            synth.silence();
            expectLessThan (largestStep (render (synth, samplesIn (0.05)), last), 2.0f * step);
        }

        beginTest (utf8 ("Callar todo no afecta a las notas que empiezan después"));
        for (const int key : { 60, 67 })
        {
            BankSynth synth (bank);
            synth.prepare (usualRate, maximumBlock, { piano }, false);
            synth.noteOn (piano, 60, 100);
            render (synth, samplesIn (0.3));
            synth.silence();
            synth.noteOn (piano, key, 100);
            const auto sound = render (synth, samplesIn (0.4));
            const auto expected = renderNote (bank, piano, false, key, 0.4);
            expectGreaterThan (peak (expected), 0.001f);
            expectLessThan (largestDifference (sound, expected, samplesIn (0.02)), inaudible, "nota " + juce::String (key));
        }
    }

    void testPrepareAgain()
    {
        beginTest (utf8 ("Preparar deja en silencio"));
        BankSynth synth (bank);
        synth.prepare (usualRate, maximumBlock, { organ }, false);
        expectEquals (peak (render (synth, samplesIn (0.05))), 0.0f);
        synth.noteOn (organ, 60, 100);
        expectGreaterThan (peak (render (synth, samplesIn (0.2))), 0.001f);
        synth.prepare (44100.0, maximumBlock, { organ }, false);
        expectEquals (peak (render (synth, samplesIn (0.05))), 0.0f);
    }

    // Deja sonando solo `key` y comprueba que es la nota de siempre, sin haberse cortado.
    void expectOnlyNoteLeft (SongSynth& synth, int key, double alreadyPlayed, const juce::String& which)
    {
        render (synth, samplesIn (2.0));
        const auto left = render (synth, samplesIn (0.1));
        const auto alone = renderNote (bank, organ, false, key, alreadyPlayed + 2.1);
        const auto expected = loudness (alone, samplesIn (alreadyPlayed + 2.0), samplesIn (0.1));
        expectGreaterThan (expected, 0.001f);
        expectWithinAbsoluteError (loudness (left, 0, left.getNumSamples()), expected, expected * 0.1f, which);
    }

    void testVoices()
    {
        beginTest (utf8 ("Con las 64 voces ocupadas, la nota nueva suena"));
        {
            BankSynth synth (bank);
            synth.prepare (usualRate, maximumBlock, { organ }, false);
            for (int key = 24; key < 24 + 70; ++key)
                synth.noteOn (organ, key, 100);
            render (synth, samplesIn (0.05));
            synth.noteOn (organ, 96, 100);
            expect (allFinite (render (synth, samplesIn (0.05))));
            for (int key = 24; key < 24 + 70; ++key)
                synth.noteOff (key);
            expectOnlyNoteLeft (synth, 96, 0.05, "la nota nueva");
        }

        beginTest (utf8 ("Antes que una nota mantenida se quitan las que se están apagando"));
        {
            BankSynth synth (bank);
            synth.prepare (usualRate, maximumBlock, { organ }, false);
            synth.noteOn (organ, 40, 100);
            for (int i = 0; i < 200; ++i)
            {
                const int key = 50 + i % 45;
                synth.noteOn (organ, key, 100);
                synth.noteOff (key);
            }
            expectOnlyNoteLeft (synth, 40, 0.0, "la nota mantenida");
        }
    }

    void testMemory()
    {
        beginTest (utf8 ("Encender notas de varios programas, apagarlas, callar y sonar no reservan ni liberan memoria"));
        for (const bool isPercussion : { false, true })
        {
            BankSynth synth (bank);
            synth.prepare (usualRate, maximumBlock, { piano, roomKit }, isPercussion);
            juce::AudioBuffer<float> sound (2, maximumBlock);
            sound.clear();
            int operations = 0;
            {
                const CountedCallback counted;
                for (int key = 0; key < 128; ++key)
                    synth.noteOn (key % 2 == 0 ? piano : roomKit, key, 100);
                synth.addTo (sound, 0, maximumBlock);
                for (int key = 0; key < 128; key += 2)
                    synth.noteOff (key);
                synth.addTo (sound, 0, maximumBlock);
                synth.silence();
                synth.noteOn (piano, 60, 1);
                synth.noteOn (piano, 60, 127);
                for (int block = 0; block < 10; ++block)
                    synth.addTo (sound, 0, maximumBlock);
                operations = memoryOperations;
            }
            expectEquals (operations, 0, isPercussion ? utf8 ("batería") : "piano");
            expect (allFinite (sound));
            expectGreaterThan (peak (sound), 0.001f);
        }
    }

    void testAddTo()
    {
        beginTest (utf8 ("El sonido se suma a lo que había, solo desde la muestra pedida"));
        constexpr int start = 100;
        constexpr int samples = 256;
        const auto alone = renderNote (bank, organ, false, 60, samples / usualRate);
        expectGreaterThan (peak (alone), 0.0005f);

        BankSynth synth (bank);
        synth.prepare (usualRate, maximumBlock, { organ }, false);
        synth.noteOn (organ, 60, 100);
        juce::AudioBuffer<float> sound (2, maximumBlock);
        for (int channel = 0; channel < 2; ++channel)
            juce::FloatVectorOperations::fill (sound.getWritePointer (channel), 0.25f, maximumBlock);
        synth.addTo (sound, start, samples);

        float largest = 0;
        for (int channel = 0; channel < 2; ++channel)
            for (int i = 0; i < maximumBlock; ++i)
            {
                const bool inside = i >= start && i < start + samples;
                const auto expected = 0.25f + (inside ? alone.getSample (channel, i - start) : 0.0f);
                largest = std::max (largest, std::abs (sound.getSample (channel, i) - expected));
            }
        expectLessThan (largest, 0.00001f);
    }
};

BankSynthTests bankSynthTests;
}
