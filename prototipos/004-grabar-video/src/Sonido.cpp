#include "Sonido.h"

#include <juce_audio_basics/juce_audio_basics.h>

namespace prueba
{
namespace
{
constexpr int capacidad = 1 << 18; // más de 2 segundos en estéreo
juce::AbstractFifo cola { capacidad };
std::vector<float> datos ((size_t) capacidad);
std::atomic<bool> grabando { false };
std::atomic<double> ritmo { 0.0 };
std::atomic<int> perdidas { 0 };
}

void llevarSonido (const float* const* salidas, int canales, int muestras, double frecuencia)
{
    if (! grabando || canales < 1)
        return;
    ritmo = frecuencia;
    if (cola.getFreeSpace() < muestras * 2)
    {
        perdidas += muestras;
        return;
    }
    const auto* izquierda = salidas[0];
    const auto* derecha = salidas[canales > 1 ? 1 : 0];
    int i = 0;
    cola.write (muestras * 2).forEach ([&] (int indice)
    {
        datos[(size_t) indice] = (i % 2 == 0 ? izquierda : derecha)[i / 2];
        ++i;
    });
}

void empezarSonido()
{
    recogerSonido();
    perdidas = 0;
    grabando = true;
}

void pararSonido() { grabando = false; }

Trozo recogerSonido()
{
    Trozo trozo;
    trozo.frecuencia = ritmo;
    const auto listas = cola.getNumReady();
    trozo.muestras.reserve ((size_t) listas);
    cola.read (listas).forEach ([&] (int indice) { trozo.muestras.push_back (datos[(size_t) indice]); });
    return trozo;
}

int sonidoPerdido() { return perdidas; }
}
