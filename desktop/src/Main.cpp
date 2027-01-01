#include "BankSynth.h"
#include "Bridge.h"
#include "JuceAudioDevices.h"
#include "JuceMidiDevices.h"
#include "JucePluginHost.h"
#include "NoteChecker.h"
#include "Platform.h"
#include "SoundBank.h"
#include "SoundData.h"
#include "Updater.h"

#include <algorithm>
#include <chrono>
#include <future>
#include <vector>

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

/** Las canciones añadidas, junto a los ajustes: desinstalar no las borra. */
juce::File libraryFolder()
{
    const auto folder = settingsFile().getSiblingFile ("library");
    folder.createDirectory(); // si no se puede, se avisa al añadir
    return folder;
}

/** Solo para el vídeo que se graba: VideoFile la vacía al arrancar. JUCE no abre la app dos veces, así que
    nunca es la de otra copia en marcha. */
juce::File videoFolder()
{
   #if JUCE_MAC
    return juce::File::getSpecialLocation (juce::File::userApplicationDataDirectory).getChildFile ("Caches/trastazo/video");
   #elif JUCE_WINDOWS
    return juce::File::getSpecialLocation (juce::File::windowsLocalAppData).getChildFile ("trastazo/video");
   #else
    return juce::File::getSpecialLocation (juce::File::userHomeDirectory).getChildFile (".cache/trastazo/video");
   #endif
}

class MainWindow final : public juce::DocumentWindow
{
public:
    MainWindow (SoundController& sound, VideoController& video, LibraryController& library, UpdateController& updates,
                [[maybe_unused]] juce::MenuBarModel& menu)
        : DocumentWindow ("Trastazo", juce::Colour (0xff0b0e17), DocumentWindow::allButtons)
    {
        setUsingNativeTitleBar (true);
        setContentOwned (new Bridge (sound, video, library, updates), false);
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

    /** Responde sin valor si se cancela. */
    void chooseVideoDestination (std::function<void (std::optional<juce::File>)> respond)
    {
        // Con el nombre ya terminado en .mp4, el diálogo la añade si falta, antes de avisar de que el archivo existe.
        const auto proposed = juce::File::getSpecialLocation (juce::File::userMoviesDirectory)
                                  .getChildFile (juce::Time::getCurrentTime().formatted ("Trastazo %Y-%m-%d %H.%M.mp4"));
        saveDialog = std::make_unique<juce::FileChooser> (juce::String::fromUTF8 ("Guardar vídeo"), proposed, "*.mp4", true,
                                                          false, dialogOwner());

        using Browser = juce::FileBrowserComponent;
        saveDialog->launchAsync (Browser::saveMode | Browser::canSelectFiles | Browser::warnAboutOverwriting,
                                 [respond = std::move (respond)] (const juce::FileChooser& dialog)
                                 {
                                     const auto chosen = dialog.getResult();
                                     respond (chosen != juce::File() ? std::optional (withVideoExtension (chosen)) : std::nullopt);
                                 });
    }

    /** Si se cierra sin elegir, no responde. Al destruir la ventana, el diálogo se cierra sin responder. */
    void chooseImportFolder (std::function<void (const juce::File&)> chosen)
    {
        importDialog = std::make_unique<juce::FileChooser> (juce::String::fromUTF8 ("Añadir carpeta"), juce::File(),
                                                            juce::String(), true, false, dialogOwner());

        using Browser = juce::FileBrowserComponent;
        importDialog->launchAsync (Browser::openMode | Browser::canSelectDirectories,
                                   [chosen = std::move (chosen)] (const juce::FileChooser& dialog)
                                   {
                                       if (const auto folder = dialog.getResult(); folder != juce::File())
                                           chosen (folder);
                                   });
    }

    void askBeforeClosing (std::function<void (CloseChoice)> respond)
    {
        // En Mac la pregunta sale pegada a la ventana, y minimizada no se vería.
        if (isMinimised())
            setMinimised (false);
        toFront (true);

        // Si la pregunta se cierra sin elegir, responde 0.
        constexpr int cancel = 0, save = 1, discard = 2;
        using Button = juce::MessageBoxButtonOptions;
        using Role = juce::MessageBoxButtonRole;
        const auto options = juce::MessageBoxOptions()
                                 .withIconType (juce::MessageBoxIconType::QuestionIcon)
                                 .withTitle (juce::String::fromUTF8 ("Hay un vídeo sin guardar"))
                                 .withMessage (juce::String::fromUTF8 ("¿Quieres guardar el vídeo antes de cerrar Trastazo? Si lo descartas, se elimina."))
                                 .withButton (Button ("Guardar", save))
                                 .withButton (Button ("Descartar", discard).withRole (Role::destroy))
                                 .withButton (Button ("Cancelar", cancel).withRole (Role::cancel))
                                 .withAssociatedComponent (this);
        closeQuestion = juce::NativeMessageBox::showScopedAsync (options, [respond = std::move (respond)] (int answer)
        {
            respond (answer == save ? CloseChoice::save : answer == discard ? CloseChoice::discard : CloseChoice::cancel);
        });
    }

private:
    juce::Component* dialogOwner()
    {
       #if JUCE_WINDOWS
        return this;
       #else
        // En Mac no se usa y, en Linux sin zenity, el diálogo quedaría dentro de la ventana, tapado por la página.
        return nullptr;
       #endif
    }

    /** Por si el diálogo no la ha puesto. Con el nombre cambiado ya no se ha avisado, así que no se pisa ningún archivo. */
    static juce::File withVideoExtension (const juce::File& chosen)
    {
        if (chosen.hasFileExtension ("mp4"))
            return chosen;
        return chosen.getSiblingFile (chosen.getFileName() + ".mp4").getNonexistentSibling();
    }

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

    std::unique_ptr<juce::FileChooser> saveDialog, importDialog;
    juce::ScopedMessageBox closeQuestion;
};

class Menu final : public juce::MenuBarModel
{
public:
    /** `canUpdate` añade «Buscar actualizaciones…» al menú «Trastazo»: el del sistema en Mac y, en Windows,
        uno de la ventana. */
    Menu (SoundController& controllerToUse, UpdateController& updatesToUse, bool canUpdateToUse)
        : controller (controllerToUse), updates (updatesToUse), canUpdate (canUpdateToUse)
    {
       #if JUCE_MAC
        juce::PopupMenu appItems;
        if (canUpdate)
            addUpdateItem (appItems);
        setMacMainMenu (this, &appItems);
       #endif
    }

    ~Menu() override
    {
       #if JUCE_MAC
        setMacMainMenu (nullptr);
       #endif
    }

private:
    juce::StringArray getMenuBarNames() override
    {
       #if ! JUCE_MAC
        if (canUpdate)
            return { "Trastazo", "Medidas" };
       #endif
        return { "Medidas" };
    }

    juce::PopupMenu getMenuForIndex (int, const juce::String& name) override
    {
        juce::PopupMenu menu;
        if (name == "Trastazo")
            addUpdateItem (menu);
        else
            menu.addItem ("Copiar medidas", [this] { juce::SystemClipboard::copyTextToClipboard (controller.takeMeasurements()); });
        return menu;
    }

    void addUpdateItem (juce::PopupMenu& menu)
    {
        menu.addItem (juce::String::fromUTF8 ("Buscar actualizaciones…"), [this] { updates.handle (ShowUpdate {}); });
    }

    void menuItemSelected (int, int) override {}

    SoundController& controller;
    UpdateController& updates;
    const bool canUpdate;
};

double secondsNow() { return juce::Time::getMillisecondCounterHiRes() / 1000.0; }

/** Las piezas de la app, en el orden en que dependen unas de otras. */
struct Trastazo
{
    Trastazo() { controller.start(); }

    SoundBank sounds { SoundData::default_sf3, SoundData::default_sf3Size };
    NoteChecker notes; // antes que el motor, que le escribe desde el hilo de audio
    AudioEngine engine { AudioEngine::systemClock, [this] { return std::make_unique<BankSynth> (sounds); }, &notes };
    JuceAudioDevices devices { engine, platform::createDeviceFamilies() };
    JuceMidiDevices midi; // se destruye antes que el motor y el comprobador, que reciben sus golpes
    JucePluginHost plugins;
    SystemPermission permission;
    SettingsStore settings { settingsFile() };
    SoundController controller { { devices, midi, plugins, permission, settings, engine, notes, secondsNow } };

    DiskStorage disk;
    VideoFile videoFile { videoFolder(), disk };
    VideoServer videoServer;
    /** La copia del vídeo a otra unidad. Al destruirse espera a que acabe, y el archivo tiene que seguir ahí. */
    std::future<void> copying;
    VideoController video { { engine.outputTap(), videoFile, videoServer,
                              [this] (auto respond) { window.chooseVideoDestination (std::move (respond)); },
                              [this] (auto work) { copying = std::async (std::launch::async, std::move (work)); },
                              [this] (auto respond) { window.askBeforeClosing (std::move (respond)); },
                              [] { juce::JUCEApplicationBase::quit(); },
                              secondsNow } };

    /** Las búsquedas de carpetas. Al destruirse espera a que acaben: antes `library` las ha cancelado. */
    std::vector<std::future<void>> scans;
    /** Al destruirse escribe lo practicado que falte: la ventana ya no está. */
    LibraryController library { libraryFolder(), &juce::Time::currentTimeMillis,
                                [this] (auto chosen) { window.chooseImportFolder (std::move (chosen)); },
                                [this] (auto work, auto then) { scanInBackground (std::move (work), std::move (then)); } };

    std::unique_ptr<UpdateSource> updateSource = createUpdateSource(); // antes que quien la usa
    UpdateController updates { updateSource.get() };

    Menu menu { controller, updates, updateSource != nullptr };
    MainWindow window { controller, video, library, updates, menu };

    void scanInBackground (std::function<void()> work, std::function<void()> then)
    {
        // Se guardan las que sigan: soltar una sin terminar pararía el hilo de mensajes hasta que acabe.
        std::erase_if (scans, [] (const std::future<void>& scan)
                       { return scan.wait_for (std::chrono::seconds (0)) == std::future_status::ready; });
        scans.push_back (std::async (std::launch::async, [work = std::move (work), then = std::move (then)]
        {
            work();
            juce::MessageManager::callAsync (then);
        }));
    }
};

class Application final : public juce::JUCEApplication
{
public:
    const juce::String getApplicationName() override { return JUCE_APPLICATION_NAME_STRING; }
    const juce::String getApplicationVersion() override { return JUCE_APPLICATION_VERSION_STRING; }
    bool moreThanOneInstanceAllowed() override { return false; }

    void initialise (const juce::String&) override
    {
        platform::allowCameraBeforeCreatingWebView();
        app = std::make_unique<Trastazo>();
    }

    void shutdown() override
    {
        app.reset();
        finishUpdates(); // el instalador, con la app ya cerrada
    }

    /** Llega al cerrar la ventana, con Cmd+Q y al cerrar la sesión. Si hay un vídeo sin guardar, la app no se cierra aún. */
    void systemRequestedQuit() override
    {
        if (app != nullptr)
            app->video.requestClose();
        else
            quit();
    }

private:
    std::unique_ptr<Trastazo> app;
};
}
}

START_JUCE_APPLICATION (trastazo::Application)
