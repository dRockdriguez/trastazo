#pragma once

#include <juce_core/juce_core.h>

#include <optional>
#include <variant>

// Mensajes de las actualizaciones entre la app y la página. Los ejemplos están en desktop/protocol.
namespace trastazo
{
struct RequestUpdateState {};
struct ShowUpdate {};

using UpdateCommand = std::variant<RequestUpdateState, ShowUpdate>;

struct UpdateState
{
    std::optional<juce::String> version; // la versión más nueva publicada, si la hay
    bool needsMove = false; // abierta fuera de Aplicaciones: no se puede actualizar

    bool operator== (const UpdateState&) const = default;
};

juce::var toVar (const UpdateState& state);

// Sin valor si la orden no se conoce o no está bien formada.
std::optional<UpdateCommand> parseUpdateCommand (const juce::var& message);
}
