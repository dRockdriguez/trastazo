#include "SoundProtocol.h"

#include <juce_audio_utils/juce_audio_utils.h>

#include <limits>
#include <optional>
#include <utility>
#include <variant>
#include <vector>

namespace
{
using namespace trastazo;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

juce::var readExample (const juce::String& name)
{
    return juce::JSON::parse (juce::File (TRASTAZO_PROTOCOL_DIR).getChildFile (name));
}

bool isNumber (const juce::var& value) { return value.isInt() || value.isInt64() || value.isDouble(); }

// juce::var compara los objetos por puntero: aquí se compara el contenido, sin
// importar el orden de los campos y sin confundir tipos (true no es 1).
bool sameJson (const juce::var& a, const juce::var& b)
{
    if (const auto* first = a.getDynamicObject())
    {
        const auto* second = b.getDynamicObject();
        if (second == nullptr || first->getProperties().size() != second->getProperties().size())
            return false;

        for (const auto& property : first->getProperties())
            if (! second->hasProperty (property.name)
                || ! sameJson (property.value, second->getProperty (property.name)))
                return false;

        return true;
    }

    if (const auto* first = a.getArray())
    {
        const auto* second = b.getArray();
        if (second == nullptr || first->size() != second->size())
            return false;

        for (int i = 0; i < first->size(); ++i)
            if (! sameJson (first->getReference (i), second->getReference (i)))
                return false;

        return true;
    }

    if (isNumber (a) && isNumber (b))
        return juce::exactlyEqual (static_cast<double> (a), static_cast<double> (b));

    return a.hasSameTypeAs (b) && a == b;
}

Option option (const char* id, const char* name)
{
    Option result;
    result.id = utf8 (id);
    result.name = utf8 (name);
    return result;
}

PluginOption pluginOption (const char* id, const char* name, const char* format)
{
    PluginOption result;
    result.id = utf8 (id);
    result.name = utf8 (name);
    result.format = utf8 (format);
    return result;
}

Notice notice (NoticeCode code, std::optional<juce::String> name = std::nullopt)
{
    Notice result;
    result.code = code;
    result.name = std::move (name);
    return result;
}

// Los números de los ejemplos se pueden comparar con ==: todos son exactos en binario.
bool same (double a, double b) { return juce::exactlyEqual (a, b); }

bool isCountIn (const CountIn& countIn, double beats, double secondsPerBeat, double total)
{
    return same (countIn.beats, beats) && same (countIn.secondsPerBeat, secondsPerBeat) && same (countIn.total, total);
}

bool isNote (const SongNote& note, double start, double duration, int key, int velocity, int program)
{
    return same (note.start, start) && same (note.duration, duration) && note.key == key && note.velocity == velocity
        && note.program == program;
}

bool isClick (const SongClick& click, double second, bool strong)
{
    return same (click.second, second) && click.strong == strong;
}

const char* const validSong = R"({"type":"loadSong","duration":24.5,
    "tracks":[{"percussion":false,"gain":0.75,"notes":[[0,0.5,40,95,27],[2.25,1.5,47,111,30]]}],
    "clicks":[[0,true],[0.5,false]]})";

const char* const validTransport = R"({"type":"setTransport","startsAt":1234.5,"playing":true,"seconds":8.25,
    "countIn":{"beats":2.5,"secondsPerBeat":0.5,"total":4},
    "loop":{"from":4,"to":10},"speed":0.75})";

SoundState exampleState()
{
    SoundState state;
    state.system = System::mac;
    state.inputKind = InputKind::audio;
    state.input.selected = option ("USB AUDIO  CODEC#1", "USB AUDIO  CODEC, entrada 2");
    state.input.connected = true;
    state.input.options = { option ("USB AUDIO  CODEC#0", "USB AUDIO  CODEC, entrada 1"),
                            option ("USB AUDIO  CODEC#1", "USB AUDIO  CODEC, entrada 2"),
                            option ("Micrófono del MacBook Pro#0", "Micrófono del MacBook Pro") };
    state.output.selected = option ("Interfaz desenchufada", "Interfaz desenchufada");
    state.output.connected = false;
    state.output.options = { option ("USB AUDIO  CODEC", "USB AUDIO  CODEC") };
    state.plugins = { pluginOption ("AudioUnit:Effects/aufx,tone,grid", "ToneGrid", "AudioUnit"),
                      pluginOption ("/Library/Audio/Plug-Ins/VST3/Neurontube.vst3", "Neurontube", "VST3") };
    state.plugin.selected = utf8 ("AudioUnit:Effects/aufx,tone,grid");
    state.plugin.status = PluginStatus::ready;
    state.canListen = false;
    state.listening = false;
    state.drums.selected = option ("TD-07", "TD-07");
    state.drums.connected = true;
    state.drums.options = { option ("TD-07", "TD-07") };
    state.drumLearning = Pad::midTom;
    state.volume = 50;
    state.masterVolume = 70;
    state.metronomeVolume = 20;
    state.noteSpacing = 180;
    state.tracksPanelOpen = true;
    state.notices = { notice (NoticeCode::chooseDevices),
                      notice (NoticeCode::chooseInput),
                      notice (NoticeCode::chooseOutput),
                      notice (NoticeCode::permissionDenied),
                      notice (NoticeCode::inputMissing, utf8 ("Interfaz de entrada")),
                      notice (NoticeCode::outputMissing, utf8 ("Interfaz desenchufada")),
                      notice (NoticeCode::deviceFailed, utf8 ("USB AUDIO  CODEC")),
                      notice (NoticeCode::feedbackRisk),
                      notice (NoticeCode::pluginMissing, utf8 ("ToneGrid")),
                      notice (NoticeCode::pluginFailed, utf8 ("Neurontube")),
                      notice (NoticeCode::pluginCrashed, utf8 ("ToneGrid")),
                      notice (NoticeCode::pluginNotEffect, utf8 ("Sintetizador")),
                      notice (NoticeCode::drumsFailed, utf8 ("TD-07")) };
    return state;
}

class SoundProtocolTests final : public juce::UnitTest
{
public:
    SoundProtocolTests() : juce::UnitTest ("SoundProtocol", "trastazo") {}

    void runTest() override
    {
        beginTest (utf8 ("El estado de ejemplo sale igual que en sound-state.json, con todos los avisos"));
        {
            const auto expected = readExample ("sound-state.json");
            expect (expected.isObject(), "No se ha podido leer sound-state.json");
            expectSameJson (toVar (exampleState()), expected);
        }

        beginTest (utf8 ("El reloj de ejemplo sale igual que en audio-clock.json, y sin aparato, parado y sin margen"));
        {
            const auto expected = readExample ("audio-clock.json");
            expect (expected.isObject(), "No se ha podido leer audio-clock.json");

            AudioClockState clock;
            clock.seconds = 1234.5;
            clock.lead = 0.046875;
            clock.running = true;
            expectSameJson (toVar (clock), expected);

            clock.lead = 0.0;
            clock.running = false;
            expectSameJson (toVar (clock), juce::JSON::parse (R"({"seconds":1234.5,"lead":0,"running":false})"));
        }

        beginTest (utf8 ("Sin nada elegido, los campos selected salen como null"));
        {
            auto state = exampleState();
            state.input.selected = std::nullopt;
            state.plugin.selected = std::nullopt;
            state.plugin.status = PluginStatus::none;

            auto expected = readExample ("sound-state.json");
            expected["input"].getDynamicObject()->setProperty ("selected", juce::var());
            expected["plugin"].getDynamicObject()->setProperty ("selected", juce::var());
            expected["plugin"].getDynamicObject()->setProperty ("status", "none");
            expectSameJson (toVar (state), expected);
        }

        beginTest (utf8 ("Textos según el sistema: el estado dice si la app está en Mac o en Windows"));
        {
            const std::vector<std::pair<System, juce::String>> systems {
                { System::mac, "mac" },
                { System::windows, "windows" }
            };

            for (const auto& [system, text] : systems)
            {
                auto state = exampleState();
                state.system = system;
                expectEquals (toVar (state)["system"].toString(), text);
            }
        }

        beginTest (utf8 ("Cada estado del plugin sale con su nombre"));
        {
            const std::vector<std::pair<PluginStatus, juce::String>> statuses {
                { PluginStatus::none, "none" },
                { PluginStatus::loading, "loading" },
                { PluginStatus::ready, "ready" },
                { PluginStatus::unavailable, "unavailable" }
            };

            for (const auto& [status, text] : statuses)
            {
                auto state = exampleState();
                state.plugin.status = status;
                expectEquals (toVar (state)["plugin"]["status"].toString(), text);
            }
        }

        beginTest (utf8 ("Se lee setCheckedNotes, con notas, acordes y vacío, como en checked-notes.json"));
        {
            const auto examples = readExample ("checked-notes.json");
            expectEquals (examples.size(), 2);
            const auto first = parseCommand (examples[0]);
            const auto* checked = first.has_value() ? std::get_if<SetCheckedNotes> (&*first) : nullptr;
            expect (checked != nullptr);
            if (checked != nullptr)
            {
                expectEquals (checked->target, 3);
                expect (same (checked->since, 1240.25));
                expect (checked->strings == std::vector<int> { 40, 45, 50, 55, 59, 64 });
                expectEquals (static_cast<int> (checked->notes.size()), 2);
                if (checked->notes.size() == 2)
                {
                    expect (same (checked->notes[0].start, 0.0) && checked->notes[0].keys == std::vector<int> { 40 });
                    expect (same (checked->notes[1].start, 2.25) && checked->notes[1].keys == std::vector<int> { 47, 52, 56 });
                }
            }
            const auto second = parseCommand (examples[1]);
            const auto* none = second.has_value() ? std::get_if<SetCheckedNotes> (&*second) : nullptr;
            expect (none != nullptr && none->target == 4 && same (none->since, 0.0) && none->strings.empty()
                    && none->notes.empty());
        }

        beginTest (utf8 ("setCheckedNotes mal formado se ignora"));
        for (const auto* text : { R"({"type":"setCheckedNotes","since":0,"strings":[],"notes":[]})",
                                  R"({"type":"setCheckedNotes","target":1,"strings":[],"notes":[]})",
                                  R"({"type":"setCheckedNotes","target":1,"since":"0","strings":[],"notes":[]})",
                                  R"({"type":"setCheckedNotes","target":-1,"since":0,"strings":[],"notes":[]})",
                                  R"({"type":"setCheckedNotes","target":1,"since":0,"notes":[]})",
                                  R"({"type":"setCheckedNotes","target":1,"since":0,"strings":[200],"notes":[]})",
                                  R"({"type":"setCheckedNotes","target":1,"since":0,"strings":[]})",
                                  R"({"type":"setCheckedNotes","target":1,"since":0,"strings":[],"notes":[[1]]})",
                                  R"({"type":"setCheckedNotes","target":1,"since":0,"strings":[],"notes":[[-1,[40]]]})",
                                  R"({"type":"setCheckedNotes","target":1,"since":0,"strings":[],"notes":[[1,40]]})",
                                  R"({"type":"setCheckedNotes","target":1,"since":0,"strings":[],"notes":[[1,["40"]]]})" })
            expect (! parseCommand (juce::JSON::parse (text)).has_value(), text);

        beginTest (utf8 ("noteMarks sale como en note-marks.json"));
        {
            const auto expected = readExample ("note-marks.json");
            expect (expected.isObject(), "No se ha podido leer note-marks.json");
            expectSameJson (toVar (NoteMarks { 3, { { 0, true }, { 1, false } }, { 2 } }), expected);
            expectSameJson (toVar (NoteMarks { 3, {}, {} }), juce::JSON::parse (R"({"target":3,"marks":[]})"));
        }

        beginTest (utf8 ("drumHit sale como en drum-hit.json, con la pieza del pad o ninguna"));
        {
            const auto expected = readExample ("drum-hit.json");
            expect (expected.size() == 2, "No se ha podido leer drum-hit.json");
            expectSameJson (toVar (DrumHit { 38, Pad::snare }), expected[0]);
            expectSameJson (toVar (DrumHit { 25, std::nullopt }), expected[1]);
        }

        beginTest (utf8 ("La entrada en uso sale como audio, midi o null"));
        {
            auto state = exampleState();
            state.inputKind = InputKind::midi;
            expectEquals (toVar (state)["inputKind"].toString(), juce::String ("midi"));
            state.inputKind = std::nullopt;
            expect (toVar (state)["inputKind"].isVoid());
        }

        beginTest (utf8 ("Sin batería elegida ni pieza por asignar salen como null"));
        {
            auto state = exampleState();
            state.drums.selected = std::nullopt;
            state.drumLearning = std::nullopt;

            auto expected = readExample ("sound-state.json");
            expected["drums"].getDynamicObject()->setProperty ("selected", juce::var());
            expected.getDynamicObject()->setProperty ("drumLearning", juce::var());
            expectSameJson (toVar (state), expected);
        }

        beginTest (utf8 ("Una orden de batería mal formada se ignora"));
        {
            for (const auto* type : { "setDrums", "setListening", "learnDrumPad", "setCheckedDrums" })
                expectIgnored (juce::String (R"({"type":")") + type + R"("})");

            expectIgnored (R"({"type":"setDrums","id":3})");
            expectIgnored (R"({"type":"setListening","on":"true"})");
            expectIgnored (R"({"type":"learnDrumPad","pad":"hiHat"})");
            expectIgnored (R"({"type":"learnDrumPad","pad":3})");

            const juce::String valid = R"({"type":"setCheckedDrums","target":4,"since":2.5,"notes":[[1,"kick"]]})";
            expectEveryFieldNeeded (valid, {});
            expectIgnoredWith (valid, { "notes", 0, 1 }, "hiHatOpen");
            expectIgnoredWith (valid, { "notes", 0, 1 }, 36);
            expectIgnoredWith (valid, { "notes", 0, 0 }, -1);
            expectIgnoredWith (valid, { "notes", 0 }, juce::Array<juce::var> { 1 });
        }

        beginTest (utf8 ("tunerReading sale como en tuner-reading.json, y sin nota, con hz null"));
        {
            const auto expected = readExample ("tuner-reading.json");
            expect (expected.isObject(), "No se ha podido leer tuner-reading.json");
            expectSameJson (toVar (TunerReading { 82.41 }), expected);
            expectSameJson (toVar (TunerReading {}), juce::JSON::parse (R"({"hz":null})"));
        }

        beginTest (utf8 ("Un setTunerOpen mal formado se ignora"));
        {
            for (const auto* command : { R"({"type":"setTunerOpen"})", R"({"type":"setTunerOpen","open":1})",
                                         R"({"type":"setTunerOpen","open":"true"})", R"({"type":"setTunerOpen","open":null})" })
                expectIgnored (command);
        }

        beginTest (utf8 ("Se leen todas las órdenes de sound-commands.json"));
        {
            const auto commands = readExample ("sound-commands.json");
            expectEquals (commands.size(), 27);

            if (commands.size() == 27)
            {
                expectCommand<Ready> (commands[0], [] (const auto&) { return true; });
                expectCommand<SetInput> (commands[1], [] (const auto& c) { return c.id == "USB AUDIO  CODEC#1"; });
                expectCommand<SetOutput> (commands[2], [] (const auto& c) { return c.id == "USB AUDIO  CODEC"; });
                expectCommand<SetListening> (commands[3], [] (const auto& c) { return c.on; });
                expectCommand<SetListening> (commands[4], [] (const auto& c) { return ! c.on; });
                expectCommand<SetVolume> (commands[5], [] (const auto& c) { return c.volume == 80; });
                expectCommand<SelectPlugin> (commands[6], [] (const auto& c)
                                             { return c.id.has_value() && *c.id == "AudioUnit:Effects/aufx,tone,grid"; });
                expectCommand<SelectPlugin> (commands[7], [] (const auto& c) { return ! c.id.has_value(); });
                expectCommand<OpenPluginWindow> (commands[8], [] (const auto&) { return true; });
                expectCommand<SetTracksPanelOpen> (commands[9], [] (const auto& c) { return ! c.open; });
                expectCommand<ReportFrames> (commands[10], [] (const auto& c)
                                             { return c.frames == 118
                                                   && juce::approximatelyEqual (static_cast<double> (c.milliseconds), 1000.5)
                                                   && c.slowFrames == 2; });
                expectCommand<LoadSong> (commands[11], [] (const auto& c)
                                         {
                                             return same (c.duration, 24.5) && c.tracks.size() == 3
                                                 && ! c.tracks[0].percussion
                                                 && same (c.tracks[0].gain, 0.75) && c.tracks[0].notes.size() == 2
                                                 && isNote (c.tracks[0].notes[0], 0.0, 0.5, 40, 95, 27)
                                                 && isNote (c.tracks[0].notes[1], 2.25, 1.5, 47, 111, 30)
                                                 && c.tracks[1].percussion
                                                 && same (c.tracks[1].gain, 1.0) && c.tracks[1].notes.size() == 1
                                                 && isNote (c.tracks[1].notes[0], 0.5, 0.25, 38, 127, 0)
                                                 && ! c.tracks[2].percussion
                                                 && same (c.tracks[2].gain, 0.5) && c.tracks[2].notes.empty()
                                                 && c.clicks.size() == 3 && isClick (c.clicks[0], 0.0, true)
                                                 && isClick (c.clicks[1], 0.5, false) && isClick (c.clicks[2], 1.0, false);
                                         });
                expectCommand<SetTransport> (commands[12], [] (const auto& c)
                                             {
                                                 return same (c.startsAt, 1234.5) && c.playing && same (c.seconds, 8.25)
                                                     && isCountIn (c.countIn, 2.5, 0.5, 4.0) && c.loop.has_value()
                                                     && same (c.loop->from, 4.0) && same (c.loop->to, 10.0)
                                                     && same (c.speed, 0.75);
                                             });
                expectCommand<SetTransport> (commands[13], [] (const auto& c)
                                             {
                                                 return same (c.startsAt, 1240.25) && ! c.playing && same (c.seconds, 9.0)
                                                     && isCountIn (c.countIn, 0.0, 0.0, 0.0) && ! c.loop.has_value()
                                                     && same (c.speed, 1.0);
                                             });
                expectCommand<SetMasterVolume> (commands[14], [] (const auto& c) { return c.volume == 70; });
                expectCommand<SetMetronomeVolume> (commands[15], [] (const auto& c) { return c.volume == 20; });
                expectCommand<SetMetronomeOn> (commands[16], [] (const auto& c) { return ! c.on; });
                expectCommand<SetTrackVolume> (commands[17], [] (const auto& c) { return c.track == 2 && c.volume == 30; });
                expectCommand<SetTrackEnabled> (commands[18], [] (const auto& c) { return c.track == 1 && ! c.on; });
                expectCommand<SetNoteSpacing> (commands[19], [] (const auto& c) { return c.spacing == 180; });
                expectCommand<SetTunerOpen> (commands[20], [] (const auto& c) { return c.open; });
                expectCommand<SetTunerOpen> (commands[21], [] (const auto& c) { return ! c.open; });
                expectCommand<SetDrums> (commands[22], [] (const auto& c) { return c.id == "TD-07"; });
                expectCommand<LearnDrumPad> (commands[23], [] (const auto& c) { return c.pad == Pad::midTom; });
                expectCommand<LearnDrumPad> (commands[24], [] (const auto& c) { return ! c.pad.has_value(); });
                expectCommand<ResetDrumPads> (commands[25], [] (const auto&) { return true; });
                expectCommand<SetCheckedDrums> (commands[26], [] (const auto& c)
                                                {
                                                    const auto is = [&] (std::size_t i, double start, Piece piece)
                                                    {
                                                        return same (c.notes[i].start, start) && c.notes[i].piece == piece;
                                                    };
                                                    return c.target == 4 && same (c.since, 2.5) && c.notes.size() == 4
                                                        && is (0, 1.0, Piece::kick) && is (1, 1.0, Piece::snare)
                                                        && is (2, 1.5, Piece::hiHat) && is (3, 2.0, Piece::hiHatPedal);
                                                });
            }
        }

        beginTest (utf8 ("Se leen los estados de transport-cases.json"));
        {
            const auto cases = readExample ("transport-cases.json");
            expect (cases.size() > 0, "No se ha podido leer transport-cases.json");

            for (int i = 0; i < cases.size(); ++i)
                expectCommand<SetTransport> (cases[i]["transport"], [] (const auto&) { return true; });
        }

        beginTest (utf8 ("Un volumen fuera de 0 a 100 se ajusta al extremo"));
        {
            expectCommand<SetVolume> (juce::JSON::parse (R"({"type":"setVolume","volume":150})"),
                                      [] (const auto& c) { return c.volume == 100; });
            expectCommand<SetVolume> (juce::JSON::parse (R"({"type":"setVolume","volume":-5})"),
                                      [] (const auto& c) { return c.volume == 0; });
            expectVolumeLimits<SetMasterVolume> (R"({"type":"setMasterVolume","volume":50})");
            expectVolumeLimits<SetMetronomeVolume> (R"({"type":"setMetronomeVolume","volume":50})");
            expectVolumeLimits<SetTrackVolume> (R"({"type":"setTrackVolume","track":2,"volume":50})");
        }

        beginTest (utf8 ("Una separación fuera de 100 a 200 se ajusta al extremo"));
        {
            expectCommand<SetNoteSpacing> (juce::JSON::parse (R"({"type":"setNoteSpacing","spacing":90})"),
                                           [] (const auto& c) { return c.spacing == 100; });
            expectCommand<SetNoteSpacing> (juce::JSON::parse (R"({"type":"setNoteSpacing","spacing":250})"),
                                           [] (const auto& c) { return c.spacing == 200; });
        }

        beginTest (utf8 ("Una orden desconocida se ignora"));
        {
            expectIgnored (R"({"type":"explode"})");
            expectIgnored (R"({"type":"Ready"})");
            expectIgnored (R"({"type":7})");
            expectIgnored (R"({"id":"USB AUDIO  CODEC"})");
            expectIgnored (R"([{"type":"ready"}])");
            expect (! parseCommand (juce::var()).has_value(), "null");
            expect (! parseCommand (juce::var ("ready")).has_value(), "texto suelto");
        }

        beginTest (utf8 ("Una orden con campos que faltan se ignora"));
        {
            for (const auto* type : { "setInput", "setOutput", "setListening", "setVolume",
                                      "selectPlugin", "setTracksPanelOpen", "reportFrames" })
                expectIgnored (juce::String (R"({"type":")") + type + R"("})");

            expectIgnored (R"({"type":"reportFrames","milliseconds":1000.5,"slowFrames":2})");
            expectIgnored (R"({"type":"reportFrames","frames":118,"slowFrames":2})");
            expectIgnored (R"({"type":"reportFrames","frames":118,"milliseconds":1000.5})");
        }

        beginTest (utf8 ("Una orden con un campo de otro tipo se ignora"));
        {
            expectIgnored (R"({"type":"setInput","id":3})");
            expectIgnored (R"({"type":"setInput","id":null})");
            expectIgnored (R"({"type":"setOutput","id":true})");
            expectIgnored (R"({"type":"setOutput","id":null})");
            expectIgnored (R"({"type":"setListening","on":1})");
            expectIgnored (R"({"type":"setListening","on":"true"})");
            expectIgnored (R"({"type":"setVolume","volume":"80"})");
            expectIgnored (R"({"type":"setVolume","volume":true})");
            expectIgnored (R"({"type":"setVolume","volume":null})");
            expectIgnored (R"({"type":"selectPlugin","id":3})");
            expectIgnored (R"({"type":"setTracksPanelOpen","open":0})");
            expectIgnored (R"({"type":"reportFrames","frames":"118","milliseconds":1000.5,"slowFrames":2})");
            expectIgnored (R"({"type":"reportFrames","frames":118,"milliseconds":"1000.5","slowFrames":2})");
            expectIgnored (R"({"type":"reportFrames","frames":118,"milliseconds":1000.5,"slowFrames":true})");
        }

        beginTest (utf8 ("Una orden de volumen, metrónomo o pista mal formada se ignora"));
        {
            for (const auto* json : { R"({"type":"setMasterVolume","volume":70})",
                                      R"({"type":"setMetronomeVolume","volume":20})",
                                      R"({"type":"setMetronomeOn","on":false})",
                                      R"({"type":"setTrackVolume","track":2,"volume":30})",
                                      R"({"type":"setTrackEnabled","track":1,"on":false})" })
                expectEveryFieldNeeded (json, {});

            expectIgnored (R"({"type":"setMetronomeOn","on":1})");
            expectIgnored (R"({"type":"setTrackEnabled","track":1,"on":0})");
            expectIgnored (R"({"type":"setTrackVolume","track":-1,"volume":30})");
            expectIgnored (R"({"type":"setTrackEnabled","track":-1,"on":true})");
        }

        beginTest (utf8 ("Una orden de separación sin un número se ignora"));
        {
            expectEveryFieldNeeded (R"({"type":"setNoteSpacing","spacing":180})", {});
            for (const auto* spacing : { R"("180")", "true", "null", "[]" })
                expectIgnored (juce::String (R"({"type":"setNoteSpacing","spacing":)") + spacing + "}");
        }

        beginTest (utf8 ("Un setTransport mal formado se ignora entero"));
        {
            expectEveryFieldNeeded (validTransport, {});
            expectEveryFieldNeeded (validTransport, { "countIn" });
            expectEveryFieldNeeded (validTransport, { "loop" });

            // Sin trozo, loop es null; la cuenta va siempre.
            expectIgnoredWith (validTransport, { "countIn" }, juce::var());
            expectIgnoredWith (validTransport, { "playing" }, 1);
        }

        beginTest (utf8 ("Un loadSong mal formado se ignora entero, aunque solo falle una nota o un clic"));
        {
            expectEveryFieldNeeded (validSong, {});
            expectEveryFieldNeeded (validSong, { "tracks", 0 });
            expectIgnoredWith (validSong, { "tracks", 0, "percussion" }, 0);

            for (const auto* note : { "[2.25,1.5,47,111]", "[2.25,1.5,47,111,30,0]", "[2.25,1.5,\"47\",111,30]",
                                      "[2.25,null,47,111,30]", "[2.25,1.5,47,111,\"30\"]", "[2.25,1.5,47,111,null]",
                                      "[]", "{}", "null", "7" })
                expectIgnoredWith (validSong, { "tracks", 0, "notes", 1 }, juce::JSON::parse (note));

            for (const auto* click : { "[0.5]", "[0.5,false,0]", "[0.5,0]", "[\"0.5\",false]", "[]", "{}", "null", "7" })
                expectIgnoredWith (validSong, { "clicks", 1 }, juce::JSON::parse (click));

            const auto nan = std::numeric_limits<double>::quiet_NaN();
            for (int i = 0; i < 5; ++i)
                expectIgnoredWith (validSong, { "tracks", 0, "notes", 1, i }, nan);
            expectIgnoredWith (validSong, { "clicks", 1, 0 }, nan);
        }

        beginTest (utf8 ("Un setTransport con valores imposibles se ignora entero"));
        {
            const auto infinity = std::numeric_limits<double>::infinity();

            for (const auto speed : { 0.0, -1.0, infinity })
                expectIgnoredWith (validTransport, { "speed" }, speed);

            for (const auto& path : { Path { "seconds" }, Path { "countIn", "beats" }, Path { "countIn", "secondsPerBeat" },
                                      Path { "countIn", "total" }, Path { "loop", "from" }, Path { "loop", "to" } })
                for (const auto value : { -1.0, infinity })
                    expectIgnoredWith (validTransport, path, value);

            expectIgnoredWith (validTransport, { "startsAt" }, infinity);
            expectIgnoredWith (validTransport, { "countIn", "secondsPerBeat" }, 0.0);

            // El trozo empieza en 4.
            expectIgnoredWith (validTransport, { "loop", "to" }, 4.0);
            expectIgnoredWith (validTransport, { "loop", "to" }, 3.0);
        }

        beginTest (utf8 ("La hora de un setTransport puede ser negativa"));
        {
            auto message = juce::JSON::parse (validTransport);
            message.getDynamicObject()->setProperty ("startsAt", -2.5);
            expectCommand<SetTransport> (message, [] (const auto& c) { return same (c.startsAt, -2.5); });
        }

        beginTest (utf8 ("Un loadSong con valores imposibles se ignora entero"));
        {
            const auto infinity = std::numeric_limits<double>::infinity();

            for (const auto& path : { Path { "duration" }, Path { "tracks", 0, "gain" }, Path { "tracks", 0, "notes", 1, 0 },
                                      Path { "tracks", 0, "notes", 1, 1 }, Path { "clicks", 1, 0 } })
                for (const auto value : { -1.0, infinity })
                    expectIgnoredWith (validSong, path, value);

            for (const auto& path : { Path { "tracks", 0, "notes", 1, 2 }, Path { "tracks", 0, "notes", 1, 3 },
                                      Path { "tracks", 0, "notes", 1, 4 } })
                for (const auto value : { -1, 128 })
                    expectIgnoredWith (validSong, path, value);
        }

        beginTest (utf8 ("Una orden con un número que no es un número (NaN) se ignora"));
        {
            // JSON no puede escribir NaN: se pone a mano en una orden válida.
            expectIgnoredWithNaN (R"({"type":"setVolume","volume":80})", "volume");

            for (const auto* field : { "frames", "milliseconds", "slowFrames" })
                expectIgnoredWithNaN (R"({"type":"reportFrames","frames":118,"milliseconds":1000.5,"slowFrames":2})", field);
        }
    }

private:
    void expectSameJson (const juce::var& actual, const juce::var& expected)
    {
        expect (sameJson (actual, expected),
                "Sale:\n" + juce::JSON::toString (actual) + "\nSe esperaba:\n" + juce::JSON::toString (expected));
    }

    template <typename Command, typename Check>
    void expectCommand (const juce::var& message, Check&& hasExpectedFields)
    {
        const auto text = juce::JSON::toString (message, true);
        const auto command = parseCommand (message);
        expect (command.has_value(), "Se ha ignorado: " + text);

        if (! command.has_value())
            return;

        const auto* parsed = std::get_if<Command> (&*command);
        expect (parsed != nullptr, utf8 ("Se ha leído como otra orden: ") + text);

        if (parsed != nullptr)
            expect (hasExpectedFields (*parsed), "Campos distintos de los de: " + text);
    }

    template <typename Command>
    void expectVolumeLimits (const juce::String& json)
    {
        auto message = juce::JSON::parse (json);
        message.getDynamicObject()->setProperty ("volume", 150);
        expectCommand<Command> (message, [] (const auto& c) { return c.volume == 100; });
        message.getDynamicObject()->setProperty ("volume", -5);
        expectCommand<Command> (message, [] (const auto& c) { return c.volume == 0; });
    }

    // Un sitio dentro del mensaje: nombres de campo y posiciones de lista.
    using Path = std::vector<juce::var>;

    static juce::var valueAt (juce::var value, const Path& path)
    {
        for (const auto& step : path)
        {
            const juce::var next = step.isInt() ? value[static_cast<int> (step)]
                                                : value[juce::Identifier (step.toString())];
            value = next;
        }

        return value;
    }

    // El mensaje es válido y deja de serlo al poner ese valor en ese sitio.
    void expectIgnoredWith (const juce::String& json, Path path, const juce::var& replacement)
    {
        const auto message = juce::JSON::parse (json);
        expect (parseCommand (message).has_value(), utf8 ("Antes de estropearla debe ser válida: ") + json);

        const auto last = path.back();
        path.pop_back();
        auto parent = valueAt (message, path);

        if (last.isInt())
            parent.getArray()->set (static_cast<int> (last), replacement);
        else
            parent.getDynamicObject()->setProperty (last.toString(), replacement);

        expect (! parseCommand (message).has_value(), "No se ha ignorado: " + juce::JSON::toString (message, true));
    }

    // Se ignora si a ese objeto le falta cualquiera de sus campos, o si es de otro tipo o NaN.
    void expectEveryFieldNeeded (const juce::String& json, const Path& path)
    {
        const auto original = valueAt (juce::JSON::parse (json), path);
        expect (original.isObject(), utf8 ("El test no encuentra el objeto en: ") + json);
        if (! original.isObject())
            return;

        for (const auto& property : original.getDynamicObject()->getProperties())
        {
            const auto message = juce::JSON::parse (json);
            valueAt (message, path).getDynamicObject()->removeProperty (property.name);
            expect (! parseCommand (message).has_value(),
                    "No se ha ignorado sin " + property.name.toString() + ": " + juce::JSON::toString (message, true));

            auto field = path;
            field.push_back (property.name.toString());
            expectIgnoredWith (json, field, "texto");
            if (isNumber (property.value))
                expectIgnoredWith (json, field, std::numeric_limits<double>::quiet_NaN());
        }
    }

    void expectIgnored (const juce::String& json)
    {
        const auto message = juce::JSON::parse (json);
        expect (! message.isVoid(), utf8 ("El JSON del test no es válido: ") + json);
        expect (! parseCommand (message).has_value(), "No se ha ignorado: " + json);
    }

    void expectIgnoredWithNaN (const juce::String& json, const char* field)
    {
        auto message = juce::JSON::parse (json);
        expect (parseCommand (message).has_value(), utf8 ("Antes de poner NaN debe ser válida: ") + json);
        message.getDynamicObject()->setProperty (field, std::numeric_limits<double>::quiet_NaN());
        expect (! parseCommand (message).has_value(), juce::String ("No se ha ignorado NaN en ") + field);
    }
};

SoundProtocolTests soundProtocolTests;
}
