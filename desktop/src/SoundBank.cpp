#include "SoundBank.h"

#include <juce_audio_formats/juce_audio_formats.h>

#include <algorithm>
#include <cmath>
#include <cstring>
#include <limits>
#include <memory>
#include <utility>

namespace trastazo
{
namespace
{
// Topes para que un archivo dañado no pida memoria sin fin. El banco de la app no se acerca.
constexpr size_t maximumZones = 4096;
constexpr juce::int64 maximumSampleLength = 1 << 22;

constexpr int compressedSample = 0x10;
constexpr int romSample = 0x8000;
constexpr int fullRange = 127 << 8; // de 0 a 127: el extremo bajo va en el primer byte
constexpr int unlimited = std::numeric_limits<int>::max();

struct GeneratorRule
{
    Generator generator;
    int lowest, highest, initial;
    bool inPreset; // si el preset suma su valor al del instrumento
};

// Apartado 8.1.3 de la especificación.
constexpr GeneratorRule rules[]
{
    { startOffset, 0, unlimited, 0, false },
    { endOffset, -unlimited, 0, 0, false },
    { loopStartOffset, -unlimited, unlimited, 0, false },
    { loopEndOffset, -unlimited, unlimited, 0, false },
    { startCoarseOffset, 0, unlimited, 0, false },
    { modulationToPitch, -12000, 12000, 0, true },
    { filterCutoff, 1500, 13500, 13500, true },
    { filterResonance, 0, 960, 0, true },
    { modulationToFilter, -12000, 12000, 0, true },
    { endCoarseOffset, -unlimited, 0, 0, false },
    { pan, -500, 500, 0, true },
    { modulationDelay, -12000, 5000, -12000, true },
    { modulationAttack, -12000, 8000, -12000, true },
    { modulationHold, -12000, 5000, -12000, true },
    { modulationDecay, -12000, 8000, -12000, true },
    { modulationSustain, 0, 1000, 0, true },
    { modulationRelease, -12000, 8000, -12000, true },
    { keyToModulationHold, -1200, 1200, 0, true },
    { keyToModulationDecay, -1200, 1200, 0, true },
    { volumeDelay, -12000, 5000, -12000, true },
    { volumeAttack, -12000, 8000, -12000, true },
    { volumeHold, -12000, 5000, -12000, true },
    { volumeDecay, -12000, 8000, -12000, true },
    { volumeSustain, 0, 1440, 0, true },
    { volumeRelease, -12000, 8000, -12000, true },
    { keyToVolumeHold, -1200, 1200, 0, true },
    { keyToVolumeDecay, -1200, 1200, 0, true },
    { loopStartCoarseOffset, -unlimited, unlimited, 0, false },
    { attenuation, 0, 1440, 0, true },
    { loopEndCoarseOffset, -unlimited, unlimited, 0, false },
    { coarseTune, -120, 120, 0, true },
    { fineTune, -99, 99, 0, true },
    { sampleModes, 0, 3, 0, false },
    { scaleTuning, 0, 1200, 100, true },
    { exclusiveClass, 0, 127, 0, false },
    { overridingRootKey, -1, 127, -1, false },
};

int read16 (const std::uint8_t* data) { return juce::ByteOrder::littleEndianShort (data); }
juce::uint32 read32 (const std::uint8_t* data) { return juce::ByteOrder::littleEndianInt (data); }

Generators instrumentDefaults()
{
    Generators values {};
    for (const auto& rule : rules)
        values[rule.generator] = rule.initial;
    values[keyRange] = values[velocityRange] = fullRange;
    return values;
}

Generators presetDefaults()
{
    Generators values {};
    values[keyRange] = values[velocityRange] = fullRange;
    return values;
}

Generators combine (const Generators& instrument, const Generators& preset)
{
    Generators values {};
    for (const auto& rule : rules)
        values[rule.generator] = juce::jlimit (rule.lowest, rule.highest,
                                               instrument[rule.generator] + (rule.inPreset ? preset[rule.generator] : 0));
    return values;
}

std::pair<int, int> commonRange (int a, int b)
{
    return { std::max (a & 0xff, b & 0xff), std::min (a >> 8, b >> 8) };
}

std::vector<float> decodeVorbis (std::span<const std::uint8_t> bytes)
{
    juce::OggVorbisAudioFormat format;
    const std::unique_ptr<juce::AudioFormatReader> reader (
        format.createReaderFor (new juce::MemoryInputStream (bytes.data(), bytes.size(), false), true));
    if (reader == nullptr || reader->numChannels == 0
        || reader->lengthInSamples <= 0 || reader->lengthInSamples > maximumSampleLength)
        return {};

    std::vector<float> data (static_cast<size_t> (reader->lengthInSamples));
    float* const channel[] { data.data() };
    if (! reader->read (channel, 1, 0, static_cast<int> (data.size())))
        return {};

    // Un archivo dañado puede dar valores imposibles.
    for (auto& value : data)
        value = std::isfinite (value) ? juce::jlimit (-1.0f, 1.0f, value) : 0.0f;
    return data;
}

std::vector<float> decodePcm (std::span<const std::uint8_t> bytes)
{
    std::vector<float> data (bytes.size() / 2);
    for (size_t i = 0; i < data.size(); ++i)
        data[i] = static_cast<float> (static_cast<std::int16_t> (read16 (bytes.data() + 2 * i))) / 32768.0f;
    return data;
}
}

SoundBank::SoundBank (const void* data, size_t size)
    : valid (readChunks ({ static_cast<const std::uint8_t*> (data), size }))
{
    if (! valid)
        return;

    // La última fila de cada tabla solo marca el final.
    const auto count = static_cast<size_t> (sampleHeaders.rows() - 1);
    samples.resize (count);
    loaded.resize (count);
}

bool SoundBank::readChunks (Bytes file)
{
    const auto hasName = [] (Bytes bytes, size_t position, const char* name)
    {
        return std::memcmp (bytes.data() + position, name, 4) == 0;
    };

    if (file.size() < 12 || ! hasName (file, 0, "RIFF") || ! hasName (file, 8, "sfbk"))
        return false;
    const auto length = static_cast<size_t> (read32 (file.data() + 4));
    if (length < 4 || length > file.size() - 8)
        return false;

    const std::pair<const char*, Bytes*> wanted[]
    {
        { "smpl", &sampleData },
        { "phdr", &presets.owners.bytes }, { "pbag", &presets.bags.bytes }, { "pgen", &presets.generators.bytes },
        { "inst", &instruments.owners.bytes }, { "ibag", &instruments.bags.bytes }, { "igen", &instruments.generators.bytes },
        { "shdr", &sampleHeaders.bytes },
    };

    auto rest = file.subspan (12, length - 4);
    while (rest.size() >= 8)
    {
        const auto chunkLength = static_cast<size_t> (read32 (rest.data() + 4));
        if (chunkLength > rest.size() - 8)
            return false;
        // De una lista solo se salta su cabecera: así se recorren también los trozos de dentro.
        if (hasName (rest, 0, "LIST") && chunkLength >= 4)
        {
            rest = rest.subspan (12);
            continue;
        }

        for (const auto& [name, bytes] : wanted)
            if (hasName (rest, 0, name))
                *bytes = rest.subspan (8, chunkLength);
        rest = rest.subspan (std::min (rest.size(), 8 + chunkLength + chunkLength % 2));
    }

    const Table* const tables[] { &presets.owners, &presets.bags, &presets.generators,
                                  &instruments.owners, &instruments.bags, &instruments.generators, &sampleHeaders };
    return ! sampleData.empty()
        && std::all_of (std::begin (tables), std::end (tables), [] (const Table* table) { return table->rows() > 0; });
}

std::vector<SoundBank::RawZone> SoundBank::readZones (const Layer& layer, int owner, const Generators& initial,
                                                      Generator targetGenerator)
{
    // Cada fila dice dónde empieza lo suyo, y la siguiente, dónde acaba.
    const auto firstBag = read16 (layer.owners.row (owner) + layer.bagColumn);
    const auto lastBag = std::min (read16 (layer.owners.row (owner + 1) + layer.bagColumn), layer.bags.rows() - 1);

    std::vector<RawZone> zones;
    auto global = initial;
    for (int bag = firstBag; bag < lastBag; ++bag)
    {
        RawZone zone { global, -1 };
        const auto lastGenerator = std::min (read16 (layer.bags.row (bag + 1)), layer.generators.rows());
        for (int i = read16 (layer.bags.row (bag)); i < lastGenerator && zone.target < 0; ++i)
        {
            const auto* row = layer.generators.row (i);
            const auto generator = read16 (row);
            const auto amount = read16 (row + 2);
            if (generator == targetGenerator)
                zone.target = amount;
            else if (generator == keyRange || generator == velocityRange)
                zone.values[static_cast<size_t> (generator)] = amount;
            else if (generator < generatorCount)
                zone.values[static_cast<size_t> (generator)] = static_cast<std::int16_t> (amount);
        }

        if (zone.target >= 0)
            zones.push_back (zone);
        else if (bag == firstBag)
            global = zone.values;
    }
    return zones;
}

int SoundBank::findPreset (int bank, int program) const
{
    for (int i = 0; i < presets.owners.rows() - 1; ++i)
        if (read16 (presets.owners.row (i) + 20) == program && read16 (presets.owners.row (i) + 22) == bank)
            return i;
    return -1;
}

std::vector<SoundZone> SoundBank::load (int bank, int program)
{
    const int preset = valid ? findPreset (bank, program) : -1;
    if (preset < 0)
        return {};

    std::vector<SoundZone> zones;
    for (const auto& outer : readZones (presets, preset, presetDefaults(), instrumentIndex))
    {
        if (outer.target >= instruments.owners.rows() - 1)
            continue;

        for (const auto& inner : readZones (instruments, outer.target, instrumentDefaults(), sampleIndex))
        {
            const auto [lowestKey, highestKey] = commonRange (outer.values[keyRange], inner.values[keyRange]);
            const auto [lowestVelocity, highestVelocity] = commonRange (outer.values[velocityRange], inner.values[velocityRange]);
            if (lowestKey > highestKey || lowestVelocity > highestVelocity || inner.target >= static_cast<int> (samples.size()))
                continue;

            const auto& sample = loadSample (inner.target);
            if (sample.data.empty())
                continue;

            zones.push_back ({ lowestKey, highestKey, lowestVelocity, highestVelocity,
                               combine (inner.values, outer.values), &sample });
            if (zones.size() == maximumZones)
                return zones;
        }
    }
    return zones;
}

const SoundSample& SoundBank::loadSample (int index)
{
    auto& sample = samples[static_cast<size_t> (index)];
    if (loaded[static_cast<size_t> (index)])
        return sample;
    loaded[static_cast<size_t> (index)] = true;

    const auto* header = sampleHeaders.row (index);
    const auto type = read16 (header + 44);
    const bool isCompressed = (type & compressedSample) != 0;
    // En Ogg Vorbis las posiciones son bytes; en PCM, muestras de dos bytes.
    const size_t unit = isCompressed ? 1 : 2;
    const auto start = static_cast<size_t> (read32 (header + 20)) * unit;
    const auto end = std::min (static_cast<size_t> (read32 (header + 24)) * unit, sampleData.size());
    if (start >= end || (type & romSample) != 0)
        return sample;

    const auto bytes = sampleData.subspan (start, end - start);
    sample.data = isCompressed ? decodeVorbis (bytes) : decodePcm (bytes);

    const auto loopPoint = [&] (int column)
    {
        const auto position = static_cast<juce::int64> (read32 (header + column))
                            - (isCompressed ? 0 : static_cast<juce::int64> (read32 (header + 20)));
        return static_cast<int> (juce::jlimit<juce::int64> (0, static_cast<juce::int64> (sample.data.size()), position));
    };
    sample.loopStart = loopPoint (28);
    sample.loopEnd = loopPoint (32);
    sample.rate = juce::jlimit (400.0, 192000.0, static_cast<double> (read32 (header + 36)));
    sample.rootKey = header[40] <= 127 ? header[40] : 60;
    sample.correction = static_cast<std::int8_t> (header[41]);
    return sample;
}
}
