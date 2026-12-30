#pragma once

#include <juce_audio_devices/juce_audio_devices.h>

// La salida de una interfaz, vista desde el callback de audio. Solo dice cómo es: no suena.
namespace trastazo::fakes
{
class FakeAudioDevice final : public juce::AudioIODevice
{
public:
    explicit FakeAudioDevice (double rateToUse = 44100.0, int blockToUse = 128, int outputLatencyToUse = 0, int inputLatencyToUse = 0)
        : juce::AudioIODevice ("Falsa", "Falsa"), rate (rateToUse), block (blockToUse), outputLatency (outputLatencyToUse),
          inputLatency (inputLatencyToUse)
    {
    }

    juce::StringArray getOutputChannelNames() override { return { "1", "2" }; }
    juce::StringArray getInputChannelNames() override { return { "1" }; }
    juce::Array<double> getAvailableSampleRates() override { return { rate }; }
    juce::Array<int> getAvailableBufferSizes() override { return { block }; }
    int getDefaultBufferSize() override { return block; }
    juce::String open (const juce::BigInteger&, const juce::BigInteger&, double, int) override { return {}; }
    void close() override {}
    bool isOpen() override { return true; }
    void start (juce::AudioIODeviceCallback*) override {}
    void stop() override {}
    bool isPlaying() override { return true; }
    juce::String getLastError() override { return {}; }
    int getCurrentBufferSizeSamples() override { return block; }
    double getCurrentSampleRate() override { return rate; }
    int getCurrentBitDepth() override { return 24; }
    juce::BigInteger getActiveOutputChannels() const override { return 3; }
    juce::BigInteger getActiveInputChannels() const override { return 1; }
    int getOutputLatencyInSamples() override { return outputLatency; }
    int getInputLatencyInSamples() override { return inputLatency; }

private:
    const double rate;
    const int block;
    const int outputLatency;
    const int inputLatency;
};
}
