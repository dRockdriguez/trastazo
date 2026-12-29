#include "JuceAudioDevices.h"

#include <algorithm>
#include <cmath>
#include <limits>
#include <utility>

namespace trastazo
{
namespace
{
constexpr int runningCheckMilliseconds = 1000;
constexpr int checksToStart = 5;

/** Un aparato de las listas: su familia y el nombre que le da JUCE. */
struct FamilyDevice
{
    const DeviceFamily& family;
    juce::String name;
};

/** El que da los nombres de las listas. */
juce::AudioIODeviceType& firstMode (const DeviceFamily& family) { return *family.modes.front(); }

std::optional<FamilyDevice> findDevice (const std::vector<DeviceFamily>& families, const juce::String& listedName, bool isInput)
{
    for (const auto& family : families)
        for (const auto& name : firstMode (family).getDeviceNames (isInput))
            if (name + family.suffix == listedName)
                return FamilyDevice { family, name };
    return std::nullopt;
}

/** Se queda con la frecuencia a la que ya trabaja el aparato, si la admite. */
double chooseSampleRate (juce::AudioIODevice& device)
{
    const auto supported = device.getAvailableSampleRates();
    const auto current = device.getCurrentSampleRate();
    if (supported.isEmpty())
        return current;

    const auto wanted = current > 0 ? current : 44100.0;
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

/** Lo que dura un bloque. Infinito si el modo no da tamaños o frecuencias, para dejarlo el último. */
double blockSeconds (juce::AudioIODevice& device)
{
    const auto rate = chooseSampleRate (device);
    const auto block = blockSizeOf (device);
    return rate > 0 && block > 0 ? block / rate : std::numeric_limits<double>::infinity();
}

/** Los modos en que se puede probar, primero el del bloque más corto en tiempo. Si empatan, en el orden de la familia. */
std::vector<juce::AudioIODeviceType*> modesByLatency (const DeviceFamily& family, const juce::String& input, const juce::String& output)
{
    // Sin nada que comparar, no hace falta crear el aparato de más.
    if (family.modes.size() == 1)
        return { &firstMode (family) };

    std::vector<std::pair<double, juce::AudioIODeviceType*>> candidates;
    for (const auto& mode : family.modes)
        // Cada aparato se suelta antes de crear el siguiente: es el mismo hardware.
        if (const auto device = createDevice (*mode, input, output))
            candidates.emplace_back (blockSeconds (*device), mode.get());
    std::stable_sort (candidates.begin(), candidates.end(), [] (const auto& a, const auto& b) { return a.first < b.first; });

    std::vector<juce::AudioIODeviceType*> modes;
    for (const auto& candidate : candidates)
        modes.push_back (candidate.second);
    return modes;
}

/** JUCE no dice cuál de los dos ha fallado al abrirlos juntos. */
bool canOpenAlone (const DeviceFamily& family, const juce::String& output)
{
    return std::any_of (family.modes.begin(), family.modes.end(), [&output] (const auto& mode)
    {
        const auto alone = createDevice (*mode, {}, output);
        if (alone == nullptr)
            return false;

        const auto failed = alone->open ({}, 1, chooseSampleRate (*alone), blockSizeOf (*alone)).isNotEmpty();
        alone->close();
        return ! failed;
    });
}
}

JuceAudioDevices::JuceAudioDevices (AudioEngine& engineToUse, std::vector<DeviceFamily> familiesToUse)
    : engine (engineToUse), families (std::move (familiesToUse))
{
    for (const auto& family : families)
    {
        for (const auto& mode : family.modes)
        {
            mode->scanForDevices();
            mode->addListener (this);
        }
    }
}

JuceAudioDevices::~JuceAudioDevices()
{
    for (const auto& family : families)
        for (const auto& mode : family.modes)
            mode->removeListener (this);
    close();
}

std::vector<InputDevice> JuceAudioDevices::inputs()
{
    std::vector<InputDevice> list;
    for (const auto& family : families)
        for (const auto& name : firstMode (family).getDeviceNames (true))
        {
            list.push_back (family.describeInput (name));
            list.back().name += family.suffix;
        }
    return list;
}

std::vector<OutputDevice> JuceAudioDevices::outputs()
{
    std::vector<OutputDevice> list;
    for (const auto& family : families)
        for (const auto& name : firstMode (family).getDeviceNames (false))
        {
            list.push_back (family.describeOutput (name));
            list.back().name += family.suffix;
        }
    return list;
}

std::optional<AudioDevices::Side> JuceAudioDevices::open (std::optional<SavedInput> input, const juce::String& output)
{
    close();
    if (silentSide == Side::output)
        return Side::output;

    hasInput = input.has_value();
    const auto from = hasInput ? findDevice (families, input->device, true) : std::nullopt;
    if (hasInput && (silentSide == Side::input || ! from.has_value()))
        return Side::input;
    const auto to = findDevice (families, output, false);
    if (! to.has_value())
        return Side::output;
    // JUCE solo abre juntos dos aparatos del mismo tipo.
    if (hasInput && &from->family != &to->family)
        return Side::input;

    const auto inputName = hasInput ? from->name : juce::String();
    for (auto* const mode : modesByLatency (to->family, inputName, to->name))
    {
        device = createDevice (*mode, inputName, to->name);
        if (device == nullptr)
            continue;

        juce::BigInteger inputChannels, outputChannels;
        if (hasInput)
            inputChannels.setBit (input->channel);
        outputChannels.setRange (0, juce::jlimit (1, 2, device->getOutputChannelNames().size()), true);

        if (device->open (inputChannels, outputChannels, chooseSampleRate (*device), blockSizeOf (*device)).isEmpty())
            device->start (&engine);
        if (device->isPlaying())
            break;
        close();
    }
    if (device == nullptr)
        return hasInput && canOpenAlone (to->family, to->name) ? Side::input : Side::output;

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
    overloads.reset();
    if (device == nullptr)
        return;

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
    return device != nullptr ? std::max (0, device->getXRunCount()) : 0;
}

void JuceAudioDevices::audioDeviceListChanged()
{
    if (onChange)
        onChange();
}

// Un aparato puede dejar de mandar audio sin que JUCE lo dé por parado ni cambie la lista.
void JuceAudioDevices::checkRunning()
{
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
    const auto side = hasInput ? Side::input : Side::output;
    const juce::ScopedValueSetter<std::optional<Side>> scoped (silentSide, hasStarted ? std::nullopt : std::optional (side));
    if (onChange)
        onChange();
}
}
