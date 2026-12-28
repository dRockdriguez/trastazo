#pragma once

#include <juce_core/juce_core.h>

#include <algorithm>
#include <cmath>
#include <vector>

// Mide el retardo de ida y vuelta buscando en la entrada las ráfagas emitidas.
namespace retardo
{
constexpr int rafagas = 6;
constexpr int muestrasRafaga = 2048;
constexpr float amplitud = 0.25f;
constexpr double correlacionMinima = 0.5;

inline int separacion (double frecuencia)     { return (int) (frecuencia * 0.5); }
inline int duracionTotal (double frecuencia)  { return rafagas * separacion (frecuencia); }

inline std::vector<float> crearRafaga()
{
    juce::Random azar (20261228);
    std::vector<float> r ((size_t) muestrasRafaga);
    for (auto& x : r)
        x = amplitud * (azar.nextFloat() * 2.0f - 1.0f);
    return r;
}

struct Resultado
{
    bool valido = false;
    int muestras = 0;       // mediana de las ráfagas
    int variacion = 0;      // diferencia entre la mayor y la menor
    double correlacion = 0; // la peor de las ráfagas, de 0 a 1
};

inline Resultado analizar (const std::vector<float>& grabado, const std::vector<float>& rafaga, double frecuencia)
{
    const int paso = separacion (frecuencia);
    const int n = (int) rafaga.size();
    if ((int) grabado.size() < rafagas * paso || paso <= n)
        return {};

    double energiaRafaga = 0;
    for (auto x : rafaga)
        energiaRafaga += (double) x * x;

    std::vector<int> retardos;
    double peor = 1;

    for (int k = 0; k < rafagas; ++k)
    {
        const float* y = grabado.data() + k * paso;
        double energia = 0;
        for (int i = 0; i < n; ++i)
            energia += (double) y[i] * y[i];

        double mejor = 0;
        int mejorRetardo = 0;
        for (int d = 0; d <= paso - n; ++d)
        {
            float suma = 0;
            for (int i = 0; i < n; ++i)
                suma += rafaga[(size_t) i] * y[d + i];

            // Valor absoluto: un cable o una entrada pueden invertir la fase.
            const double c = energia > 1.0e-9 ? std::abs (suma) / std::sqrt (energia * energiaRafaga) : 0.0;
            if (c > mejor) { mejor = c; mejorRetardo = d; }

            if (d < paso - n)
                energia += (double) y[d + n] * y[d + n] - (double) y[d] * y[d];
        }
        retardos.push_back (mejorRetardo);
        peor = std::min (peor, mejor);
    }

    std::sort (retardos.begin(), retardos.end());
    Resultado r;
    r.muestras = retardos[retardos.size() / 2];
    r.variacion = retardos.back() - retardos.front();
    r.correlacion = peor;
    r.valido = peor >= correlacionMinima && r.variacion <= 2;
    return r;
}
}
