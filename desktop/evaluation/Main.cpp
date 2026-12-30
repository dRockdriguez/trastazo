#include "Evaluation.h"

#include <iostream>

// TrastazoEvaluate <carpeta con las tomas en WAV>
int main (int argc, char** argv)
{
    using namespace trastazo;

    if (argc != 2)
    {
        std::cout << "uso: TrastazoEvaluate <carpeta>" << std::endl;
        return 2;
    }

    const auto takes = evaluation::readTakes (juce::File (TRASTAZO_EVALUATION_DIR).getChildFile ("takes.json"));
    if (! takes.has_value())
    {
        std::cout << "no se puede leer takes.json" << std::endl;
        return 2;
    }

    const auto folder = juce::File::getCurrentWorkingDirectory().getChildFile (juce::String::fromUTF8 (argv[1]));
    const auto report = evaluation::measure (*takes, folder);
    std::cout << report.text() << std::endl;
    return report.meetsLimits() ? 0 : 1;
}
