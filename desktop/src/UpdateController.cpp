#include "UpdateController.h"

namespace trastazo
{
UpdateController::UpdateController (UpdateSource* sourceToUse) : source (sourceToUse)
{
    if (source == nullptr)
        return;

    source->onVersion = [this] (const juce::String& version) { update ({ version, state.needsMove }); };
    source->onNoVersion = [this] { update ({ std::nullopt, state.needsMove }); };
    source->onFailure = [this] (UpdateFailure failure)
    {
        if (failure != UpdateFailure::other)
            update ({ state.version, true });
    };
    source->checkForInformation();
}

void UpdateController::handle (const UpdateCommand& command)
{
    if (std::holds_alternative<RequestUpdateState> (command))
        send();
    else if (source != nullptr)
        source->showUpdate();
}

void UpdateController::update (const UpdateState& updated)
{
    if (updated == state)
        return;

    state = updated;
    send();
}

void UpdateController::send() const
{
    if (onState)
        onState (state);
}
}
