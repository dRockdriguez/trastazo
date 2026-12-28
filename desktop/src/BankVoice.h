#pragma once

#include "SoundBank.h"

namespace trastazo
{
/** Una envolvente de SoundFont: espera, ataque, mantenimiento, caída, nivel sostenido y apagado. */
class Envelope
{
public:
    struct Shape
    {
        double delay, attack, hold, decay, release; // en segundos
        double sustain;                             // de 0 a 1: cuánto cae, sobre el total de `decay`
        bool isInDecibels;                          // si cae en dB o en línea recta
    };

    void start (const Shape& newShape, double sampleRate);
    void release();

    bool isWaiting() const { return stage == Stage::delay; }
    float level() const { return current; }

    /** Lo que falta para que cambie la forma de avanzar. */
    int samplesLeft() const { return left; }
    /** En cada muestra, el nivel se multiplica por `factor` y se le suma `increment`. */
    float factor() const { return multiplier; }
    float increment() const { return addition; }
    /** Da por hechas `numSamples`, como mucho `samplesLeft()`, que terminan en `newLevel`. */
    void finish (int numSamples, float newLevel);

    /** Solo si no cae en dB. */
    void advance (int numSamples);

private:
    enum class Stage { delay, attack, hold, decay, sustain, release, done };

    void enter (Stage newStage);

    Shape shape {};
    double rate = 0.0;
    Stage stage = Stage::done;
    int left = 0;
    float current = 0.0f, multiplier = 1.0f, addition = 0.0f;
};

/** El filtro paso bajo de una voz, de dos polos. */
class LowPass
{
public:
    void reset() { first = second = 0.0f; }
    /** `resonance` es la altura del pico, en decibelios. */
    void set (double frequency, double resonance, double sampleRate);
    void process (float* samples, int numSamples);

private:
    float a1 = 0.0f, a2 = 0.0f, a3 = 0.0f, gain = 1.0f;
    float first = 0.0f, second = 0.0f;
};

/** Una zona del banco sonando. No reserva memoria ni espera. */
class BankVoice
{
public:
    void start (const SoundZone& zone, int key, int velocity, double sampleRate);
    /** Empieza la caída natural. */
    void release();
    /** La apaga en 10 ms, sin chasquido. */
    void cut();
    void stop() { active = false; }
    bool isActive() const { return active; }

    void addTo (float* left, float* right, int numSamples);

private:
    // Cada cuántas muestras se recalculan el filtro y el tono. Se cuentan desde que empieza
    // la nota, para que el sonido no dependa del tamaño del bloque.
    static constexpr int updateInterval = 32;

    void setLoop (const Generators& values);
    void update();
    int readSample (float* destination, int numSamples);
    float pointAt (int index) const;

    bool active = false;
    double rate = 0.0;

    const SoundSample* sample = nullptr;
    double position = 0.0, step = 0.0;
    int loopStart = 0, loopEnd = 0, end = 0;
    bool isLooping = false, loopsUntilRelease = false;

    Envelope volume, modulation;
    float leftGain = 0.0f, rightGain = 0.0f;
    float fade = 1.0f, fadeStep = 0.0f;
    int fadeLeft = 0;

    LowPass filter;
    bool isFiltered = false;
    double cutoff = 0.0, resonance = 0.0, pitch = 0.0;
    double toFilter = 0.0, toPitch = 0.0;
    float lastModulation = 0.0f;
    int untilUpdate = 0;
};
}
