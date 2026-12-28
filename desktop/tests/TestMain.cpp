#include <juce_audio_utils/juce_audio_utils.h>

#include <iostream>

namespace
{
class ConsoleRunner final : public juce::UnitTestRunner
{
    void logMessage (const juce::String& message) override { std::cout << message << std::endl; }
};
}

int main()
{
    const juce::ScopedJuceInitialiser_GUI juce;
    ConsoleRunner runner;
    runner.setAssertOnFailure (false);
    runner.runTestsInCategory ("trastazo");

    int failures = 0;
    for (int i = 0; i < runner.getNumResults(); ++i)
        failures += runner.getResult (i)->failures;

    std::cout << runner.getNumResults() << " grupos, " << failures << " fallos" << std::endl;
    return runner.getNumResults() > 0 && failures == 0 ? 0 : 1;
}
