#include <juce_audio_processors/juce_audio_processors.h>

namespace
{
// Efecto mínimo: sin tocar nada baja la señal a la mitad. Su estado es la ganancia.
class HalfGainPlugin final : public juce::AudioProcessor
{
public:
    HalfGainPlugin()
        : AudioProcessor (BusesProperties()
                              .withInput ("Input", juce::AudioChannelSet::stereo())
                              .withOutput ("Output", juce::AudioChannelSet::stereo()))
    {
        addParameter (gain = new juce::AudioParameterFloat ({ "gain", 1 }, "gain", 0.0f, 1.0f, 0.5f));
    }

    const juce::String getName() const override { return JucePlugin_Name; }
    bool acceptsMidi() const override { return false; }
    bool producesMidi() const override { return false; }
    double getTailLengthSeconds() const override { return 0.0; }

    void prepareToPlay (double, int) override {}
    void releaseResources() override {}
    void processBlock (juce::AudioBuffer<float>& buffer, juce::MidiBuffer&) override { buffer.applyGain (gain->get()); }

    bool hasEditor() const override { return false; }
    juce::AudioProcessorEditor* createEditor() override { return nullptr; }

    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram (int) override {}
    const juce::String getProgramName (int) override { return {}; }
    void changeProgramName (int, const juce::String&) override {}

    void getStateInformation (juce::MemoryBlock& state) override
    {
        juce::MemoryOutputStream (state, false).writeFloat (gain->get());
    }

    void setStateInformation (const void* data, int size) override
    {
        *gain = juce::MemoryInputStream (data, static_cast<size_t> (size), false).readFloat();
    }

private:
    juce::AudioParameterFloat* gain = nullptr;
};
}

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new HalfGainPlugin(); }
