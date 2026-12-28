#pragma once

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

struct SoundState
{
    DeviceChoice input;
    DeviceChoice output;
    std::vector<PluginOption> plugins;
    PluginChoice plugin;
    bool canListen = false;
    bool guitarOn = false;
    int volume = 50;
    bool tracksPanelOpen = true;
    std::vector<Notice> notices;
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

using SoundCommand = std::variant<Ready, SetInput, SetOutput, SetGuitarOn, SetVolume, SelectPlugin,
                                  OpenPluginWindow, SetTracksPanelOpen, ReportFrames>;

juce::var toVar (const SoundState& state);

// Sin valor si la orden no se conoce o no está bien formada.
std::optional<SoundCommand> parseCommand (const juce::var& message);
}
