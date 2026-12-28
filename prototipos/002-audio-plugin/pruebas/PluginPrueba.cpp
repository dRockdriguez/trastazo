#include <juce_audio_utils/juce_audio_utils.h>

// Multiplica por 0,5 y retrasa 64 muestras, que es lo que declara.
class PluginPrueba final : public juce::AudioProcessor
{
public:
    PluginPrueba()
        : AudioProcessor (BusesProperties().withInput ("In", juce::AudioChannelSet::stereo())
                                           .withOutput ("Out", juce::AudioChannelSet::stereo()))
    {
        setLatencySamples (retardo);
    }

    void prepareToPlay (double, int) override { linea.clear(); posicion = 0; }
    void releaseResources() override {}
    void processBlock (juce::AudioBuffer<float>& b, juce::MidiBuffer&) override
    {
        for (int i = 0; i < b.getNumSamples(); ++i)
        {
            for (int c = 0; c < juce::jmin (2, b.getNumChannels()); ++c)
            {
                const float x = b.getSample (c, i);
                b.setSample (c, i, 0.5f * linea.getSample (c, posicion));
                linea.setSample (c, posicion, x);
            }
            posicion = (posicion + 1) % retardo;
        }
    }

    juce::AudioProcessorEditor* createEditor() override { return new juce::GenericAudioProcessorEditor (*this); }
    bool hasEditor() const override                     { return true; }
    const juce::String getName() const override         { return "Plugin Prueba"; }
    bool acceptsMidi() const override                   { return false; }
    bool producesMidi() const override                  { return false; }
    double getTailLengthSeconds() const override        { return 0; }
    int getNumPrograms() override                       { return 1; }
    int getCurrentProgram() override                    { return 0; }
    void setCurrentProgram (int) override {}
    const juce::String getProgramName (int) override    { return {}; }
    void changeProgramName (int, const juce::String&) override {}
    void getStateInformation (juce::MemoryBlock&) override {}
    void setStateInformation (const void*, int) override {}

private:
    static constexpr int retardo = 64;
    juce::AudioBuffer<float> linea { 2, retardo };
    int posicion = 0;
};

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new PluginPrueba(); }
