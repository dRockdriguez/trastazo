#pragma once

#include "AudioClock.h"
#include "NoteFeed.h"
#include "OutputTap.h"
#include "SongPlayer.h"
#include "Tuner.h"

#include <juce_audio_utils/juce_audio_utils.h>

#include <array>
#include <atomic>
#include <functional>
#include <memory>

namespace trastazo
{
// Mezcla la canción con el instrumento (entrada → plugin → volumen) y les aplica el volumen
// principal. El callback lo llama el hilo de audio; todo lo demás, el de mensajes.
class AudioEngine final : public juce::AudioIODeviceCallback
{
public:
    static double systemClock();

    // El reloj da segundos y se llama desde el hilo de audio. `noteFeedToUse` recibe la entrada
    // limpia y la canción para comprobar las notas: tiene que durar más que el motor.
    explicit AudioEngine (std::function<double()> clockToUse = systemClock,
                          SongPlayer::SynthFactory createSynth = createSilentSynth,
                          NoteFeed* noteFeedToUse = nullptr);
    ~AudioEngine() override;

    void prepare (double newSampleRate, int newMaximumBlock);

    void setListening (bool shouldListen) { listening = shouldListen; }
    bool isListening() const { return listening; }

    // Ganancias lineales, de 0 a 1. La primera es la del instrumento.
    void setVolume (float newVolume) { volume = newVolume; }
    void setMasterVolume (float newVolume) { masterVolume = newVolume; }

    SongPlayer& song() { return songPlayer; }

    /** «Escuchar mi instrumento» con una batería. Apagado, los golpes se descartan. */
    void setDrumsOn (bool on) { drumsOn = on; }
    bool areDrumsOn() const { return drumsOn; }
    /** Hace sonar ese número de percusión en el bloque siguiente. Solo lo llama un hilo, el de
        MIDI: no reserva memoria ni espera. */
    void hitDrum (int key, int velocity);

    // Recibe la entrada limpia mientras está abierto, con la guitarra encendida o apagada.
    Tuner& tuner() { return tunerListener; }

    // Lo que sale por los altavoces, para el vídeo.
    OutputTap& outputTap() { return tap; }

    // Con nullptr se quita. Devuelve false, y sigue el que había, si el plugin no
    // admite la guitarra como entrada.
    bool setPlugin (std::unique_ptr<juce::AudioProcessor> processor);
    juce::AudioProcessor* getPlugin() const;

    // El nivel máximo de la entrada desde la última lectura.
    float takeInputPeak() { return inputPeak.exchange (0.0f); }

    // Todos los bloques que han llegado, suene la guitarra o no.
    juce::uint32 receivedBlocks() const { return blockCount; }

    // Bloques que han tardado más de lo que duran, con la guitarra encendida.
    int lateBlocks() const { return lateBlockCount; }
    void resetLateBlocks() { lateBlockCount = 0; }

    AudioClockState clockState() const { return audioClock.state(); }
    /** La hora de lo que se oye en este instante. Se puede llamar desde cualquier hilo. */
    double heardNow() const { return audioClock.heardAt (clock()); }

    void audioDeviceIOCallbackWithContext (const float* const* inputs, int numInputs,
                                           float* const* outputs, int numOutputs, int numSamples,
                                           const juce::AudioIODeviceCallbackContext&) override;
    void audioDeviceAboutToStart (juce::AudioIODevice* device) override;
    void audioDeviceStopped() override { audioClock.close(); }

private:
    struct Plugin;

    struct DrumHit
    {
        int key = 0;
        int velocity = 0;
    };

    static constexpr int drumCapacity = 128;

    static std::unique_ptr<SongSynth> createSilentSynth();
    void updateInputPeak (const float* guitar, int numSamples);
    void addInstrument (const float* guitar, int numSamples);
    void addDrums (int numSamples);
    void writeOutput (float* const* outputs, int numOutputs, int numSamples);
    void copyOutput (const float* const* outputs, int numOutputs, int numSamples, double blockTime);

    const std::function<double()> clock;
    NoteFeed* const noteFeed;
    // Del aparato abierto: su frecuencia y lo que pasa desde que entra un sonido hasta que se oye.
    std::atomic<double> inputRate { 0.0 };
    std::atomic<double> inputDelay { 0.0 };
    AudioClock audioClock;
    std::atomic<bool> drumsOn { false };
    juce::AbstractFifo drumQueue { drumCapacity };
    std::array<DrumHit, drumCapacity> drumHits {};
    const std::unique_ptr<SongSynth> drumSynth; // antes que la canción, que se queda con la fábrica
    std::atomic<bool> listening { false };
    std::atomic<float> volume { 0.5f };
    std::atomic<float> masterVolume { 1.0f };
    std::atomic<float> inputPeak { 0.0f };
    std::atomic<juce::uint32> blockCount { 0 };
    std::atomic<int> lateBlockCount { 0 };
    SongPlayer songPlayer;
    OutputTap tap;
    Tuner tunerListener;

    // Protege la mezcla mientras se prepara. No es el del plugin, para que cambiarlo no calle la canción.
    juce::SpinLock mixLock;
    juce::AudioBuffer<float> mix; // sin muestras, el callback da silencio
    double mixRate = 0.0;
    juce::SmoothedValue<float> masterGain;

    // Protege lo de abajo. El hilo de audio solo intenta tomarlo; el de mensajes lo
    // tiene lo justo para cambiar valores, sin reservar ni liberar memoria.
    juce::SpinLock lock;
    std::unique_ptr<Plugin> plugin;
    double sampleRate = 0.0;
    int maximumBlock = 0; // a 0, el callback no toca el plugin
    juce::SmoothedValue<float> gain;
    juce::AudioBuffer<float> drumScratch;
    juce::SmoothedValue<float> drumGain;
};
}
