#include "FakeHardware.h"

// Plugins de SoundController: elegirlos, su sonido, los que fallan y el arranque.
namespace
{
using namespace trastazo;
using namespace trastazo::fakes;

using Failure = PluginLoad::Failure;

const juce::String tone = "AudioUnit:tone";
const juce::String echo = "VST3:echo";
const juce::String broken = "VST3:broken";
const juce::String synth = "VST3:synth";
const juce::String noInput = "VST3:noInput";

class SoundPluginsTests final : public juce::UnitTest
{
public:
    SoundPluginsTests() : juce::UnitTest ("SoundController: plugins", "trastazo") {}

    void runTest() override
    {
        testChoosing();
        testSavedSound();
        testLateAnswers();
        testStarting();
        testCrashes();
    }

private:
    // Con la interfaz ya elegida, ToneGrid baja a la mitad y Eco a la cuarta parte.
    struct Mac : FakeMac
    {
        explicit Mac (juce::UnitTest& testToUse, std::optional<SavedPlugin> saved = {}) : FakeMac (testToUse)
        {
            plugins.installed = { { tone, "ToneGrid", "AudioUnit", 0.5f, {}, true },
                                  { echo, utf8 ("Eco  Añejo"), "VST3", 0.25f, {}, true },
                                  { broken, "Roto", "VST3", 1.0f, Failure::failed, true },
                                  { synth, "Sinte", "VST3", 1.0f, Failure::notEffect, true },
                                  { noInput, "Sin entrada", "VST3", 1.0f, {}, false } };
            saveUsb (std::move (saved));
        }

        InstalledPlugin& installed (const juce::String& id)
        {
            return *std::find_if (plugins.installed.begin(), plugins.installed.end(), [&] (const auto& plugin) { return plugin.id == id; });
        }

        void expectSaved (const juce::String& id, const juce::String& name, const juce::String& sound)
        {
            const auto saved = store.load().plugin;
            test.expect (saved.has_value(), utf8 ("No hay ningún plugin guardado"));
            if (! saved.has_value())
                return;
            test.expectEquals (saved->id, id);
            test.expectEquals (saved->name, name);
            test.expectEquals (saved->state.toString(), sound);
        }
    };

    static SavedPlugin savedTone() { return { tone, "ToneGrid", toSound ("cristalino") }; }

    void testChoosing()
    {
        beginTest (utf8 ("La lista enseña los plugins con su nombre y su formato, sin cargar ninguno"));
        {
            Mac mac (*this);
            mac.openApp();
            const auto list = mac.state().plugins;
            expectEquals (static_cast<int> (list.size()), 5);
            expect (list[0].id == tone && list[0].name == "ToneGrid" && list[0].format == "AudioUnit");
            expect (list[1].id == echo && list[1].name == utf8 ("Eco  Añejo") && list[1].format == "VST3");
            mac.expectPlugin ({}, PluginStatus::none);
            expect (mac.plugins.calls.empty());
        }

        beginTest (utf8 ("Elegir y abrir su ventana: la guitarra suena por el plugin y se ve su ventana"));
        {
            Mac mac (*this);
            mac.openApp();
            mac.send (OpenPluginWindow {});
            expect (mac.plugins.windowPlugin() == nullptr, "Se abre una ventana sin plugin");

            mac.choosePlugin (tone);
            mac.expectPlugin (tone, PluginStatus::ready);
            expectEquals (mac.notices(), juce::String());
            mac.expectSounds (0.0f);
            mac.send (SetListening { true });
            mac.expectSounds (0.2f);

            mac.send (OpenPluginWindow {});
            expect (mac.plugins.windowPlugin() != nullptr && mac.plugins.windowPlugin() == mac.engine->getPlugin());
        }

        beginTest (utf8 ("Quitar el plugin: la guitarra suena sin efectos, se cierra su ventana y no se recuerda"));
        {
            Mac mac (*this);
            mac.openApp();
            mac.choosePlugin (tone);
            mac.send (SetListening { true });
            mac.send (OpenPluginWindow {});
            mac.send (SelectPlugin { std::nullopt });
            mac.expectPlugin ({}, PluginStatus::none);
            mac.expectSounds (0.4f);
            expect (mac.plugins.windowPlugin() == nullptr, "La ventana sigue abierta");
            expect (! mac.plugins.instance (tone).destroyedWithWindowOpen, "Se ha borrado con la ventana abierta");
            expect (! mac.store.load().plugin.has_value());

            mac.send (OpenPluginWindow {});
            expect (mac.plugins.windowPlugin() == nullptr);
        }

        beginTest (utf8 ("Cambiar de plugin con la ventana abierta: la cierra antes de soltar el anterior y suena el nuevo"));
        {
            Mac mac (*this);
            mac.openApp();
            mac.choosePlugin (tone);
            mac.send (SetListening { true });
            mac.send (OpenPluginWindow {});
            mac.choosePlugin (echo);
            mac.expectPlugin (echo, PluginStatus::ready);
            mac.expectSounds (0.1f);
            expect (mac.plugins.instance (tone).destroyed);
            expect (! mac.plugins.instance (tone).destroyedWithWindowOpen, "Se ha borrado con la ventana abierta");
            expect (mac.plugins.windowPlugin() == nullptr);
        }

        beginTest (utf8 ("Falla al elegirlo o no es un efecto: dice cuál y sigue con el plugin que había"));
        {
            Mac mac (*this);
            mac.openApp();
            mac.choosePlugin (tone);
            mac.send (SetListening { true });

            const std::pair<juce::String, juce::String> cases[] { { broken, "pluginFailed Roto" },
                                                                  { synth, "pluginNotEffect Sinte" },
                                                                  { noInput, "pluginNotEffect Sin entrada" } };
            for (const auto& [id, notice] : cases)
            {
                mac.choosePlugin (id);
                expectEquals (mac.notices(), notice);
                mac.expectPlugin (tone, PluginStatus::ready);
                mac.expectSounds (0.2f);
                mac.expectSaved (tone, "ToneGrid", "de serie");
                expect (! mac.store.load().pendingPlugin.has_value(), "La marca de carga sigue en disco");
            }

            mac.choosePlugin (echo);
            expectEquals (mac.notices(), juce::String());
            mac.expectPlugin (echo, PluginStatus::ready);
        }

        beginTest (utf8 ("Falla al elegirlo sin ninguno antes: la guitarra sigue sin efectos"));
        {
            Mac mac (*this);
            mac.openApp();
            mac.choosePlugin (broken);
            expectEquals (mac.notices(), juce::String ("pluginFailed Roto"));
            mac.expectPlugin ({}, PluginStatus::none);
            mac.send (SetListening { true });
            mac.expectSounds (0.4f);
        }

        beginTest (utf8 ("Un plugin que no está en la lista se ignora"));
        {
            Mac mac (*this);
            mac.openApp();
            mac.choosePlugin (tone);
            mac.choosePlugin ("no existe");
            mac.expectPlugin (tone, PluginStatus::ready);
            expectEquals (mac.notices(), juce::String());
        }
    }

    void testSavedSound()
    {
        beginTest (utf8 ("El sonido del plugin se guarda al cerrar su ventana y vuelve al abrir otra vez la app"));
        {
            Mac mac (*this);
            mac.openApp();
            mac.choosePlugin (tone);
            mac.send (OpenPluginWindow {});
            mac.plugins.instance (tone).sound = "crujiente";
            mac.plugins.userClosesWindow();
            mac.expectSaved (tone, "ToneGrid", "crujiente");

            mac.crashApp();
            mac.openApp();
            mac.expectPlugin (tone, PluginStatus::ready);
            expectEquals (mac.plugins.calls.back().sound, juce::String ("crujiente"));
        }

        beginTest (utf8 ("El sonido del plugin se guarda al cerrar la app, con su ventana abierta"));
        {
            Mac mac (*this);
            mac.openApp();
            mac.choosePlugin (tone);
            mac.send (OpenPluginWindow {});
            mac.plugins.instance (tone).sound = "crujiente";
            mac.closeController();
            expect (mac.plugins.windowPlugin() == nullptr, "La ventana sigue abierta");
            mac.expectSaved (tone, "ToneGrid", "crujiente");

            mac.openApp();
            expectEquals (mac.plugins.calls.back().sound, juce::String ("crujiente"));
            mac.send (SetListening { true });
            mac.expectSounds (0.2f);
        }

        beginTest (utf8 ("El sonido del plugin se guarda al cambiar a otro, antes de cargarlo, y el otro no lo recibe"));
        {
            Mac mac (*this);
            mac.openApp();
            mac.choosePlugin (tone);
            mac.plugins.instance (tone).sound = "crujiente";
            mac.choosePlugin (echo);

            const auto& call = mac.plugins.calls.back();
            expectEquals (call.id, echo);
            expectEquals (call.sound, juce::String());
            expect (call.onDisk.plugin.has_value() && call.onDisk.plugin->id == tone
                    && call.onDisk.plugin->state.toString() == "crujiente");
            mac.closeController();
            mac.expectSaved (echo, utf8 ("Eco  Añejo"), "de serie");
        }
    }

    void testLateAnswers()
    {
        beginTest (utf8 ("Mientras se carga, lo dice y no abre su ventana; la marca está en disco hasta que está listo"));
        {
            Mac mac (*this);
            mac.plugins.answersLater = true;
            mac.openApp();
            mac.choosePlugin (echo);
            mac.expectPlugin (echo, PluginStatus::loading);
            mac.send (OpenPluginWindow {});
            expect (mac.plugins.windowPlugin() == nullptr);

            expectEquals (static_cast<int> (mac.plugins.calls.size()), 1);
            const auto pending = mac.plugins.calls.empty() ? std::nullopt : mac.plugins.calls[0].onDisk.pendingPlugin;
            expect (pending.has_value() && pending->id == echo && pending->name == utf8 ("Eco  Añejo"), "Falta la marca al cargar");
            expect (mac.store.load().pendingPlugin.has_value());

            mac.plugins.answerAll();
            mac.expectPlugin (echo, PluginStatus::ready);
            expect (! mac.store.load().pendingPlugin.has_value(), "La marca sigue en disco");
            const auto saved = mac.store.load().plugin;
            expect (saved.has_value() && saved->id == echo);
        }

        beginTest (utf8 ("Si se eligen dos seguidos vale el último, responda antes el que responda"));
        {
            for (const auto& first : { tone, echo })
            {
                Mac mac (*this);
                mac.plugins.answersLater = true;
                mac.openApp();
                mac.choosePlugin (tone);
                mac.choosePlugin (echo);
                mac.expectPlugin (echo, PluginStatus::loading);

                mac.plugins.answer (first);
                mac.expectPlugin (echo, first == echo ? mac.state().plugin.status : PluginStatus::loading);
                mac.plugins.answerAll();
                mac.expectPlugin (echo, PluginStatus::ready);
                expectEquals (mac.notices(), juce::String());
                mac.send (SetListening { true });
                mac.expectSounds (0.1f);
                expect (! mac.store.load().pendingPlugin.has_value());
                mac.closeController();
                mac.expectSaved (echo, utf8 ("Eco  Añejo"), "de serie");
            }
        }

        beginTest (utf8 ("El fallo de un plugin que ya no es el elegido no avisa"));
        {
            Mac mac (*this);
            mac.plugins.answersLater = true;
            mac.openApp();
            mac.choosePlugin (broken);
            mac.choosePlugin (tone);
            mac.plugins.answerAll();
            mac.expectPlugin (tone, PluginStatus::ready);
            expectEquals (mac.notices(), juce::String());
        }

        beginTest (utf8 ("Elegir «Sin plugin» mientras se carga uno: cuando responde, no se usa"));
        {
            Mac mac (*this);
            mac.plugins.answersLater = true;
            mac.openApp();
            mac.choosePlugin (tone);
            mac.send (SelectPlugin { std::nullopt });
            mac.plugins.answerAll();
            mac.expectPlugin ({}, PluginStatus::none);
            expect (mac.engine->getPlugin() == nullptr);
            expect (! mac.store.load().plugin.has_value() && ! mac.store.load().pendingPlugin.has_value());
        }

        beginTest (utf8 ("Cerrar la app con un plugin cargándose no falla ni lo usa después"));
        {
            Mac mac (*this);
            mac.plugins.answersLater = true;
            mac.openApp();
            mac.choosePlugin (tone);
            mac.closeController();
            const auto messages = mac.sent.size();
            mac.plugins.answerAll();
            expect (mac.engine->getPlugin() == nullptr, "Se usa un plugin con la app cerrada");
            expect (mac.sent.size() == messages);
        }
    }

    void testStarting()
    {
        beginTest (utf8 ("Al abrir la app se carga el plugin guardado, con la marca en disco mientras tanto"));
        {
            Mac mac (*this, savedTone());
            mac.plugins.answersLater = true;
            mac.openApp();
            mac.expectPlugin (tone, PluginStatus::loading);
            expectEquals (mac.plugins.callsFor (tone), 1);
            const auto pending = mac.store.load().pendingPlugin;
            expect (pending.has_value() && pending->id == tone);

            mac.plugins.answerAll();
            mac.expectPlugin (tone, PluginStatus::ready);
            expectEquals (mac.plugins.instance (tone).sound, juce::String ("cristalino"));
            expect (! mac.store.load().pendingPlugin.has_value());
        }

        beginTest (utf8 ("Ya no está: dice que no lo encuentra, lo conserva guardado, y se puede tocar y elegir otro"));
        {
            Mac mac (*this, savedTone());
            std::erase_if (mac.plugins.installed, [] (const auto& plugin) { return plugin.id == tone; });
            mac.openApp();
            expectEquals (mac.notices(), juce::String ("pluginMissing ToneGrid"));
            mac.expectPlugin ({}, PluginStatus::unavailable);
            mac.send (SetListening { true });
            mac.expectSounds (0.4f);
            mac.send (OpenPluginWindow {});
            expect (mac.plugins.windowPlugin() == nullptr);

            mac.openApp();
            expectEquals (mac.notices(), juce::String ("pluginMissing ToneGrid"));
            mac.expectSaved (tone, "ToneGrid", "cristalino");

            mac.choosePlugin (echo);
            expectEquals (mac.notices(), juce::String());
            mac.expectPlugin (echo, PluginStatus::ready);
            mac.send (SetListening { true });
            mac.expectSounds (0.1f);
        }

        beginTest (utf8 ("Falla al abrir la app: lo dice, lo conserva guardado, y elegirlo otra vez usa su sonido"));
        {
            Mac mac (*this, savedTone());
            mac.installed (tone).failure = Failure::failed;
            mac.openApp();
            expectEquals (mac.notices(), juce::String ("pluginFailed ToneGrid"));
            mac.expectPlugin ({}, PluginStatus::unavailable);
            expect (! mac.store.load().pendingPlugin.has_value());
            mac.closeApp();
            mac.expectSaved (tone, "ToneGrid", "cristalino");

            mac.openApp();
            mac.installed (tone).failure.reset();
            mac.choosePlugin (tone);
            mac.expectPlugin (tone, PluginStatus::ready);
            expectEquals (mac.notices(), juce::String());
            expectEquals (mac.plugins.calls.back().sound, juce::String ("cristalino"));
        }

        beginTest (utf8 ("Falla al abrir la app y se elige «Sin plugin»: el aviso desaparece y ya no se recuerda"));
        {
            Mac mac (*this, savedTone());
            mac.installed (tone).failure = Failure::failed;
            mac.openApp();
            mac.send (SelectPlugin { std::nullopt });
            mac.expectPlugin ({}, PluginStatus::none);
            expectEquals (mac.notices(), juce::String());
            expect (! mac.store.load().plugin.has_value());
        }
    }

    void testCrashes()
    {
        beginTest (utf8 ("Cierra la app al cargarse: en los dos arranques siguientes no se carga y dice cuál fue; elegirlo otra vez usa su sonido"));
        {
            Mac mac (*this, savedTone());
            mac.plugins.answersLater = true;
            mac.openApp();
            mac.crashApp();
            expectEquals (mac.plugins.callsFor (tone), 1);

            mac.plugins.answersLater = false;
            for (int run = 0; run < 2; ++run)
            {
                mac.openApp();
                expectEquals (mac.plugins.callsFor (tone), 1, "Ha vuelto a cargarlo");
                expectEquals (mac.notices(), juce::String ("pluginCrashed ToneGrid"));
                mac.expectPlugin ({}, PluginStatus::unavailable);
                // Guardar otra cosa no quita la marca.
                mac.send (SetTracksPanelOpen { run == 1 });
                mac.closeApp();
            }

            mac.openApp();
            mac.choosePlugin (tone);
            expectEquals (mac.plugins.calls.back().sound, juce::String ("cristalino"));
            mac.expectPlugin (tone, PluginStatus::ready);
            expectEquals (mac.notices(), juce::String());

            mac.openApp();
            expectEquals (mac.notices(), juce::String());
            mac.expectPlugin (tone, PluginStatus::ready);
        }

        beginTest (utf8 ("Cierra la app al cargarse y se elige «Sin plugin»: no vuelve a avisar"));
        {
            Mac mac (*this, savedTone());
            mac.plugins.answersLater = true;
            mac.openApp();
            mac.crashApp();
            mac.plugins.answersLater = false;
            mac.openApp();
            mac.send (SelectPlugin { std::nullopt });
            expectEquals (mac.notices(), juce::String());
            mac.openApp();
            expectEquals (mac.notices(), juce::String());
            mac.expectPlugin ({}, PluginStatus::none);
        }

        beginTest (utf8 ("Cierra la app el guardado y falla otro que se elige después: el guardado sigue sin cargarse solo"));
        {
            Mac mac (*this, savedTone());
            mac.plugins.answersLater = true;
            mac.openApp();
            mac.crashApp();

            mac.plugins.answersLater = false;
            mac.openApp();
            mac.choosePlugin (broken);
            mac.openApp();
            expectEquals (mac.plugins.callsFor (tone), 1, "Ha vuelto a cargarlo");
            expectEquals (mac.notices(), juce::String ("pluginCrashed ToneGrid"));
        }

        beginTest (utf8 ("El aviso de un plugin que falla se va al seguir usando el que había"));
        {
            for (const auto& next : { SoundCommand (OpenPluginWindow {}), SoundCommand (SetListening { true }) })
            {
                Mac mac (*this, savedTone());
                mac.openApp();
                mac.choosePlugin (broken);
                expect (mac.notices().contains ("pluginFailed"));
                mac.send (next);
                expect (! mac.notices().contains ("pluginFailed"));
            }
        }

        beginTest (utf8 ("Se rechaza un plugin con la ventana del anterior abierta: su sonido no se pierde aunque la app se cierre de golpe"));
        {
            Mac mac (*this, savedTone());
            mac.openApp();
            mac.send (OpenPluginWindow {});
            mac.plugins.answersLater = true;
            mac.choosePlugin (noInput);
            mac.plugins.instance (tone).sound = "crujiente";
            mac.plugins.answerAll();
            mac.crashApp();
            mac.plugins.answersLater = false;
            mac.openApp();
            expectEquals (mac.plugins.calls.back().sound, juce::String ("crujiente"));
        }

        beginTest (utf8 ("Cierra la app otro plugin recién elegido: avisa de él y carga el guardado con su sonido, dos arranques seguidos"));
        {
            Mac mac (*this, savedTone());
            mac.openApp();
            mac.plugins.instance (tone).sound = "crujiente";
            mac.plugins.answersLater = true;
            mac.choosePlugin (echo);
            mac.crashApp();
            mac.plugins.answersLater = false;

            mac.openApp();
            expectEquals (mac.notices(), utf8 ("pluginCrashed Eco  Añejo"));
            for (int run = 0; run < 2; ++run)
            {
                expectEquals (mac.plugins.callsFor (echo), 1, "Ha vuelto a cargarlo");
                mac.expectPlugin (tone, PluginStatus::ready);
                expectEquals (mac.plugins.calls.back().sound, juce::String ("crujiente"));
                mac.openApp();
            }
        }

        beginTest (utf8 ("Cierra la app el primer plugin que se elige: avisa de él y no carga ninguno"));
        {
            Mac mac (*this);
            mac.plugins.answersLater = true;
            mac.openApp();
            mac.choosePlugin (echo);
            mac.crashApp();
            mac.openApp();
            expectEquals (mac.notices(), utf8 ("pluginCrashed Eco  Añejo"));
            expect (! mac.state().plugin.selected.has_value());
            expectEquals (static_cast<int> (mac.plugins.calls.size()), 1);
        }
    }
};

SoundPluginsTests soundPluginsTests;
}
