#include "JsonValues.h"

#include <cmath>
#include <limits>

namespace trastazo
{
juce::var makeObject (std::initializer_list<juce::NamedValueSet::NamedValue> properties)
{
    auto object = std::make_unique<juce::DynamicObject>();
    for (const auto& property : properties)
        object->setProperty (property.name, property.value);

    return object.release();
}

std::optional<juce::String> readString (const juce::var& value)
{
    if (! value.isString())
        return std::nullopt;

    return value.toString();
}

std::optional<bool> readBool (const juce::var& value)
{
    if (! value.isBool())
        return std::nullopt;

    return static_cast<bool> (value);
}

std::optional<double> readNumber (const juce::var& value)
{
    if (! (value.isInt() || value.isInt64() || value.isDouble()))
        return std::nullopt;

    const auto number = static_cast<double> (value);
    return std::isfinite (number) ? std::optional (number) : std::nullopt;
}

std::optional<double> readMeasure (const juce::var& value)
{
    const auto number = readNumber (value);
    return number.has_value() && *number >= 0.0 ? number : std::nullopt;
}

std::optional<int> readCount (const juce::var& value)
{
    const auto number = readMeasure (value);
    if (! number.has_value() || *number > std::numeric_limits<int>::max())
        return std::nullopt;

    return juce::roundToInt (*number);
}

std::optional<int> readWithin (const juce::var& value, int lowest, int highest)
{
    const auto number = readNumber (value);
    return number.has_value() ? std::optional (juce::roundToInt (juce::jlimit<double> (lowest, highest, *number))) : std::nullopt;
}
}
