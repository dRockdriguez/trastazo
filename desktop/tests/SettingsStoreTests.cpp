#include "SettingsStore.h"

#include <juce_core/juce_core.h>

#include <array>
#include <optional>

namespace
{
using namespace trastazo;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

// Carpeta propia de cada caso, que se borra al terminar.
struct TemporaryFolder
{
    TemporaryFolder() { folder.createDirectory(); }
    ~TemporaryFolder() { folder.deleteRecursively(); }

    juce::File settingsFile() const { return folder.getChildFile ("settings.json"); }

    const juce::File folder = juce::File::getSpecialLocation (juce::File::tempDirectory)
                                  .getChildFile ("trastazo-tests-" + juce::Uuid().toString());
};

juce::MemoryBlock binaryState()
{
    juce::MemoryBlock state;
    for (int i = 0; i < 1000; ++i)
        state.append (std::array { static_cast<char> (i * 7) }.data(), 1);
    return state;
}

Settings fullSettings()
{
    Settings settings;
    settings.input = SavedInput { utf8 ("USB AUDIO  CODEC"), 1 };
    settings.output = utf8 ("Altavoces de Íñigo  (señal)");
    settings.plugin = SavedPlugin { utf8 ("AudioUnit:Effects/aufx,tone,grid"), utf8 ("Distorsión  ñandú"), binaryState() };
    settings.pluginBlocked = true;
    settings.pendingPlugin = PendingPlugin { utf8 ("/Library/Audio/Plug-Ins/VST3/Eco.vst3"), utf8 ("Eco  Añejo") };
    settings.volume = 73;
    settings.masterVolume = 64;
    settings.metronomeVolume = 27;
    settings.noteSpacing = 180;
    settings.tracksPanelOpen = false;
    return settings;
}

// Cada volumen: su nombre en el archivo, dónde se lee y lo que vale la primera vez.
struct Volume
{
    const char* field;
    int Settings::*member;
    int initial;
};

constexpr Volume volumes[] { { "volume", &Settings::volume, 50 },
                             { "masterVolume", &Settings::masterVolume, 100 },
                             { "metronomeVolume", &Settings::metronomeVolume, 50 } };

class SettingsStoreTests final : public juce::UnitTest
{
public:
    SettingsStoreTests() : juce::UnitTest ("SettingsStore", "trastazo") {}

    void runTest() override
    {
        beginTest (utf8 ("Guarda y lee todos los campos, con dobles espacios, acentos y el sonido del plugin"));
        {
            const TemporaryFolder temporary;
            expect (SettingsStore (temporary.settingsFile()).save (fullSettings()));
            expectSame (SettingsStore (temporary.settingsFile()).load(), fullSettings());
        }

        beginTest (utf8 ("Guardar otra vez sustituye lo anterior, también lo que se ha quitado"));
        {
            const TemporaryFolder temporary;
            const SettingsStore store (temporary.settingsFile());
            expect (store.save (fullSettings()));
            expect (store.save (Settings()));
            expectFirstTime (store.load(), utf8 ("tras guardar unos ajustes vacíos"));
            expectEquals (temporary.folder.getNumberOfChildFiles (juce::File::findFilesAndDirectories), 1,
                          "Solo debe quedar settings.json, sin archivos temporales");
        }

        beginTest (utf8 ("El archivo tiene los campos acordados y ninguno para la guitarra encendida"));
        {
            const TemporaryFolder temporary;
            expect (SettingsStore (temporary.settingsFile()).save (fullSettings()));
            const auto json = juce::JSON::parse (temporary.settingsFile());

            expectKeys (json, { "version", "input", "output", "plugin", "pendingPlugin", "pluginBlocked", "volume",
                                "masterVolume", "metronomeVolume", "noteSpacing", "tracksPanelOpen",
                                "drums", "drumPads", "inputKind" });
            expectKeys (json["input"], { "device", "channel" });
            expectKeys (json["output"], { "device" });
            expectKeys (json["plugin"], { "id", "name", "state" });
            expectKeys (json["pendingPlugin"], { "id", "name" });
            expectEquals (static_cast<int> (json["version"]), 1);
            expectEquals (json["input"]["device"].toString(), utf8 ("USB AUDIO  CODEC"));
        }

        beginTest (utf8 ("Ajustes de la versión anterior, sin principal, metrónomo ni separación: valen 100, 50 y 150, y lo demás se conserva"));
        {
            const auto settings = loadText (R"({
                "version": 1,
                "input": { "device": "USB AUDIO  CODEC", "channel": 0 },
                "output": { "device": "USB AUDIO  CODEC" },
                "plugin": { "id": "uno", "name": "ToneGrid", "state": "AP9B" },
                "pendingPlugin": null,
                "volume": 80,
                "tracksPanelOpen": false
            })");

            Settings expected;
            expected.input = SavedInput { "USB AUDIO  CODEC", 0 };
            expected.output = juce::String ("USB AUDIO  CODEC");
            const unsigned char state[] { 0x00, 0xff, 0x41 };
            expected.plugin = SavedPlugin { "uno", "ToneGrid", juce::MemoryBlock (state, sizeof (state)) };
            expected.volume = 80;
            expected.masterVolume = 100;
            expected.metronomeVolume = 50;
            expected.noteSpacing = 150;
            expected.tracksPanelOpen = false;
            expectSame (settings, expected);
        }

        beginTest (utf8 ("Sin archivo da los ajustes de la primera vez: instrumento y metrónomo al 50, principal al 100, separación al 150 y panel desplegado"));
        {
            const TemporaryFolder temporary;
            expectFirstTime (SettingsStore (temporary.settingsFile()).load(), "sin archivo");
        }

        beginTest (utf8 ("Con un archivo dañado da los ajustes de la primera vez"));
        {
            for (const auto* text : { "", "hola", "[]", "7", "null", "\"volume\"",
                                      R"({"version":1,"volume":80,"tracksPanelOpen":fal)" })
                expectFirstTime (loadText (text), text);
        }

        beginTest (utf8 ("Un campo de otro tipo no se usa"));
        {
            for (const auto* input : { "3", "[]", R"("USB")", R"({"device":3,"channel":0})", R"({"device":"USB","channel":"0"})" })
                expect (! loadField ("input", input).input.has_value(), juce::String ("input: ") + input);

            for (const auto* output : { "3", "[]", R"("USB")", R"({"device":true})" })
                expect (! loadField ("output", output).output.has_value(), juce::String ("output: ") + output);

            for (const auto* plugin : { "3", "[]", R"("uno")", R"({"id":3,"name":"ToneGrid","state":""})" })
                expect (! loadField ("plugin", plugin).plugin.has_value(), juce::String ("plugin: ") + plugin);

            for (const auto* pending : { "3", "[]", R"("uno")", R"({"id":3,"name":"ToneGrid"})" })
                expect (! loadField ("pendingPlugin", pending).pendingPlugin.has_value(), juce::String ("pendingPlugin: ") + pending);

            for (const auto* volume : { R"("80")", "true", "null", "[]", "{}" })
                for (const auto& [field, member, initial] : volumes)
                    expectEquals (loadField (field, volume).*member, initial, juce::String (field) + ": " + volume);

            for (const auto* open : { "0", R"("false")", "null", "[]" })
                expect (loadField ("tracksPanelOpen", open).tracksPanelOpen, juce::String ("tracksPanelOpen: ") + open);
        }

        beginTest (utf8 ("Un volumen fuera de margen nunca sale de 0 a 100"));
        {
            for (const auto& [field, member, initial] : volumes)
            {
                juce::ignoreUnused (initial);
                for (const auto& [text, expected] : { std::pair ("-1", 0), std::pair ("-1e30", 0), std::pair ("0", 0), std::pair ("100", 100),
                                                      std::pair ("101", 100), std::pair ("99999999999", 100), std::pair ("1e30", 100) })
                    expectEquals (loadField (field, text).*member, expected, juce::String (field) + ": " + text);
            }
        }

        beginTest (utf8 ("Separación guardada que no vale: 90 se queda en 100, 250 en 200 y lo que no es un número en 150, y el instrumento sigue al 80"));
        {
            for (const auto& [text, spacing] : { std::pair ("90", 100), std::pair ("250", 200), std::pair (R"("180")", 150),
                                                 std::pair ("true", 150), std::pair ("null", 150), std::pair ("[]", 150),
                                                 std::pair ("-1e30", 100), std::pair ("1e30", 200),
                                                 std::pair ("100", 100), std::pair ("200", 200) })
            {
                Settings expected;
                expected.volume = 80;
                expected.noteSpacing = spacing;
                logMessage (juce::String ("  noteSpacing: ") + text);
                expectSame (loadText (juce::String (R"({"version":1,"volume":80,"noteSpacing":)") + text + "}"), expected);
            }
        }

        beginTest (utf8 ("Los campos que faltan toman el valor de la primera vez y los demás se conservan"));
        {
            const auto onlyVolume = loadText (R"({"version":1,"volume":80})");
            Settings expected;
            expected.volume = 80;
            expectSame (onlyVolume, expected);

            const auto onlyOutput = loadText (R"({"version":1,"output":{"device":"USB AUDIO  CODEC"},"tracksPanelOpen":false})");
            expected = {};
            expected.output = juce::String ("USB AUDIO  CODEC");
            expected.tracksPanelOpen = false;
            expectSame (onlyOutput, expected);
        }

        beginTest (utf8 ("La marca de plugin pendiente está en disco en cuanto se guarda, y se borra al quitarla"));
        {
            const TemporaryFolder temporary;
            const SettingsStore store (temporary.settingsFile());
            auto settings = fullSettings();
            expect (store.save (settings));
            const auto onDisk = juce::JSON::parse (temporary.settingsFile());
            expectEquals (onDisk["pendingPlugin"]["id"].toString(), settings.pendingPlugin->id);
            expectEquals (onDisk["pendingPlugin"]["name"].toString(), settings.pendingPlugin->name);

            settings.pendingPlugin = std::nullopt;
            expect (store.save (settings));
            expectSame (SettingsStore (temporary.settingsFile()).load(), settings);
        }

        beginTest (utf8 ("Si la carpeta no existe, la crea al guardar"));
        {
            const TemporaryFolder temporary;
            const auto file = temporary.folder.getChildFile ("una").getChildFile ("otra").getChildFile ("settings.json");
            const SettingsStore store (file);
            expectFirstTime (store.load(), "carpeta que no existe");
            expect (store.save (fullSettings()));
            expectSame (store.load(), fullSettings());
        }

        beginTest (utf8 ("Batería: guarda y lee la elegida y los pads cambiados"));
        {
            const TemporaryFolder temporary;
            Settings settings;
            settings.drums = SavedDrums { "-123456", utf8 ("TD-07  Íñigo") };
            settings.drumPads = { { 38, Pad::crash }, { 25, Pad::hiHatOpen } };
            expect (SettingsStore (temporary.settingsFile()).save (settings));
            expectSame (SettingsStore (temporary.settingsFile()).load(), settings);
        }

        beginTest (utf8 ("Batería: lo que falta o no se entiende toma el valor de la primera vez"));
        {
            expectSame (loadText (R"({"version":1})"), {});
            for (const auto* drums : { "null", "[]", R"("TD-07")", R"({"id":"TD-07"})", R"({"id":1,"name":"TD-07"})" })
                expect (! loadText (juce::String (R"({"drums":)") + drums + "}").drums.has_value(), drums);
            for (const auto* pads : { "null", "[]", "3", R"({"200":"kick","-1":"kick","x":"kick","38":"gong","40":3})" })
                expect (loadText (juce::String (R"({"drumPads":)") + pads + "}").drumPads.empty(), pads);
            const auto mixed = loadText (R"({"drumPads":{"38":"gong","40":"ride"}})").drumPads;
            expect (mixed == std::map<int, Pad> { { 40, Pad::ride } });
        }

        beginTest (utf8 ("Entrada recordada: se guarda qué clase de entrada está en uso, sin perder la otra, el plugin ni los pads"));
        {
            const TemporaryFolder temporary;
            for (const auto kind : { InputKind::audio, InputKind::midi })
            {
                auto settings = fullSettings();
                settings.inputKind = kind;
                settings.drums = SavedDrums { "-1", "TD-07" };
                settings.drumPads = { { 38, Pad::crash } };
                expect (SettingsStore (temporary.settingsFile()).save (settings));
                expectSame (SettingsStore (temporary.settingsFile()).load(), settings);
            }
        }

        beginTest (utf8 ("Al actualizar: quien tenía una entrada de audio y una batería conserva la de audio, con el plugin y los pads"));
        {
            const auto settings = loadText (R"({"version":1,"input":{"device":"USB","channel":1},
                "drums":{"id":"-1","name":"TD-07"},"drumPads":{"38":"crash"},"plugin":{"id":"uno","name":"ToneGrid","state":"AP9B"}})");
            expect (settings.inputKind == InputKind::audio);
            expect (settings.input.has_value() && settings.input->channel == 1);
            expect (settings.drums.has_value() && settings.drumPads == std::map<int, Pad> { { 38, Pad::crash } });
            expect (settings.plugin.has_value() && settings.plugin->name == "ToneGrid");
        }

        beginTest (utf8 ("Solo tenía batería: la elegida es la batería; sin ninguna de las dos, no hay ninguna"));
        {
            expect (loadText (R"({"version":1,"drums":{"id":"-1","name":"TD-07"}})").inputKind == InputKind::midi);
            expect (! loadText (R"({"version":1,"output":{"device":"USB"}})").inputKind.has_value());
        }

        beginTest (utf8 ("Si no se puede escribir, save devuelve false"));
        {
            const TemporaryFolder temporary;
            const auto notAFolder = temporary.folder.getChildFile ("archivo");
            expect (notAFolder.replaceWithText ("contenido"));
            expect (! SettingsStore (notAFolder.getChildFile ("settings.json")).save (fullSettings()));
            expectEquals (notAFolder.loadFileAsString(), juce::String ("contenido"));
        }
    }

private:
    Settings loadText (const juce::String& text)
    {
        const TemporaryFolder temporary;
        expect (temporary.settingsFile().replaceWithText (text), "No se ha podido preparar el archivo del test");
        return SettingsStore (temporary.settingsFile()).load();
    }

    Settings loadField (const juce::String& field, const juce::String& value)
    {
        const auto text = "{\"version\":1,\"" + field + "\":" + value + "}";
        expect (juce::JSON::parse (text).isObject(), utf8 ("El JSON del test no es válido: ") + text);
        return loadText (text);
    }

    void expectFirstTime (const Settings& settings, const juce::String& when)
    {
        logMessage ("  " + when.quoted());
        expect (! settings.input.has_value(), "input");
        expect (! settings.output.has_value(), "output");
        expect (! settings.plugin.has_value(), "plugin");
        expect (! settings.pendingPlugin.has_value(), "pendingPlugin");
        expect (! settings.pluginBlocked, "pluginBlocked");
        for (const auto& [field, member, initial] : volumes)
            expectEquals (settings.*member, initial, field);
        expectEquals (settings.noteSpacing, 150, "noteSpacing");
        expect (settings.tracksPanelOpen, "tracksPanelOpen");
    }

    void expectSame (const Settings& actual, const Settings& expected)
    {
        expect (actual.input.has_value() == expected.input.has_value(), "input");
        if (actual.input.has_value() && expected.input.has_value())
        {
            expectEquals (actual.input->device, expected.input->device);
            expectEquals (actual.input->channel, expected.input->channel);
        }

        // Sin guardarlo, se deduce de lo elegido, como en los ajustes de antes.
        const auto deduced = expected.input.has_value() ? std::optional (InputKind::audio)
                           : expected.drums.has_value() ? std::optional (InputKind::midi) : std::nullopt;
        expect (actual.inputKind == (expected.inputKind.has_value() ? expected.inputKind : deduced), "inputKind");
        expect (actual.output == expected.output, "output");
        expect (actual.drums.has_value() == expected.drums.has_value(), "drums");
        if (actual.drums.has_value() && expected.drums.has_value())
        {
            expectEquals (actual.drums->id, expected.drums->id);
            expectEquals (actual.drums->name, expected.drums->name);
        }
        expect (actual.drumPads == expected.drumPads, "drumPads");

        expect (actual.plugin.has_value() == expected.plugin.has_value(), "plugin");
        if (actual.plugin.has_value() && expected.plugin.has_value())
        {
            expectEquals (actual.plugin->id, expected.plugin->id);
            expectEquals (actual.plugin->name, expected.plugin->name);
            expect (actual.plugin->state == expected.plugin->state, "El sonido del plugin no es el mismo");
        }

        expect (actual.pluginBlocked == expected.pluginBlocked, "pluginBlocked");
        expect (actual.pendingPlugin.has_value() == expected.pendingPlugin.has_value(), "pendingPlugin");
        if (actual.pendingPlugin.has_value() && expected.pendingPlugin.has_value())
        {
            expectEquals (actual.pendingPlugin->id, expected.pendingPlugin->id);
            expectEquals (actual.pendingPlugin->name, expected.pendingPlugin->name);
        }

        for (const auto& [field, member, initial] : volumes)
        {
            juce::ignoreUnused (initial);
            expectEquals (actual.*member, expected.*member, field);
        }
        expectEquals (actual.noteSpacing, expected.noteSpacing, "noteSpacing");
        expect (actual.tracksPanelOpen == expected.tracksPanelOpen, "tracksPanelOpen");
    }

    void expectKeys (const juce::var& value, juce::StringArray expected)
    {
        juce::StringArray actual;
        if (const auto* object = value.getDynamicObject())
            for (const auto& property : object->getProperties())
                actual.add (property.name.toString());

        actual.sort (false);
        expected.sort (false);
        expectEquals (actual.joinIntoString (", "), expected.joinIntoString (", "));
    }
};

SettingsStoreTests settingsStoreTests;
}
