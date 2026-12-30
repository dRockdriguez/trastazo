#include "OutputTap.h"

#include <cstddef>
#include <utility>

namespace trastazo
{
namespace
{
constexpr double queueSeconds = 2.0;
}

void OutputTap::prepare (double newSampleRate)
{
    beforePrepare = take();
    sampleRate = newSampleRate;

    // AbstractFifo deja siempre un hueco sin usar. Caben tantos bloques como muestras,
    // por si son de una sola.
    const auto size = static_cast<int> (queueSeconds * sampleRate) + 1;
    sampleQueue.setTotalSize (size);
    blockQueue.setTotalSize (size);
    samples.assign (static_cast<std::size_t> (size) * 2, 0.0f);
    blocks.assign (static_cast<std::size_t> (size), {});
}

void OutputTap::push (const float* left, const float* right, int numSamples, double seconds)
{
    if (! on)
        return;

    if (sampleQueue.getFreeSpace() < numSamples || blockQueue.getFreeSpace() < 1)
    {
        ++lostBlockCount;
        return;
    }

    // El bloque se apunta después de sus muestras: quien lo ve ya puede leerlas.
    sampleQueue.write (numSamples).forEach ([&] (int index)
    {
        const auto position = static_cast<std::size_t> (index) * 2;
        samples[position] = *left++;
        samples[position + 1] = *right++;
    });
    blockQueue.write (1).forEach ([&] (int index) { blocks[static_cast<std::size_t> (index)] = { seconds, numSamples }; });
}

std::vector<VideoSound> OutputTap::take()
{
    auto sounds = std::exchange (beforePrepare, {});
    blockQueue.read (blockQueue.getNumReady()).forEach ([&] (int blockIndex)
    {
        const auto& block = blocks[static_cast<std::size_t> (blockIndex)];
        VideoSound sound { block.seconds, sampleRate, {} };
        sound.samples.reserve (static_cast<std::size_t> (block.numSamples) * 2);
        sampleQueue.read (block.numSamples).forEach ([&] (int index)
        {
            const auto position = static_cast<std::size_t> (index) * 2;
            sound.samples.push_back (samples[position]);
            sound.samples.push_back (samples[position + 1]);
        });
        sounds.push_back (std::move (sound));
    });
    return sounds;
}
}
