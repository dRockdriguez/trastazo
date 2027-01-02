#pragma once

#include "AudioEngine.h"
#include "DeviceSession.h"
#include "DrumInput.h"
#include "DrumSession.h"
#include "Hardware.h"
#include "Measurements.h"
#include "NoteChecker.h"
#include "PluginSession.h"
#include "SettingsStore.h"
#include "SoundProtocol.h"

namespace trastazo
{
/** Toda la lógica del sonido. Se usa solo desde el hilo de mensajes. */
class SoundController
{
public:
    struct Dependencies
    {
        AudioDevices& devices;
        MidiDevices& midi;
        PluginHost& plugins;
        MicrophonePermission& permission;
        SettingsStore& settings;
        AudioEngine& engine;
        /** El que recibe la entrada del motor. Tiene que durar más que el controlador. */
        NoteChecker& notes;
        /** Hora en segundos, desde cualquier origen. */
        std::function<double()> secondsNow;
    };

    explicit SoundController (Dependencies);
    /** Cierra los aparatos y la ventana del plugin, y guarda su sonido. */
    ~SoundController();

    /** Se ponen antes de `start`. */
    std::function<void (const SoundState&)> onState;
    std::function<void (float peak)> onInputLevel;
    std::function<void (const AudioClockState&)> onAudioClock;
    std::function<void (const NoteMarks&)> onNoteMarks;
    /** Cada golpe en la batería, en el siguiente `tick`. */
    std::function<void (const DrumHit&)> onDrumHit;
    /** Solo con el afinador abierto, en cada `tick`. */
    std::function<void (const TunerReading&)> onTunerReading;

    /** Abre lo que se guardó la última vez. */
    void start();
    void handle (const SoundCommand&);
    /** Se llama cada 60 ms: manda el reloj, el nivel, la medida del afinador y los golpes de la batería, y hace los guardados que estaban en espera. */
    void tick();

    SoundState state() const;

    /** Texto para el portapapeles, con lo medido desde la última vez. Pone la cuenta a cero. */
    juce::String takeMeasurements();

private:
    // Devuelven si hay que responder con el estado.
    bool apply (const Ready&);
    bool apply (const SetInput&);
    bool apply (const SetOutput&);
    bool apply (const SetListening&);
    bool apply (const SetVolume&);
    bool apply (const SelectPlugin&);
    bool apply (const OpenPluginWindow&);
    bool apply (const SetTracksPanelOpen&);
    bool apply (const ReportFrames&);
    bool apply (const LoadSong&);
    bool apply (const SetTransport&);
    bool apply (const SetMasterVolume&);
    bool apply (const SetMetronomeVolume&);
    bool apply (const SetMetronomeOn&);
    bool apply (const SetTrackVolume&);
    bool apply (const SetTrackEnabled&);
    bool apply (const SetNoteSpacing&);
    bool apply (const SetCheckedNotes&);
    bool apply (const SetTunerOpen&);
    bool apply (const SetDrums&);
    bool apply (const LearnDrumPad&);
    bool apply (const ResetDrumPads&);
    bool apply (const SetCheckedDrums&);

    /** Hay entrada y salida en uso, y permiso si es de audio. */
    bool canListen() const;
    void useChosenDevices();
    void setGuitarOn (bool);
    void setDrumsOn (bool);
    void stopListening();
    void forgetCheckedNotes();
    /** Entrega los golpes que hayan llegado y, si se esperaba uno, le asigna la pieza. */
    void takeDrumHits();
    /** El nivel de la batería para este `tick`. */
    float takeDrumLevel();
    void assignPad (int note, Pad pad);
    void savePads();
    /** `setting` es uno de los volúmenes de los ajustes, de 0 a 100. */
    void changeVolume (int& setting, int newVolume);
    void applyVolumes();
    void save();
    void publish();

    SettingsStore& store;
    AudioEngine& engine;
    NoteChecker& notes;
    const std::function<double()> secondsNow;

    Settings settings;
    Measurements measurements;
    DeviceSession devices;
    PluginSession plugins;
    DrumInput drumInput; // antes que la sesión, que le da los golpes desde el hilo de MIDI
    DrumSession drums;
    std::optional<Pad> drumLearning;

    /** Último cambio de un volumen o de la separación. Sin valor si ya están guardados. */
    std::optional<double> sliderChangedAt;
    bool isSendingLevel = false;
    float drumLevel = 0.0f;
    /** Se está atendiendo una orden: el estado se manda una vez, al terminar. */
    bool willPublish = false;

    JUCE_DECLARE_NON_COPYABLE (SoundController)
};
}
