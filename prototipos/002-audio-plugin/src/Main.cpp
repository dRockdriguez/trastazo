#include "Motor.h"

using namespace juce;

namespace
{
constexpr double limiteMs = 12.0;
constexpr int segundosPrueba = 300;

class VentanaPlugin final : public DocumentWindow
{
public:
    explicit VentanaPlugin (AudioPluginInstance& p)
        : DocumentWindow (p.getName(), Colours::black, DocumentWindow::closeButton)
    {
        setUsingNativeTitleBar (true);
        auto* editor = p.createEditorAndMakeActive();
        setContentOwned (editor != nullptr ? editor : new GenericAudioProcessorEditor (p), true);
        setResizable (editor != nullptr && editor->isResizable(), false);
        centreWithSize (getWidth(), getHeight());
        setVisible (true);
    }
    void closeButtonPressed() override { setVisible (false); }
};

class Principal final : public Component, private Timer
{
public:
    Principal()
    {
        addDefaultFormatsToManager (formatos);

        selector = std::make_unique<AudioDeviceSelectorComponent> (dispositivos, 1, 1, 2, 2, false, false, false, false);
        addAndMakeVisible (*selector);

        for (auto* b : { &elegir, &cargar, &abrirVentana, &medir, &prueba, &copiar })
            addAndMakeVisible (b);
        addAndMakeVisible (plugins);
        addAndMakeVisible (escuchar);
        addAndMakeVisible (volumen);
        addAndMakeVisible (etiquetaVolumen);
        addAndMakeVisible (informe);

        etiquetaVolumen.setText ("Volumen", dontSendNotification);
        volumen.setRange (0.0, 1.0);
        volumen.setValue (motor.volumen);
        volumen.setSliderStyle (Slider::LinearHorizontal);
        volumen.setTextBoxStyle (Slider::NoTextBox, true, 0, 0);
        volumen.onValueChange = [this] { motor.volumen = (float) volumen.getValue(); };

        informe.setMultiLine (true);
        informe.setReadOnly (true);
        informe.setFont (FontOptions (Font::getDefaultMonospacedFontName(), 14.0f, Font::plain));

        escuchar.onClick = [this]
        {
            motor.escuchar = escuchar.getToggleState();
            if (! escuchar.getToggleState() && pruebaHasta > 0)
                terminarPrueba (false);
        };
        elegir.onClick = [this] { elegirArchivo(); };
        cargar.onClick = [this]
        {
            if (const int i = plugins.getSelectedItemIndex(); i >= 0)
                cargarPlugin (rutas[i]);
        };
        abrirVentana.onClick = [this] { mostrarVentana(); };
        medir.onClick = [this] { empezarMedida(); };
        prueba.onClick = [this] { if (pruebaHasta > 0) terminarPrueba (false); else empezarPrueba(); };
        copiar.onClick = [this] { SystemClipboard::copyTextToClipboard (textoInforme()); aviso = "Resultado copiado."; };

        buscarPlugins();
        setSize (900, 700);

        RuntimePermissions::request (RuntimePermissions::recordAudio, [this] (bool concedido)
        {
            aviso = dispositivos.initialise (concedido ? 1 : 0, 2, nullptr, true);
            auto ajuste = dispositivos.getAudioDeviceSetup();
            ajuste.bufferSize = 64;
            ajuste.sampleRate = 48000;
            dispositivos.setAudioDeviceSetup (ajuste, true);
            dispositivos.addAudioCallback (&motor);
            startTimerHz (10);
        });
    }

    ~Principal() override
    {
        stopTimer();
        dispositivos.removeAudioCallback (&motor);
        ventana.reset();
        motor.ponerPlugin (nullptr);
    }

    void resized() override
    {
        auto r = getLocalBounds().reduced (12);
        auto izquierda = r.removeFromLeft (r.getWidth() / 2 - 6);
        r.removeFromLeft (12);
        selector->setBounds (izquierda);

        auto fila = [&r] { auto f = r.removeFromTop (32); r.removeFromTop (8); return f; };
        plugins.setBounds (fila());
        auto f = fila();
        const int tercio = f.getWidth() / 3;
        cargar.setBounds (f.removeFromLeft (tercio).withTrimmedRight (6));
        elegir.setBounds (f.removeFromLeft (tercio).withTrimmedRight (6));
        abrirVentana.setBounds (f);
        f = fila();
        escuchar.setBounds (f.removeFromLeft (110));
        etiquetaVolumen.setBounds (f.removeFromLeft (70));
        volumen.setBounds (f);
        f = fila();
        medir.setBounds (f.removeFromLeft (f.getWidth() / 2).withTrimmedRight (6));
        prueba.setBounds (f);
        copiar.setBounds (r.removeFromBottom (32));
        r.removeFromBottom (8);
        informe.setBounds (r);
    }

    void paint (Graphics& g) override { g.fillAll (getLookAndFeel().findColour (ResizableWindow::backgroundColourId)); }

private:
    void buscarPlugins()
    {
        for (auto* formato : formatos.getFormats())
            for (auto& ruta : formato->searchPathsForPlugins (formato->getDefaultLocationsToSearch(), true, false))
            {
                // Los AU de Apple y los instrumentos no interesan aquí.
                if (ruta.startsWith ("AudioUnit:") && (! ruta.startsWith ("AudioUnit:Effects/") || ruta.endsWith (",appl")))
                    continue;
                rutas.add (ruta);
                const auto nombre = File::isAbsolutePath (ruta) ? File (ruta).getFileNameWithoutExtension()
                                                                : formato->getNameOfPluginFromIdentifier (ruta);
                plugins.addItem (nombre + " (" + formato->getName() + ")", rutas.size());
                if (plugins.getSelectedId() == 0 && nombre.removeCharacters (" -_").containsIgnoreCase ("tonegrid"))
                    plugins.setSelectedId (rutas.size());
            }
        plugins.setTextWhenNothingSelected (rutas.isEmpty() ? "No se han encontrado plugins" : "Elige un plugin");
    }

    void elegirArchivo()
    {
        const File carpeta ("/Library/Audio/Plug-Ins");
        selectorArchivo = std::make_unique<FileChooser> ("Elige un plugin", carpeta, "*.vst3;*.component");
        selectorArchivo->launchAsync (FileBrowserComponent::openMode | FileBrowserComponent::canSelectFiles
                                          | FileBrowserComponent::canSelectDirectories,
                                      [this] (const FileChooser& fc)
                                      {
                                          if (fc.getResult() != File())
                                              cargarPlugin (fc.getResult().getFullPathName());
                                      });
    }

    void cargarPlugin (const String& ruta)
    {
        OwnedArray<PluginDescription> tipos;
        for (auto* f : formatos.getFormats())
            if (tipos.isEmpty() && f->fileMightContainThisPluginType (ruta))
                f->findAllTypesForFile (tipos, ruta);

        const PluginDescription* elegido = nullptr;
        for (auto* t : tipos)
            if (elegido == nullptr || (elegido->isInstrument && ! t->isInstrument))
                elegido = t;
        if (elegido == nullptr)
        {
            aviso = "No se ha podido abrir " + ruta;
            return;
        }

        const auto ajuste = dispositivos.getAudioDeviceSetup();
        aviso = "Cargando " + elegido->name + "...";
        const bool hayInterfaz = ajuste.sampleRate > 0 && ajuste.bufferSize > 0;
        formatos.createPluginInstanceAsync (*elegido, hayInterfaz ? ajuste.sampleRate : 48000.0, hayInterfaz ? ajuste.bufferSize : 64,
            [seguro = SafePointer<Principal> (this)] (std::unique_ptr<AudioPluginInstance> p, const String& error)
            {
                if (seguro == nullptr)
                    return;
                if (p == nullptr)
                {
                    seguro->aviso = "Error al cargar: " + error;
                    return;
                }
                seguro->ventana.reset();
                const auto nombre = p->getName();
                const auto problema = seguro->motor.ponerPlugin (std::move (p));
                seguro->aviso = problema.isEmpty() ? nombre + " cargado." : problema;
                if (problema.isEmpty())
                    seguro->mostrarVentana();
            });
    }

    void mostrarVentana()
    {
        if (motor.getPlugin() == nullptr)
            aviso = "Primero carga un plugin.";
        else if (ventana == nullptr)
            ventana = std::make_unique<VentanaPlugin> (*motor.getPlugin());
        else
            ventana->setVisible (true);
        if (ventana != nullptr)
            ventana->toFront (true);
    }

    void empezarMedida()
    {
        if (pruebaHasta > 0)
        {
            aviso = "Termina antes la prueba de 5 minutos.";
            return;
        }
        motor.empezarMedida();
        midiendo = motor.medidaEnCurso();
        aviso = midiendo ? "Midiendo el retardo..." : "No hay ninguna interfaz abierta.";
    }

    int cortesInterfaz() const { return jmax (0, dispositivos.getXRunCount()); }

    void empezarPrueba()
    {
        if (motor.getPlugin() == nullptr || ! escuchar.getToggleState() || midiendo)
        {
            aviso = "Carga el plugin y pulsa Escuchar antes de empezar.";
            return;
        }
        motor.borrarContadores();
        cortesAlEmpezar = cortesInterfaz();
        configPrueba = configuracion();
        pruebaHasta = Time::getMillisecondCounterHiRes() + segundosPrueba * 1000.0;
        resultadoPrueba.clear();
        aviso = "Toca con normalidad hasta que termine.";
        prueba.setButtonText ("Parar la prueba");
    }

    void terminarPrueba (bool completa)
    {
        const double segundos = segundosPrueba - jmax (0.0, (pruebaHasta - Time::getMillisecondCounterHiRes()) / 1000.0);
        const int cortes = cortesInterfaz() - cortesAlEmpezar + motor.bloquesTardios.load();
        const bool mismaConfig = configPrueba == configuracion();
        resultadoPrueba = String (cortes) + " cortes en " + String (roundToInt (segundos)) + String::fromUTF8 (" s, carga máxima ")
                        + String (roundToInt (motor.cargaMaxima.load() * 100)) + " %"
                        + (! mismaConfig ? String::fromUTF8 (" (no vale: cambió la configuración)")
                           : ! completa  ? String (" (incompleta)")
                           : cortes == 0 ? String (" -> CUMPLE") : String (" -> NO CUMPLE"));
        pruebaHasta = 0;
        aviso = "Prueba terminada.";
        prueba.setButtonText ("Prueba de 5 minutos");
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
        if (midiendo && ! motor.medidaEnCurso())
        {
            midiendo = false;
            medida = motor.leerMedida();
            configMedida = configuracion();
            aviso = medida.valido ? "Retardo medido."
                                  : String::fromUTF8 ("No se reconoce la señal: revisa el cable, la entrada elegida y el nivel.");
        }
        if (pruebaHasta > 0 && Time::getMillisecondCounterHiRes() >= pruebaHasta)
            terminarPrueba (true);

        if (auto texto = textoInforme(); texto != ultimoTexto)
        {
            ultimoTexto = texto;
            informe.setText (texto, false);
        }
    }

    String textoInforme() const
    {
        auto* d = dispositivos.getCurrentAudioDevice();
        const double fs = d != nullptr ? d->getCurrentSampleRate() : 0;
        auto ms = [fs] (int muestras) { return fs > 0 ? String (muestras * 1000.0 / fs, 1) + " ms" : String ("-"); };
        auto db = [] (float x) { return String (roundToInt (Decibels::gainToDecibels (x, -90.0f))) + " dB"; };

        StringArray l;
        l.add (aviso);
        l.add ({});
        l.add ("Interfaz:    " + configuracion());
        l.add ("Entrada:     " + db (motor.nivelEntrada) + "   Salida: " + db (motor.nivelSalida));
        if (auto* p = motor.getPlugin())
            l.add ("Plugin:      " + p->getName() + " " + p->getPluginDescription().version + " ("
                   + p->getPluginDescription().pluginFormatName + "), retardo " + ms (motor.getRetardoPlugin()));
        else
            l.add ("Plugin:      ninguno");
        l.add ({});
        if (d != nullptr)
            l.add ("Declarado:   " + ms (d->getInputLatencyInSamples() + d->getOutputLatencyInSamples()) + " (interfaz)");

        if (medida.valido && configMedida == configuracion())
        {
            const int total = medida.muestras + motor.getRetardoPlugin();
            l.add ("Medido:      " + ms (medida.muestras) + String::fromUTF8 (" (variación ") + String (medida.variacion) + " muestras)");
            l.add ("Con plugin:  " + ms (total) + (motor.getPlugin() == nullptr ? " (falta cargar el plugin)"
                                                   : total * 1000.0 / fs < limiteMs ? " -> CUMPLE" : " -> NO CUMPLE"));
        }
        else
            l.add ("Medido:      pendiente");

        l.add ({});
        if (pruebaHasta > 0)
            l.add ("Prueba:      quedan " + String (jmax (0, roundToInt ((pruebaHasta - Time::getMillisecondCounterHiRes()) / 1000)))
                   + " s, " + String (cortesInterfaz() - cortesAlEmpezar + motor.bloquesTardios.load()) + " cortes");
        else
            l.add ("Prueba:      " + (resultadoPrueba.isEmpty() ? String ("pendiente") : resultadoPrueba + "\n             " + configPrueba));
        l.add ({});
        l.add (SystemStats::getOperatingSystemName() + ", " + SystemStats::getDeviceDescription() + ", " + SystemStats::getCpuModel());
        return l.joinIntoString ("\n");
    }

    // El motor se destruye después del dispositivo que lo llama.
    Motor motor;
    AudioDeviceManager dispositivos;
    AudioPluginFormatManager formatos;
    std::unique_ptr<VentanaPlugin> ventana;
    std::unique_ptr<AudioDeviceSelectorComponent> selector;
    std::unique_ptr<FileChooser> selectorArchivo;
    StringArray rutas;

    ComboBox plugins;
    TextButton cargar { "Cargar" }, elegir { "Buscar archivo..." }, abrirVentana { "Ventana del plugin" },
        medir { "Medir retardo" }, prueba { "Prueba de 5 minutos" }, copiar { "Copiar resultado" };
    ToggleButton escuchar { "Escuchar" };
    Slider volumen;
    Label etiquetaVolumen;
    TextEditor informe;

    String aviso, ultimoTexto, configMedida, configPrueba, resultadoPrueba;
    retardo::Resultado medida;
    bool midiendo = false;
    double pruebaHasta = 0;
    int cortesAlEmpezar = 0;
};

class Ventana final : public DocumentWindow
{
public:
    Ventana() : DocumentWindow ("Trastazo: prueba de audio", Colours::darkgrey, DocumentWindow::allButtons)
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
    const String getApplicationName() override    { return "Trastazo Prueba Audio"; }
    const String getApplicationVersion() override { return "0.1.0"; }
    void initialise (const String&) override      { ventana = std::make_unique<Ventana>(); }
    void shutdown() override                      { ventana.reset(); }

private:
    std::unique_ptr<Ventana> ventana;
};
}

START_JUCE_APPLICATION (Aplicacion)
