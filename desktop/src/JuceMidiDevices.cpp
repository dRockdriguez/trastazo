#include "JuceMidiDevices.h"

namespace trastazo
{
JuceMidiDevices::JuceMidiDevices()
    : connection (juce::MidiDeviceListConnection::make ([this]
      {
          if (onChange)
              onChange();
      }))
{
}

JuceMidiDevices::~JuceMidiDevices() { close(); }

std::vector<MidiDevice> JuceMidiDevices::devices()
{
    std::vector<MidiDevice> found;
    for (const auto& device : juce::MidiInput::getAvailableDevices())
        found.push_back ({ device.identifier, device.name });
    return found;
}

bool JuceMidiDevices::open (const juce::String& id, Receiver receiverToUse)
{
    close();
    receiver = std::move (receiverToUse);
    input = juce::MidiInput::openDevice (id, this);
    if (input == nullptr)
        return false;

    input->start();
    return true;
}

void JuceMidiDevices::close()
{
    // Al borrarla, JUCE espera a que acabe el aviso que estuviera en marcha.
    if (input != nullptr)
        input->stop();
    input.reset();
    receiver = nullptr;
}

void JuceMidiDevices::deliver (const juce::MidiMessage& message, const Receiver& receiver)
{
    if (message.isNoteOn() && receiver)
        receiver (message.getNoteNumber(), message.getVelocity());
}

void JuceMidiDevices::handleIncomingMidiMessage (juce::MidiInput*, const juce::MidiMessage& message) { deliver (message, receiver); }
}
