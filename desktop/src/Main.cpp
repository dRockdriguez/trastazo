#include "BankSynth.h"
#include "Bridge.h"
#include "JuceAudioDevices.h"
#include "JucePluginHost.h"
#include "NoteChecker.h"
#include "Platform.h"
#include "SoundBank.h"
#include "SoundData.h"

#include <algorithm>

namespace trastazo
{
namespace
{
class SystemPermission final : public MicrophonePermission
{
    void request (std::function<void (bool)> done) override
    {
        platform::requestMicrophone ([done = std::move (done)] (bool granted)
        {
            juce::MessageManager::callAsync ([done, granted] { done (granted); });
        });
    }
};

juce::File settingsFile()
{
    const auto folder = juce::File::getSpecialLocation (juce::File::userApplicationDataDirectory);
   #if JUCE_MAC
    return folder.getChildFile ("Application Support/trastazo/settings.json");
   #else
    return folder.getChildFile ("trastazo/settings.json");
   #endif
}

class MainWindow final : public juce::DocumentWindow
{
public:
    MainWindow (SoundController& controller, [[maybe_unused]] juce::MenuBarModel& menu)
        : DocumentWindow ("Trastazo", juce::Colour (0xff0b0e17), DocumentWindow::allButtons)
    {
        setUsingNativeTitleBar (true);
        setContentOwned (new Bridge (controller), false);
       #if ! JUCE_MAC
        // En Mac va en la barra del sistema.
        setMenuBar (&menu);
       #endif
        setResizable (true, false);
        setResizeLimits (800, 560, 10000, 10000);
       #if JUCE_MAC
        centreWithSize (1440, 820);
       #else
        centreInScreen (1440, 820);
       #endif
        setVisible (true);
    }

   #if ! JUCE_MAC
    ~MainWindow() override { setMenuBar (nullptr); }
   #endif

    void closeButtonPressed() override { juce::JUCEApplication::getInstance()->systemRequestedQuit(); }

private:
   #if ! JUCE_MAC
    /** En una pantalla pequeña la hace menor, para que no queden fuera la barra de título ni el menú. macOS ya lo hace solo. */
    void centreInScreen (int width, int height)
    {
        // Lo que ocupan el marco y la barra de título, que JUCE no cuenta.
        constexpr int frame = 80;
        const auto screen = juce::Desktop::getInstance().getDisplays().getPrimaryDisplay()->userBounds.toNearestInt();
        setBounds (screen.withSizeKeepingCentre (std::min (width, screen.getWidth() - frame), std::min (height, screen.getHeight() - frame)));
    }
   #endif
};

class Menu final : public juce::MenuBarModel
{
public:
    explicit Menu (SoundController& controllerToUse) : controller (controllerToUse)
    {
       #if JUCE_MAC
        setMacMainMenu (this);
       #endif
    }

    ~Menu() override
    {
       #if JUCE_MAC
        setMacMainMenu (nullptr);
       #endif
    }

private:
    juce::StringArray getMenuBarNames() override { return { "Medidas" }; }

    juce::PopupMenu getMenuForIndex (int, const juce::String&) override
    {
        juce::PopupMenu menu;
        menu.addItem ("Copiar medidas", [this] { juce::SystemClipboard::copyTextToClipboard (controller.takeMeasurements()); });
        return menu;
    }

    void menuItemSelected (int, int) override {}

    SoundController& controller;
};

/** Las piezas de la app, en el orden en que dependen unas de otras. */
struct Trastazo
{
    Trastazo() { controller.start(); }

    SoundBank sounds { SoundData::default_sf3, SoundData::default_sf3Size };
    NoteChecker notes; // antes que el motor, que le escribe desde el hilo de audio
    AudioEngine engine { AudioEngine::systemClock, [this] { return std::make_unique<BankSynth> (sounds); }, &notes };
    JuceAudioDevices devices { engine, platform::createDeviceFamilies() };
    JucePluginHost plugins;
    SystemPermission permission;
    SettingsStore settings { settingsFile() };
    SoundController controller { { devices, plugins, permission, settings, engine, notes,
                                   [] { return juce::Time::getMillisecondCounterHiRes() / 1000.0; } } };
    Menu menu { controller };
    MainWindow window { controller, menu };
};

class Application final : public juce::JUCEApplication
{
public:
    const juce::String getApplicationName() override { return JUCE_APPLICATION_NAME_STRING; }
    const juce::String getApplicationVersion() override { return JUCE_APPLICATION_VERSION_STRING; }
    bool moreThanOneInstanceAllowed() override { return false; }

    void initialise (const juce::String&) override { app = std::make_unique<Trastazo>(); }
    void shutdown() override { app.reset(); }

private:
    std::unique_ptr<Trastazo> app;
};
}
}

START_JUCE_APPLICATION (trastazo::Application)
