#include "Motor.h"
#include "Ritmo.h"

#include <BinaryData.h>
#include <juce_gui_extra/juce_gui_extra.h>

using namespace juce;

namespace
{
constexpr double segundosPrueba = 300;
constexpr double minimoPorSegundo = 59;
constexpr double maximoLentas = 0.01;

String u (const char* texto) { return String::fromUTF8 (texto); }

struct Recurso
{
    const char* datos = nullptr;
    int bytes = 0;
};

Recurso buscarRecurso (const String& nombre)
{
    for (int i = 0; i < BinaryData::namedResourceListSize; ++i)
        if (nombre == BinaryData::originalFilenames[i])
        {
            Recurso r;
            r.datos = BinaryData::getNamedResource (BinaryData::namedResourceList[i], r.bytes);
            return r;
        }
    return {};
}

std::optional<WebBrowserComponent::Resource> servir (const String& ruta)
{
    const auto nombre = ruta == "/" ? String ("index.html") : ruta.fromLastOccurrenceOf ("/", false, false);
    const auto r = buscarRecurso (nombre);
    if (r.datos == nullptr)
        return {};
    const auto* inicio = reinterpret_cast<const std::byte*> (r.datos);
    const String tipo = nombre.endsWith (".html") ? "text/html"
                      : nombre.endsWith (".js")   ? "text/javascript"
                      : nombre.endsWith (".css")  ? "text/css"
                                                  : "application/octet-stream";
    return WebBrowserComponent::Resource { { inicio, inicio + r.bytes }, tipo };
}

// Mete el archivo de ejemplo en el selector de la página, como si lo eligiera el usuario.
constexpr const char* abrirEjemplo = R"js(
fetch('/demo.gp').then((r) => r.arrayBuffer()).then((datos) => {
  const lista = new DataTransfer();
  lista.items.add(new File([datos], 'demo.gp'));
  const selector = document.querySelector('input[type=file]');
  selector.files = lista.files;
  selector.dispatchEvent(new Event('change'));
});
0;
)js";

struct Fluidez
{
    double milisegundos = 0, peor = 0, trabajoPeor = 0;
    int imagenes = 0, lentas = 0, ancho = 0, alto = 0;
    bool reproduciendo = false;
    String reparto;

    static Fluidez leer (const var& v)
    {
        Fluidez f;
        f.milisegundos = v["milisegundos"];
        f.peor = v["peor"];
        f.trabajoPeor = v["trabajoPeor"];
        f.imagenes = v["imagenes"];
        f.lentas = v["lentas"];
        f.ancho = v["ancho"];
        f.alto = v["alto"];
        f.reproduciendo = v["reproduciendo"];
        f.reparto = v["reparto"].toString();
        return f;
    }

    double porSegundo() const { return milisegundos > 0 ? imagenes * 1000.0 / milisegundos : 0; }
    double parteLenta() const { return imagenes > 0 ? (double) lentas / imagenes : 0; }
    bool cumple() const       { return porSegundo() >= minimoPorSegundo && parteLenta() <= maximoLentas; }

    String texto() const
    {
        return String (porSegundo(), 1) + u (" imágenes/s, ") + String (parteLenta() * 100, 2) + " % lentas (" + String (lentas) + " de "
             + String (imagenes) + "), la peor " + String (roundToInt (peor)) + u (" ms, página hasta ") + String (trabajoPeor, 1) + " ms, "
             + String (ancho) + "x" + String (alto);
    }
};

class VentanaAuxiliar final : public DocumentWindow
{
public:
    VentanaAuxiliar (const String& nombre, Component* contenido, bool redimensionable)
        : DocumentWindow (nombre, Colours::darkgrey, DocumentWindow::closeButton)
    {
        setUsingNativeTitleBar (true);
        setContentOwned (contenido, true);
        setResizable (redimensionable, false);
        centreWithSize (getWidth(), getHeight());
        setVisible (true);
    }
    void closeButtonPressed() override { setVisible (false); }
};

class Principal final : public Component, private Timer
{
public:
    Principal()
        : web (WebBrowserComponent::Options {}
                   .withKeepPageLoadedWhenBrowserIsHidden()
                   .withNativeIntegrationEnabled()
                   .withResourceProvider ([] (const String& ruta) { return servir (ruta); })
                   .withUserScript (codigo ("fluidez.js"))
                   .withUserScript (codigo ("diagnostico.js"))
                   .withEventListener ("ritmo", [this] (const var& v) { ritmo.setToggleState (v["pantalla"], dontSendNotification); aplicarRitmo(); })
                   .withEventListener ("diagnostico", [this] (const var& v) { recibirDiagnostico (v); })
                   .withEventListener ("fluidez", [this] (const var& v) { recibirFluidez (Fluidez::leer (v)); }))
    {
        addDefaultFormatsToManager (formatos);

        for (Component* c : std::initializer_list<Component*> { &audio, &plugins, &cargar, &abrirVentana, &escuchar, &volumen, &ritmo,
                                                               &ejemplo, &diagnostico, &prueba, &copiar, &estado, &web })
            addAndMakeVisible (c);

        volumen.setRange (0.0, 1.0);
        volumen.setValue (motor.volumen);
        volumen.setSliderStyle (Slider::LinearHorizontal);
        volumen.setTextBoxStyle (Slider::NoTextBox, true, 0, 0);
        volumen.setTooltip ("Volumen");
        volumen.onValueChange = [this] { motor.volumen = (float) volumen.getValue(); };

        audio.onClick = [this] { mostrarAudio(); };
        cargar.onClick = [this]
        {
            if (const int i = plugins.getSelectedItemIndex(); i >= 0)
                cargarPlugin (rutas[i]);
        };
        abrirVentana.onClick = [this] { mostrarPlugin(); };
        escuchar.onClick = [this] { motor.escuchar = escuchar.getToggleState(); };
        ejemplo.onClick = [this] { web.evaluateJavascript (abrirEjemplo, nullptr); };
        ritmo.setToggleState (true, dontSendNotification);
        ritmo.onClick = [this] { aplicarRitmo(); };
        diagnostico.onClick = [this]
        {
            if (probando)
                terminarPrueba (false);
            textoDiagnostico.clear();
            web.evaluateJavascript ("window.trastazoDiagnostico(); 0;", nullptr);
        };
        prueba.onClick = [this] { if (probando) terminarPrueba (false); else empezarPrueba(); };
        copiar.onClick = [this]
        {
            SystemClipboard::copyTextToClipboard (informe());
            aviso = "Resultado copiado.";
        };

        buscarPlugins();
        setSize (1440, 820);
        web.goToURL (WebBrowserComponent::getResourceProviderRoot());

        RuntimePermissions::request (RuntimePermissions::recordAudio, [this] (bool concedido)
        {
            aviso = dispositivos.initialise (concedido ? 1 : 0, 2, nullptr, true);
            auto ajuste = dispositivos.getAudioDeviceSetup();
            ajuste.bufferSize = 64;
            dispositivos.setAudioDeviceSetup (ajuste, true);
            dispositivos.addAudioCallback (&motor);
            startTimerHz (4);
        });
    }

    ~Principal() override
    {
        stopTimer();
        dispositivos.removeAudioCallback (&motor);
        ventanaPlugin.reset();
        ventanaAudio.reset();
        motor.ponerPlugin (nullptr);
    }

    void resized() override
    {
        auto r = getLocalBounds();
        auto barra = r.removeFromTop (76).reduced (8, 6);
        web.setBounds (r);

        auto fila = barra.removeFromTop (30);
        auto poner = [&fila] (Component& c, int ancho) { c.setBounds (fila.removeFromLeft (ancho)); fila.removeFromLeft (6); };
        poner (audio, 80);
        poner (plugins, 170);
        poner (cargar, 70);
        poner (abrirVentana, 130);
        poner (escuchar, 90);
        poner (volumen, 80);
        poner (ritmo, 170);
        poner (ejemplo, 135);
        poner (diagnostico, 100);
        poner (prueba, 145);
        poner (copiar, 125);
        estado.setBounds (barra);
    }

    void paint (Graphics& g) override { g.fillAll (getLookAndFeel().findColour (ResizableWindow::backgroundColourId)); }

private:
    static String codigo (const String& nombre)
    {
        const auto r = buscarRecurso (nombre);
        return String::fromUTF8 (r.datos, r.bytes);
    }

    void buscarPlugins()
    {
        for (auto* formato : formatos.getFormats())
            for (auto& ruta : formato->searchPathsForPlugins (formato->getDefaultLocationsToSearch(), true, false))
            {
                if (ruta.startsWith ("AudioUnit:") && (! ruta.startsWith ("AudioUnit:Effects/") || ruta.endsWith (",appl")))
                    continue;
                rutas.add (ruta);
                const auto nombre = File::isAbsolutePath (ruta) ? File (ruta).getFileNameWithoutExtension()
                                                                : formato->getNameOfPluginFromIdentifier (ruta);
                plugins.addItem (nombre + " (" + formato->getName() + ")", rutas.size());
                if (plugins.getSelectedId() == 0 && nombre.removeCharacters (" -_").containsIgnoreCase ("tonegrid"))
                    plugins.setSelectedId (rutas.size());
            }
        plugins.setTextWhenNothingSelected (rutas.isEmpty() ? "No hay plugins" : "Elige un plugin");
    }

    void cargarPlugin (const String& ruta)
    {
        OwnedArray<PluginDescription> tipos;
        for (auto* f : formatos.getFormats())
            if (tipos.isEmpty() && f->fileMightContainThisPluginType (ruta))
                f->findAllTypesForFile (tipos, ruta);
        if (tipos.isEmpty())
        {
            aviso = "No se ha podido abrir " + ruta;
            return;
        }

        const auto ajuste = dispositivos.getAudioDeviceSetup();
        const bool hayInterfaz = ajuste.sampleRate > 0 && ajuste.bufferSize > 0;
        aviso = "Cargando " + tipos[0]->name + "...";
        formatos.createPluginInstanceAsync (*tipos[0], hayInterfaz ? ajuste.sampleRate : 48000.0, hayInterfaz ? ajuste.bufferSize : 64,
            [seguro = SafePointer<Principal> (this)] (std::unique_ptr<AudioPluginInstance> p, const String& error)
            {
                if (seguro == nullptr)
                    return;
                if (p == nullptr)
                {
                    seguro->aviso = "Error al cargar: " + error;
                    return;
                }
                seguro->ventanaPlugin.reset();
                const auto nombre = p->getName();
                const auto problema = seguro->motor.ponerPlugin (std::move (p));
                seguro->aviso = problema.isEmpty() ? nombre + u (" cargado. Marca «Escuchar» para oírte.") : problema;
                if (problema.isEmpty())
                    seguro->mostrarPlugin();
            });
    }

    void aplicarRitmo()
    {
        const bool querido = ritmo.getToggleState();
        const bool cambiado = usarRitmoDePantalla (web, querido);
        modoRitmo = ! cambiado ? u ("sin cambiar, WebKit no lo permite") : querido ? String ("el de la pantalla") : String ("normal de WebKit");
        if (probando)
            terminarPrueba (false);
    }

    void mostrarPlugin()
    {
        auto* p = motor.getPlugin();
        if (p == nullptr)
        {
            aviso = "Primero carga un plugin.";
            return;
        }
        if (ventanaPlugin == nullptr)
        {
            auto* editor = p->createEditorAndMakeActive();
            const bool redimensionable = editor != nullptr && editor->isResizable();
            ventanaPlugin = std::make_unique<VentanaAuxiliar> (p->getName(), editor != nullptr ? editor : new GenericAudioProcessorEditor (*p),
                                                               redimensionable);
        }
        ventanaPlugin->setVisible (true);
        ventanaPlugin->toFront (true);
    }

    void mostrarAudio()
    {
        if (ventanaAudio == nullptr)
        {
            auto* selector = new AudioDeviceSelectorComponent (dispositivos, 1, 1, 2, 2, false, false, false, false);
            selector->setSize (480, 420);
            ventanaAudio = std::make_unique<VentanaAuxiliar> ("Audio", selector, false);
        }
        ventanaAudio->setVisible (true);
        ventanaAudio->toFront (true);
    }

    int cortes() const { return jmax (0, dispositivos.getXRunCount()) - cortesAlEmpezar + motor.bloquesTardios.load(); }

    void empezarPrueba()
    {
        if (motor.getPlugin() == nullptr || ! escuchar.getToggleState())
        {
            aviso = "Carga el plugin y marca Escuchar antes de empezar.";
            return;
        }
        motor.borrarContadores();
        cortesAlEmpezar = jmax (0, dispositivos.getXRunCount());
        configPrueba = configuracion();
        resultado.clear();
        fluidez = {};
        probando = true;
        esperandoReinicio = true;
        prueba.setButtonText ("Parar la prueba");
        aviso = u ("Pon la canción en marcha y toca.");
        // Hasta que la página confirma, los datos que lleguen son de antes de empezar.
        web.evaluateJavascript ("window.trastazoFluidez.reiniciar(); 0;",
                                [seguro = SafePointer<Principal> (this)] (WebBrowserComponent::EvaluationResult)
                                { if (seguro != nullptr) seguro->esperandoReinicio = false; });
    }

    void recibirFluidez (const Fluidez& nueva)
    {
        if (esperandoReinicio)
            return;
        fluidez = nueva;
        if (probando && fluidez.milisegundos >= segundosPrueba * 1000)
            terminarPrueba (true);
    }

    void recibirDiagnostico (const var& v)
    {
        if (v.hasProperty ("aviso"))
            aviso = v["aviso"].toString();
        if (v.hasProperty ("linea"))
            textoDiagnostico << "\n- " << v["linea"].toString();
        if (v["terminado"])
            aviso = u ("Diagnóstico terminado. Pulsa Copiar resultado.");
    }

    void terminarPrueba (bool completa)
    {
        probando = false;
        prueba.setButtonText ("Prueba de 5 minutos");
        const int n = cortes();
        const bool mismaConfig = configPrueba == configuracion();
        const String veredicto = ! mismaConfig ? u ("no vale: cambió la configuración de audio")
                               : ! completa    ? String ("incompleta")
                               : fluidez.cumple() && n == 0 ? String ("CUMPLE") : String ("NO CUMPLE");
        resultado = "Prueba:    " + String (roundToInt (fluidez.milisegundos / 1000)) + u (" s de canción -> ") + veredicto
                  + "\nAutopista: " + fluidez.texto()
                  + "\nReparto:   " + fluidez.reparto
                  + "\nRitmo:     " + modoRitmo
                  + "\nAudio:     " + String (n) + u (" cortes, carga máxima ") + String (roundToInt (motor.cargaMaxima.load() * 100)) + " %";
        aviso = "Prueba terminada (" + veredicto + "). Pulsa Copiar resultado.";
    }

    String configuracion() const
    {
        auto* d = dispositivos.getCurrentAudioDevice();
        if (d == nullptr)
            return "sin interfaz";
        const auto a = dispositivos.getAudioDeviceSetup();
        return a.inputDeviceName + " -> " + a.outputDeviceName + ", " + String (roundToInt (d->getCurrentSampleRate())) + " Hz, "
             + String (d->getCurrentBufferSizeSamples()) + " muestras";
    }

    void timerCallback() override
    {
        // La página necesita estar ya en una ventana para encontrar su vista.
        if (modoRitmo.isEmpty())
            aplicarRitmo();

        String linea2 = "Autopista: ";
        if (fluidez.imagenes > 0)
            linea2 << fluidez.texto();
        else
            linea2 << u ("sin medir, pon la canción en marcha");
        if (probando)
            linea2 << "   Quedan " << jmax (0, roundToInt (segundosPrueba - fluidez.milisegundos / 1000)) << " s, " << cortes() << " cortes";
        estado.setText (aviso + "   [" + configuracion() + ", entrada "
                            + String (roundToInt (Decibels::gainToDecibels (motor.nivelEntrada.load(), -90.0f))) + " dB]\n" + linea2,
                        dontSendNotification);
    }

    String informe() const
    {
        auto* p = motor.getPlugin();
        return (resultado.isEmpty() ? "Prueba:    pendiente\nAutopista: " + fluidez.texto() : resultado)
             + "\nInterfaz:  " + (resultado.isEmpty() ? configuracion() : configPrueba)
             + "\nPlugin:    " + (p != nullptr ? p->getName() + " " + p->getPluginDescription().version + " ("
                                                   + p->getPluginDescription().pluginFormatName + ")"
                                                : String ("ninguno"))
             + (textoDiagnostico.isEmpty() ? String() : u ("\nDiagnóstico:") + textoDiagnostico)
             + "\nMac:       " + estadoDelMac()
             + "\n" + SystemStats::getOperatingSystemName() + ", " + SystemStats::getDeviceDescription() + ", " + SystemStats::getCpuModel();
    }

    // El motor se destruye después del dispositivo que lo llama.
    Motor motor;
    AudioDeviceManager dispositivos;
    AudioPluginFormatManager formatos;
    std::unique_ptr<VentanaAuxiliar> ventanaPlugin, ventanaAudio;
    StringArray rutas;

    ToggleButton ritmo { "Ritmo de la pantalla" };
    TextButton audio { "Audio..." }, cargar { "Cargar" }, abrirVentana { "Ventana del plugin" }, ejemplo { u ("Canción de ejemplo") }, diagnostico { u ("Diagnóstico") },
        prueba { "Prueba de 5 minutos" }, copiar { "Copiar resultado" };
    ComboBox plugins;
    ToggleButton escuchar { "Escuchar" };
    Slider volumen;
    Label estado;

    String aviso, resultado, configPrueba, modoRitmo, textoDiagnostico;
    Fluidez fluidez;
    bool probando = false, esperandoReinicio = false;
    int cortesAlEmpezar = 0;

    WebBrowserComponent web;
};

class Ventana final : public DocumentWindow
{
public:
    Ventana() : DocumentWindow ("Trastazo: prueba de la autopista", Colours::darkgrey, DocumentWindow::allButtons)
    {
        setUsingNativeTitleBar (true);
        setContentOwned (new Principal(), true);
        setResizable (true, false);
        centreWithSize (getWidth(), getHeight());
        setVisible (true);
    }
    void closeButtonPressed() override { JUCEApplication::getInstance()->systemRequestedQuit(); }
};

class Aplicacion final : public JUCEApplication
{
public:
    const String getApplicationName() override    { return "Trastazo Prueba Autopista"; }
    const String getApplicationVersion() override { return "0.1.0"; }
    void initialise (const String&) override      { ventana = std::make_unique<Ventana>(); }
    void shutdown() override                      { ventana.reset(); }

private:
    std::unique_ptr<Ventana> ventana;
};
}

START_JUCE_APPLICATION (Aplicacion)
