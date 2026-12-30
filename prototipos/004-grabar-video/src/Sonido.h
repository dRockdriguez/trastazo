#pragma once

#include <vector>

/** Pasa el sonido del hilo de audio al que lo escribe, sin reservar memoria ni esperar. */
namespace prueba
{
/** La llama el hilo de audio. */
void llevarSonido (const float* const* salidas, int canales, int muestras, double frecuencia);

void empezarSonido();
void pararSonido();

struct Trozo
{
    /** Izquierda y derecha intercaladas. */
    std::vector<float> muestras;
    double frecuencia = 0;
};
Trozo recogerSonido();

/** Muestras que no han cabido. */
int sonidoPerdido();
}
