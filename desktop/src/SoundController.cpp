#include "SoundController.h"

#include <utility>

namespace trastazo
{
namespace
{
constexpr double volumeSaveDelaySeconds = 0.5;

juce::String nameOf (const DeviceChoice& choice)
{
    return choice.selected.has_value() ? choice.selected->name : juce::String();
}
}

SoundController::SoundController (Dependencies dependencies)
    : store (dependencies.settings), engine (dependencies.engine), secondsNow (std::move (dependencies.secondsNow)),
      settings (store.load()),
      measurements (dependencies.devices, engine),
      devices (dependencies.devices, dependencies.permission, settings,
               { [this] { setGuitarOn (false); }, [this] { publish(); } }),
      plugins (dependencies.plugins, engine, settings,
               { [this] { save(); }, [this] { publish(); }, [this] { measurements.reset(); } })
{
}

SoundController::~SoundController()
{
    onState = nullptr;
    onInputLevel = nullptr;
    onAudioClock = nullptr;
    setGuitarOn (false);
    plugins.shutDown();
    devices.shutDown();
}

void SoundController::start()
{
    const juce::ScopedValueSetter<bool> scoped (willPublish, true);
    applyVolume();
    plugins.start();
    devices.start();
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
        useChosenDevices();
    }
    return true;
}

bool SoundController::apply (const SetOutput& command)
{
    if (const auto output = devices.findOutput (command.id))
    {
        settings.output = output;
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
    settings.volume = juce::jlimit (0, 100, command.volume);
    applyVolume();
    volumeChangedAt = secondsNow();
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

// Aún no hacen nada: falta el motor de la canción.
bool SoundController::apply (const LoadSong&) { return false; }
bool SoundController::apply (const SetTransport&) { return false; }
bool SoundController::apply (const SetMasterVolume&) { return false; }
bool SoundController::apply (const SetMetronomeVolume&) { return false; }
bool SoundController::apply (const SetMetronomeOn&) { return false; }
bool SoundController::apply (const SetTrackVolume&) { return false; }
bool SoundController::apply (const SetTrackEnabled&) { return false; }

void SoundController::tick()
{
    if (onAudioClock)
        onAudioClock (engine.clockState());

    // Al cerrarse la entrada se manda un último 0.
    const auto hasInput = devices.canListen();
    const auto peak = engine.takeInputPeak();
    if ((std::exchange (isSendingLevel, hasInput) || hasInput) && onInputLevel)
        onInputLevel (hasInput ? peak : 0.0f);

    if (volumeChangedAt.has_value() && secondsNow() - *volumeChangedAt >= volumeSaveDelaySeconds)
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
    current.tracksPanelOpen = settings.tracksPanelOpen;
    devices.addNotices (current.notices);
    plugins.addNotices (current.notices);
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

void SoundController::applyVolume() { engine.setVolume (static_cast<float> (settings.volume) / 100.0f); }

void SoundController::save()
{
    volumeChangedAt.reset();
    store.save (settings);
}

void SoundController::publish()
{
    if (! willPublish && onState)
        onState (state());
}
}
