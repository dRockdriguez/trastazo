#include "SoundController.h"

#include <utility>

namespace trastazo
{
namespace
{
constexpr double sliderSaveDelaySeconds = 0.5;

float toGain (int percentage) { return static_cast<float> (juce::jlimit (0, 100, percentage)) / 100.0f; }

juce::String nameOf (const DeviceChoice& choice)
{
    return choice.selected.has_value() ? choice.selected->name : juce::String();
}
}

SoundController::SoundController (Dependencies dependencies)
    : store (dependencies.settings), engine (dependencies.engine), notes (dependencies.notes), secondsNow (std::move (dependencies.secondsNow)),
      settings (store.load()),
      measurements (dependencies.devices, engine),
      devices (dependencies.devices, dependencies.permission, settings,
               { [this] { setGuitarOn (false); }, [this] { publish(); } }),
      plugins (dependencies.plugins, engine, settings,
               { [this] { save(); }, [this] { publish(); }, [this] { measurements.reset(); } }),
      drumInput ({ [this] { return engine.heardNow(); },
                   [this] (int key, int velocity) { engine.hitDrum (key, velocity); },
                   [this] (double time, Piece piece) { notes.hit (time, piece); } }),
      drums (dependencies.midi, settings,
             { [this] { publish(); },
               [this] (bool connected)
               {
                   notes.setDrumsConnected (connected);
                   if (! connected)
                       drumLearning.reset();
               },
               [this] (int note, int velocity) { drumInput.hit (note, velocity); } })
{
    notes.onResults ([this] (int target, const std::vector<Verdict>& marks)
    {
        // Lo que se decidiera justo antes de apagar la guitarra ya no se enseña.
        if (engine.isListening() && onNoteMarks)
            onNoteMarks ({ target, marks, {} });
    });
    notes.onDrumResults ([this] (int target, const std::vector<Verdict>& marks, const std::vector<int>& early)
    {
        if (drums.isConnected() && onNoteMarks)
            onNoteMarks ({ target, marks, early });
    });
}

SoundController::~SoundController()
{
    onState = nullptr;
    onInputLevel = nullptr;
    onAudioClock = nullptr;
    onNoteMarks = nullptr;
    onTunerReading = nullptr;
    onDrumHit = nullptr;
    notes.onResults (nullptr);
    notes.onDrumResults (nullptr);
    forgetCheckedNotes();
    // Desde aquí el hilo de MIDI no vuelve a llamar.
    drums.shutDown();
    engine.setDrumsOn (false);
    setGuitarOn (false);
    plugins.shutDown();
    devices.shutDown();
}

void SoundController::start()
{
    const juce::ScopedValueSetter<bool> scoped (willPublish, true);
    applyVolumes();
    plugins.start();
    devices.start();
    drumInput.assign (settings.drumPads);
    drums.start();
}

void SoundController::handle (const SoundCommand& command)
{
    bool mustAnswer = false;
    {
        const juce::ScopedValueSetter<bool> scoped (willPublish, true);
        mustAnswer = std::visit ([this] (const auto& known) { return apply (known); }, command);
    }

    if (mustAnswer)
        publish();
}

bool SoundController::apply (const Ready&) { return true; }

bool SoundController::apply (const SetInput& command)
{
    if (const auto input = devices.findInput (command.id))
    {
        settings.input = input;
        if (devices.sharesBothSides (input->device))
            settings.output = input->device;
        else if (settings.output.has_value() && devices.sharesBothSides (*settings.output))
            settings.output.reset();
        useChosenDevices();
    }
    return true;
}

bool SoundController::apply (const SetOutput& command)
{
    if (const auto output = devices.findOutput (command.id))
    {
        const auto isInputDevice = settings.input.has_value() && settings.input->device == *output;
        settings.output = output;
        if (devices.sharesBothSides (*output))
        {
            if (! isInputDevice)
                settings.input = SavedInput { *output, 0 };
        }
        else if (settings.input.has_value() && devices.sharesBothSides (settings.input->device))
            settings.input.reset();
        useChosenDevices();
    }
    return true;
}

bool SoundController::apply (const SetGuitarOn& command)
{
    if (devices.canListen())
    {
        setGuitarOn (command.on);
        if (command.on)
            plugins.forgetNotices();
    }
    return true;
}

bool SoundController::apply (const SetVolume& command)
{
    changeVolume (settings.volume, command.volume);
    return false;
}

bool SoundController::apply (const SelectPlugin& command)
{
    if (command.id.has_value())
        plugins.choose (*command.id);
    else
        plugins.remove();
    return true;
}

bool SoundController::apply (const OpenPluginWindow&)
{
    plugins.openWindow();
    return true;
}

bool SoundController::apply (const SetTracksPanelOpen& command)
{
    settings.tracksPanelOpen = command.open;
    save();
    return false;
}

bool SoundController::apply (const ReportFrames& command)
{
    measurements.addFrames (command);
    return false;
}

bool SoundController::apply (const LoadSong& command)
{
    // Las de la canción anterior no valen para esta.
    forgetCheckedNotes();
    engine.song().load (command);
    return false;
}

bool SoundController::apply (const SetTransport& command)
{
    engine.song().send (command);
    return false;
}

bool SoundController::apply (const SetMasterVolume& command)
{
    changeVolume (settings.masterVolume, command.volume);
    return false;
}

bool SoundController::apply (const SetMetronomeVolume& command)
{
    changeVolume (settings.metronomeVolume, command.volume);
    return false;
}

bool SoundController::apply (const SetMetronomeOn& command)
{
    engine.song().setMetronomeOn (command.on);
    return false;
}

bool SoundController::apply (const SetTrackVolume& command)
{
    engine.song().setTrackVolume (command.track, toGain (command.volume));
    return false;
}

bool SoundController::apply (const SetTrackEnabled& command)
{
    engine.song().setTrackEnabled (command.track, command.on);
    return false;
}

bool SoundController::apply (const SetNoteSpacing& command)
{
    settings.noteSpacing = juce::jlimit (100, 200, command.spacing);
    sliderChangedAt = secondsNow();
    return false;
}

bool SoundController::apply (const SetCheckedNotes& command)
{
    notes.setNotes (command.target, command.strings, command.notes, command.since);
    return false;
}

bool SoundController::apply (const SetTunerOpen& command)
{
    engine.tuner().setOpen (command.open);
    return false;
}

bool SoundController::apply (const SetDrums& command)
{
    if (const auto chosen = drums.find (command.id))
    {
        settings.drums = chosen;
        save();
        drums.reopen();
    }
    return true;
}

bool SoundController::apply (const SetDrumsOn& command)
{
    engine.setDrumsOn (command.on);
    return true;
}

bool SoundController::apply (const LearnDrumPad& command)
{
    // Lo golpeado antes de pedirlo no se asigna.
    takeDrumHits();
    drumLearning = drums.isConnected() ? command.pad : std::nullopt;
    return true;
}

bool SoundController::apply (const ResetDrumPads&)
{
    settings.drumPads.clear();
    savePads();
    return true;
}

bool SoundController::apply (const SetCheckedDrums& command)
{
    notes.setDrumNotes (command.target, command.notes, command.since);
    return false;
}

void SoundController::takeDrumHits()
{
    while (const auto note = drumInput.takeNote())
    {
        if (drumLearning.has_value())
        {
            assignPad (*note, *drumLearning);
            drumLearning.reset();
            publish();
        }
        if (onDrumHit)
            onDrumHit ({ *note, drumInput.padFor (*note) });
    }
}

void SoundController::assignPad (int note, Pad pad)
{
    // Solo se guardan los cambiados.
    if (DrumInput::initialPad (note) == pad)
        settings.drumPads.erase (note);
    else
        settings.drumPads[note] = pad;
    savePads();
}

void SoundController::savePads()
{
    drumInput.assign (settings.drumPads);
    save();
}

void SoundController::forgetCheckedNotes()
{
    // La página no usa números negativos: nada pendiente coincide con este.
    notes.setNotes (-1, {}, {});
}

void SoundController::tick()
{
    if (onAudioClock)
        onAudioClock (engine.clockState());

    // Al cerrarse la entrada se manda un último 0.
    const auto hasInput = devices.canListen();
    const auto peak = engine.takeInputPeak();
    if ((std::exchange (isSendingLevel, hasInput) || hasInput) && onInputLevel)
        onInputLevel (hasInput ? peak : 0.0f);

    if (engine.tuner().isOpen() && onTunerReading)
        onTunerReading ({ hasInput ? engine.tuner().read() : std::nullopt });

    takeDrumHits();

    if (sliderChangedAt.has_value() && secondsNow() - *sliderChangedAt >= sliderSaveDelaySeconds)
        save();
}

SoundState SoundController::state() const
{
    SoundState current;
    current.input = devices.inputChoice();
    current.output = devices.outputChoice();
    current.plugins = plugins.options();
    current.plugin = plugins.choice();
    current.canListen = devices.canListen();
    current.guitarOn = engine.isListening();
    current.volume = settings.volume;
    current.masterVolume = settings.masterVolume;
    current.metronomeVolume = settings.metronomeVolume;
    current.noteSpacing = settings.noteSpacing;
    current.tracksPanelOpen = settings.tracksPanelOpen;
    current.drums = drums.choice();
    current.drumsOn = engine.areDrumsOn();
    current.drumLearning = drumLearning;
    devices.addNotices (current.notices);
    plugins.addNotices (current.notices);
    drums.addNotices (current.notices);
    return current;
}

juce::String SoundController::takeMeasurements()
{
    const auto text = measurements.toText (nameOf (devices.inputChoice()), nameOf (devices.outputChoice()), plugins.currentName());
    measurements.reset();
    return text;
}

void SoundController::useChosenDevices()
{
    save();
    devices.reopen();
    measurements.reset();
}

void SoundController::setGuitarOn (bool on)
{
    if (on == engine.isListening())
        return;

    engine.setListening (on);
    if (on)
        measurements.startCountingCuts();
    else
        measurements.stopCountingCuts();
}

void SoundController::changeVolume (int& setting, int newVolume)
{
    setting = juce::jlimit (0, 100, newVolume);
    applyVolumes();
    sliderChangedAt = secondsNow();
}

void SoundController::applyVolumes()
{
    engine.setVolume (toGain (settings.volume));
    engine.setMasterVolume (toGain (settings.masterVolume));
    engine.song().setMetronomeVolume (toGain (settings.metronomeVolume));
}

void SoundController::save()
{
    sliderChangedAt.reset();
    store.save (settings);
}

void SoundController::publish()
{
    if (! willPublish && onState)
        onState (state());
}
}
