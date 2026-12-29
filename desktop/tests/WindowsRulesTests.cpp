#include "FakeHardware.h"
#include "WindowsRules.h"

#include <optional>
#include <vector>

using namespace trastazo;
using namespace trastazo::fakes;

namespace
{
// Los valores de EndpointFormFactor de Windows.
constexpr int speakersForm = 1, headphonesForm = 3, microphoneForm = 4, headsetForm = 5, displayForm = 9, unknownForm = 10;

class WindowsRulesTests final : public juce::UnitTest
{
public:
    WindowsRulesTests() : juce::UnitTest ("Reglas de Windows", "trastazo") {}

    void runTest() override
    {
        testBuiltIn();
        testMicrophoneDenied();
    }

private:
    void expectBuiltIn (const juce::String& enumerator, int formFactor, bool expected)
    {
        expect (windows::isBuiltIn (enumerator, formFactor) == expected, enumerator + ", forma " + juce::String (formFactor));
    }

    void testBuiltIn()
    {
        beginTest (utf8 ("Aviso de acople: el micrófono y los altavoces del PC son internos"));
        for (const auto* const enumerator : { "HDAUDIO", "INTELAUDIO", "hdaudio", "IntelAudio" })
        {
            expectBuiltIn (enumerator, microphoneForm, true);
            expectBuiltIn (enumerator, speakersForm, true);
        }

        beginTest (utf8 ("Aviso de acople: los aparatos USB y Bluetooth no son internos"));
        for (const auto* const enumerator : { "USB", "BTHENUM", "BTHHFENUM", "BTHLEDEVICE", "usb", "BthEnum", "BthHFEnum", "BthLEDevice" })
        {
            expectBuiltIn (enumerator, microphoneForm, false);
            expectBuiltIn (enumerator, speakersForm, false);
        }

        beginTest (utf8 ("Aviso de acople: los auriculares, una pantalla HDMI y lo desconocido no son internos"));
        for (const auto formFactor : { headphonesForm, headsetForm, displayForm, unknownForm })
            expectBuiltIn ("HDAUDIO", formFactor, false);
    }

    void testMicrophoneDenied()
    {
        const juce::String allow = "Allow", deny = "Deny";

        beginTest ("Permiso denegado: basta con que lo diga uno cualquiera de los cuatro valores");
        for (size_t i = 0; i < 4; ++i)
        {
            std::vector<std::optional<juce::String>> values (4, allow);
            values[i] = deny;
            expect (windows::isMicrophoneDenied (values), utf8 ("Los demás permiten, valor ") + juce::String (i));

            values.assign (4, std::nullopt);
            values[i] = deny;
            expect (windows::isMicrophoneDenied (values), utf8 ("Los demás faltan, valor ") + juce::String (i));
        }

        beginTest (utf8 ("Permiso concedido o sin decidir: no está denegado"));
        expect (! windows::isMicrophoneDenied ({ allow, allow, allow, allow }));
        expect (! windows::isMicrophoneDenied ({ allow, std::nullopt, std::nullopt, allow }));
        expect (! windows::isMicrophoneDenied ({ std::nullopt, std::nullopt, std::nullopt, std::nullopt }));
        expect (! windows::isMicrophoneDenied ({}));
    }
};

WindowsRulesTests windowsRulesTests;
}
