#pragma once

#include "NoteFeed.h"
#include "SongSynth.h"
#include "Transport.h"

#include <juce_audio_utils/juce_audio_utils.h>

#include <atomic>
#include <cstdint>
#include <functional>
#include <memory>
#include <optional>

namespace trastazo
{
/** Toca la canción: las notas de cada pista, los clics y sus volúmenes. `addTo` se llama desde el
    hilo de audio, y no reserva memoria ni espera; lo demás, desde el de mensajes, también con el
    audio en marcha. */
class SongPlayer final : private Transport::Sink
{
public:
    using SynthFactory = std::function<std::unique_ptr<SongSynth>()>;

    /** Lo que se baja la mezcla de las pistas. Se ajusta de oído. */
    static constexpr float trackMargin = 0.75f;

    explicit SongPlayer (SynthFactory factoryToUse);
    ~SongPlayer() override;

    /** Al abrir un aparato. Sigue por donde vaya el último estado. */
    void prepare (double newSampleRate, int newMaximumBlock);
    /** Canción nueva: en pausa, con las pistas activadas y al 100 %. */
    void load (const LoadSong& newSong);
    void send (const SetTransport& state) { transport.send (state); }

    // Ganancias lineales, de 0 a 1.
    void setMetronomeVolume (float volume) { metronomeVolume = volume; }
    /** Solo afecta a los clics de la canción, no a los de la cuenta. */
    void setMetronomeOn (bool on) { metronomeOn = on; }
    /** Las pistas se cuentan desde 0. No hace nada si no existe. */
    void setTrackVolume (int track, float volume);
    void setTrackEnabled (int track, bool on);

    /** Suma la canción a los dos canales. `blockTime` es la hora de la primera muestra. A `feed`,
        si lo hay, le dice qué trozos de canción caen en el bloque. */
    void addTo (juce::AudioBuffer<float>& stereo, int numSamples, double blockTime, NoteFeed* feed = nullptr);

private:
    struct Track;
    struct Song;
    class Clicks;

    void cut (int sample) override;
    void song (int start, int count, double from, double to, double speed) override;
    void countIn (int start, int count, double beatsBefore, double beatsAfter, const CountIn& whole) override;
    void ended (int sample) override;

    Track* findTrack (int index) const;
    void startNote (int sample);
    void stopNote (std::size_t index, int sample);
    void silence (int sample);
    void render (Track& track, int toSample);
    void renderClicks (int toSample);

    const SynthFactory factory;
    Transport transport;
    std::atomic<float> metronomeVolume { 0.5f };
    std::atomic<bool> metronomeOn { true };

    // Protege lo de abajo. El hilo de audio solo intenta tomarlo; el de mensajes lo tiene lo
    // justo para cambiar valores, sin reservar ni liberar memoria.
    juce::SpinLock lock;
    std::unique_ptr<Song> current;
    std::unique_ptr<Clicks> clicks;
    double sampleRate = 0.0;
    int maximumBlock = 0; // a 0, el hilo de audio no toca nada más
    juce::AudioBuffer<float> scratch;

    // Del hilo de audio.
    juce::AudioBuffer<float>* output = nullptr; // solo durante un bloque
    NoteFeed* noteFeed = nullptr;               // también
    double outputTime = 0.0;                    // hora de la primera muestra del bloque
    bool startsRun = true; // hay que buscar las primeras notas y clics desde el punto nuevo
    std::optional<std::int64_t> samplesToSilence; // tras el final de la canción
};
}
