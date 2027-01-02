#pragma once

#include "AudioEngine.h"
#include "FakeAudioDevice.h"
#include "FakeMessages.h"
#include "FakeSynth.h"
#include "Hardware.h"
#include "SettingsStore.h"
#include "SoundController.h"

#include <algorithm>
#include <array>
#include <memory>
#include <optional>
#include <utility>
#include <vector>

// Un Mac de mentira para los tests de SoundController: aparatos, plugins, permiso y reloj falsos,
// con el motor de audio y el archivo de ajustes de verdad.
namespace trastazo::fakes
{
inline juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

inline const juce::String usb = "USB AUDIO  CODEC";
inline const juce::String mic = utf8 ("Micrófono del Mac");
inline const juce::String speakers = "Altavoces del Mac";
inline const juce::String headphones = "Auriculares";

inline juce::MemoryBlock toSound (const juce::String& text) { return { text.toRawUTF8(), text.getNumBytesAsUTF8() }; }

//==============================================================================
struct OpenedDevices
{
    juce::String input; // vacío si se ha abierto solo la salida
    int channel = 0;
    juce::String output;

    bool operator== (const OpenedDevices&) const = default;
};

inline OpenedDevices onlyOutput (const juce::String& output) { return { {}, 0, output }; }

class FakeDevices final : public AudioDevices
{
public:
    std::vector<InputDevice> inputs() override { return connectedInputs; }
    std::vector<OutputDevice> outputs() override { return connectedOutputs; }

    std::optional<Side> open (std::optional<SavedInput> input, const juce::String& output) override
    {
        close();
        attempts.push_back (input.has_value() ? OpenedDevices { input->device, input->channel, output } : onlyOutput (output));

        // El tope evita que un fallo deje los tests colgados.
        if (changesWhileOpening && attempts.size() < 50)
            changed();

        if (input.has_value() && (! has (connectedInputs, input->device) || input->device == failingInput))
            return Side::input;
        if (! has (connectedOutputs, output) || output == failingOutput)
            return Side::output;

        current = attempts.back();
        stopped = output == dyingOutput || (input.has_value() && input->device == dyingInput);
        xRuns = 0;
        block = chooseBlockSize (supportedBlocks);
        FakeAudioDevice device (44100.0, block, outputLatency);
        engine->audioDeviceAboutToStart (&device);
        return std::nullopt;
    }

    void close() override
    {
        if (current.has_value())
            engine->audioDeviceStopped();
        current.reset();
        xRuns = 0;
    }
    bool isRunning() const override { return current.has_value() && ! stopped; }
    int xRunCount() const override { return xRuns; }

    void unplugInput (const juce::String& name) { remove (connectedInputs, name); }
    void unplugOutput (const juce::String& name) { remove (connectedOutputs, name); }
    void changed() { if (onChange) onChange(); }

    std::vector<InputDevice> connectedInputs { { usb, 2, false }, { mic, 1, true } };
    std::vector<OutputDevice> connectedOutputs { { usb, false }, { speakers, true }, { headphones, false } };
    std::vector<int> supportedBlocks { 32, 64, 128 };
    juce::String failingInput, failingOutput;
    /** Se abren sin error, pero se paran enseguida. */
    juce::String dyingInput, dyingOutput;
    /** Avisa de un cambio cada vez que se abre algo, como hacen algunos aparatos. */
    bool changesWhileOpening = false;

    AudioEngine* engine = nullptr;
    std::vector<OpenedDevices> attempts;
    std::optional<OpenedDevices> current;
    int block = 64;
    int outputLatency = 441;
    int xRuns = 0;
    /** El aparato sigue conectado, pero ha dejado de funcionar. */
    bool stopped = false;

private:
    template <typename Device>
    static bool has (const std::vector<Device>& list, const juce::String& name)
    {
        return std::any_of (list.begin(), list.end(), [&] (const auto& device) { return device.name == name; });
    }

    template <typename Device>
    static void remove (std::vector<Device>& list, const juce::String& name)
    {
        std::erase_if (list, [&] (const auto& device) { return device.name == name; });
    }
};

//==============================================================================
class FakeMidi final : public MidiDevices
{
public:
    std::vector<MidiDevice> devices() override { return connected; }

    bool open (const juce::String& id, Receiver receiverToUse) override
    {
        close();
        attempts.push_back (id);
        const auto found = std::any_of (connected.begin(), connected.end(), [&] (const auto& device) { return device.id == id; });
        if (! found || id == failing)
            return false;

        opened = id;
        receiver = std::move (receiverToUse);
        return true;
    }

    void close() override
    {
        opened.reset();
        receiver = nullptr;
    }

    void changed() { if (onChange) onChange(); }
    void plug (const MidiDevice& device)
    {
        connected.push_back (device);
        changed();
    }
    void unplug (const juce::String& id)
    {
        std::erase_if (connected, [&] (const auto& device) { return device.id == id; });
        changed();
    }
    /** Un golpe en el aparato abierto. */
    void hit (int note, int velocity = 100) { if (receiver) receiver (note, velocity); }

    std::vector<MidiDevice> connected;
    juce::String failing;
    std::optional<juce::String> opened;
    std::vector<juce::String> attempts;

private:
    Receiver receiver;
};

//==============================================================================
struct InstalledPlugin
{
    juce::String id;
    juce::String name;
    juce::String format = "VST3";
    float gain = 1.0f;
    std::optional<PluginLoad::Failure> failure;
    bool hasInput = true;
};

// Lo que se sabe de un plugin cargado, también después de que se borre.
struct PluginInstance
{
    juce::String id;
    juce::String sound;
    double preparedRate = 0;
    int preparedBlock = 0;
    bool destroyed = false;
    bool destroyedWithWindowOpen = false;
};

class FakePlugin final : public juce::AudioProcessor
{
public:
    FakePlugin (std::shared_ptr<PluginInstance> instanceToUse, const InstalledPlugin& kind,
                std::shared_ptr<const juce::AudioProcessor*> windowToUse)
        : juce::AudioProcessor (busesFor (kind.hasInput)), instance (std::move (instanceToUse)),
          window (std::move (windowToUse)), gain (kind.gain), hasInput (kind.hasInput)
    {
    }

    ~FakePlugin() override
    {
        instance->destroyed = true;
        instance->destroyedWithWindowOpen = *window == this;
    }

    void prepareToPlay (double rate, int maximumBlock) override
    {
        instance->preparedRate = rate;
        instance->preparedBlock = maximumBlock;
    }

    using juce::AudioProcessor::processBlock;
    void processBlock (juce::AudioBuffer<float>& buffer, juce::MidiBuffer&) override { buffer.applyGain (gain); }

    bool isBusesLayoutSupported (const BusesLayout& layout) const override
    {
        const auto stereo = juce::AudioChannelSet::stereo();
        return layout.getMainOutputChannelSet() == stereo
            && (hasInput ? layout.getMainInputChannelSet() == stereo : layout.inputBuses.isEmpty());
    }

    void getStateInformation (juce::MemoryBlock& state) override { state = toSound (instance->sound); }
    void setStateInformation (const void*, int) override {}

    const juce::String getName() const override { return "Falso"; }
    void releaseResources() override {}
    double getTailLengthSeconds() const override { return 0; }
    bool acceptsMidi() const override { return false; }
    bool producesMidi() const override { return false; }
    juce::AudioProcessorEditor* createEditor() override { return nullptr; }
    bool hasEditor() const override { return false; }
    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram (int) override {}
    const juce::String getProgramName (int) override { return {}; }
    void changeProgramName (int, const juce::String&) override {}

private:
    static BusesProperties busesFor (bool withInput)
    {
        const auto stereo = juce::AudioChannelSet::stereo();
        const auto buses = BusesProperties().withOutput ("Salida", stereo);
        return withInput ? buses.withInput ("Entrada", stereo) : buses;
    }

    const std::shared_ptr<PluginInstance> instance;
    const std::shared_ptr<const juce::AudioProcessor*> window;
    const float gain;
    const bool hasInput;
};

class FakePluginHost final : public PluginHost
{
public:
    struct Call
    {
        juce::String id;
        juce::String sound;
        Settings onDisk; // los ajustes del disco en el momento de cargar
    };

    explicit FakePluginHost (const SettingsStore& storeToRead) : store (storeToRead) {}

    std::vector<PluginOption> list() override
    {
        std::vector<PluginOption> options;
        for (const auto& plugin : installed)
            options.push_back ({ { plugin.id, plugin.name }, plugin.format });
        return options;
    }

    void load (const juce::String& id, const juce::MemoryBlock& state, std::function<void (PluginLoad)> done) override
    {
        calls.push_back ({ id, state.toString(), store.load() });
        pending.push_back ({ id, state.toString(), std::move (done) });
        if (! answersLater)
            answerAll();
    }

    void openWindow (juce::AudioProcessor& plugin, std::function<void()> onClosed) override
    {
        *window = &plugin;
        windowClosed = std::move (onClosed);
    }

    void closeWindow() override { *window = nullptr; windowClosed = nullptr; }

    const juce::AudioProcessor* windowPlugin() const { return *window; }

    void userClosesWindow()
    {
        *window = nullptr;
        if (const auto closed = std::exchange (windowClosed, nullptr))
            closed();
    }

    // Termina la carga de ese plugin, si se ha pedido.
    void answer (const juce::String& id)
    {
        const auto found = std::find_if (pending.begin(), pending.end(), [&] (const auto& load) { return load.id == id; });
        if (found == pending.end())
            return;

        const auto load = std::move (*found);
        pending.erase (found);
        load.done (resultOf (load));
    }

    void answerAll()
    {
        while (! pending.empty())
            answer (juce::String (pending.front().id));
    }

    void forgetPending() { pending.clear(); }

    // El último cargado con ese identificador.
    PluginInstance& instance (const juce::String& id)
    {
        for (auto i = instances.rbegin(); i != instances.rend(); ++i)
            if ((*i)->id == id)
                return **i;
        return notLoaded;
    }

    int callsFor (const juce::String& id) const
    {
        return static_cast<int> (std::count_if (calls.begin(), calls.end(), [&] (const auto& call) { return call.id == id; }));
    }

    std::vector<InstalledPlugin> installed;
    bool answersLater = false;
    std::vector<Call> calls;
    std::vector<std::shared_ptr<PluginInstance>> instances;

private:
    struct Pending
    {
        juce::String id;
        juce::String sound;
        std::function<void (PluginLoad)> done;
    };

    PluginLoad resultOf (const Pending& load)
    {
        const auto kind = std::find_if (installed.begin(), installed.end(), [&] (const auto& plugin) { return plugin.id == load.id; });
        if (kind == installed.end())
            return { nullptr, PluginLoad::Failure::missing };
        if (kind->failure.has_value())
            return { nullptr, kind->failure };

        instances.push_back (std::make_shared<PluginInstance>());
        instances.back()->id = load.id;
        instances.back()->sound = load.sound.isEmpty() ? juce::String ("de serie") : load.sound;
        return { std::make_unique<FakePlugin> (instances.back(), *kind, window), std::nullopt };
    }

    const SettingsStore& store;
    std::vector<Pending> pending;
    std::shared_ptr<const juce::AudioProcessor*> window = std::make_shared<const juce::AudioProcessor*> (nullptr);
    std::function<void()> windowClosed;
    PluginInstance notLoaded;
};

//==============================================================================
class FakePermission final : public MicrophonePermission
{
public:
    void request (std::function<void (bool granted)> done) override
    {
        ++requests;
        pending.push_back (std::move (done));
        if (! answersLater)
            answerAll();
    }

    void answerAll()
    {
        while (! pending.empty())
        {
            const auto done = std::move (pending.front());
            pending.erase (pending.begin());
            done (granted);
        }
    }

    void forgetPending() { pending.clear(); }

    bool granted = true;
    bool answersLater = false;
    int requests = 0;

private:
    std::vector<std::function<void (bool)>> pending;
};

//==============================================================================
// El ordenador, que sigue igual entre una vez que se abre la app y la siguiente.
class FakeMac
{
public:
    explicit FakeMac (juce::UnitTest& testToUse) : test (testToUse) { folder.createDirectory(); }

    ~FakeMac()
    {
        closeApp();
        folder.deleteRecursively();
    }

    void openApp()
    {
        closeApp();
        sent.clear();
        levels.clear();
        clocks.clear();
        marks.clear();
        drumHits.clear();
        engine = std::make_unique<AudioEngine> ([this] { return audioClock += audioCost; }, synths.factory(), &notes);
        devices.engine = engine.get();
        controller = std::make_unique<SoundController> (SoundController::Dependencies {
            devices, midi, plugins, permission, store, *engine, notes, [this] { return now; } });
        controller->onState = [this] (const SoundState& state) { sent.push_back (state); };
        controller->onInputLevel = [this] (float peak) { levels.push_back (peak); };
        controller->onAudioClock = [this] (const AudioClockState& clock) { clocks.push_back (clock); };
        controller->onNoteMarks = [this] (const NoteMarks& found) { marks.push_back (found); };
        controller->onDrumHit = [this] (const DrumHit& hit) { drumHits.push_back (hit); };
        controller->start();
        send (Ready {});
    }

    // El motor sigue vivo, para ver si algo que responde tarde lo toca.
    void closeController() { controller.reset(); }

    void closeApp()
    {
        closeController();
        plugins.forgetPending();
        permission.forgetPending();
        devices.close();
        engine.reset();
    }

    // La app desaparece sin guardar nada más.
    void crashApp()
    {
        const auto onDisk = settingsFile.loadFileAsString();
        closeApp();
        settingsFile.replaceWithText (onDisk, false, false, "\n");
    }

    void send (const SoundCommand& command) { controller->handle (command); }

    // El estado, comprobando que la página ha recibido lo mismo. Los volúmenes, la separación y el panel no se mandan al cambiar.
    SoundState state()
    {
        const auto comparable = [] (SoundState value)
        {
            value.volume = 0;
            value.masterVolume = 0;
            value.metronomeVolume = 0;
            value.noteSpacing = 100;
            value.tracksPanelOpen = true;
            return juce::JSON::toString (toVar (value));
        };

        const auto current = controller->state();
        test.expect (! sent.empty() && comparable (sent.back()) == comparable (current),
                     utf8 ("La página no ha recibido el estado actual"));
        return current;
    }

    // Los avisos en una línea, por orden alfabético: "código nombre, código nombre".
    juce::String notices()
    {
        juce::StringArray lines;
        const auto message = toVar (state());
        if (const auto* list = message["notices"].getArray())
            for (const auto& notice : *list)
                lines.add ((notice["code"].toString() + " " + notice["name"].toString()).trimEnd());
        lines.sort (false);
        return lines.joinIntoString (", ");
    }

    void chooseInput (const juce::String& name) { send (SetInput { idOf (controller->state().input.options, name) }); }
    void chooseOutput (const juce::String& name) { send (SetOutput { idOf (controller->state().output.options, name) }); }
    void choosePlugin (const juce::String& id) { send (SelectPlugin { id }); }

    void chooseUsb()
    {
        chooseInput (usb + ", entrada 1");
        chooseOutput (usb);
    }

    // Como si ya se hubiera elegido la interfaz otro día.
    void saveUsb (std::optional<SavedPlugin> plugin = {})
    {
        Settings settings;
        settings.input = SavedInput { usb, 0 };
        settings.output = usb;
        settings.plugin = std::move (plugin);
        store.save (settings);
    }

    // Toca unos 60 ms o más, lo que tarda en asentarse un cambio de volumen, y da la última muestra
    // de cada lado. Cada valor entra por un canal de la interfaz. Sin nada abierto, no suena nada.
    std::pair<float, float> play (const std::vector<float>& channels)
    {
        std::pair<float, float> last { 0.0f, 0.0f };
        for (int i = 0; i < 40; ++i)
            last = playBlock (channels);
        return last;
    }

    std::pair<float, float> playBlock (const std::vector<float>& channels)
    {
        const auto [left, right] = outputBlock (channels);
        return left.empty() ? std::pair (0.0f, 0.0f) : std::pair (left.back(), right.back());
    }

    // Todas las muestras de un bloque, por cada lado. Vacío si no hay nada abierto.
    std::array<std::vector<float>, 2> outputBlock (const std::vector<float>& channels)
    {
        if (! devices.current.has_value())
            return {};

        const auto channel = static_cast<size_t> (devices.current->channel);
        const auto samples = static_cast<size_t> (devices.block);
        const std::vector<float> guitar (samples, channel < channels.size() ? channels[channel] : 0.0f);
        std::vector<float> left (samples), right (samples);
        const float* const inputs[] { guitar.data() };
        float* const outputs[] { left.data(), right.data() };
        engine->audioDeviceIOCallbackWithContext (inputs, devices.current->input.isEmpty() ? 0 : 1, outputs, 2, devices.block, {});
        return { left, right };
    }

    void expectSounds (float level, const std::vector<float>& channels = { 0.8f })
    {
        const auto [left, right] = play (channels);
        test.expectWithinAbsoluteError (left, level, 0.001f, "Lado izquierdo");
        test.expectWithinAbsoluteError (right, level, 0.001f, "Lado derecho");
    }

    void expectOpened (const OpenedDevices& expected)
    {
        test.expect (devices.current == expected, "Abierto: " + (devices.current.has_value()
            ? (devices.current->input.isEmpty() ? juce::String ("sin entrada") : devices.current->input) + " / " + juce::String (devices.current->channel) + " / " + devices.current->output
            : juce::String ("nada")));
    }

    // Lo que se oye es solo la canción: hay salida, pero la guitarra no se puede encender.
    void expectOnlyOutput (const juce::String& output)
    {
        expectOpened (onlyOutput (output));
        send (SetListening { true });
        test.expect (! state().canListen, "Deja escuchar la guitarra sin entrada");
        test.expect (! state().listening, "Enciende la guitarra sin entrada");
        expectSounds (0.0f);

        clocks.clear();
        levels.clear();
        controller->tick(); // puede mandar el último 0
        test.expect (! clocks.empty() && clocks.back().running, "El reloj no va con la salida");
        levels.clear();
        controller->tick();
        test.expect (levels.empty(), "Manda el nivel sin entrada");
    }

    void expectPlugin (const std::optional<juce::String>& selected, PluginStatus status)
    {
        const auto plugin = state().plugin;
        test.expectEquals (plugin.selected.value_or ("ninguno"), selected.value_or ("ninguno"));
        test.expect (plugin.status == status, "El plugin no tiene el estado esperado: " + juce::String (static_cast<int> (plugin.status)));
    }

    juce::UnitTest& test;
    // Antes que el motor, que le escribe.
    Messages messages;
    NoteChecker notes { messages.post() };
    std::vector<NoteMarks> marks;
    const juce::File folder = juce::File::getSpecialLocation (juce::File::tempDirectory)
                                  .getChildFile ("trastazo-tests-" + juce::Uuid().toString());
    const juce::File settingsFile = folder.getChildFile ("settings.json");
    SettingsStore store { settingsFile };
    FakeDevices devices;
    FakeMidi midi;
    std::vector<DrumHit> drumHits;
    FakePluginHost plugins { store };
    FakePermission permission;
    double now = 1000.0;
    /** Lo que avanza el reloj del motor cada vez que lo mira: lo que tarda un bloque. */
    double audioCost = 0.0;
    /** La hora que ve el motor. */
    double audioClock = 0.0;

    FakeSynths synths; // antes que el motor: tiene que durar más
    std::unique_ptr<AudioEngine> engine;
    std::unique_ptr<SoundController> controller;
    std::vector<SoundState> sent;
    std::vector<float> levels;
    std::vector<AudioClockState> clocks;

private:
    juce::String idOf (const std::vector<Option>& options, const juce::String& name)
    {
        for (const auto& option : options)
            if (option.name == name)
                return option.id;

        test.expect (false, utf8 ("No está en la lista: ") + name);
        return {};
    }
};
}
