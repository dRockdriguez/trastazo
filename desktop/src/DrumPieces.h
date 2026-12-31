#pragma once

#include <array>
#include <cstddef>
#include <optional>
#include <string_view>

namespace trastazo
{
/** Lo que pide la partitura. El charles cerrado y el abierto son la misma pieza. */
enum class Piece { kick, snare, hiHat, hiHatPedal, highTom, midTom, floorTom, crash, ride };

/** Lo que se puede asignar a un pad. */
enum class Pad { kick, snare, hiHatClosed, hiHatOpen, hiHatPedal, highTom, midTom, floorTom, crash, ride };

inline constexpr std::array allPads { Pad::kick, Pad::snare, Pad::hiHatClosed, Pad::hiHatOpen, Pad::hiHatPedal,
                                      Pad::highTom, Pad::midTom, Pad::floorTom, Pad::crash, Pad::ride };

/** Como se escriben en los ajustes y en los mensajes, en el orden de `allPads` y de `Piece`. */
inline constexpr std::array<std::string_view, 10> padNames { "kick", "snare", "hiHatClosed", "hiHatOpen", "hiHatPedal",
                                                             "highTom", "midTom", "floorTom", "crash", "ride" };
inline constexpr std::array<std::string_view, 9> pieceNames { "kick", "snare", "hiHat", "hiHatPedal", "highTom",
                                                              "midTom", "floorTom", "crash", "ride" };

constexpr std::string_view nameOf (Pad pad) { return padNames[static_cast<std::size_t> (pad)]; }

constexpr std::optional<Pad> padNamed (std::string_view name)
{
    for (const auto pad : allPads)
        if (nameOf (pad) == name)
            return pad;
    return std::nullopt;
}

constexpr std::optional<Piece> pieceNamed (std::string_view name)
{
    for (std::size_t i = 0; i < pieceNames.size(); ++i)
        if (pieceNames[i] == name)
            return static_cast<Piece> (i);
    return std::nullopt;
}

constexpr Piece pieceOf (Pad pad)
{
    constexpr std::array pieces { Piece::kick, Piece::snare, Piece::hiHat, Piece::hiHat, Piece::hiHatPedal,
                                  Piece::highTom, Piece::midTom, Piece::floorTom, Piece::crash, Piece::ride };
    return pieces[static_cast<std::size_t> (pad)];
}

/** El número de General MIDI con el que suena el pad. */
constexpr int soundKey (Pad pad)
{
    constexpr std::array keys { 36, 38, 42, 46, 44, 48, 45, 43, 49, 51 };
    return keys[static_cast<std::size_t> (pad)];
}
}
