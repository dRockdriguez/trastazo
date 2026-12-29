#include "JuceAudioDevices.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <iterator>
#include <limits>
#include <utility>

namespace trastazo
{
namespace
{
constexpr int runningCheckMilliseconds = 1000;
constexpr int checksToStart = 5;
/** Lo que se espera antes de cada comprobación: 1 y 3 segundos después del aviso. */
constexpr std::array driverRetryMilliseconds { 1000, 2000 };
constexpr double usualSampleRate = 44100.0;

/** El que da los nombres de las listas. */
juce::AudioIODeviceType& firstMode (const DeviceFamily& family) { return *family.modes.front(); }

/** Se queda con la frecuencia a la que ya trabaja el aparato, si la admite. Si no se sabe, con la más cercana a `fallback`. */
double chooseSampleRate (juce::AudioIODevice& device, double fallback)
{
    const auto supported = device.getAvailableSampleRates();
    const auto current = device.getCurrentSampleRate();
    if (supported.isEmpty())
        return current;

    const auto wanted = current > 0 ? current : fallback;
    return *std::min_element (supported.begin(), supported.end(),
                              [wanted] (double a, double b) { return std::abs (a - wanted) < std::abs (b - wanted); });
}

std::vector<int> toVector (const juce::Array<int>& sizes) { return { sizes.begin(), sizes.end() }; }

int blockSizeOf (juce::AudioIODevice& device) { return chooseBlockSize (toVector (device.getAvailableBufferSizes())); }

/** Vacío si no se puede. Con un nombre que no está en la lista, JUCE puede crear el aparato con un solo lado. */
std::unique_ptr<juce::AudioIODevice> createDevice (juce::AudioIODeviceType& mode, const juce::String& input, const juce::String& output)
{
    const auto isListed = [&mode] (const juce::String& name, bool isInput) { return mode.getDeviceNames (isInput).contains (name); };
    if (! isListed (output, false) || (input.isNotEmpty() && ! isListed (input, true)))
        return nullptr;
    return std::unique_ptr<juce::AudioIODevice> (mode.createDevice (output, input));
}

/**
    La que se usa si el aparato no dice la suya hasta abrirlo, como en WASAPI. El primer modo, el
    compartido, solo ofrece la de Windows. Con un solo modo no hay otro al que preguntar.
*/
double fallbackSampleRate (const DeviceFamily& family, const juce::String& input, const juce::String& output)
{
    if (family.modes.size() == 1)
        return usualSampleRate;

    const auto device = createDevice (firstMode (family), input, output);
    const auto rates = device != nullptr ? device->getAvailableSampleRates() : juce::Array<double>();
    return rates.isEmpty() ? usualSampleRate : rates.getFirst();
}

/** Lo que dura un bloque. Infinito si el modo no da tamaños o frecuencias, para dejarlo el último. */
double blockSeconds (juce::AudioIODevice& device, double fallbackRate)
{
    const auto rate = chooseSampleRate (device, fallbackRate);
    const auto block = blockSizeOf (device);
    return rate > 0 && block > 0 ? block / rate : std::numeric_limits<double>::infinity();
}

/** Los modos en que se puede probar, primero el del bloque más corto en tiempo. Si empatan, en el orden de la familia. */
std::vector<juce::AudioIODeviceType*> modesByLatency (const DeviceFamily& family, const juce::String& input, const juce::String& output, double fallbackRate)
{
    // Sin nada que comparar, no hace falta crear el aparato de más.
    if (family.modes.size() == 1)
        return { &firstMode (family) };

    std::vector<std::pair<double, juce::AudioIODeviceType*>> candidates;
    for (const auto& mode : family.modes)
        // Cada aparato se suelta antes de crear el siguiente: es el mismo hardware.
        if (const auto device = createDevice (*mode, input, output))
            candidates.emplace_back (blockSeconds (*device, fallbackRate), mode.get());
    std::stable_sort (candidates.begin(), candidates.end(), [] (const auto& a, const auto& b) { return a.first < b.first; });

    std::vector<juce::AudioIODeviceType*> modes;
    for (const auto& candidate : candidates)
        modes.push_back (candidate.second);
    return modes;
}

/** JUCE no dice cuál de los dos ha fallado al abrirlos juntos. */
bool canOpenAlone (const DeviceFamily& family, const juce::String& output)
{
    const auto fallbackRate = fallbackSampleRate (family, {}, output);
    return std::any_of (family.modes.begin(), family.modes.end(), [&output, fallbackRate] (const auto& mode)
    {
        const auto alone = createDevice (*mode, {}, output);
        if (alone == nullptr)
            return false;

        const auto failed = alone->open ({}, 1, chooseSampleRate (*alone, fallbackRate), blockSizeOf (*alone)).isNotEmpty();
        alone->close();
        return ! failed;
    });
}
}

JuceAudioDevices::FamilyListener::FamilyListener (JuceAudioDevices& ownerToTell, const DeviceFamily& familyToFollow)
    : owner (ownerToTell), family (familyToFollow)
{
    for (const auto& mode : family.modes)
        mode->addListener (this);
}

JuceAudioDevices::FamilyListener::~FamilyListener()
{
    for (const auto& mode : family.modes)
        mode->removeListener (this);
}

JuceAudioDevices::JuceAudioDevices (AudioEngine& engineToUse, std::vector<DeviceFamily> familiesToUse)
    : engine (engineToUse), families (std::move (familiesToUse))
{
    for (const auto& family : families)
    {
        for (const auto& mode : family.modes)
            mode->scanForDevices();
        listeners.push_back (std::make_unique<FamilyListener> (*this, family));
    }
    updateSharedDevices (DriverCheck::all);
}

JuceAudioDevices::~JuceAudioDevices()
{
    listeners.clear();
    close();
}

std::vector<InputDevice> JuceAudioDevices::inputs()
{
    std::vector<InputDevice> list;
    for (const auto& family : families)
    {
        if (family.sharesBothSides)
            continue;
        for (const auto& name : connectedNames (family, true))
        {
            list.push_back (family.describeInput (name));
            list.back().name += family.suffix;
        }
    }
    for (const auto& shared : sharedDevices)
        list.push_back ({ shared.name + shared.family->suffix, shared.inputChannelCount, false, true });
    return list;
}

std::vector<OutputDevice> JuceAudioDevices::outputs()
{
    std::vector<OutputDevice> list;
    for (const auto& family : families)
    {
        if (family.sharesBothSides)
            continue;
        for (const auto& name : connectedNames (family, false))
        {
            list.push_back (family.describeOutput (name));
            list.back().name += family.suffix;
        }
    }
    for (const auto& shared : sharedDevices)
        list.push_back ({ shared.name + shared.family->suffix, false, true });
    return list;
}

juce::StringArray JuceAudioDevices::connectedNames (const DeviceFamily& family, bool isInput) const
{
    if (! family.sharesBothSides)
        return firstMode (family).getDeviceNames (isInput);

    juce::StringArray names;
    for (const auto& shared : sharedDevices)
        if (shared.family == &family)
            names.add (shared.name);
    return names;
}

std::optional<JuceAudioDevices::FamilyDevice> JuceAudioDevices::findDevice (const juce::String& listedName, bool isInput) const
{
    for (const auto& family : families)
        for (const auto& name : connectedNames (family, isInput))
            if (name + family.suffix == listedName)
                return FamilyDevice { family, name };
    return std::nullopt;
}

bool JuceAudioDevices::isConnected (const DeviceFamily& family, const juce::String& name) const
{
    return connectedNames (family, false).contains (name);
}

void JuceAudioDevices::updateSharedDevices (DriverCheck check)
{
    const juce::ScopedValueSetter<bool> scoped (updatingSharedDevices, true);
    // Quien los comprueba todos avisa después.
    if (check == DriverCheck::all)
        changePending = false;
    const auto isOpen = [this] (const DeviceFamily& family, const juce::String& name)
    {
        return device != nullptr && deviceFamily == &family && device->getName() == name;
    };

    juce::String stoppedName;
    // Si solo se buscan los que faltan, del abierto se ocupa checkRunning, que además avisa.
    if (check != DriverCheck::missing && device != nullptr && deviceFamily->sharesBothSides && ! isRunning())
    {
        stoppedName = device->getName();
        close();
    }
    const auto mustCheck = [&] (const DeviceFamily& family, const juce::String& name)
    {
        switch (check)
        {
            case DriverCheck::all:     return ! isOpen (family, name);
            case DriverCheck::missing: return ! isOpen (family, name) && ! isConnected (family, name);
            case DriverCheck::stopped: return deviceFamily == &family && name == stoppedName;
        }
        return false;
    };

    std::vector<SharedDevice> connected;
    for (const auto& family : families)
    {
        if (! family.sharesBothSides)
            continue;
        for (const auto& name : firstMode (family).getDeviceNames (false))
        {
            if (! mustCheck (family, name))
            {
                std::copy_if (sharedDevices.begin(), sharedDevices.end(), std::back_inserter (connected),
                              [&] (const auto& shared) { return shared.family == &family && shared.name == name; });
                continue;
            }

            const auto candidate = createDevice (firstMode (family), name, name);
            if (candidate == nullptr)
                continue;
            const auto inputChannelCount = candidate->getInputChannelNames().size();
            if (inputChannelCount > 0 && ! candidate->getOutputChannelNames().isEmpty())
                connected.push_back ({ &family, name, inputChannelCount });
        }
    }
    sharedDevices = std::move (connected);

    // El que se ha parado puede estar reiniciándose.
    if (changePending || (stoppedName.isNotEmpty() && ! isConnected (*deviceFamily, stoppedName)))
        startDriverRetries();
}

bool JuceAudioDevices::hasMissingDrivers() const
{
    return std::any_of (families.begin(), families.end(), [this] (const auto& family)
    {
        if (! family.sharesBothSides)
            return false;
        const auto names = firstMode (family).getDeviceNames (false);
        return std::any_of (names.begin(), names.end(), [&] (const auto& name) { return ! isConnected (family, name); });
    });
}

void JuceAudioDevices::startDriverRetries()
{
    driverRetriesLeft = driverRetryMilliseconds.size();
    scheduleDriverRetry();
}

void JuceAudioDevices::scheduleDriverRetry()
{
    driverRetryTimer.stopTimer();
    if (! changePending && ! hasMissingDrivers())
        driverRetriesLeft = 0;
    if (driverRetriesLeft > 0)
        driverRetryTimer.startTimer (driverRetryMilliseconds[driverRetryMilliseconds.size() - driverRetriesLeft]);
}

std::optional<AudioDevices::Side> JuceAudioDevices::open (std::optional<SavedInput> input, const juce::String& output)
{
    const auto failed = tryToOpen (std::move (input), output);
    if (changePending)
        startDriverRetries();
    return failed;
}

std::optional<AudioDevices::Side> JuceAudioDevices::tryToOpen (std::optional<SavedInput> input, const juce::String& output)
{
    const juce::ScopedValueSetter<bool> scoped (opening, true);
    close();
    xRunsAtClose = 0;
    if (silentSide == Side::output)
        return Side::output;

    hasInput = input.has_value();
    const auto from = hasInput ? findDevice (input->device, true) : std::nullopt;
    if (hasInput && (silentSide == Side::input || ! from.has_value()))
        return Side::input;
    const auto to = findDevice (output, false);
    if (! to.has_value())
        return Side::output;
    // JUCE solo abre juntos dos aparatos del mismo tipo.
    if (hasInput && &from->family != &to->family)
        return Side::input;

    deviceFamily = &to->family;
    const auto inputName = hasInput ? from->name : juce::String();
    const auto fallbackRate = fallbackSampleRate (to->family, inputName, to->name);
    for (auto* const mode : modesByLatency (to->family, inputName, to->name, fallbackRate))
    {
        device = createDevice (*mode, inputName, to->name);
        if (device == nullptr)
            continue;

        juce::BigInteger inputChannels, outputChannels;
        if (hasInput)
            inputChannels.setBit (input->channel);
        outputChannels.setRange (0, juce::jlimit (1, 2, device->getOutputChannelNames().size()), true);

        if (device->open (inputChannels, outputChannels, chooseSampleRate (*device, fallbackRate), blockSizeOf (*device)).isEmpty())
            device->start (&engine);
        if (device->isPlaying())
            break;
        close();
    }
    // Si los dos lados son el mismo driver, dar por mala la entrada haría abrirlo otra vez, y puede tardar segundos.
    if (device == nullptr)
        return hasInput && ! to->family.sharesBothSides && canOpenAlone (to->family, to->name) ? Side::input : Side::output;

    if (to->family.countOverloads)
        overloads = to->family.countOverloads (hasInput ? std::optional (from->name) : std::nullopt, to->name);
    lastBlockCount = blockCountAtOpen = engine.receivedBlocks();
    checksSinceOpen = 0;
    stalled = false;
    startTimer (runningCheckMilliseconds);
    return std::nullopt;
}

void JuceAudioDevices::close()
{
    stopTimer();
    if (device == nullptr)
        return;

    xRunsAtClose = xRunCount();
    overloads.reset();
    device->stop();
    device->close();
    device.reset();
}

bool JuceAudioDevices::isRunning() const { return device != nullptr && device->isPlaying() && ! stalled; }

int JuceAudioDevices::xRunCount() const
{
    if (overloads != nullptr)
        return overloads->count();
    // Da -1 si el aparato no los sabe contar.
    return device != nullptr ? std::max (0, device->getXRunCount()) : xRunsAtClose;
}

void JuceAudioDevices::familyChanged (const DeviceFamily& family)
{
    // En WASAPI cada modo tiene su propia lista, y avisa uno antes de que los demás la pongan al día.
    for (const auto& each : families)
        if (each.modes.size() > 1)
            for (const auto& mode : each.modes)
                mode->scanForDevices();

    if ((updatingSharedDevices || opening) && ! family.sharesBothSides)
        changePending = std::any_of (families.begin(), families.end(), [] (const auto& each) { return each.sharesBothSides; });

    // Avisa quien ha empezado la comprobación. Repetirla aquí podría no acabar nunca.
    if (updatingSharedDevices)
        return;
    // Mientras se abre un aparato aún no está en marcha, y no hay que darlo por parado.
    if (! opening)
    {
        // Un driver avisa cuando pide reiniciarse: los demás siguen como estaban, y comprobarlos puede tardar.
        updateSharedDevices (family.sharesBothSides ? DriverCheck::stopped : DriverCheck::all);
        if (! family.sharesBothSides)
            startDriverRetries();
    }
    if (onChange)
        onChange();
}

void JuceAudioDevices::checkMissingDrivers()
{
    // El temporizador sigue en marcha, y lo intentará más tarde.
    if (driverRetriesLeft == 0 || updatingSharedDevices || opening)
        return;

    --driverRetriesLeft;
    const auto connectedBefore = sharedDevices.size();
    const auto hadChange = changePending;
    updateSharedDevices (hadChange ? DriverCheck::all : DriverCheck::missing);
    scheduleDriverRetry();
    if ((hadChange || sharedDevices.size() > connectedBefore) && onChange)
        onChange();
}

// Un aparato puede dejar de mandar audio sin que JUCE lo dé por parado ni cambie la lista.
void JuceAudioDevices::checkRunning()
{
    if (updatingSharedDevices)
        return;

    const auto blockCount = engine.receivedBlocks();
    const auto hasStarted = blockCount != blockCountAtOpen;
    const auto hasAdvanced = std::exchange (lastBlockCount, blockCount) != blockCount;

    // Algunos aparatos, como los Bluetooth, tardan en mandar el primer bloque.
    if (! hasStarted && ++checksSinceOpen < checksToStart && isRunning())
        return;

    stalled = ! hasAdvanced;
    if (isRunning())
        return;

    stopTimer();
    // Si los dos lados son el mismo driver, probar la salida sola sería abrirlo otra vez.
    const auto isShared = device != nullptr && deviceFamily->sharesBothSides;
    const auto side = hasInput && ! isShared ? Side::input : Side::output;
    const juce::ScopedValueSetter<std::optional<Side>> scoped (silentSide, hasStarted ? std::nullopt : std::optional (side));
    updateSharedDevices (DriverCheck::all);
    if (onChange)
        onChange();
}
}
