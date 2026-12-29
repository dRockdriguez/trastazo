#pragma once

#include <juce_audio_devices/juce_audio_devices.h>

#include <algorithm>
#include <functional>
#include <memory>
#include <optional>
#include <utility>
#include <vector>

// Un tipo de aparatos de JUCE de mentira, para los tests de JuceAudioDevices.
namespace trastazo::fakes
{
/** Un lado de un aparato: su entrada o su salida. */
struct FakeEndpoint
{
    juce::String name;
    int channels = 2;
    std::vector<int> blocks { 64 };
    std::vector<double> rates { 48000.0 };
    /** createDevice devuelve un aparato, aunque luego no se abra. */
    bool creates = true;
    /** El aparato se abre sin error. */
    bool opens = true;
};

/** Cómo se ha pedido abrir un aparato. */
struct FakeOpening
{
    juce::String input; // vacío si se ha abierto solo la salida
    juce::String output;
    juce::BigInteger inputChannels, outputChannels;
    double rate = 0;
    int block = 0;
};

/** Lo que hay conectado, y lo que se ha hecho con ello. Lo comparten el tipo, sus aparatos y el test. */
struct FakeConnections
{
    std::vector<FakeEndpoint> inputs, outputs;
    /** Los que se han abierto bien, por orden. */
    std::vector<FakeOpening> openings;
    /** Cuántos siguen abiertos. */
    int openNow = 0;
    /** Los que se han pedido con createDevice, por orden, también si no se han podido crear. */
    juce::StringArray requested;
    /** Lo que pasa mientras se crea el próximo aparato. Se usa una sola vez. */
    std::function<void()> whileCreating;
    /** Cuántos aparatos creados quedan sin soltar, y cuántos ha llegado a haber a la vez. */
    int aliveNow = 0, mostAlive = 0;
    /** El motor, mientras el aparato está en marcha. */
    juce::AudioIODeviceCallback* callback = nullptr;
    /** El aparato abierto se ha parado y JUCE lo sabe. */
    bool stopped = false;
    int xRuns = 0;
    /** Como en WASAPI: hasta abrir el aparato, su frecuencia actual es 0. */
    bool rateUnknownUntilOpen = false;

    static FakeEndpoint* find (std::vector<FakeEndpoint>& list, const juce::String& name)
    {
        const auto found = std::find_if (list.begin(), list.end(), [&] (const auto& endpoint) { return endpoint.name == name; });
        return found != list.end() ? &*found : nullptr;
    }

    /** Lo que hace el hilo de audio cada vez que hay un bloque. */
    void sendBlock()
    {
        if (callback == nullptr || openings.empty())
            return;

        const auto& opening = openings.back();
        juce::AudioBuffer<float> in (opening.inputChannels.countNumberOfSetBits(), opening.block);
        juce::AudioBuffer<float> out (opening.outputChannels.countNumberOfSetBits(), opening.block);
        in.clear();
        callback->audioDeviceIOCallbackWithContext (in.getArrayOfReadPointers(), in.getNumChannels(),
                                                    out.getArrayOfWritePointers(), out.getNumChannels(), opening.block, {});
    }
};

class FakeTypeDevice final : public juce::AudioIODevice
{
public:
    /** Falta un lado si su nombre está vacío. Los bloques y las frecuencias son los de la salida, si la hay. */
    FakeTypeDevice (std::shared_ptr<FakeConnections> connectionsToUse, std::optional<FakeEndpoint> inputToUse, std::optional<FakeEndpoint> outputToUse)
        : juce::AudioIODevice (outputToUse.has_value() ? outputToUse->name : inputToUse->name, "Falso"),
          connections (std::move (connectionsToUse)), input (std::move (inputToUse)), output (std::move (outputToUse)),
          main (output.has_value() ? *output : *input)
    {
        connections->mostAlive = std::max (connections->mostAlive, ++connections->aliveNow);
    }

    ~FakeTypeDevice() override
    {
        closeDevice();
        --connections->aliveNow;
    }

    juce::StringArray getInputChannelNames() override { return channelNames (input); }
    juce::StringArray getOutputChannelNames() override { return channelNames (output); }
    juce::Array<double> getAvailableSampleRates() override { return { main.rates.data(), static_cast<int> (main.rates.size()) }; }
    juce::Array<int> getAvailableBufferSizes() override { return { main.blocks.data(), static_cast<int> (main.blocks.size()) }; }
    int getDefaultBufferSize() override { return main.blocks.empty() ? 0 : main.blocks.front(); }

    juce::String open (const juce::BigInteger& inputChannels, const juce::BigInteger& outputChannels, double rate, int block) override
    {
        closeDevice();
        if ((input.has_value() && ! input->opens) || (output.has_value() && ! output->opens))
            return "No se abre";
        // Como WASAPI cuando la entrada y la salida no comparten ninguna.
        if (main.rates.empty())
            return "Sin frecuencias";

        opening = FakeOpening { nameOf (input), nameOf (output), inputChannels, outputChannels, rate, block };
        connections->openings.push_back (*opening);
        connections->stopped = false;
        ++connections->openNow;
        return {};
    }

    void close() override { closeDevice(); }
    bool isOpen() override { return opening.has_value(); }

    void start (juce::AudioIODeviceCallback* callback) override
    {
        if (! opening.has_value() || callback == nullptr)
            return;
        callback->audioDeviceAboutToStart (this);
        started = connections->callback = callback;
    }

    void stop() override { stopDevice(); }
    bool isPlaying() override { return started != nullptr && ! connections->stopped; }
    juce::String getLastError() override { return {}; }
    int getCurrentBufferSizeSamples() override { return opening.has_value() ? opening->block : getDefaultBufferSize(); }
    double getCurrentSampleRate() override
    {
        if (opening.has_value())
            return opening->rate;
        return main.rates.empty() || connections->rateUnknownUntilOpen ? 0.0 : main.rates.front();
    }
    int getCurrentBitDepth() override { return 24; }
    juce::BigInteger getActiveOutputChannels() const override { return opening.has_value() ? opening->outputChannels : juce::BigInteger(); }
    juce::BigInteger getActiveInputChannels() const override { return opening.has_value() ? opening->inputChannels : juce::BigInteger(); }
    int getOutputLatencyInSamples() override { return 0; }
    int getInputLatencyInSamples() override { return 0; }
    int getXRunCount() const noexcept override { return connections->xRuns; }

private:
    static juce::String nameOf (const std::optional<FakeEndpoint>& side) { return side.has_value() ? side->name : juce::String(); }

    static juce::StringArray channelNames (const std::optional<FakeEndpoint>& side)
    {
        juce::StringArray names;
        for (int i = 0; side.has_value() && i < side->channels; ++i)
            names.add (juce::String (i + 1));
        return names;
    }

    void stopDevice()
    {
        if (auto* const callback = std::exchange (started, nullptr))
        {
            connections->callback = nullptr;
            callback->audioDeviceStopped();
        }
    }

    void closeDevice()
    {
        stopDevice();
        if (std::exchange (opening, std::nullopt).has_value())
            --connections->openNow;
    }

    const std::shared_ptr<FakeConnections> connections;
    const std::optional<FakeEndpoint> input, output;
    const FakeEndpoint main;
    std::optional<FakeOpening> opening;
    juce::AudioIODeviceCallback* started = nullptr;
};

class FakeDeviceType final : public juce::AudioIODeviceType
{
public:
    explicit FakeDeviceType (std::shared_ptr<FakeConnections> connectionsToUse)
        : juce::AudioIODeviceType ("Falso"), connections (std::move (connectionsToUse))
    {
    }

    /** Como en JUCE, hasta que no se llama no hay nombres. */
    void scanForDevices() override
    {
        inputNames = namesOf (connections->inputs);
        outputNames = namesOf (connections->outputs);
    }

    juce::StringArray getDeviceNames (bool wantInputNames) const override { return wantInputNames ? inputNames : outputNames; }
    int getDefaultDeviceIndex (bool) const override { return 0; }
    int getIndexOfDevice (juce::AudioIODevice*, bool) const override { return -1; }
    bool hasSeparateInputsAndOutputs() const override { return true; }

    juce::AudioIODevice* createDevice (const juce::String& outputName, const juce::String& inputName) override
    {
        connections->requested.add (outputName.isNotEmpty() ? outputName : inputName);
        if (const auto action = std::exchange (connections->whileCreating, nullptr))
            action();

        // Como WASAPI: solo conoce los nombres de su lista, y si le falta uno crea el aparato con el otro lado.
        const auto* const input = inputNames.contains (inputName) ? FakeConnections::find (connections->inputs, inputName) : nullptr;
        const auto* const output = outputNames.contains (outputName) ? FakeConnections::find (connections->outputs, outputName) : nullptr;
        const auto fails = [] (const FakeEndpoint* side) { return side != nullptr && ! side->creates; };
        if ((input == nullptr && output == nullptr) || fails (input) || fails (output))
            return nullptr;

        return new FakeTypeDevice (connections, input != nullptr ? std::optional (*input) : std::nullopt,
                                   output != nullptr ? std::optional (*output) : std::nullopt);
    }

    /** El sistema avisa de que ha cambiado lo que hay conectado. */
    void systemChanged()
    {
        scanForDevices();
        callDeviceChangeListeners();
    }

private:
    static juce::StringArray namesOf (const std::vector<FakeEndpoint>& endpoints)
    {
        juce::StringArray names;
        for (const auto& endpoint : endpoints)
            names.add (endpoint.name);
        return names;
    }

    const std::shared_ptr<FakeConnections> connections;
    juce::StringArray inputNames, outputNames;
};
}
