#pragma once

#include "Hardware.h"

#include <juce_audio_devices/juce_audio_devices.h>

#include <memory>

namespace trastazo
{
/** Los aparatos MIDI del sistema, con JUCE. */
class JuceMidiDevices final : public MidiDevices, private juce::MidiInputCallback
{
public:
    JuceMidiDevices();
    ~JuceMidiDevices() override;

    std::vector<MidiDevice> devices() override;
    bool open (const juce::String& id, Receiver receiver) override;
    void close() override;

    /** Da al receptor los «note on» con fuerza, por cualquier canal. Lo demás no cuenta. */
    static void deliver (const juce::MidiMessage& message, const Receiver& receiver);

private:
    void handleIncomingMidiMessage (juce::MidiInput*, const juce::MidiMessage& message) override;

    Receiver receiver; // solo cambia con la entrada parada
    std::unique_ptr<juce::MidiInput> input;
    juce::MidiDeviceListConnection connection;

    JUCE_DECLARE_NON_COPYABLE (JuceMidiDevices)
};
}
