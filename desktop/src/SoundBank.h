#pragma once

#include <juce_core/juce_core.h>

#include <array>
#include <cstdint>
#include <span>
#include <vector>

namespace trastazo
{
/** Los generadores de SoundFont que se usan, con su número en la especificación. */
enum Generator
{
    startOffset = 0,
    endOffset = 1,
    loopStartOffset = 2,
    loopEndOffset = 3,
    startCoarseOffset = 4,
    modulationToPitch = 7,
    filterCutoff = 8,
    filterResonance = 9,
    modulationToFilter = 11,
    endCoarseOffset = 12,
    pan = 17,
    modulationDelay = 25,
    modulationAttack = 26,
    modulationHold = 27,
    modulationDecay = 28,
    modulationSustain = 29,
    modulationRelease = 30,
    keyToModulationHold = 31,
    keyToModulationDecay = 32,
    volumeDelay = 33,
    volumeAttack = 34,
    volumeHold = 35,
    volumeDecay = 36,
    volumeSustain = 37,
    volumeRelease = 38,
    keyToVolumeHold = 39,
    keyToVolumeDecay = 40,
    instrumentIndex = 41,
    keyRange = 43,
    velocityRange = 44,
    loopStartCoarseOffset = 45,
    attenuation = 48,
    loopEndCoarseOffset = 50,
    coarseTune = 51,
    fineTune = 52,
    sampleIndex = 53,
    sampleModes = 54,
    scaleTuning = 56,
    exclusiveClass = 57,
    overridingRootKey = 58,
    generatorCount = 61
};

/** Los valores de una zona, en las unidades de la especificación. */
using Generators = std::array<int, generatorCount>;

/** Una muestra ya decodificada. El bucle se cuenta desde su principio. */
struct SoundSample
{
    std::vector<float> data;
    int loopStart = 0;
    int loopEnd = 0;
    double rate = 0.0;
    int rootKey = 60;
    int correction = 0; // en centésimas de semitono
};

struct SoundZone
{
    bool matches (int key, int velocity) const
    {
        return key >= lowestKey && key <= highestKey && velocity >= lowestVelocity && velocity <= highestVelocity;
    }

    int lowestKey = 0, highestKey = 127;
    int lowestVelocity = 0, highestVelocity = 127;
    Generators values {};
    const SoundSample* sample = nullptr;
};

/**
    Un banco de sonidos en formato SoundFont 2.04, con las muestras en PCM de 16 bits o en Ogg
    Vorbis. Todo se usa desde el hilo de mensajes; el de audio solo lee las muestras de las
    zonas que ya tiene.
*/
class SoundBank
{
public:
    /** No copia los datos: tienen que durar más que este objeto. */
    SoundBank (const void* data, size_t size);

    bool isValid() const { return valid; }

    /**
        Las zonas de un instrumento, con sus muestras decodificadas. Vacío si no existe. Cada
        muestra se decodifica una vez y no se mueve hasta que se borra el banco.
    */
    std::vector<SoundZone> load (int bank, int program);

private:
    using Bytes = std::span<const std::uint8_t>;

    struct Table
    {
        const std::uint8_t* row (int index) const { return bytes.data() + static_cast<size_t> (index * rowSize); }
        int rows() const { return static_cast<int> (bytes.size()) / rowSize; }

        int rowSize;
        Bytes bytes {};
    };

    // Las zonas de un preset o de un instrumento, antes de combinarlas.
    struct Layer
    {
        Table owners;
        int bagColumn;
        Table bags { 4 };
        Table generators { 4 };
    };

    struct RawZone
    {
        Generators values;
        int target;
    };

    bool readChunks (Bytes file);
    static std::vector<RawZone> readZones (const Layer& layer, int owner, const Generators& initial, Generator targetGenerator);
    int findPreset (int bank, int program) const;
    const SoundSample& loadSample (int index);

    Layer presets { { 38 }, 24 };
    Layer instruments { { 22 }, 20 };
    Table sampleHeaders { 46 };
    Bytes sampleData;
    bool valid = false;

    std::vector<SoundSample> samples;
    std::vector<bool> loaded;

    JUCE_DECLARE_NON_COPYABLE (SoundBank)
};
}
