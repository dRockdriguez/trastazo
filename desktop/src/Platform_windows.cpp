#include "Platform.h"
#include "WindowsRules.h"

// Antes que las demás cabeceras de Windows.
#include <initguid.h>
#include <windows.h>

#include <mmreg.h>
#include <mmdeviceapi.h>
// Necesita lo que define mmdeviceapi.h.
#include <functiondiscoverykeys_devpkey.h>
#include <wrl/client.h>

namespace trastazo::platform
{
namespace
{
using Microsoft::WRL::ComPtr;

struct Endpoint
{
    juce::String enumerator;
    /** Un valor de EndpointFormFactor. */
    int formFactor = UnknownFormFactor;
    int channelCount = 1;
};

class Property
{
public:
    Property (IPropertyStore& store, const PROPERTYKEY& key) { store.GetValue (key, &value); }
    ~Property() { PropVariantClear (&value); }

    juce::String text() const { return value.vt == VT_LPWSTR ? juce::String (value.pwszVal) : juce::String(); }
    std::optional<int> number() const { return value.vt == VT_UI4 ? std::optional (static_cast<int> (value.ulVal)) : std::nullopt; }

    /** El formato del aparato, que Windows guarda como un bloque de bytes. */
    std::optional<int> channels() const
    {
        if (value.vt != VT_BLOB || value.blob.cbSize < sizeof (WAVEFORMATEX))
            return std::nullopt;
        return static_cast<int> (reinterpret_cast<const WAVEFORMATEX*> (value.blob.pBlobData)->nChannels);
    }

private:
    PROPVARIANT value {};

    JUCE_DECLARE_NON_COPYABLE (Property)
};

juce::String idOf (IMMDevice& device)
{
    LPWSTR text = nullptr;
    if (FAILED (device.GetId (&text)))
        return {};
    const juce::String id (text);
    CoTaskMemFree (text);
    return id;
}

/** Ordena los aparatos y numera los nombres repetidos igual que JUCE, para dar con el mismo. */
Endpoint findEndpoint (const juce::String& name, EDataFlow flow)
{
    ComPtr<IMMDeviceEnumerator> enumerator;
    ComPtr<IMMDeviceCollection> collection;
    UINT count = 0;
    if (FAILED (CoCreateInstance (__uuidof (MMDeviceEnumerator), nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS (&enumerator)))
        || FAILED (enumerator->EnumAudioEndpoints (flow, DEVICE_STATE_ACTIVE, &collection))
        || FAILED (collection->GetCount (&count)))
        return {};

    ComPtr<IMMDevice> preferred;
    const auto preferredId = SUCCEEDED (enumerator->GetDefaultAudioEndpoint (flow, eMultimedia, &preferred)) ? idOf (*preferred.Get()) : juce::String();

    juce::StringArray names;
    juce::Array<Endpoint> endpoints;
    for (UINT i = 0; i < count; ++i)
    {
        ComPtr<IMMDevice> device;
        ComPtr<IPropertyStore> properties;
        if (FAILED (collection->Item (i, &device)) || FAILED (device->OpenPropertyStore (STGM_READ, &properties)))
            continue;

        auto& store = *properties.Get();
        const auto index = idOf (*device.Get()) == preferredId ? 0 : -1;
        names.insert (index, Property (store, PKEY_Device_FriendlyName).text());
        endpoints.insert (index, { Property (store, PKEY_Device_EnumeratorName).text(),
                                   Property (store, PKEY_AudioEndpoint_FormFactor).number().value_or (UnknownFormFactor),
                                   Property (store, PKEY_AudioEngine_DeviceFormat).channels().value_or (1) });
    }

    names.appendNumbersToDuplicates (false, false);
    const auto found = names.indexOf (name);
    return found >= 0 ? endpoints[found] : Endpoint {};
}

DeviceFamily createWasapiFamily()
{
    DeviceFamily family;
    // El último es de reserva: convierte las frecuencias cuando la entrada y la salida no comparten ninguna.
    for (const auto mode : { juce::WASAPIDeviceMode::sharedLowLatency, juce::WASAPIDeviceMode::exclusive, juce::WASAPIDeviceMode::shared })
        family.modes.emplace_back (juce::AudioIODeviceType::createAudioIODeviceType_WASAPI (mode));

    family.describeInput = [] (const juce::String& name)
    {
        const auto endpoint = findEndpoint (name, eCapture);
        return InputDevice { name, juce::jmax (1, endpoint.channelCount), windows::isBuiltIn (endpoint.enumerator, endpoint.formFactor) };
    };
    family.describeOutput = [] (const juce::String& name)
    {
        const auto endpoint = findEndpoint (name, eRender);
        return OutputDevice { name, windows::isBuiltIn (endpoint.enumerator, endpoint.formFactor) };
    };
    return family;
}
}

std::vector<DeviceFamily> createDeviceFamilies()
{
    // Como en JucePluginHost, que llega más tarde: un driver roto no debe parar la app con una ventana de error.
    SetErrorMode (GetErrorMode() | SEM_FAILCRITICALERRORS);

    std::vector<DeviceFamily> families;
    families.push_back (createWasapiFamily());

   #if JUCE_ASIO
    DeviceFamily asio;
    asio.suffix = asioSuffix;
    asio.modes.emplace_back (juce::AudioIODeviceType::createAudioIODeviceType_ASIO());
    asio.sharesBothSides = true;
    families.push_back (std::move (asio));
   #endif

    return families;
}

// Windows no pregunta a las aplicaciones de escritorio: se permite o no en Configuración, para todas a la vez.
void requestMicrophone (std::function<void (bool)> done)
{
    std::vector<std::optional<juce::String>> values;
    for (const juce::String root : { "HKEY_LOCAL_MACHINE", "HKEY_CURRENT_USER" })
        for (const juce::String app : { "", "\\NonPackaged" })
        {
            const auto value = juce::WindowsRegistry::getValue (
                root + "\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone" + app + "\\Value");
            values.push_back (value.isNotEmpty() ? std::optional (value) : std::nullopt);
        }
    done (! windows::isMicrophoneDenied (values));
}

// WebView2 ya pinta al ritmo de la pantalla.
bool removeFrameRateLimit (juce::Component&) { return true; }

// WebView2 recuerda un «no» que no se puede quitar en Configuración, y JUCE no da acceso a su pregunta. El
// permiso de Windows sigue mandando.
void allowCameraBeforeCreatingWebView()
{
    const juce::String name = "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS";
    const auto existing = juce::SystemStats::getEnvironmentVariable (name, {});
    const auto arguments = (existing + " --auto-accept-camera-and-microphone-capture").trim();
    SetEnvironmentVariableW (name.toWideCharPointer(), arguments.toWideCharPointer());
}

void allowCamera (juce::Component&) {}
}
