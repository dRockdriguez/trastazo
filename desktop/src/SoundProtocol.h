#pragma once

#include "NoteJudge.h"

#include <juce_core/juce_core.h>

#include <optional>
#include <variant>
#include <vector>

// Mensajes entre la app y la página. Los ejemplos están en desktop/protocol.
namespace trastazo
{
struct Option
{
    juce::String id;
    juce::String name;
};

struct PluginOption : Option
{
    juce::String format;
};

struct DeviceChoice
{
    std::optional<Option> selected; // aunque no esté conectado
    bool connected = false;
    std::vector<Option> options; // solo lo conectado
};

enum class PluginStatus { none, loading, ready, unavailable };

struct PluginChoice
{
    std::optional<juce::String> selected;
    PluginStatus status = PluginStatus::none;
};

enum class NoticeCode
{
    chooseDevices,
    chooseInput,
    chooseOutput,
    permissionDenied,
    inputMissing,
    outputMissing,
    deviceFailed,
    feedbackRisk,
    pluginMissing,
    pluginFailed,
    pluginCrashed,
    pluginNotEffect
};

struct Notice
{
    NoticeCode code = NoticeCode::chooseDevices;
    std::optional<juce::String> name;
};

enum class System { mac, windows };

struct SoundState
{
   #if JUCE_WINDOWS
    System system = System::windows;
   #else
    System system = System::mac;
   #endif
    DeviceChoice input;
    DeviceChoice output;
    std::vector<PluginOption> plugins;
    PluginChoice plugin;
    bool canListen = false;
    bool guitarOn = false;
    int volume = 50;
    int masterVolume = 100;
    int metronomeVolume = 50;
    int noteSpacing = 150;
    bool tracksPanelOpen = true;
    std::vector<Notice> notices;
};

struct AudioClockState
{
    double seconds = 0.0; // la hora de lo que se está oyendo
    double lead = 0.0; // con cuánta antelación hay que mandar las órdenes
    bool running = false; // hay una salida abierta
};

struct CountIn
{
    double beats = 0.0; // lo que falta: puede no ser entero
    double secondsPerBeat = 0.0;
    double total = 0.0; // la cuenta completa
};

struct SongNote
{
    double start = 0.0;
    double duration = 0.0;
    int key = 0;
    int velocity = 0;
    int program = 0;
};

struct SongClick
{
    double second = 0.0;
    bool strong = false;
};

struct SongTrack
{
    bool percussion = false;
    double gain = 1.0;
    std::vector<SongNote> notes;
};

struct Loop
{
    double from = 0.0;
    double to = 0.0;
};

struct Ready {};
struct SetInput { juce::String id; };
struct SetOutput { juce::String id; };
struct SetGuitarOn { bool on; };
struct SetVolume { int volume; };
struct SelectPlugin { std::optional<juce::String> id; };
struct OpenPluginWindow {};
struct SetTracksPanelOpen { bool open; };
struct ReportFrames { int frames; double milliseconds; int slowFrames; };
struct LoadSong { double duration; std::vector<SongTrack> tracks; std::vector<SongClick> clicks; };
struct SetTransport
{
    double startsAt; // en la hora del motor
    bool playing;
    double seconds; // punto de la canción en startsAt
    CountIn countIn;
    std::optional<Loop> loop;
    double speed; // 1 es el 100 %
};
struct SetMasterVolume { int volume; };
struct SetMetronomeVolume { int volume; };
struct SetMetronomeOn { bool on; };
struct SetTrackVolume { int track; int volume; };
struct SetTrackEnabled { int track; bool on; };
struct SetNoteSpacing { int spacing; };
struct SetTunerOpen { bool open; };
/** Lo que hay que comprobar al tocar. Sin notas, nada. `strings` son las cuerdas al aire. Lo que suena
    antes de la hora `since` no se comprueba. */
struct SetCheckedNotes { int target; std::vector<int> strings; std::vector<ExpectedNote> notes; double since; };

using SoundCommand = std::variant<Ready, SetInput, SetOutput, SetGuitarOn, SetVolume, SelectPlugin,
                                  OpenPluginWindow, SetTracksPanelOpen, ReportFrames, LoadSong, SetTransport,
                                  SetMasterVolume, SetMetronomeVolume, SetMetronomeOn, SetTrackVolume,
                                  SetTrackEnabled, SetNoteSpacing, SetCheckedNotes, SetTunerOpen>;

/** Los resultados de las notas que se pidieron con ese `target`. */
struct NoteMarks
{
    int target = 0;
    std::vector<Verdict> marks;
};

/** Lo que mide el afinador. Sin valor si no suena ninguna nota. */
struct TunerReading
{
    std::optional<double> hz;
};

juce::var toVar (const SoundState& state);
juce::var toVar (const AudioClockState& clock);
juce::var toVar (const NoteMarks& marks);
juce::var toVar (const TunerReading& reading);

// Sin valor si la orden no se conoce o no está bien formada.
std::optional<SoundCommand> parseCommand (const juce::var& message);
}
