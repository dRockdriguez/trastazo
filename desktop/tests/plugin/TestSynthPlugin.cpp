#include <juce_audio_processors/juce_audio_processors.h>

namespace
{
// Instrumento mínimo: sin entrada de audio, así que no sirve para la guitarra.
class TestSynthPlugin final : public juce::AudioProcessor
{
public:
    TestSynthPlugin()
        : AudioProcessor (BusesProperties().withOutput ("Output", juce::AudioChannelSet::stereo()))
    {
    }

    const juce::String getName() const override { return JucePlugin_Name; }
    bool acceptsMidi() const override { return true; }
    bool producesMidi() const override { return false; }
    double getTailLengthSeconds() const override { return 0.0; }

    void prepareToPlay (double, int) override {}
    void releaseResources() override {}
    void processBlock (juce::AudioBuffer<float>& buffer, juce::MidiBuffer&) override { buffer.clear(); }

    bool hasEditor() const override { return false; }
    juce::AudioProcessorEditor* createEditor() override { return nullptr; }

    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram (int) override {}
    const juce::String getProgramName (int) override { return {}; }
    void changeProgramName (int, const juce::String&) override {}

    void getStateInformation (juce::MemoryBlock&) override {}
    void setStateInformation (const void*, int) override {}
};
}

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new TestSynthPlugin(); }
