#include "Platform.h"

#include <juce_gui_extra/juce_gui_extra.h>

#import <AVFoundation/AVFoundation.h>
#import <CoreAudio/CoreAudio.h>
#import <WebKit/WebKit.h>
#import <objc/message.h>
#import <objc/runtime.h>

#include <unistd.h>

namespace trastazo::platform
{
namespace
{
AudioObjectPropertyAddress address (AudioObjectPropertySelector selector, AudioObjectPropertyScope scope)
{
    return { selector, scope, kAudioObjectPropertyElementMain };
}

template <typename Value>
std::optional<Value> readValue (AudioObjectID object, AudioObjectPropertySelector selector, AudioObjectPropertyScope scope)
{
    const auto where = address (selector, scope);
    Value value {};
    UInt32 size = sizeof (value);
    if (AudioObjectGetPropertyData (object, &where, 0, nullptr, &size, &value) != noErr)
        return std::nullopt;
    return value;
}

template <typename Item>
std::vector<Item> readList (AudioObjectID object, AudioObjectPropertySelector selector, AudioObjectPropertyScope scope)
{
    const auto where = address (selector, scope);
    UInt32 size = 0;
    if (AudioObjectGetPropertyDataSize (object, &where, 0, nullptr, &size) != noErr)
        return {};

    std::vector<Item> items (size / sizeof (Item));
    if (AudioObjectGetPropertyData (object, &where, 0, nullptr, &size, items.data()) != noErr)
        return {};
    items.resize (size / sizeof (Item));
    return items;
}

juce::String readName (AudioObjectID device)
{
    const auto name = readValue<CFStringRef> (device, kAudioDevicePropertyDeviceNameCFString, kAudioObjectPropertyScopeGlobal);
    if (! name.has_value() || *name == nullptr)
        return {};
    const auto text = juce::String::fromCFString (*name);
    CFRelease (*name);
    return text;
}

int countChannels (AudioObjectID device, AudioObjectPropertyScope scope)
{
    const auto where = address (kAudioDevicePropertyStreamConfiguration, scope);
    UInt32 size = 0;
    if (AudioObjectGetPropertyDataSize (device, &where, 0, nullptr, &size) != noErr || size == 0)
        return 0;

    juce::HeapBlock<char> data (size, true);
    auto* buffers = reinterpret_cast<AudioBufferList*> (data.get());
    if (AudioObjectGetPropertyData (device, &where, 0, nullptr, &size, buffers) != noErr)
        return 0;

    int count = 0;
    for (UInt32 i = 0; i < buffers->mNumberBuffers; ++i)
        count += (int) buffers->mBuffers[i].mNumberChannels;
    return count;
}

/** Numera los nombres repetidos igual que JUCE, para dar con el mismo aparato. */
AudioObjectID findDevice (const juce::String& name, AudioObjectPropertyScope scope)
{
    std::vector<AudioObjectID> devices;
    juce::StringArray names;
    for (const auto device : readList<AudioObjectID> (kAudioObjectSystemObject, kAudioHardwarePropertyDevices, kAudioObjectPropertyScopeGlobal))
        if (countChannels (device, scope) > 0)
        {
            devices.push_back (device);
            names.add (readName (device));
        }

    names.appendNumbersToDuplicates (false, true);
    const auto index = names.indexOf (name);
    return index >= 0 ? devices[(size_t) index] : (AudioObjectID) kAudioObjectUnknown;
}

/** `external` es lo que se enchufa al Mac por la toma de auriculares. Si no se sabe qué usa, cuenta como interno. */
bool isBuiltIn (AudioObjectID device, AudioObjectPropertyScope scope, UInt32 external)
{
    return readValue<UInt32> (device, kAudioDevicePropertyTransportType, kAudioObjectPropertyScopeGlobal) == kAudioDeviceTransportTypeBuiltIn
        && readValue<UInt32> (device, kAudioDevicePropertyDataSource, scope) != external;
}

WKWebView* findWebView (NSView* view)
{
    if ([view isKindOfClass: [WKWebView class]])
        return (WKWebView*) view;
    for (NSView* child in [view subviews])
        if (WKWebView* found = findWebView (child))
            return found;
    return nil;
}

WKWebView* findWebView (juce::Component& webView)
{
    auto* peer = webView.getPeer();
    return peer != nullptr ? findWebView ((__bridge NSView*) peer->getNativeHandle()) : nil;
}

bool isOurPage (WKSecurityOrigin* origin)
{
    const auto address = juce::String::fromUTF8 ([[origin protocol] UTF8String]) + "://" + juce::String::fromUTF8 ([[origin host] UTF8String]) + "/";
    return address == juce::WebBrowserComponent::getResourceProviderRoot();
}

InputDevice describeInput (const juce::String& name)
{
    const auto device = findDevice (name, kAudioObjectPropertyScopeInput);
    return { name, juce::jmax (1, countChannels (device, kAudioObjectPropertyScopeInput)),
             isBuiltIn (device, kAudioObjectPropertyScopeInput, 'emic') };
}

OutputDevice describeOutput (const juce::String& name)
{
    const auto device = findDevice (name, kAudioObjectPropertyScopeOutput);
    return { name, isBuiltIn (device, kAudioObjectPropertyScopeOutput, 'hdpn') };
}

// `getXRunCount` de JUCE 9.0.7 devuelve siempre -1 en Mac, porque nunca apunta que el aparato está
// en marcha. Aquí se escucha directamente el aviso de CoreAudio.
class CoreAudioOverloadCounter final : public OverloadCounter
{
public:
    CoreAudioOverloadCounter (const std::optional<juce::String>& input, const juce::String& output)
    {
        // JUCE junta la entrada y la salida en un aparato privado, y el aviso llega a ese.
        const auto joined = findJuceDevice();
        if (joined != kAudioObjectUnknown)
            listenTo (joined);
        else
        {
            const auto outputDevice = findDevice (output, kAudioObjectPropertyScopeOutput);
            const auto inputDevice = input.has_value() ? findDevice (*input, kAudioObjectPropertyScopeInput) : outputDevice;
            listenTo (outputDevice);
            if (inputDevice != outputDevice)
                listenTo (inputDevice);
        }
    }

    ~CoreAudioOverloadCounter() override
    {
        for (const auto device : devices)
            AudioObjectRemovePropertyListener (device, &overload, onOverload, this);
    }

    int count() const override { return overloads; }

private:
    static AudioObjectID findJuceDevice()
    {
        const auto name = "_JucePrivateAggregateDevice_" + juce::String ((int) getpid());
        for (const auto device : readList<AudioObjectID> (kAudioObjectSystemObject, kAudioHardwarePropertyDevices, kAudioObjectPropertyScopeGlobal))
            if (readName (device) == name)
                return device;
        return kAudioObjectUnknown;
    }

    void listenTo (AudioObjectID device)
    {
        if (device != kAudioObjectUnknown && AudioObjectAddPropertyListener (device, &overload, onOverload, this) == noErr)
            devices.push_back (device);
    }

    // Llega desde un hilo de CoreAudio.
    static OSStatus onOverload (AudioObjectID, UInt32, const AudioObjectPropertyAddress*, void* context)
    {
        ++static_cast<CoreAudioOverloadCounter*> (context)->overloads;
        return noErr;
    }

    const AudioObjectPropertyAddress overload = address (kAudioDeviceProcessorOverload, kAudioObjectPropertyScopeGlobal);
    std::vector<AudioObjectID> devices;
    std::atomic<int> overloads { 0 };
};
}

std::vector<DeviceFamily> createDeviceFamilies()
{
    DeviceFamily coreAudio;
    coreAudio.modes.emplace_back (juce::AudioIODeviceType::createAudioIODeviceType_CoreAudio());
    coreAudio.describeInput = describeInput;
    coreAudio.describeOutput = describeOutput;
    coreAudio.countOverloads = [] (const std::optional<juce::String>& input, const juce::String& output)
    {
        return std::make_unique<CoreAudioOverloadCounter> (input, output);
    };

    std::vector<DeviceFamily> families;
    families.push_back (std::move (coreAudio));
    return families;
}

void requestMicrophone (std::function<void (bool)> done)
{
    switch ([AVCaptureDevice authorizationStatusForMediaType: AVMediaTypeAudio])
    {
        case AVAuthorizationStatusAuthorized:
            done (true);
            return;
        case AVAuthorizationStatusDenied:
        case AVAuthorizationStatusRestricted:
            done (false);
            return;
        case AVAuthorizationStatusNotDetermined:
            break;
    }
    [AVCaptureDevice requestAccessForMediaType: AVMediaTypeAudio
                             completionHandler: ^(BOOL granted) { done (granted == YES); }];
}

// WebKit pinta a unas 60 imágenes por segundo salvo que se cambie esta opción privada. Con el
// límite puesto, la autopista iba a tirones en una pantalla de 120 Hz (prototipo 003).
bool removeFrameRateLimit (juce::Component& webView)
{
    WKWebView* view = findWebView (webView);
    if (view == nil)
        return false;

    WKPreferences* preferences = [[view configuration] preferences];
    const SEL listFeatures = NSSelectorFromString (@"_features");
    const SEL setFeature = NSSelectorFromString (@"_setEnabled:forFeature:");
    if (! [WKPreferences respondsToSelector: listFeatures] || ! [preferences respondsToSelector: setFeature])
        return false;

    NSArray* features = reinterpret_cast<NSArray* (*) (id, SEL)> (objc_msgSend) ([WKPreferences class], listFeatures);
    for (id feature in features)
        if ([feature respondsToSelector: NSSelectorFromString (@"key")]
            && [[feature valueForKey: @"key"] isEqual: @"PreferPageRenderingUpdatesNear60FPSEnabled"])
        {
            reinterpret_cast<void (*) (id, SEL, BOOL, id)> (objc_msgSend) (preferences, setFeature, NO, feature);
            return true;
        }
    return false;
}

void allowCameraBeforeCreatingWebView() {}

// Además del permiso de macOS, WebKit pregunta por su cuenta cada vez que se abre la página, salvo que el
// delegado conteste. El de JUCE no lo hace: se le añade la respuesta.
void allowCamera (juce::Component& webView)
{
    WKWebView* view = findWebView (webView);
    const id<WKUIDelegate> delegate = [view UIDelegate];
    if (delegate == nil)
        return;

    const auto answer = ^(id, WKWebView*, WKSecurityOrigin* origin, WKFrameInfo*, WKMediaCaptureType type,
                          void (^decide) (WKPermissionDecision))
    {
        decide (type == WKMediaCaptureTypeCamera && isOurPage (origin) ? WKPermissionDecisionGrant : WKPermissionDecisionDeny);
    };
    const SEL request = @selector (webView:requestMediaCapturePermissionForOrigin:initiatedByFrame:type:decisionHandler:);
    if (! class_addMethod (object_getClass (delegate), request, imp_implementationWithBlock (answer), "v@:@@@q@?"))
        return;

    // WebKit mira qué sabe contestar el delegado solo al ponerlo.
    [view setUIDelegate: nil];
    [view setUIDelegate: delegate];
}
}
