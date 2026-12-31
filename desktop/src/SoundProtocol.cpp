#include "SoundProtocol.h"

#include "JsonValues.h"

#include <utility>

namespace trastazo
{
namespace
{
juce::String toString (System system)
{
    switch (system)
    {
        case System::mac:     return "mac";
        case System::windows: return "windows";
    }

    jassertfalse;
    return {};
}

juce::String toString (PluginStatus status)
{
    switch (status)
    {
        case PluginStatus::none:        return "none";
        case PluginStatus::loading:     return "loading";
        case PluginStatus::ready:       return "ready";
        case PluginStatus::unavailable: return "unavailable";
    }

    jassertfalse;
    return {};
}

juce::String toString (NoticeCode code)
{
    switch (code)
    {
        case NoticeCode::chooseDevices:    return "chooseDevices";
        case NoticeCode::chooseInput:      return "chooseInput";
        case NoticeCode::chooseOutput:     return "chooseOutput";
        case NoticeCode::permissionDenied: return "permissionDenied";
        case NoticeCode::inputMissing:     return "inputMissing";
        case NoticeCode::outputMissing:    return "outputMissing";
        case NoticeCode::deviceFailed:     return "deviceFailed";
        case NoticeCode::feedbackRisk:     return "feedbackRisk";
        case NoticeCode::pluginMissing:    return "pluginMissing";
        case NoticeCode::pluginFailed:     return "pluginFailed";
        case NoticeCode::pluginCrashed:    return "pluginCrashed";
        case NoticeCode::pluginNotEffect:  return "pluginNotEffect";
        case NoticeCode::drumsMissing:     return "drumsMissing";
        case NoticeCode::drumsFailed:      return "drumsFailed";
    }

    jassertfalse;
    return {};
}

juce::var toVar (const Option& option)
{
    return makeObject ({ { "id", option.id }, { "name", option.name } });
}

juce::var toVar (const PluginOption& option)
{
    return makeObject ({ { "id", option.id }, { "name", option.name }, { "format", option.format } });
}

juce::var toVar (const Notice& notice)
{
    auto result = makeObject ({ { "code", toString (notice.code) } });
    if (notice.name.has_value())
        result.getDynamicObject()->setProperty ("name", *notice.name);

    return result;
}

template <typename Item>
juce::var toVar (const std::vector<Item>& items)
{
    juce::Array<juce::var> result;
    for (const auto& item : items)
        result.add (toVar (item));

    return result;
}

juce::var toVar (const DeviceChoice& choice)
{
    return makeObject ({ { "selected", choice.selected.has_value() ? toVar (*choice.selected) : juce::var() },
                         { "connected", choice.connected },
                         { "options", toVar (choice.options) } });
}

juce::var toVar (const PluginChoice& choice)
{
    return makeObject ({ { "selected", choice.selected.has_value() ? juce::var (*choice.selected) : juce::var() },
                         { "status", toString (choice.status) } });
}

juce::var toVar (const std::optional<Pad>& pad)
{
    return pad.has_value() ? juce::var (juce::String (std::string (nameOf (*pad)))) : juce::var();
}

std::optional<int> readVolume (const juce::var& value) { return readWithin (value, 0, 100); }

// Tono, intensidad o programa: de 0 a 127.
std::optional<int> readMidiValue (const juce::var& value)
{
    const auto number = readMeasure (value);
    return number.has_value() && *number <= 127.0 ? readCount (value) : std::nullopt;
}

// Sin valor si no es una lista o si falla cualquiera de sus elementos.
template <typename Item>
std::optional<std::vector<Item>> readList (const juce::var& value, std::optional<Item> (*readItem) (const juce::var&))
{
    const auto* items = value.getArray();
    if (items == nullptr)
        return std::nullopt;

    std::vector<Item> result;
    result.reserve (static_cast<size_t> (items->size()));
    for (const auto& item : *items)
    {
        auto read = readItem (item);
        if (! read.has_value())
            return std::nullopt;

        result.push_back (std::move (*read));
    }

    return result;
}

std::optional<SongNote> readNote (const juce::var& value)
{
    if (! value.isArray() || value.size() != 5)
        return std::nullopt;

    const auto start = readMeasure (value[0]);
    const auto duration = readMeasure (value[1]);
    const auto key = readMidiValue (value[2]);
    const auto velocity = readMidiValue (value[3]);
    const auto program = readMidiValue (value[4]);
    if (! (start.has_value() && duration.has_value() && key.has_value() && velocity.has_value() && program.has_value()))
        return std::nullopt;

    return SongNote { *start, *duration, *key, *velocity, *program };
}

std::optional<SongClick> readClick (const juce::var& value)
{
    if (! value.isArray() || value.size() != 2)
        return std::nullopt;

    const auto second = readMeasure (value[0]);
    const auto strong = readBool (value[1]);
    if (! (second.has_value() && strong.has_value()))
        return std::nullopt;

    return SongClick { *second, *strong };
}

std::optional<SongTrack> readTrack (const juce::var& value)
{
    const auto percussion = readBool (value["percussion"]);
    const auto gain = readMeasure (value["gain"]);
    auto notes = readList<SongNote> (value["notes"], readNote);
    if (! (percussion.has_value() && gain.has_value() && notes.has_value()))
        return std::nullopt;

    return SongTrack { *percussion, *gain, std::move (*notes) };
}

std::optional<CountIn> readCountIn (const juce::var& value)
{
    const auto beats = readMeasure (value["beats"]);
    const auto secondsPerBeat = readMeasure (value["secondsPerBeat"]);
    const auto total = readMeasure (value["total"]);
    if (! (beats.has_value() && secondsPerBeat.has_value() && total.has_value()))
        return std::nullopt;

    if (*beats > 0.0 && *secondsPerBeat <= 0.0)
        return std::nullopt;

    return CountIn { *beats, *secondsPerBeat, *total };
}

std::optional<Loop> readLoop (const juce::var& value)
{
    const auto from = readMeasure (value["from"]);
    const auto to = readMeasure (value["to"]);
    if (! (from.has_value() && to.has_value()) || *to <= *from)
        return std::nullopt;

    return Loop { *from, *to };
}

std::optional<SoundCommand> readLoadSong (const juce::var& message)
{
    const auto duration = readMeasure (message["duration"]);
    auto tracks = readList<SongTrack> (message["tracks"], readTrack);
    auto clicks = readList<SongClick> (message["clicks"], readClick);
    if (! (duration.has_value() && tracks.has_value() && clicks.has_value()))
        return std::nullopt;

    return LoadSong { *duration, std::move (*tracks), std::move (*clicks) };
}

std::optional<SoundCommand> readSetTransport (const juce::var& message)
{
    const auto startsAt = readNumber (message["startsAt"]);
    const auto playing = readBool (message["playing"]);
    const auto seconds = readMeasure (message["seconds"]);
    const auto countIn = readCountIn (message["countIn"]);
    const auto loop = readLoop (message["loop"]);
    const auto speed = readMeasure (message["speed"]);
    if (! (startsAt.has_value() && playing.has_value() && seconds.has_value() && countIn.has_value() && speed.has_value())
        || *speed <= 0.0)
        return std::nullopt;

    // null es sin trozo; si falta el campo, la orden no vale.
    const auto hasNoLoop = message.hasProperty ("loop") && message["loop"].isVoid();
    if (! loop.has_value() && ! hasNoLoop)
        return std::nullopt;

    return SetTransport { *startsAt, *playing, *seconds, *countIn, loop, *speed };
}

std::optional<ExpectedNote> readExpectedNote (const juce::var& value)
{
    if (! value.isArray() || value.size() != 2)
        return std::nullopt;

    const auto start = readMeasure (value[0]);
    auto keys = readList<int> (value[1], readMidiValue);
    if (! (start.has_value() && keys.has_value()))
        return std::nullopt;

    return ExpectedNote { *start, std::move (*keys) };
}

std::optional<SoundCommand> readSetCheckedNotes (const juce::var& message)
{
    const auto target = readCount (message["target"]);
    const auto since = readNumber (message["since"]);
    auto strings = readList<int> (message["strings"], readMidiValue);
    auto notes = readList<ExpectedNote> (message["notes"], readExpectedNote);
    if (! (target.has_value() && since.has_value() && strings.has_value() && notes.has_value()))
        return std::nullopt;

    return SetCheckedNotes { *target, std::move (*strings), std::move (*notes), *since };
}

std::optional<ExpectedHit> readExpectedHit (const juce::var& value)
{
    if (! value.isArray() || value.size() != 2)
        return std::nullopt;

    const auto start = readMeasure (value[0]);
    const auto name = readString (value[1]);
    const auto piece = name.has_value() ? pieceNamed (name->toStdString()) : std::nullopt;
    if (! (start.has_value() && piece.has_value()))
        return std::nullopt;

    return ExpectedHit { *start, *piece };
}

std::optional<SoundCommand> readSetCheckedDrums (const juce::var& message)
{
    const auto target = readCount (message["target"]);
    const auto since = readNumber (message["since"]);
    auto notes = readList<ExpectedHit> (message["notes"], readExpectedHit);
    if (! (target.has_value() && since.has_value() && notes.has_value()))
        return std::nullopt;

    return SetCheckedDrums { *target, std::move (*notes), *since };
}

std::optional<SoundCommand> readLearnDrumPad (const juce::var& message)
{
    // null cancela; si falta el campo, la orden no vale.
    if (message.hasProperty ("pad") && message["pad"].isVoid())
        return LearnDrumPad { std::nullopt };

    const auto name = readString (message["pad"]);
    const auto pad = name.has_value() ? padNamed (name->toStdString()) : std::nullopt;
    return pad.has_value() ? std::optional<SoundCommand> (LearnDrumPad { pad }) : std::nullopt;
}
}

juce::var toVar (const SoundState& state)
{
    return makeObject ({ { "system", toString (state.system) },
                         { "input", toVar (state.input) },
                         { "output", toVar (state.output) },
                         { "plugins", toVar (state.plugins) },
                         { "plugin", toVar (state.plugin) },
                         { "canListen", state.canListen },
                         { "guitarOn", state.guitarOn },
                         { "drums", toVar (state.drums) },
                         { "drumsOn", state.drumsOn },
                         { "drumLearning", toVar (state.drumLearning) },
                         { "volume", state.volume },
                         { "masterVolume", state.masterVolume },
                         { "metronomeVolume", state.metronomeVolume },
                         { "noteSpacing", state.noteSpacing },
                         { "tracksPanelOpen", state.tracksPanelOpen },
                         { "notices", toVar (state.notices) } });
}

juce::var toVar (const AudioClockState& clock)
{
    return makeObject ({ { "seconds", clock.seconds }, { "lead", clock.lead }, { "running", clock.running } });
}

juce::var toVar (const NoteMarks& notes)
{
    juce::Array<juce::var> marks;
    for (const auto& verdict : notes.marks)
        marks.add (juce::Array<juce::var> { verdict.index, verdict.hit });

    auto result = makeObject ({ { "target", notes.target }, { "marks", marks } });
    if (! notes.early.empty())
    {
        juce::Array<juce::var> early;
        for (const auto index : notes.early)
            early.add (index);
        result.getDynamicObject()->setProperty ("early", early);
    }
    return result;
}

juce::var toVar (const TunerReading& reading)
{
    return makeObject ({ { "hz", reading.hz.has_value() ? juce::var (*reading.hz) : juce::var() } });
}

juce::var toVar (const DrumHit& hit)
{
    return makeObject ({ { "note", hit.note }, { "pad", toVar (hit.pad) } });
}

std::optional<SoundCommand> parseCommand (const juce::var& message)
{
    const auto type = readString (message["type"]);
    if (! type.has_value())
        return std::nullopt;

    if (*type == "ready")
        return Ready {};

    if (*type == "openPluginWindow")
        return OpenPluginWindow {};

    if (*type == "resetDrumPads")
        return ResetDrumPads {};

    if (*type == "setDrums")
    {
        if (const auto id = readString (message["id"]))
            return SetDrums { *id };
    }
    else if (*type == "setDrumsOn")
    {
        if (const auto on = readBool (message["on"]))
            return SetDrumsOn { *on };
    }
    else if (*type == "learnDrumPad")
    {
        return readLearnDrumPad (message);
    }
    else if (*type == "setCheckedDrums")
    {
        return readSetCheckedDrums (message);
    }
    else if (*type == "setInput")
    {
        if (const auto id = readString (message["id"]))
            return SetInput { *id };
    }
    else if (*type == "setOutput")
    {
        if (const auto id = readString (message["id"]))
            return SetOutput { *id };
    }
    else if (*type == "setGuitarOn")
    {
        if (const auto on = readBool (message["on"]))
            return SetGuitarOn { *on };
    }
    else if (*type == "setVolume")
    {
        if (const auto volume = readVolume (message["volume"]))
            return SetVolume { *volume };
    }
    else if (*type == "selectPlugin")
    {
        if (const auto id = readString (message["id"]))
            return SelectPlugin { *id };

        // null quita el plugin; si falta el campo, la orden no vale.
        if (message.hasProperty ("id") && message["id"].isVoid())
            return SelectPlugin { std::nullopt };
    }
    else if (*type == "setTracksPanelOpen")
    {
        if (const auto open = readBool (message["open"]))
            return SetTracksPanelOpen { *open };
    }
    else if (*type == "reportFrames")
    {
        const auto frames = readCount (message["frames"]);
        const auto milliseconds = readMeasure (message["milliseconds"]);
        const auto slowFrames = readCount (message["slowFrames"]);

        if (frames.has_value() && milliseconds.has_value() && slowFrames.has_value())
            return ReportFrames { *frames, *milliseconds, *slowFrames };
    }
    else if (*type == "setCheckedNotes")
    {
        return readSetCheckedNotes (message);
    }
    else if (*type == "loadSong")
    {
        return readLoadSong (message);
    }
    else if (*type == "setTransport")
    {
        return readSetTransport (message);
    }
    else if (*type == "setMasterVolume")
    {
        if (const auto volume = readVolume (message["volume"]))
            return SetMasterVolume { *volume };
    }
    else if (*type == "setMetronomeVolume")
    {
        if (const auto volume = readVolume (message["volume"]))
            return SetMetronomeVolume { *volume };
    }
    else if (*type == "setMetronomeOn")
    {
        if (const auto on = readBool (message["on"]))
            return SetMetronomeOn { *on };
    }
    else if (*type == "setTrackVolume")
    {
        const auto track = readCount (message["track"]);
        const auto volume = readVolume (message["volume"]);

        if (track.has_value() && volume.has_value())
            return SetTrackVolume { *track, *volume };
    }
    else if (*type == "setTrackEnabled")
    {
        const auto track = readCount (message["track"]);
        const auto on = readBool (message["on"]);

        if (track.has_value() && on.has_value())
            return SetTrackEnabled { *track, *on };
    }
    else if (*type == "setNoteSpacing")
    {
        if (const auto spacing = readWithin (message["spacing"], 100, 200))
            return SetNoteSpacing { *spacing };
    }
    else if (*type == "setTunerOpen")
    {
        if (const auto open = readBool (message["open"]))
            return SetTunerOpen { *open };
    }

    return std::nullopt;
}
}
