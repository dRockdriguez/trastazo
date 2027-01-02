#include "DeviceSession.h"

#include <algorithm>
#include <utility>

namespace trastazo
{
namespace
{
juce::String inputId (const juce::String& device, int channel) { return juce::String (channel) + ":" + device; }

juce::String channelName (const juce::String& device, int channel)
{
    return device + ", entrada " + juce::String (channel + 1);
}

Option inputOption (const InputDevice& device, int channel)
{
    return { inputId (device.name, channel), device.channelCount > 1 ? channelName (device.name, channel) : device.name };
}

// Sin conectar no se sabe cuántos canales tiene.
Option missingInputOption (const SavedInput& input)
{
    return { inputId (input.device, input.channel),
             input.channel > 0 ? channelName (input.device, input.channel) : input.device };
}

template <typename Device, typename Matches>
const Device* find (const std::vector<Device>& list, Matches matches)
{
    const auto found = std::find_if (list.begin(), list.end(), matches);
    return found != list.end() ? &*found : nullptr;
}
}

DeviceSession::DeviceSession (AudioDevices& devicesToUse, MicrophonePermission& permissionToUse,
                              const Settings& settingsToFollow, Callbacks callbacksToUse)
    : devices (devicesToUse), permission (permissionToUse), settings (settingsToFollow), callbacks (std::move (callbacksToUse))
{
}

void DeviceSession::start()
{
    devices.onChange = [this, stillAlive = std::weak_ptr (alive)]
    {
        if (! stillAlive.expired())
            updateAndNotify();
    };
    update();
}

void DeviceSession::shutDown()
{
    devices.onChange = nullptr;
    close();
}

void DeviceSession::reopen()
{
    mustReopen = true;
    update();
}

void DeviceSession::updateAndNotify()
{
    update();
    // Si el aviso ha llegado a mitad de otra actualización, avisa quien la empezó.
    if (! updating)
        callbacks.changed();
}

void DeviceSession::update()
{
    updateAgain = true;
    if (updating)
        return;

    const juce::ScopedValueSetter<bool> scoped (updating, true);
    while (std::exchange (updateAgain, false))
        openOrClose();
}

void DeviceSession::openOrClose()
{
    inputs = devices.inputs();
    outputs = devices.outputs();

    if (std::exchange (mustReopen, false))
    {
        failedSide.reset();
        close();
    }

    if (selectedOutput() == nullptr)
    {
        failedSide.reset();
        close();
        return;
    }

    // Con una batería MIDI la salida se abre sola.
    const auto hasInput = settings.inputKind != InputKind::midi && selectedInput() != nullptr;
    if (! hasInput && failedSide == AudioDevices::Side::input)
        failedSide.reset();

    if (failedSide == AudioDevices::Side::output)
        return;

    // Si responde en el momento, se abren las dos de una vez.
    if (hasInput && ! permissionGranted.value_or (false))
        askPermission();

    const auto withInput = hasInput && permissionGranted.value_or (false) && ! failedSide.has_value();
    if (opened && inputOpened == withInput && devices.isRunning())
        return;

    close();
    open (withInput);
}

void DeviceSession::open (bool withInput)
{
    auto failed = tryToOpen (withInput);
    inputOpened = withInput && ! failed.has_value();

    if (failed == AudioDevices::Side::input)
    {
        failedSide = failed;
        failed = tryToOpen (false);
    }

    opened = ! failed.has_value();
    if (! opened)
        failedSide = failed;
}

std::optional<AudioDevices::Side> DeviceSession::tryToOpen (bool withInput)
{
    const auto failed = devices.open (withInput ? settings.input : std::nullopt, *settings.output);
    if (failed.has_value() || devices.isRunning())
        return failed;

    // Si se ha parado nada más abrirse no se insiste, para no abrirlo sin fin.
    devices.close();
    // Si los dos lados son el mismo aparato, probar la salida sola sería abrirlo otra vez.
    return withInput && ! sharesBothSides (*settings.output) ? AudioDevices::Side::input : AudioDevices::Side::output;
}

void DeviceSession::close()
{
    if (! opened)
        return;

    callbacks.closing();
    opened = false;
    devices.close();
}

void DeviceSession::askPermission()
{
    if (std::exchange (askingPermission, true))
        return;

    permission.request ([this, stillAlive = std::weak_ptr (alive)] (bool granted)
    {
        if (! stillAlive.expired())
            permissionAnswered (granted);
    });
}

void DeviceSession::permissionAnswered (bool granted)
{
    askingPermission = false;
    permissionGranted = granted;

    if (granted)
        updateAndNotify();
    else if (! updating)
        callbacks.changed();
}

const InputDevice* DeviceSession::selectedInput() const
{
    if (! settings.input.has_value())
        return nullptr;

    return find (inputs, [this] (const auto& device)
    {
        return device.name == settings.input->device && settings.input->channel < device.channelCount;
    });
}

const OutputDevice* DeviceSession::selectedOutput() const
{
    if (! settings.output.has_value())
        return nullptr;

    return find (outputs, [this] (const auto& device) { return device.name == *settings.output; });
}

DeviceChoice DeviceSession::inputChoice() const
{
    DeviceChoice choice;
    for (const auto& device : inputs)
        for (int channel = 0; channel < device.channelCount; ++channel)
            choice.options.push_back (inputOption (device, channel));

    const auto* connected = selectedInput();
    choice.connected = connected != nullptr;
    if (settings.input.has_value())
        choice.selected = choice.connected ? inputOption (*connected, settings.input->channel) : missingInputOption (*settings.input);
    return choice;
}

DeviceChoice DeviceSession::outputChoice() const
{
    DeviceChoice choice;
    for (const auto& device : outputs)
        choice.options.push_back ({ device.name, device.name });

    choice.connected = selectedOutput() != nullptr;
    if (settings.output.has_value())
        choice.selected = Option { *settings.output, *settings.output };
    return choice;
}

void DeviceSession::addNotices (std::vector<Notice>& notices) const
{
    const auto* input = selectedInput();
    const auto* output = selectedOutput();

    // Los avisos de la entrada de audio solo salen si es la que se usa.
    const auto usesAudio = settings.inputKind != InputKind::midi;
    const auto inputChosen = usesAudio ? settings.input.has_value() : settings.drums.has_value();
    if (! inputChosen && ! settings.output.has_value())
        notices.push_back ({ NoticeCode::chooseDevices, {} });
    else if (! inputChosen)
        notices.push_back ({ NoticeCode::chooseInput, {} });
    else if (! settings.output.has_value())
        notices.push_back ({ NoticeCode::chooseOutput, {} });
    if (usesAudio && permissionGranted == false)
        notices.push_back ({ NoticeCode::permissionDenied, {} });
    if (usesAudio && settings.input.has_value() && input == nullptr)
        notices.push_back ({ NoticeCode::inputMissing, settings.input->device });
    if (settings.output.has_value() && output == nullptr)
        notices.push_back ({ NoticeCode::outputMissing, *settings.output });
    if (failedSide.has_value())
        notices.push_back ({ NoticeCode::deviceFailed,
                             failedSide == AudioDevices::Side::input ? settings.input->device : *settings.output });
    if (usesAudio && input != nullptr && output != nullptr && input->isBuiltInMicrophone && output->isBuiltInSpeakers)
        notices.push_back ({ NoticeCode::feedbackRisk, {} });
}

std::optional<SavedInput> DeviceSession::findInput (const juce::String& id) const
{
    for (const auto& device : inputs)
        for (int channel = 0; channel < device.channelCount; ++channel)
            if (inputId (device.name, channel) == id)
                return SavedInput { device.name, channel };
    return std::nullopt;
}

std::optional<juce::String> DeviceSession::findOutput (const juce::String& id) const
{
    const auto* device = find (outputs, [&id] (const auto& candidate) { return candidate.name == id; });
    return device != nullptr ? std::optional (device->name) : std::nullopt;
}

bool DeviceSession::sharesBothSides (const juce::String& device) const
{
    if (const auto* connected = find (outputs, [&device] (const auto& candidate) { return candidate.name == device; }))
        return connected->sharesBothSides;
    return device.endsWith (asioSuffix);
}
}
