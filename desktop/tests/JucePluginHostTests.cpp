#include "JucePluginHost.h"

#include <juce_audio_processors/juce_audio_processors.h>

#include <algorithm>
#include <memory>
#include <optional>
#include <utility>

namespace
{
using namespace trastazo;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

const juce::File effectFile (juce::String::fromUTF8 (TRASTAZO_EFFECT_PLUGIN));
const juce::File instrumentFile (juce::String::fromUTF8 (TRASTAZO_INSTRUMENT_PLUGIN));

juce::FileSearchPath folderOf (const juce::File& plugin) { return juce::FileSearchPath (plugin.getParentDirectory().getFullPathName()); }

// Carpeta de plugins propia de cada caso, que se borra al terminar.
struct TemporaryFolder
{
    TemporaryFolder() { folder.createDirectory(); }
    ~TemporaryFolder() { folder.deleteRecursively(); }

    const juce::File folder = juce::File::getSpecialLocation (juce::File::tempDirectory)
                                  .getChildFile ("trastazo-tests-" + juce::Uuid().toString());
};

std::optional<PluginOption> findPlugin (PluginHost& host, const juce::String& name)
{
    const auto options = host.list();
    const auto option = std::find_if (options.begin(), options.end(), [&name] (const auto& plugin) { return plugin.name == name; });
    return option != options.end() ? std::optional (*option) : std::nullopt;
}

struct LoadAnswer
{
    int count = 0;
    PluginLoad result;
};

/** Deja correr los mensajes hasta que responda. El límite solo evita que el test se quede colgado. */
std::shared_ptr<LoadAnswer> loadAndWait (PluginHost& host, const juce::String& id, const juce::MemoryBlock& state = {})
{
    const auto answer = std::make_shared<LoadAnswer>();
    host.load (id, state, [answer] (PluginLoad result)
    {
        ++answer->count;
        answer->result = std::move (result);
    });

    constexpr int maximumTurns = 1000;
    for (int turn = 0; turn < maximumTurns && answer->count == 0; ++turn)
        juce::MessageManager::getInstance()->runDispatchLoopUntil (10);
    return answer;
}

/** Lo que sale por la izquierda y la derecha al final de un bloque en el que entra siempre `input`. */
std::pair<float, float> process (juce::AudioProcessor& plugin, float input)
{
    constexpr int blockSize = 64;
    plugin.setRateAndBufferSizeDetails (44100.0, blockSize);
    plugin.prepareToPlay (44100.0, blockSize);

    juce::AudioBuffer<float> buffer (std::max ({ 2, plugin.getTotalNumInputChannels(), plugin.getTotalNumOutputChannels() }), blockSize);
    juce::MidiBuffer midi;
    for (int block = 0; block < 2; ++block)
    {
        for (int channel = 0; channel < buffer.getNumChannels(); ++channel)
            juce::FloatVectorOperations::fill (buffer.getWritePointer (channel), input, blockSize);
        plugin.processBlock (buffer, midi);
    }
    plugin.releaseResources();
    return { buffer.getSample (0, blockSize - 1), buffer.getSample (1, blockSize - 1) };
}

juce::AudioProcessorParameter* findParameter (juce::AudioProcessor& plugin, const juce::String& name)
{
    for (auto* parameter : plugin.getParameters())
        if (parameter->getName (100) == name)
            return parameter;
    return nullptr;
}

class JucePluginHostTests final : public juce::UnitTest
{
public:
    JucePluginHostTests() : juce::UnitTest ("JucePluginHost", "trastazo") {}

    void runTest() override
    {
        beginTest (utf8 ("Muestra un plugin VST3 instalado, con su nombre y su formato"));
        {
            JucePluginHost host (folderOf (effectFile));
            const auto option = findPlugin (host, "TrastazoHalfGain");
            expect (option.has_value(), "no lo encuentra");
            if (option.has_value())
                expectEquals (option->format, juce::String ("VST3"));
        }

        beginTest (utf8 ("Elegir un plugin: se carga y la guitarra suena por él, 0,8 sale a 0,4"));
        {
            JucePluginHost host (folderOf (effectFile));
            if (const auto plugin = loadEffect (host))
                expectOutput (*plugin, 0.4f);
        }

        beginTest (utf8 ("Volver a abrir la app: el plugin vuelve con el sonido guardado"));
        {
            juce::MemoryBlock saved;
            {
                JucePluginHost host (folderOf (effectFile));
                if (const auto plugin = loadEffect (host))
                {
                    auto* gain = findParameter (*plugin, "gain");
                    expect (gain != nullptr, utf8 ("el plugin de prueba no enseña «gain»"));
                    if (gain != nullptr)
                        gain->setValue (0.25f);
                    expectOutput (*plugin, 0.2f);
                    plugin->getStateInformation (saved);
                }
            }

            JucePluginHost reopened (folderOf (effectFile));
            if (const auto plugin = loadEffect (reopened, saved))
                expectOutput (*plugin, 0.2f);
        }

        beginTest (utf8 ("Ya no está: un plugin desinstalado da «missing»"));
        {
            const TemporaryFolder temporary;
            const auto installed = temporary.folder.getChildFile (effectFile.getFileName());
            expect (effectFile.copyDirectoryTo (installed));

            JucePluginHost host (juce::FileSearchPath (temporary.folder.getFullPathName()));
            const auto option = findPlugin (host, installed.getFileNameWithoutExtension());
            expect (option.has_value(), "no lo encuentra");
            expect (installed.deleteRecursively());
            // Hay otro igual en la carpeta de compilación, pero no en las que busca este host.
            if (option.has_value())
                expectFailure (host, option->id, PluginLoad::Failure::missing);
        }

        beginTest (utf8 ("Falla al elegirlo: un archivo .vst3 que no es un plugin da «failed»"));
        {
            const TemporaryFolder temporary;
            expect (temporary.folder.getChildFile ("Archivo roto.vst3").replaceWithText ("Esto no es un plugin"));
            expectListedButFails (temporary.folder, "Archivo roto");
        }

        beginTest (utf8 ("Falla al elegirlo: una carpeta .vst3 sin plugin dentro da «failed»"));
        {
            const TemporaryFolder temporary;
            expect (temporary.folder.getChildFile ("Carpeta rota.vst3/Contents").createDirectory().wasOk());
            expectListedButFails (temporary.folder, "Carpeta rota");
        }

        beginTest (utf8 ("Plugin que no es un efecto: un instrumento da «notEffect»"));
        {
            JucePluginHost host (folderOf (instrumentFile));
            const auto option = findPlugin (host, "TrastazoTestSynth");
            expect (option.has_value(), "no lo encuentra");
            if (option.has_value())
                expectFailure (host, option->id, PluginLoad::Failure::notEffect);
        }

        beginTest (utf8 ("Cerrar la app con un plugin a medio cargar no falla"));
        {
            const auto answer = std::make_shared<LoadAnswer>();
            {
                JucePluginHost host (folderOf (effectFile));
                const auto option = findPlugin (host, "TrastazoHalfGain");
                expect (option.has_value(), "no lo encuentra");
                if (option.has_value())
                    host.load (option->id, {}, [answer] (PluginLoad result)
                    {
                        ++answer->count;
                        answer->result = std::move (result);
                    });
            }
            // Lo que quedara en la cola se atiende con el host ya destruido.
            for (int turn = 0; turn < 20; ++turn)
                juce::MessageManager::getInstance()->runDispatchLoopUntil (10);
            expect (answer->count <= 1, utf8 ("ha respondido más de una vez"));
        }

        beginTest (utf8 ("Lista de plugins: todos los VST3 y los AudioUnit de efecto que no son de Apple"));
        {
            expectUseful ("VST3", "/Library/Audio/Plug-Ins/VST3/Eco.vst3", true);
            expectUseful ("AudioUnit", "AudioUnit:Effects/aufx,tone,grid", true);
            // Un efecto que también recibe MIDI lleva el mismo prefijo.
            expectUseful ("AudioUnit", "AudioUnit:Effects/aumf,tone,grid", true);
            // Solo cuenta el fabricante, que va al final.
            expectUseful ("AudioUnit", "AudioUnit:Effects/aufx,appl,grid", true);

            expectUseful ("AudioUnit", "AudioUnit:Effects/aufx,dely,appl", false);
            expectUseful ("AudioUnit", "AudioUnit:Effects/aumf,dely,appl", false);
            expectUseful ("AudioUnit", "AudioUnit:Synths/aumu,tone,grid", false);
            expectUseful ("AudioUnit", "AudioUnit:Generators/augn,tone,grid", false);
            expectUseful ("AudioUnit", "AudioUnit:Panners/aupn,tone,grid", false);
            expectUseful ("AudioUnit", "AudioUnit:Mixers/aumx,tone,grid", false);
            expectUseful ("AudioUnit", "AudioUnit:MidiEffects/aumi,tone,grid", false);
            expectUseful ("AudioUnit", "AudioUnit:Output/auou,genr,appl", false);
        }
    }

private:
    std::unique_ptr<juce::AudioProcessor> loadEffect (PluginHost& host, const juce::MemoryBlock& state = {})
    {
        const auto option = findPlugin (host, "TrastazoHalfGain");
        expect (option.has_value(), "no lo encuentra");
        if (! option.has_value())
            return nullptr;

        const auto answer = loadAndWait (host, option->id, state);
        expectEquals (answer->count, 1, "respuestas a la carga");
        expect (! answer->result.failure.has_value(), "la carga ha fallado");
        expect (answer->result.plugin != nullptr, "la carga no trae el plugin");
        return std::move (answer->result.plugin);
    }

    void expectOutput (juce::AudioProcessor& plugin, float expected)
    {
        const auto [left, right] = process (plugin, 0.8f);
        expectWithinAbsoluteError (left, expected, 0.0001f, "izquierda");
        expectWithinAbsoluteError (right, expected, 0.0001f, "derecha");
    }

    void expectFailure (PluginHost& host, const juce::String& id, PluginLoad::Failure expected)
    {
        const auto answer = loadAndWait (host, id);
        expectEquals (answer->count, 1, "respuestas a la carga");
        expect (answer->result.plugin == nullptr, "trae un plugin");
        expect (answer->result.failure == expected, "no es el fallo esperado");
    }

    void expectListedButFails (const juce::File& folder, const juce::String& pluginName)
    {
        JucePluginHost host (juce::FileSearchPath (folder.getFullPathName()));
        const auto option = findPlugin (host, pluginName);
        // La lista se hace sin abrirlos, así que aún no se sabe que está roto.
        expect (option.has_value(), "no lo encuentra");
        if (option.has_value())
            expectFailure (host, option->id, PluginLoad::Failure::failed);
    }

    void expectUseful (const juce::String& format, const juce::String& id, bool expected)
    {
        expect (isUsefulPluginIdentifier (format, id) == expected, id);
    }
};

JucePluginHostTests jucePluginHostTests;
}
