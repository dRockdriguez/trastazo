#pragma once

#include "Retardo.h"

#include <juce_audio_utils/juce_audio_utils.h>

#include <atomic>

// Entrada -> plugin -> salida. Todo lo que usa el callback está reservado de antemano.
class Motor final : public juce::AudioIODeviceCallback
{
public:
    std::atomic<bool> escuchar { false };
    std::atomic<float> volumen { 0.5f };
    std::atomic<float> nivelEntrada { 0 }, nivelSalida { 0 };
    std::atomic<int> bloquesTardios { 0 };
    std::atomic<float> cargaMaxima { 0 };

    void borrarContadores()
    {
        bloquesTardios = 0;
        cargaMaxima = 0;
    }

    // Se llaman desde el hilo de mensajes.
    juce::String ponerPlugin (std::unique_ptr<juce::AudioPluginInstance> nuevo)
    {
        if (nuevo != nullptr)
        {
            using Capas = juce::AudioProcessor::BusesLayout;
            const auto mono = juce::AudioChannelSet::mono(), estereo = juce::AudioChannelSet::stereo();
            if (! nuevo->setBusesLayout (Capas { { estereo }, { estereo } })
                && ! nuevo->setBusesLayout (Capas { { mono }, { estereo } })
                && ! nuevo->setBusesLayout (Capas { { mono }, { mono } }))
                nuevo->enableAllBuses();

            if (nuevo->getTotalNumInputChannels() == 0)
                return "El plugin no tiene entrada de audio.";
            if (juce::jmax (nuevo->getTotalNumInputChannels(), nuevo->getTotalNumOutputChannels()) > maxCanales)
                return "El plugin usa demasiados canales.";
            if (frecuencia > 0)
                preparar (*nuevo);
        }

        {
            const juce::SpinLock::ScopedLockType bloqueo (cerrojo);
            std::swap (plugin, nuevo);
        }
        if (nuevo != nullptr)
            nuevo->releaseResources();
        return {};
    }

    juce::AudioPluginInstance* getPlugin() const { return plugin.get(); }
    int getRetardoPlugin() const                 { return plugin != nullptr ? plugin->getLatencySamples() : 0; }

    void empezarMedida()
    {
        if (frecuencia <= 0 || medidaEnCurso())
            return;
        std::fill (grabado.begin(), grabado.end(), 0.0f);
        posicionMedida.store (0, std::memory_order_release);
    }

    bool medidaEnCurso() const
    {
        const int p = posicionMedida.load (std::memory_order_acquire);
        return p >= 0 && p < (int) grabado.size();
    }

    // Solo cuando la medida ha terminado.
    retardo::Resultado leerMedida() const { return retardo::analizar (grabado, rafaga, frecuencia); }

    void audioDeviceAboutToStart (juce::AudioIODevice* dispositivo) override
    {
        prepararPara (dispositivo->getCurrentSampleRate(), dispositivo->getCurrentBufferSizeSamples());
    }

    void prepararPara (double nuevaFrecuencia, int nuevoBloque)
    {
        frecuencia = nuevaFrecuencia;
        bloque = nuevoBloque;
        trabajo.setSize (maxCanales, bloque);
        midi.ensureSize (256);
        posicionMedida = -1;
        grabado.assign ((size_t) retardo::duracionTotal (frecuencia), 0.0f);
        borrarContadores();
        if (plugin != nullptr)
            preparar (*plugin);
    }

    void audioDeviceStopped() override { posicionMedida = -1; }

    void audioDeviceIOCallbackWithContext (const float* const* entradas, int numEntradas,
                                           float* const* salidas, int numSalidas, int n,
                                           const juce::AudioIODeviceCallbackContext&) override
    {
        const auto inicio = juce::Time::getHighResolutionTicks();
        const juce::ScopedNoDenormals sinDenormales;

        for (int c = 0; c < numSalidas; ++c)
            if (salidas[c] != nullptr)
                juce::FloatVectorOperations::clear (salidas[c], n);

        // JUCE entrega solo las entradas activas; la app deja elegir una.
        const float* entrada = numEntradas > 0 ? entradas[0] : nullptr;
        if (entrada != nullptr)
            nivelEntrada.store (pico (entrada, n), std::memory_order_relaxed);

        if (medidaEnCurso())
            medir (entrada, salidas, numSalidas, n);
        else if (escuchar.load (std::memory_order_relaxed) && entrada != nullptr && n <= trabajo.getNumSamples())
            tocar (entrada, salidas, numSalidas, n);
        else
            nivelSalida.store (0, std::memory_order_relaxed);

        const double usado = juce::Time::highResolutionTicksToSeconds (juce::Time::getHighResolutionTicks() - inicio);
        const auto carga = (float) (usado * frecuencia / n);
        if (carga > cargaMaxima.load (std::memory_order_relaxed))
            cargaMaxima.store (carga, std::memory_order_relaxed);
        if (carga > 1.0f)
            bloquesTardios.fetch_add (1, std::memory_order_relaxed);
    }

private:
    static constexpr int maxCanales = 16;

    static float pico (const float* x, int n)
    {
        const auto r = juce::FloatVectorOperations::findMinAndMax (x, n);
        return juce::jmax (-r.getStart(), r.getEnd());
    }

    void preparar (juce::AudioPluginInstance& p) const
    {
        p.releaseResources();
        p.setRateAndBufferSizeDetails (frecuencia, bloque);
        p.prepareToPlay (frecuencia, bloque);
    }

    void medir (const float* entrada, float* const* salidas, int numSalidas, int n)
    {
        int p = posicionMedida.load (std::memory_order_relaxed);
        const int paso = retardo::separacion (frecuencia);
        for (int i = 0; i < n && p < (int) grabado.size(); ++i, ++p)
        {
            grabado[(size_t) p] = entrada != nullptr ? entrada[i] : 0.0f;
            const int dentro = p % paso;
            const float x = dentro < (int) rafaga.size() ? rafaga[(size_t) dentro] : 0.0f;
            for (int c = 0; c < numSalidas; ++c)
                if (salidas[c] != nullptr)
                    salidas[c][i] = x;
        }
        posicionMedida.store (p, std::memory_order_release);
    }

    void tocar (const float* entrada, float* const* salidas, int numSalidas, int n)
    {
        // Si se está cambiando de plugin, este bloque sale en silencio.
        const juce::SpinLock::ScopedTryLockType bloqueo (cerrojo);
        if (! bloqueo.isLocked())
            return;

        int canalesSalida = 1;
        trabajo.copyFrom (0, 0, entrada, n);
        if (plugin != nullptr)
        {
            const int ins = plugin->getTotalNumInputChannels();
            const int total = juce::jmax (ins, plugin->getTotalNumOutputChannels());
            for (int c = 1; c < total; ++c)
            {
                if (c < juce::jmin (2, ins)) trabajo.copyFrom (c, 0, entrada, n);
                else                         trabajo.clear (c, 0, n);
            }
            juce::AudioBuffer<float> vista (trabajo.getArrayOfWritePointers(), total, n);
            midi.clear();
            {
                const juce::ScopedTryLock suCerrojo (plugin->getCallbackLock());
                if (! suCerrojo.isLocked() || plugin->isSuspended())
                    return;
                plugin->processBlock (vista, midi);
            }
            canalesSalida = juce::jlimit (1, 2, plugin->getTotalNumOutputChannels());
        }

        const float g = volumen.load (std::memory_order_relaxed);
        float maximo = 0;
        for (int c = 0; c < juce::jmin (2, numSalidas); ++c)
        {
            if (salidas[c] == nullptr)
                continue;
            juce::FloatVectorOperations::copyWithMultiply (salidas[c], trabajo.getReadPointer (juce::jmin (c, canalesSalida - 1)), g, n);
            juce::FloatVectorOperations::clip (salidas[c], salidas[c], -1.0f, 1.0f, n);
            maximo = juce::jmax (maximo, pico (salidas[c], n));
        }
        nivelSalida.store (maximo, std::memory_order_relaxed);
    }

    std::unique_ptr<juce::AudioPluginInstance> plugin;
    juce::SpinLock cerrojo;
    juce::AudioBuffer<float> trabajo;
    juce::MidiBuffer midi;
    double frecuencia = 0;
    int bloque = 0;

    const std::vector<float> rafaga = retardo::crearRafaga();
    std::vector<float> grabado;
    std::atomic<int> posicionMedida { -1 };
};
