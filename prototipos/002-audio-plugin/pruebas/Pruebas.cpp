#include "Motor.h"

#include <iostream>

namespace
{
int fallos = 0;

void comprobar (bool ok, const juce::String& que)
{
    std::cout << (ok ? "ok     " : "FALLO  ") << que << std::endl;
    fallos += ok ? 0 : 1;
}

// Hace de interfaz de audio: lo que sale vuelve a entrar `retardo` muestras después.
retardo::Resultado medirConCable (Motor& m, double frecuencia, int bloque, int muestras, float ganancia, float ruido)
{
    m.prepararPara (frecuencia, bloque);
    juce::Random azar (7);
    std::vector<float> linea ((size_t) muestras, 0.0f), entrada ((size_t) bloque), izq ((size_t) bloque), der ((size_t) bloque);
    size_t p = 0;
    m.empezarMedida();
    while (m.medidaEnCurso())
    {
        // La entrada de un bloque nunca depende de la salida del mismo bloque.
        jassert (muestras >= bloque);
        for (int i = 0; i < bloque; ++i)
            entrada[(size_t) i] = linea[(p + (size_t) i) % linea.size()] * ganancia + ruido * (azar.nextFloat() * 2 - 1);
        const float* ins[] { entrada.data() };
        float* outs[] { izq.data(), der.data() };
        m.audioDeviceIOCallbackWithContext (ins, 1, outs, 2, bloque, {});
        for (int i = 0; i < bloque; ++i)
            linea[(p + (size_t) i) % linea.size()] = izq[(size_t) i];
        p = (p + (size_t) bloque) % linea.size();
    }
    return m.leerMedida();
}
}

int main (int argc, char** argv)
{
    const juce::ScopedJuceInitialiser_GUI juce;

    for (int bloque : { 32, 64, 256 })
        for (int esperado : { 256, 437, 1500 })
        {
            Motor m;
            const auto r = medirConCable (m, 48000, bloque, esperado, 0.3f, 0.002f);
            comprobar (r.valido && r.muestras == esperado,
                       "retardo de " + juce::String (esperado) + " con bloques de " + juce::String (bloque)
                           + ": mide " + juce::String (r.muestras));
        }
    {
        Motor m;
        const auto r = medirConCable (m, 44100, 128, 500, -0.05f, 0.002f);
        comprobar (r.valido && r.muestras == 500, juce::String::fromUTF8 ("señal baja y con la fase invertida"));
    }
    {
        Motor m;
        comprobar (! medirConCable (m, 48000, 64, 437, 0.0f, 0.01f).valido, "sin cable, solo con ruido, no da medida");
        comprobar (! medirConCable (m, 48000, 64, 437, 0.0f, 0.0f).valido, "con silencio total no da medida");
    }

    if (argc > 1)
    {
        juce::AudioPluginFormatManager formatos;
        juce::addDefaultFormatsToManager (formatos);
        juce::OwnedArray<juce::PluginDescription> tipos;
        for (auto* f : formatos.getFormats())
            if (f->fileMightContainThisPluginType (argv[1]))
                f->findAllTypesForFile (tipos, argv[1]);
        comprobar (tipos.size() == 1, "encuentra el plugin de prueba");

        if (! tipos.isEmpty())
        {
            juce::String error;
            auto plugin = formatos.createPluginInstance (*tipos[0], 48000, 64, error);
            comprobar (plugin != nullptr, "carga el plugin de prueba " + error);
            Motor m;
            m.prepararPara (48000, 64);
            comprobar (m.ponerPlugin (std::move (plugin)).isEmpty(), "lo conecta al motor");
            comprobar (m.getRetardoPlugin() == 64, "lee el retardo que declara");

            m.volumen = 1.0f;
            auto bloque = [&m] (float x)
            {
                std::vector<float> in (64, x), a (64), b (64);
                const float* ins[] { in.data() };
                float* outs[] { a.data(), b.data() };
                m.audioDeviceIOCallbackWithContext (ins, 1, outs, 2, 64, {});
                return std::pair { a[63], b[63] };
            };
            comprobar (bloque (0.5f) == std::pair { 0.0f, 0.0f }, "arranca en silencio");
            m.escuchar = true;
            bloque (0.5f);
            const auto [izq, der] = bloque (0.5f);
            comprobar (std::abs (izq - 0.25f) < 1.0e-4f && std::abs (der - 0.25f) < 1.0e-4f,
                       "el sonido pasa por el plugin y sale por los dos lados");
            m.ponerPlugin (nullptr);
            comprobar (std::abs (bloque (0.5f).first - 0.5f) < 1.0e-4f, juce::String::fromUTF8 ("al quitarlo pasa la señal limpia"));
        }
    }

    std::cout << (fallos == 0 ? "Todo bien" : "Hay fallos") << std::endl;
    return fallos == 0 ? 0 : 1;
}
