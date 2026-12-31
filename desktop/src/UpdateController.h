#pragma once

#include "UpdateProtocol.h"

#include <functional>

namespace trastazo
{
/** Por qué no se ha podido comprobar. */
enum class UpdateFailure
{
    readOnlyVolume, // abierta desde el instalador
    translocated,   // macOS la ha trasladado a una carpeta temporal
    other
};

/** De dónde salen las actualizaciones. Solo Mac tiene una. Todo pasa en el hilo de mensajes. */
class UpdateSource
{
public:
    virtual ~UpdateSource() = default;

    /** Hay una versión más nueva publicada. */
    std::function<void (const juce::String& version)> onVersion;
    /** No la hay. */
    std::function<void()> onNoVersion;

    std::function<void (UpdateFailure)> onFailure;

    /** Mira si hay una versión más nueva, sin enseñar ni descargar nada. */
    virtual void checkForInformation() = 0;
    /** Mira ahora y enseña el resultado, con las novedades y la opción de instalar. */
    virtual void showUpdate() = 0;
};

/** Lo que se sabe de las versiones nuevas. Se usa solo desde el hilo de mensajes. */
class UpdateController
{
public:
    /** `source` es nulo donde no hay actualizaciones: entonces nunca hay nada. */
    explicit UpdateController (UpdateSource* sourceToUse);

    std::function<void (const UpdateState&)> onState;

    void handle (const UpdateCommand&);

private:
    void update (const UpdateState& updated);
    void send() const;

    UpdateSource* const source;
    UpdateState state;

    JUCE_DECLARE_NON_COPYABLE (UpdateController)
};
}
