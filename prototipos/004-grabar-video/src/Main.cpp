#include "Sonido.h"

#include "BankSynth.h"
#include "JuceAudioDevices.h"
#include "JucePluginHost.h"
#include "PageServer.h"
#include "Platform.h"
#include "PruebaData.h"
#include "SoundBank.h"
#include "SoundController.h"
#include "SoundData.h"

#include <juce_gui_extra/juce_gui_extra.h>

#include <iostream>

using namespace juce;
using namespace trastazo;

namespace
{
constexpr double minimoPorSegundo = 59, maximoLentas = 0.01, minimoEnVideo = 55;

String u (const char* texto) { return String::fromUTF8 (texto); }

struct Medida
{
    double milisegundos = 0;
    int imagenes = 0, lentas = 0, cortes = 0;

    double segundos() const { return milisegundos / 1000; }
    double porSegundo() const { return milisegundos > 0 ? imagenes / segundos() : 0; }
    double parteLenta() const { return imagenes > 0 ? (double) lentas / imagenes : 0; }
    String texto() const
    {
        return String (porSegundo(), 1) + u (" imágenes/s, ") + String (parteLenta() * 100, 2) + " % lentas, " + String (cortes)
             + " cortes de audio, en " + String (roundToInt (segundos())) + " s";
    }
};

class Permiso final : public MicrophonePermission
{
    void request (std::function<void (bool)> done) override
    {
        platform::requestMicrophone ([done = std::move (done)] (bool granted) { MessageManager::callAsync ([done, granted] { done (granted); }); });
    }
};

/** Una copia de los ajustes de la app, para no tocar los de verdad. */
File ajustes()
{
    auto base = File::getSpecialLocation (File::userApplicationDataDirectory);
   #if JUCE_MAC
    base = base.getChildFile ("Application Support");
   #endif
    const auto copia = base.getChildFile ("trastazo-prueba-video/settings.json");
    const auto original = base.getChildFile ("trastazo/settings.json");
    if (! copia.existsAsFile() && original.existsAsFile())
    {
        copia.getParentDirectory().createDirectory();
        original.copyFileTo (copia);
    }
    return copia;
}

/** Escribe el sonido desde su propio hilo. */
class EscritorSonido final : private Thread
{
public:
    explicit EscritorSonido (File destino) : Thread ("Sonido"), archivo (std::move (destino))
    {
        prueba::empezarSonido();
        startThread();
    }
    ~EscritorSonido() override
    {
        prueba::pararSonido();
        stopThread (5000);
    }

private:
    void run() override
    {
        while (! threadShouldExit())
        {
            wait (50);
            escribir();
        }
        escribir();
    }
    void escribir()
    {
        const auto trozo = prueba::recogerSonido();
        const auto muestras = (int) trozo.muestras.size() / 2;
        if (muestras == 0)
            return;
        if (escritor == nullptr)
        {
            std::unique_ptr<OutputStream> salida = archivo.createOutputStream();
            escritor = WavAudioFormat().createWriterFor (salida, AudioFormatWriterOptions {}.withSampleRate (trozo.frecuencia).withNumChannels (2).withBitsPerSample (24));
            if (escritor == nullptr)
                return;
        }
        AudioBuffer<float> buffer (2, muestras);
        for (int i = 0; i < muestras * 2; ++i)
            buffer.setSample (i % 2, i / 2, trozo.muestras[(size_t) i]);
        escritor->writeFromAudioSampleBuffer (buffer, 0, muestras);
    }

    const File archivo;
    std::unique_ptr<AudioFormatWriter> escritor;
};

WebBrowserComponent::Options opciones()
{
    using Options = WebBrowserComponent::Options;
   #if JUCE_WINDOWS
    return Options {}.withBackend (Options::Backend::webview2)
        .withWinWebView2Options (Options::WinWebView2 {}
            .withUserDataFolder (File::getSpecialLocation (File::windowsLocalAppData).getChildFile ("trastazo-prueba-video/WebView2")));
   #else
    return Options {};
   #endif
}

std::optional<WebBrowserComponent::Resource> servir (const String& ruta)
{
    const auto file = findPageFile (ruta);
    if (! file.has_value())
        return std::nullopt;
    const auto* inicio = reinterpret_cast<const std::byte*> (file->data);
    return WebBrowserComponent::Resource { { inicio, inicio + file->size }, file->mimeType };
}

class Principal final : public Component, private Timer
{
public:
    Principal (SoundController& c, AudioEngine& e, AudioDevices& d, bool automatica, bool conservar)
        : control (c), motor (e), aparatos (d), solo (automatica),
          segundosSin (automatica ? 5 : 60), segundosGrabando (automatica ? 20 : 300),
          web (opciones()
                   .withKeepPageLoadedWhenBrowserIsHidden()
                   .withNativeIntegrationEnabled()
                   .withResourceProvider (servir)
                   .withUserScript (conservar ? "window.conservarDibujo = true;" : "")
                   .withUserScript (String::fromUTF8 (PruebaData::grabar_js, PruebaData::grabar_jsSize))
                   .withEventListener ("soundCommand", [this] (const var& v) { if (const auto orden = parseCommand (v)) control.handle (*orden); })
                   .withEventListener ("medida", [this] (const var& v) { medir (v); })
                   .withEventListener ("ejemploListo", [this] (const var&) { arrancar(); })
                   .withEventListener ("copia", [this] (const var& v) { copia = v["texto"].toString(); })
                   .withEventListener ("camara", [this] (const var& v) { camaraLista (v); })
                   .withEventListener ("grabacionEmpezada", [this] (const var& v) { grabacionEmpezada (v); })
                   .withEventListener ("grabacionFallida", [this] (const var& v) { fallar (v["error"].toString()); })
                   .withEventListener ("trozo", [this] (const var& v) { guardarTrozo (v["datos"].toString()); })
                   .withEventListener ("grabacionTerminada", [this] (const var& v) { terminada (v["copiadas"]); }))
    {
        control.onState = [this] (const SoundState& s) { web.emitEventIfBrowserIsVisible ("soundState", toVar (s)); };
        control.onInputLevel = [this] (float nivel)
        {
            auto o = std::make_unique<DynamicObject>();
            o->setProperty ("peak", nivel);
            web.emitEventIfBrowserIsVisible ("inputLevel", o.release());
        };
        control.onAudioClock = [this] (const AudioClockState& r) { web.emitEventIfBrowserIsVisible ("audioClock", toVar (r)); };

        empezar.onClick = [this] { arrancar(); };
        copiar.onClick = [this] { SystemClipboard::copyTextToClipboard (resultado); };
        abrir.onClick = [this] { carpeta.revealToUser(); };
        copiar.setEnabled (false);
        abrir.setEnabled (false);
        for (auto* b : { &empezar, &copiar, &abrir })
            addAndMakeVisible (b);
        texto.setText (u ("Abre una partitura, pulsa «Tocar», enciende tu guitarra y pulsa «Empezar la prueba»."), dontSendNotification);
        addAndMakeVisible (texto);
        addAndMakeVisible (web);
        web.goToURL (WebBrowserComponent::getResourceProviderRoot());
        startTimer (60);
        if (solo)
            Timer::callAfterDelay (4000, [this]
            {
                web.evaluateJavascript ("window.prueba.abrirEjemplo('" + Base64::toBase64 (PruebaData::demo_gp, (size_t) PruebaData::demo_gpSize) + "'); 0;");
                Timer::callAfterDelay (150000, [this] { fallar (u ("no ha terminado a tiempo")); });
            });
    }

    ~Principal() override
    {
        stopTimer();
        control.onState = nullptr;
        control.onInputLevel = nullptr;
        control.onAudioClock = nullptr;
    }

    void resized() override
    {
        auto zona = getLocalBounds();
        auto barra = zona.removeFromTop (40).reduced (4);
        empezar.setBounds (barra.removeFromLeft (170));
        copiar.setBounds (barra.removeFromLeft (150).withTrimmedLeft (4));
        abrir.setBounds (barra.removeFromLeft (150).withTrimmedLeft (4));
        texto.setBounds (barra.withTrimmedLeft (8));
        web.setBounds (zona);
    }

private:
    enum class Fase { quieta, camara, sinGrabar, preparando, grabando, cerrando };

    void timerCallback() override
    {
        if (! ritmoMirado && isShowing())
        {
            ritmoMirado = true;
            sinLimite = platform::removeFrameRateLimit (web);
        }
        control.tick();
    }

    int cortesAhora() const { return aparatos.xRunCount() + motor.lateBlocks(); }

    void arrancar()
    {
        if (fase != Fase::quieta)
            return;
        empezar.setEnabled (false);
        copiar.setEnabled (false);
        fase = Fase::camara;
        decir (u ("Encendiendo la cámara..."));
        web.evaluateJavascript (String ("window.prueba.encenderCamara(") + (solo ? "true" : "false") + "); 0;");
    }

    void camaraLista (const var& v)
    {
        if (fase != Fase::camara)
            return;
        if (v.hasProperty ("error"))
            return fallar (u ("la cámara: ") + v["error"].toString());
        if (v["descripcion"].toString() != "ya encendida")
            camara = v["descripcion"].toString();
        empezarFase (Fase::sinGrabar);
    }

    void empezarFase (Fase nueva)
    {
        fase = nueva;
        medida = {};
        cortesAlEmpezar = cortesAhora();
        contar();
    }

    void contar()
    {
        const auto total = fase == Fase::sinGrabar ? segundosSin : segundosGrabando;
        decir (String (fase == Fase::sinGrabar ? "1 de 2, sin grabar: " : "2 de 2, grabando: ") + String (roundToInt (medida.segundos())) + " de "
               + String (total) + u (" s de canción. Pulsa «Reproducir» y toca."));
    }

    void medir (const var& v)
    {
        if (fase != Fase::sinGrabar && fase != Fase::grabando)
            return;
        medida.milisegundos += (double) v["milisegundos"];
        medida.imagenes += (int) v["imagenes"];
        medida.lentas += (int) v["lentas"];
        medida.cortes = cortesAhora() - cortesAlEmpezar;
        contar();
        if (fase == Fase::sinGrabar && medida.segundos() >= segundosSin)
        {
            antes = medida;
            empezarGrabacion();
        }
        else if (fase == Fase::grabando && medida.segundos() >= segundosGrabando)
        {
            fase = Fase::cerrando;
            segundosReales = (Time::getMillisecondCounterHiRes() - horaEmpezada) / 1000;
            sonido.reset();
            web.evaluateJavascript ("window.prueba.parar(); 0;");
        }
    }

    void empezarGrabacion()
    {
        fase = Fase::preparando;
        carpeta = solo ? File::getCurrentWorkingDirectory().getChildFile ("prueba-video")
                       : File::getSpecialLocation (File::userDesktopDirectory).getChildFile ("Trastazo prueba video");
        carpeta.createDirectory();
        const auto archivo = carpeta.getChildFile ("video.mp4");
        archivo.deleteFile();
        carpeta.getChildFile ("sonido.wav").deleteFile();
        video = std::make_unique<FileOutputStream> (archivo);
        if (video->failedToOpen())
            return fallar ("no se puede escribir en " + carpeta.getFullPathName());
        web.evaluateJavascript ("window.prueba.empezar(); 0;");
    }

    void grabacionEmpezada (const var& v)
    {
        if (fase != Fase::preparando)
            return;
        formato = v["tipo"].toString() + ", 1920x" + v["alto"].toString();
        horaEmpezada = Time::getMillisecondCounterHiRes();
        sonido = std::make_unique<EscritorSonido> (carpeta.getChildFile ("sonido.wav"));
        empezarFase (Fase::grabando);
    }

    void guardarTrozo (const String& base64)
    {
        if (video == nullptr)
            return;
        const auto inicio = Time::getMillisecondCounterHiRes();
        Base64::convertFromBase64 (*video, base64);
        peorTrozo = jmax (peorTrozo, Time::getMillisecondCounterHiRes() - inicio);
    }

    void terminada (int copiadas)
    {
        if (fase != Fase::cerrando)
            return;
        const auto megas = (double) video->getPosition() / 1e6;
        video.reset();
        const auto enVideo = segundosReales > 0 ? copiadas / segundosReales : 0;
        const auto cumple = medida.porSegundo() >= minimoPorSegundo && medida.parteLenta() <= maximoLentas && medida.cortes == 0 && enVideo >= minimoEnVideo;
        const auto conGuitarra = motor.isListening();
        StringArray l;
        l.add (cumple ? (conGuitarra ? "CUMPLE" : u ("CUMPLE, pero con la guitarra apagada")) : "NO CUMPLE");
        l.add ("Sin grabar: " + antes.texto());
        l.add ("Grabando:   " + medida.texto());
        l.add (u ("Vídeo:      ") + String (enVideo, 1) + u (" imágenes/s, ") + String (megas, 1) + " MB, " + formato);
        l.add ("Copia:      " + copia);
        l.add (u ("Cámara:     ") + camara);
        l.add ("Sonido:     " + String (prueba::sonidoPerdido()) + " muestras perdidas; el trozo que más ha tardado, " + String (peorTrozo, 1) + " ms");
        const auto estado = control.state();
        l.add ("Interfaz:   " + (estado.output.selected ? estado.output.selected->name : String ("ninguna")) + ", plugin "
               + estado.plugin.selected.value_or ("ninguno"));
        l.add ("Sistema:    " + SystemStats::getOperatingSystemName() + ", " + SystemStats::getCpuModel() + (sinLimite ? "" : u (", con el límite de imágenes")));
        acabar (l.joinIntoString ("\n"), 0);
    }

    void fallar (const String& motivo)
    {
        if (fase == Fase::quieta && ! solo)
            return;
        sonido.reset();
        video.reset();
        web.evaluateJavascript ("window.prueba.parar(); 0;");
        acabar ("FALLO en la fase " + String ((int) fase) + ": " + motivo, 1);
    }

    void acabar (const String& texto1, int codigo)
    {
        resultado = texto1;
        fase = Fase::quieta;
        empezar.setEnabled (true);
        copiar.setEnabled (true);
        abrir.setEnabled (carpeta.isDirectory());
        decir (resultado.upToFirstOccurrenceOf ("\n", false, false) + u (". Pulsa «Copiar resultado» y pégalo en el chat."));
        if (solo)
        {
            std::cout << resultado << std::endl;
            File::getCurrentWorkingDirectory().getChildFile ("resultado.txt").replaceWithText (resultado + "\n");
            JUCEApplication::getInstance()->setApplicationReturnValue (codigo);
            JUCEApplication::quit();
        }
    }

    void decir (const String& t) { texto.setText (t, dontSendNotification); }

    SoundController& control;
    AudioEngine& motor;
    AudioDevices& aparatos;
    const bool solo;
    const int segundosSin, segundosGrabando;

    Fase fase = Fase::quieta;
    Medida medida, antes;
    int cortesAlEmpezar = 0;
    double horaEmpezada = 0, segundosReales = 0, peorTrozo = 0;
    bool ritmoMirado = false, sinLimite = false;
    String camara, formato, copia, resultado;
    File carpeta;
    std::unique_ptr<FileOutputStream> video;
    std::unique_ptr<EscritorSonido> sonido;

    TextButton empezar { "Empezar la prueba" }, copiar { "Copiar resultado" }, abrir { "Abrir la carpeta" };
    Label texto;
    WebBrowserComponent web;
};

class Ventana final : public DocumentWindow
{
public:
    explicit Ventana (Component* contenido) : DocumentWindow (u ("Trastazo: prueba de vídeo"), Colour (0xff0b0e17), allButtons)
    {
        setUsingNativeTitleBar (true);
        setContentOwned (contenido, false);
        setResizable (true, false);
        const auto pantalla = Desktop::getInstance().getDisplays().getPrimaryDisplay()->userBounds.toNearestInt();
        centreWithSize (jmin (1440, pantalla.getWidth() - 40), jmin (860, pantalla.getHeight() - 80));
        setVisible (true);
    }
    void closeButtonPressed() override { JUCEApplication::getInstance()->systemRequestedQuit(); }
};

struct Piezas
{
    Piezas (bool automatica, bool conservar) : ventana (new Principal (control, motor, aparatos, automatica, conservar)) { control.start(); }

    SoundBank sonidos { SoundData::default_sf3, SoundData::default_sf3Size };
    AudioEngine motor { AudioEngine::systemClock, [this] { return std::make_unique<BankSynth> (sonidos); } };
    JuceAudioDevices aparatos { motor, platform::createDeviceFamilies() };
    JucePluginHost plugins;
    Permiso permiso;
    SettingsStore guardado { ajustes() };
    SoundController control { { aparatos, plugins, permiso, guardado, motor, [] { return Time::getMillisecondCounterHiRes() / 1000.0; } } };
    Ventana ventana;
};

class Aplicacion final : public JUCEApplication
{
public:
    const String getApplicationName() override { return "Trastazo Prueba Video"; }
    const String getApplicationVersion() override { return "0.1.0"; }
    void initialise (const String& orden) override { piezas = std::make_unique<Piezas> (orden.contains ("--automatica"), orden.contains ("--conservar")); }
    void shutdown() override { piezas.reset(); }

private:
    std::unique_ptr<Piezas> piezas;
};
}

START_JUCE_APPLICATION (Aplicacion)
