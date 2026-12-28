#include "AudioEngine.h"
#include "FakeAudioDevice.h"

#include <juce_audio_utils/juce_audio_utils.h>

#include <atomic>
#include <cmath>
#include <cstdlib>
#include <functional>
#include <limits>
#include <memory>
#include <new>
#include <thread>
#include <utility>
#include <vector>

// Cuenta la memoria que se pide o se libera mientras corre el callback de audio.
// Se reemplaza operator new en todo el ejecutable de tests, pero solo cuenta en el
// hilo y en el momento en que CountedCallback lo activa.
namespace
{
thread_local bool countingMemory = false;
thread_local int memoryOperations = 0;

void noteMemoryOperation() noexcept
{
    if (countingMemory)
        ++memoryOperations;
}

// Liberar un puntero nulo no hace nada: juce::AudioBuffer lo hace al destruirse.
void noteRelease (const void* data) noexcept
{
    if (data != nullptr)
        noteMemoryOperation();
}

struct CountedCallback
{
    CountedCallback() { memoryOperations = 0; countingMemory = true; }
    ~CountedCallback() { countingMemory = false; }
};
}

#if defined (__GLIBC__)
// juce::AudioBuffer pide memoria con malloc, sin pasar por operator new. En Linux
// se cuenta ahí, que es donde acaba también operator new.
extern "C"
{
void* __libc_malloc (size_t);
void* __libc_calloc (size_t, size_t);
void* __libc_realloc (void*, size_t);
void __libc_free (void*);

void* malloc (size_t size) { noteMemoryOperation(); return __libc_malloc (size); }
void* calloc (size_t count, size_t size) { noteMemoryOperation(); return __libc_calloc (count, size); }
void* realloc (void* data, size_t size) { noteMemoryOperation(); return __libc_realloc (data, size); }
void free (void* data) { noteRelease (data); __libc_free (data); }
}
#endif

void* operator new (std::size_t size)
{
    noteMemoryOperation();
    if (auto* data = std::malloc (size == 0 ? 1 : size))
        return data;
    throw std::bad_alloc();
}

void operator delete (void* data) noexcept { noteRelease (data); std::free (data); }
void operator delete (void* data, std::size_t) noexcept { noteRelease (data); std::free (data); }

namespace
{
using namespace trastazo;

constexpr double sampleRate = 48000.0;
constexpr int blockSize = 64;
constexpr float tolerance = 0.0001f;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

using Channels = std::vector<std::vector<float>>;

std::vector<float> constant (float value, int samples = blockSize)
{
    return std::vector<float> (static_cast<size_t> (samples), value);
}

// Entrega un bloque como lo haría la interfaz. La salida llega con basura, para
// notar los canales que el motor no escribe.
Channels processBlock (AudioEngine& engine, const Channels& input, int samples = blockSize, int numOutputs = 2)
{
    Channels output (static_cast<size_t> (numOutputs), constant (99.0f, samples));
    std::vector<const float*> inputs;
    std::vector<float*> outputs;
    for (const auto& channel : input)
        inputs.push_back (channel.data());
    for (auto& channel : output)
        outputs.push_back (channel.data());

    const CountedCallback counted;
    engine.audioDeviceIOCallbackWithContext (inputs.data(), static_cast<int> (inputs.size()),
                                             outputs.data(), numOutputs, samples, {});
    return output;
}

Channels processBlock (AudioEngine& engine, float guitar) { return processBlock (engine, Channels { constant (guitar) }); }

// Unos bloques seguidos (unos 50 ms de audio), para que se asiente un cambio
// suavizado de volumen o de encendido. Devuelve el último.
Channels settle (AudioEngine& engine, float guitar)
{
    for (int i = 0; i < 40; ++i)
        processBlock (engine, guitar);
    return processBlock (engine, guitar);
}

bool allNear (const std::vector<float>& channel, float expected, float margin)
{
    for (const auto sample : channel)
        if (! (std::abs (sample - expected) <= margin))
            return false;
    return true;
}

// Lo que el plugin falso apunta. Lo guarda también el test, para mirarlo cuando
// el motor ya haya borrado el plugin.
struct PluginLog
{
    std::atomic<int> processCalls { 0 };
    std::atomic<int> prepareCalls { 0 };
    std::atomic<int> processingNow { 0 };
    std::atomic<bool> destroyed { false };
    std::atomic<bool> destroyedWhileProcessing { false };
    std::thread::id destroyedIn;
    double preparedRate = 0;
    int preparedBlock = 0;
    int lastChannels = 0;
    int lastSamples = 0;
    float lastInput[2] {};
};

enum class Layouts { stereoOnly, monoOnly, monoByDefault, noInput };

class FakePlugin final : public juce::AudioProcessor
{
public:
    FakePlugin (std::shared_ptr<PluginLog> logToUse, Layouts layoutsToUse, float leftGain, float rightGain)
        : juce::AudioProcessor (busesFor (layoutsToUse)),
          log (std::move (logToUse)), layouts (layoutsToUse), gains { leftGain, rightGain }
    {
    }

    ~FakePlugin() override
    {
        log->destroyedWhileProcessing = log->destroyedWhileProcessing || log->processingNow > 0;
        log->destroyedIn = std::this_thread::get_id();
        log->destroyed = true;
    }

    std::function<void()> whileProcessing;

    void prepareToPlay (double rate, int maximumBlock) override
    {
        ++log->prepareCalls;
        log->preparedRate = rate;
        log->preparedBlock = maximumBlock;
    }

    using juce::AudioProcessor::processBlock;

    void processBlock (juce::AudioBuffer<float>& buffer, juce::MidiBuffer&) override
    {
        ++log->processingNow;
        ++log->processCalls;
        log->lastChannels = getTotalNumInputChannels();
        log->lastSamples = buffer.getNumSamples();

        for (int channel = 0; channel < juce::jmin (2, getTotalNumOutputChannels(), buffer.getNumChannels()); ++channel)
        {
            if (buffer.getNumSamples() > 0)
                log->lastInput[channel] = buffer.getSample (channel, 0);
            buffer.applyGain (channel, 0, buffer.getNumSamples(), gains[channel]);
        }

        if (whileProcessing)
            whileProcessing();
        --log->processingNow;
    }

    bool isBusesLayoutSupported (const BusesLayout& layout) const override
    {
        const auto mono = juce::AudioChannelSet::mono();
        const auto stereo = juce::AudioChannelSet::stereo();
        const auto output = layout.getMainOutputChannelSet();

        if (layouts == Layouts::noInput)
            return layout.inputBuses.isEmpty() && output == stereo;

        return layout.getMainInputChannelSet() == output
            && ((output == mono && layouts != Layouts::stereoOnly) || (output == stereo && layouts != Layouts::monoOnly));
    }

    const juce::String getName() const override { return "Falso"; }
    void releaseResources() override {}
    double getTailLengthSeconds() const override { return 0; }
    bool acceptsMidi() const override { return false; }
    bool producesMidi() const override { return false; }
    juce::AudioProcessorEditor* createEditor() override { return nullptr; }
    bool hasEditor() const override { return false; }
    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram (int) override {}
    const juce::String getProgramName (int) override { return {}; }
    void changeProgramName (int, const juce::String&) override {}
    void getStateInformation (juce::MemoryBlock&) override {}
    void setStateInformation (const void*, int) override {}

private:
    static BusesProperties busesFor (Layouts layouts)
    {
        const auto set = layouts == Layouts::monoOnly || layouts == Layouts::monoByDefault ? juce::AudioChannelSet::mono()
                                                                                           : juce::AudioChannelSet::stereo();
        const auto buses = BusesProperties().withOutput ("Salida", set);
        return layouts == Layouts::noInput ? buses : buses.withInput ("Entrada", set);
    }

    const std::shared_ptr<PluginLog> log;
    const Layouts layouts;
    const float gains[2];
};

struct PluginUnderTest
{
    PluginUnderTest (Layouts layouts, float leftGain, float rightGain)
        : plugin (std::make_unique<FakePlugin> (log, layouts, leftGain, rightGain)), pointer (plugin.get())
    {
    }

    const std::shared_ptr<PluginLog> log = std::make_shared<PluginLog>();
    std::unique_ptr<FakePlugin> plugin;
    FakePlugin* const pointer;
};

PluginUnderTest halfPlugin() { return { Layouts::stereoOnly, 0.5f, 0.5f }; }

class AudioEngineTests final : public juce::UnitTest
{
public:
    AudioEngineTests() : juce::UnitTest ("AudioEngine", "trastazo") {}

    void runTest() override
    {
        testWithoutPlugin();
        testWithPlugin();
        testLateBlocks();
        testClock();
        testMemory();
    }

private:
    void testWithoutPlugin()
    {
        beginTest (utf8 ("Al empezar, la guitarra está apagada y la salida en silencio"));
        {
            AudioEngine engine;
            engine.prepare (sampleRate, blockSize);
            expect (! engine.isListening());
            expect (engine.getPlugin() == nullptr);

            for (int i = 0; i < 5; ++i)
                expectSilence (processBlock (engine, Channels { constant (0.8f) }, blockSize, 4));
        }

        beginTest (utf8 ("Encender y apagar: la guitarra suena por los dos lados y después vuelve el silencio"));
        {
            AudioEngine engine;
            engine.prepare (sampleRate, blockSize);
            engine.setListening (true);
            expect (engine.isListening());
            expectOutput (settle (engine, 0.8f), 0.4f, 0.4f);

            engine.setListening (false);
            expect (! engine.isListening());
            expectSilence (settle (engine, 0.8f));
        }

        beginTest (utf8 ("La guitarra es el primer canal de entrada y solo sale por los dos primeros de salida"));
        {
            AudioEngine engine;
            engine.prepare (sampleRate, blockSize);
            engine.setListening (true);
            settle (engine, 0.0f);

            std::vector<float> ramp;
            for (int i = 0; i < blockSize; ++i)
                ramp.push_back (static_cast<float> (i) / 100.0f);

            const auto output = processBlock (engine, Channels { ramp, constant (0.9f) }, blockSize, 4);
            for (size_t i = 0; i < ramp.size(); ++i)
            {
                expectWithinAbsoluteError (output[0][i], ramp[i] * 0.5f, tolerance);
                expectWithinAbsoluteError (output[1][i], ramp[i] * 0.5f, tolerance);
            }
            expect (allNear (output[2], 0.0f, 0.0f) && allNear (output[3], 0.0f, 0.0f), "Suena por otros canales");
        }

        beginTest (utf8 ("Sin canales de entrada sale silencio, y con una sola salida suena por ella"));
        {
            AudioEngine engine;
            engine.prepare (sampleRate, blockSize);
            engine.setListening (true);
            expectSilence (processBlock (engine, Channels {}));

            settle (engine, 0.8f);
            const auto output = processBlock (engine, Channels { constant (0.8f) }, blockSize, 1);
            expect (allNear (output[0], 0.4f, tolerance));
        }

        beginTest (utf8 ("El volumen es una ganancia lineal, y a cero la salida queda en silencio y el nivel se sigue moviendo"));
        {
            AudioEngine engine;
            engine.prepare (sampleRate, blockSize);
            engine.setListening (true);
            engine.setVolume (1.0f);
            expectOutput (settle (engine, 0.8f), 0.8f, 0.8f);
            engine.setVolume (0.25f);
            expectOutput (settle (engine, 0.8f), 0.2f, 0.2f);

            engine.setVolume (0.0f);
            expectSilence (settle (engine, 0.8f));
            engine.takeInputPeak();
            processBlock (engine, 0.6f);
            expectWithinAbsoluteError (engine.takeInputPeak(), 0.6f, tolerance);
        }

        beginTest (utf8 ("La salida nunca pasa de 1 ni baja de -1"));
        {
            AudioEngine engine;
            engine.prepare (sampleRate, blockSize);
            engine.setListening (true);
            engine.setVolume (1.0f);
            expectOutput (settle (engine, 3.0f), 1.0f, 1.0f);
            expectOutput (settle (engine, -3.0f), -1.0f, -1.0f);
        }

        beginTest (utf8 ("Tocar con la guitarra apagada: el nivel es el máximo desde la última lectura, sin que suene nada"));
        {
            AudioEngine engine;
            engine.prepare (sampleRate, blockSize);
            expectEquals (engine.takeInputPeak(), 0.0f);

            auto attack = constant (0.1f);
            attack[10] = -0.9f;
            expectSilence (processBlock (engine, Channels { attack, constant (1.0f) }));
            expectSilence (processBlock (engine, 0.3f));
            expectWithinAbsoluteError (engine.takeInputPeak(), 0.9f, tolerance);

            processBlock (engine, 0.3f);
            expectWithinAbsoluteError (engine.takeInputPeak(), 0.3f, tolerance);
            processBlock (engine, 0.0f);
            expectEquals (engine.takeInputPeak(), 0.0f);
        }

        beginTest (utf8 ("Cuenta todos los bloques que llegan, para saber si la interfaz se ha parado"));
        {
            AudioEngine engine;
            engine.prepare (sampleRate, blockSize);
            const auto before = engine.receivedBlocks();
            processBlock (engine, Channels { constant (0.8f) });
            processBlock (engine, Channels {});
            expect (engine.receivedBlocks() == before + 2);
        }

        beginTest (utf8 ("Un bloque mayor que el preparado sale en silencio, y uno menor suena"));
        {
            AudioEngine engine;
            engine.prepare (sampleRate, blockSize);
            engine.setListening (true);
            settle (engine, 0.8f);

            expectSilence (processBlock (engine, Channels { constant (0.8f, 65) }, 65));
            expectOutput (settle (engine, 0.8f), 0.4f, 0.4f);
            expectOutput (processBlock (engine, Channels { constant (0.8f, 32) }, 32), 0.4f, 0.4f);
        }
    }

    void testWithPlugin()
    {
        beginTest (utf8 ("Después del plugin: con 0,8, un plugin que baja a la mitad y volumen al 50 %, recibe 0,8 y sale 0,2"));
        {
            AudioEngine engine;
            engine.prepare (sampleRate, blockSize);
            engine.setListening (true);
            auto half = halfPlugin();
            expect (engine.setPlugin (std::move (half.plugin)));
            expect (engine.getPlugin() == half.pointer);

            expectOutput (settle (engine, 0.8f), 0.2f, 0.2f);
            expectWithinAbsoluteError (half.log->lastInput[0], 0.8f, tolerance);
            expectWithinAbsoluteError (engine.takeInputPeak(), 0.8f, tolerance);
        }

        beginTest (utf8 ("Si el plugin devuelve valores que no son números, sale silencio"));
        {
            for (const float broken : { std::numeric_limits<float>::quiet_NaN(), std::numeric_limits<float>::infinity() })
            {
                AudioEngine engine;
                engine.prepare (sampleRate, blockSize);
                engine.setListening (true);
                PluginUnderTest plugin (Layouts::stereoOnly, broken, 0.5f);
                expect (engine.setPlugin (std::move (plugin.plugin)));
                expectOutput (settle (engine, 0.8f), 0.0f, 0.0f);
            }
        }

        beginTest (utf8 ("Un plugin estéreo recibe la guitarra por los dos canales y cada lado sale por el suyo"));
        {
            for (const auto layouts : { Layouts::stereoOnly, Layouts::monoByDefault })
            {
                AudioEngine engine;
                engine.prepare (sampleRate, blockSize);
                engine.setListening (true);
                PluginUnderTest stereo (layouts, 0.5f, 0.25f);
                expect (engine.setPlugin (std::move (stereo.plugin)));

                expectOutput (settle (engine, 0.8f), 0.2f, 0.1f);
                expectEquals (stereo.log->lastChannels, 2);
                expectWithinAbsoluteError (stereo.log->lastInput[0], 0.8f, tolerance);
                expectWithinAbsoluteError (stereo.log->lastInput[1], 0.8f, tolerance);
            }
        }

        beginTest (utf8 ("Un plugin que solo admite mono suena por los dos lados"));
        {
            AudioEngine engine;
            engine.prepare (sampleRate, blockSize);
            engine.setListening (true);
            PluginUnderTest mono (Layouts::monoOnly, 0.5f, 0.5f);
            expect (engine.setPlugin (std::move (mono.plugin)));

            expectOutput (settle (engine, 0.8f), 0.2f, 0.2f);
            expectEquals (mono.log->lastChannels, 1);
            expectWithinAbsoluteError (mono.log->lastInput[0], 0.8f, tolerance);
        }

        beginTest (utf8 ("Cambiar y quitar el plugin: suena el nuevo, y sin plugin la guitarra suena sin efectos"));
        {
            AudioEngine engine;
            engine.prepare (sampleRate, blockSize);
            engine.setListening (true);
            auto first = halfPlugin();
            PluginUnderTest second (Layouts::stereoOnly, 0.25f, 0.25f);

            expect (engine.setPlugin (std::move (first.plugin)));
            settle (engine, 0.8f);
            expect (engine.setPlugin (std::move (second.plugin)));
            expect (engine.getPlugin() == second.pointer);
            expect (first.log->destroyed, "El plugin anterior no se ha borrado");
            expectOutput (settle (engine, 0.8f), 0.1f, 0.1f);

            expect (engine.setPlugin (nullptr));
            expect (engine.getPlugin() == nullptr);
            expect (second.log->destroyed, "El plugin quitado no se ha borrado");
            expectOutput (settle (engine, 0.8f), 0.4f, 0.4f);
        }

        beginTest (utf8 ("Al cambiar de plugin el sonido entra poco a poco, sin golpe"));
        {
            AudioEngine engine;
            engine.prepare (sampleRate, blockSize);
            engine.setListening (true);
            settle (engine, 0.8f);
            auto half = halfPlugin();
            expect (engine.setPlugin (std::move (half.plugin)));
            const auto first = processBlock (engine, Channels { constant (0.8f) });
            expectLessThan (std::abs (first[0][0]), 0.02f);
            expectOutput (settle (engine, 0.8f), 0.2f, 0.2f);
        }

        beginTest (utf8 ("El plugin se cambia y se quita con el audio en marcha en otro hilo"));
        {
            AudioEngine engine;
            engine.prepare (sampleRate, blockSize);
            engine.setListening (true);

            std::atomic<bool> finished { false };
            std::atomic<bool> started { false };
            std::atomic<int> wrongBlocks { 0 };
            std::thread::id audioThreadId;
            std::thread audio ([&]
            {
                audioThreadId = std::this_thread::get_id();
                while (! finished)
                {
                    // Con volumen 0,5 nada puede pasar de 0,4: ni basura ni sonido sumado.
                    for (const auto& channel : processBlock (engine, 0.8f))
                        for (const auto sample : channel)
                            if (! (sample >= -tolerance && sample <= 0.4f + tolerance))
                                ++wrongBlocks;
                    started = true;
                }
            });

            while (! started)
                std::this_thread::yield();

            std::vector<std::shared_ptr<PluginLog>> logs;
            for (int i = 0; i < 300; ++i)
            {
                PluginUnderTest next (i % 2 == 0 ? Layouts::stereoOnly : Layouts::monoOnly, 0.5f, 0.5f);
                logs.push_back (next.log);
                expect (engine.setPlugin (std::move (next.plugin)));
                if (i % 3 == 0)
                    expect (engine.setPlugin (nullptr));
            }
            expect (engine.setPlugin (nullptr));
            finished = true;
            audio.join();

            expectEquals (wrongBlocks.load(), 0);
            for (const auto& log : logs)
            {
                expect (log->destroyed, "Queda un plugin sin borrar");
                expect (! log->destroyedWhileProcessing, "Se ha borrado un plugin mientras procesaba");
                expect (log->destroyedIn != audioThreadId, "Se ha borrado un plugin en el hilo de audio");
            }
            expectOutput (settle (engine, 0.8f), 0.4f, 0.4f);
        }

        beginTest (utf8 ("El plugin se prepara al elegirlo y otra vez si cambia la frecuencia o el bloque"));
        {
            AudioEngine engine;
            engine.prepare (sampleRate, blockSize);
            engine.setListening (true);
            auto half = halfPlugin();
            engine.setPlugin (std::move (half.plugin));
            expectPrepared (*half.log, half.pointer, 48000.0, 64);

            engine.prepare (44100.0, 64);
            expectPrepared (*half.log, half.pointer, 44100.0, 64);

            engine.prepare (44100.0, 256);
            expectPrepared (*half.log, half.pointer, 44100.0, 256);
            for (int i = 0; i < 20; ++i)
                processBlock (engine, Channels { constant (0.8f, 256) }, 256);
            expectOutput (processBlock (engine, Channels { constant (0.8f, 256) }, 256), 0.2f, 0.2f);
        }

        beginTest (utf8 ("Interfaz a 44100 Hz: al arrancar, el motor toma la frecuencia y el bloque de la interfaz"));
        {
            AudioEngine engine;
            auto half = halfPlugin();
            expect (engine.setPlugin (std::move (half.plugin)));
            fakes::FakeAudioDevice device;
            engine.audioDeviceAboutToStart (&device);
            expectPrepared (*half.log, half.pointer, 44100.0, 128);

            engine.setListening (true);
            for (int i = 0; i < 20; ++i)
                processBlock (engine, Channels { constant (0.8f, 128) }, 128);
            expectOutput (processBlock (engine, Channels { constant (0.8f, 128) }, 128), 0.2f, 0.2f);
        }

        beginTest (utf8 ("Un plugin sin entrada de audio se rechaza y sigue el que había"));
        {
            AudioEngine engine;
            engine.prepare (sampleRate, blockSize);
            engine.setListening (true);
            PluginUnderTest rejectedFirst (Layouts::noInput, 1.0f, 1.0f);
            expect (! engine.setPlugin (std::move (rejectedFirst.plugin)));
            expect (engine.getPlugin() == nullptr);
            expectOutput (settle (engine, 0.8f), 0.4f, 0.4f);

            auto half = halfPlugin();
            expect (engine.setPlugin (std::move (half.plugin)));
            PluginUnderTest rejected (Layouts::noInput, 1.0f, 1.0f);
            expect (! engine.setPlugin (std::move (rejected.plugin)));
            expect (engine.getPlugin() == half.pointer);
            expect (! half.log->destroyed);
            expectOutput (settle (engine, 0.8f), 0.2f, 0.2f);
            expectEquals (rejected.log->processCalls.load(), 0);
        }

        beginTest (utf8 ("Un bloque mayor que el preparado no llega al plugin"));
        {
            AudioEngine engine;
            engine.prepare (sampleRate, blockSize);
            engine.setListening (true);
            auto half = halfPlugin();
            engine.setPlugin (std::move (half.plugin));
            settle (engine, 0.8f);
            const auto calls = half.log->processCalls.load();
            expectSilence (processBlock (engine, Channels { constant (0.8f, 65) }, 65));
            expectEquals (half.log->processCalls.load(), calls);
        }

        beginTest (utf8 ("Mientras el plugin está suspendido no se le llama y sale silencio; después vuelve a sonar"));
        {
            AudioEngine engine;
            engine.prepare (sampleRate, blockSize);
            engine.setListening (true);
            auto half = halfPlugin();
            engine.setPlugin (std::move (half.plugin));
            settle (engine, 0.8f);

            half.pointer->suspendProcessing (true);
            const auto calls = half.log->processCalls.load();
            expectSilence (processBlock (engine, 0.8f));
            expectEquals (half.log->processCalls.load(), calls);

            half.pointer->suspendProcessing (false);
            expectOutput (settle (engine, 0.8f), 0.2f, 0.2f);
        }
    }

    void testLateBlocks()
    {
        beginTest (utf8 ("Cuenta los bloques que tardan más de lo que duran, con un reloj a mano"));
        {
            double now = 100.0;
            double cost = 0.0;
            AudioEngine engine ([&now] { return now; });
            engine.prepare (sampleRate, blockSize);
            engine.setListening (true);
            auto half = halfPlugin();
            half.pointer->whileProcessing = [&now, &cost] { now += cost; };
            engine.setPlugin (std::move (half.plugin));
            expectEquals (engine.lateBlocks(), 0);

            // 64 muestras a 48000 Hz duran 1,33 ms.
            cost = 0.0012;
            processBlock (engine, 0.8f);
            processBlock (engine, 0.8f);
            expectEquals (engine.lateBlocks(), 0);

            cost = 0.0015;
            processBlock (engine, 0.8f);
            processBlock (engine, 0.8f);
            expectEquals (engine.lateBlocks(), 2);

            // El tiempo que pasa entre bloques no cuenta.
            cost = 0.0;
            now += 10.0;
            processBlock (engine, 0.8f);
            expectEquals (engine.lateBlocks(), 2);

            engine.resetLateBlocks();
            expectEquals (engine.lateBlocks(), 0);

            // Un bloque de 32 dura la mitad: 0,67 ms.
            cost = 0.0012;
            processBlock (engine, Channels { constant (0.8f, 32) }, 32);
            expectEquals (engine.lateBlocks(), 1);
        }
    }

    void testClock()
    {
        beginTest (utf8 ("El reloj se abre con los datos de la interfaz y se cierra al pararse, sin saltar"));
        {
            double now = 100.0;
            AudioEngine engine ([&now] { return now; });
            expect (! engine.clockState().running);

            fakes::FakeAudioDevice device (48000.0, 64, 960);
            engine.audioDeviceAboutToStart (&device);
            expect (engine.clockState().running);
            expectWithinAbsoluteError (engine.clockState().lead, 0.020 + 64.0 / 48000.0 + 0.030, 1.0e-6);
            processBlock (engine, 0.8f);
            expectWithinAbsoluteError (engine.clockState().seconds, 100.0, 1.0e-6);

            engine.audioDeviceStopped();
            now = 110.0;
            expect (! engine.clockState().running);
            expectEquals (engine.clockState().lead, 0.0);
            expectWithinAbsoluteError (engine.clockState().seconds, 110.0, 1.0e-6);
        }

        beginTest (utf8 ("El reloj avanza también con bloques en silencio, sin reservar memoria"));
        {
            double now = 100.0;
            AudioEngine engine ([&now] { return now; });
            fakes::FakeAudioDevice device (48000.0, 64, 960);
            engine.audioDeviceAboutToStart (&device);

            // El sistema no se mueve: solo cuentan las muestras de los bloques anteriores al último.
            int samples = 0;
            const auto expectBlock = [&] (const Channels& input, int size, const juce::String& when)
            {
                expectSilence (processBlock (engine, input, size));
                const auto operations = memoryOperations;
                expectEquals (operations, 0, when);
                expectWithinAbsoluteError (engine.clockState().seconds, 100.0 + samples / 48000.0, 1.0e-6, when);
                samples += size;
            };

            expectBlock (Channels { constant (0.8f) }, 64, "guitarra apagada");
            expectBlock (Channels {}, 64, "sin entrada");
            expectBlock (Channels { constant (0.8f, 65) }, 65, "bloque mayor que el preparado");
            expectBlock (Channels { constant (0.8f, 32) }, 32, "bloque menor");
            expectBlock (Channels { constant (0.8f) }, 64, "al final");
        }
    }

    void testMemory()
    {
        beginTest (utf8 ("El callback no reserva ni libera memoria"));
        {
            {
                const CountedCallback counted;
                ::operator delete (::operator new (16));
            }
            expect (memoryOperations >= 2, "El contador de memoria del test no cuenta");

            AudioEngine engine;
            engine.prepare (sampleRate, blockSize);
            expectNoMemory (engine, "apagada");
            engine.setListening (true);
            expectNoMemory (engine, "al encender");
            engine.setVolume (0.9f);
            expectNoMemory (engine, "al cambiar el volumen");

            auto half = halfPlugin();
            engine.setPlugin (std::move (half.plugin));
            expectNoMemory (engine, utf8 ("con un plugin estéreo"));
            PluginUnderTest mono (Layouts::monoOnly, 0.5f, 0.5f);
            engine.setPlugin (std::move (mono.plugin));
            expectNoMemory (engine, "con un plugin mono");
            engine.setPlugin (nullptr);
            expectNoMemory (engine, "al quitar el plugin");

            processBlock (engine, Channels { constant (0.8f, 512) }, 512);
            expectEquals (memoryOperations, 0, "con un bloque mayor que el preparado");
            engine.setListening (false);
            expectNoMemory (engine, "al apagar");
        }
    }

    void expectNoMemory (AudioEngine& engine, const juce::String& when)
    {
        for (int i = 0; i < 3; ++i)
        {
            processBlock (engine, 0.8f);
            const auto operations = memoryOperations;
            expectEquals (operations, 0, when);
        }
    }

    void expectOutput (const Channels& output, float left, float right)
    {
        expect (allNear (output[0], left, tolerance), describe ("izquierdo", output[0], left));
        expect (allNear (output[1], right, tolerance), describe ("derecho", output[1], right));
    }

    void expectSilence (const Channels& output)
    {
        for (const auto& channel : output)
            expect (allNear (channel, 0.0f, 0.0f), describe ("de silencio", channel, 0.0f));
    }

    void expectPrepared (const PluginLog& log, const juce::AudioProcessor* plugin, double rate, int block)
    {
        expect (log.prepareCalls > 0, "El plugin no se ha preparado");
        expectEquals (log.preparedRate, rate);
        expectEquals (log.preparedBlock, block);
        expectEquals (plugin->getSampleRate(), rate);
        expectEquals (plugin->getBlockSize(), block);
    }

    static juce::String describe (const juce::String& channel, const std::vector<float>& samples, float expected)
    {
        return "Canal " + channel + ": se esperaba " + juce::String (expected) + " y sale de "
             + juce::String (samples.front()) + " a " + juce::String (samples.back());
    }
};

AudioEngineTests audioEngineTests;
}
