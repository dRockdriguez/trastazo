#include "VideoServer.h"

#include <algorithm>
#include <charconv>
#include <cstddef>
#include <limits>
#include <random>
#include <string>
#include <string_view>
#include <system_error>
#include <utility>

#if JUCE_WINDOWS
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <winsock2.h>
#else
#include <cerrno>
#include <fcntl.h>
#include <poll.h>
#include <sys/socket.h>
#endif

namespace trastazo
{
namespace
{
constexpr std::size_t maxConnections = 16;
constexpr std::size_t maxRequestSize = 16 * 1024;
constexpr std::size_t chunkSize = 64 * 1024;
constexpr int waitMs = 50; // lo que puede tardar en pararse el hilo

struct Interest
{
    int handle;
    bool toWrite; // si no, para leer
};

#if JUCE_WINDOWS
bool wouldBlock() { return WSAGetLastError() == WSAEWOULDBLOCK; }

bool makeNonBlocking (int handle)
{
    u_long nonBlocking = 1;
    return ioctlsocket (static_cast<SOCKET> (handle), static_cast<long> (FIONBIO), &nonBlocking) == 0;
}

bool avoidPipeSignal (int) { return true; }

void waitForAny (const std::vector<Interest>& interests)
{
    static_assert (maxConnections < FD_SETSIZE);
    fd_set toRead, toWrite;
    FD_ZERO (&toRead);
    FD_ZERO (&toWrite);
    for (const auto& interest : interests)
        FD_SET (static_cast<SOCKET> (interest.handle), interest.toWrite ? &toWrite : &toRead);
    const timeval timeout { 0, waitMs * 1000 };
    select (0, &toRead, &toWrite, nullptr, &timeout);
}

int sendBytes (int handle, const char* data, std::size_t size)
{
    return ::send (static_cast<SOCKET> (handle), data, static_cast<int> (size), 0);
}

int receiveBytes (int handle, char* data, std::size_t size)
{
    return ::recv (static_cast<SOCKET> (handle), data, static_cast<int> (size), 0);
}
#else
bool wouldBlock() { return errno == EAGAIN || errno == EWOULDBLOCK || errno == EINTR; }

bool makeNonBlocking (int handle)
{
    const auto flags = fcntl (handle, F_GETFL, 0);
    return flags != -1 && fcntl (handle, F_SETFL, flags | O_NONBLOCK) == 0;
}

// Escribir en una conexión cortada manda SIGPIPE, que cierra la app. En Mac se evita en cada
// conexión y en Linux, en cada envío.
#if JUCE_MAC
constexpr int sendFlags = 0;

bool avoidPipeSignal (int handle)
{
    const int on = 1;
    return setsockopt (handle, SOL_SOCKET, SO_NOSIGPIPE, &on, sizeof (on)) == 0;
}
#else
constexpr int sendFlags = MSG_NOSIGNAL;

bool avoidPipeSignal (int) { return true; }
#endif

void waitForAny (const std::vector<Interest>& interests)
{
    std::vector<pollfd> handles;
    for (const auto& interest : interests)
        handles.push_back ({ interest.handle, static_cast<short> (interest.toWrite ? POLLOUT : POLLIN), 0 });
    poll (handles.data(), static_cast<nfds_t> (handles.size()), waitMs);
}

int sendBytes (int handle, const char* data, std::size_t size)
{
    return static_cast<int> (::send (handle, data, size, sendFlags));
}

int receiveBytes (int handle, char* data, std::size_t size)
{
    return static_cast<int> (::recv (handle, data, size, 0));
}
#endif

/** 128 bits de la fuente del sistema. `juce::Uuid` solo da 122, y no salen de ella. */
juce::String randomPath()
{
    std::random_device source;
    juce::String path ("/");
    for (int i = 0; i < 4; ++i)
        path << juce::String::toHexString (static_cast<int> (source())).paddedLeft ('0', 8);
    return path;
}

/** Solo cifras. Un número que no cabe se queda en el máximo: está más allá de cualquier archivo. */
std::optional<juce::int64> parsePosition (std::string_view text)
{
    if (text.empty() || text.find_first_not_of ("0123456789") != std::string_view::npos)
        return std::nullopt;

    juce::int64 value = 0;
    if (std::from_chars (text.data(), text.data() + text.size(), value).ec == std::errc::result_out_of_range)
        return std::numeric_limits<juce::int64>::max();
    return value;
}

struct Part
{
    juce::int64 first, length; // sin longitud, no hay nada que dar
};

/** Sin valor si no se entiende. Tampoco se atienden varios trozos a la vez: se da el vídeo entero. */
std::optional<Part> parseRange (const juce::String& header, juce::int64 size)
{
    const auto text = header.toStdString();
    constexpr std::string_view unit = "bytes=";
    const auto dash = text.find ('-');
    if (! text.starts_with (unit) || dash == std::string::npos)
        return std::nullopt;

    const auto range = std::string_view (text);
    const auto start = range.substr (unit.size(), dash - unit.size());
    const auto end = range.substr (dash + 1);
    const auto last = parsePosition (end);

    if (start.empty())
    {
        if (! last.has_value())
            return std::nullopt;
        const auto length = std::min (*last, size);
        return Part { size - length, length };
    }

    const auto first = parsePosition (start);
    if (! first.has_value() || (! end.empty() && (! last.has_value() || *last < *first)))
        return std::nullopt;
    if (*first >= size)
        return Part { *first, 0 };
    return Part { *first, std::min (last.value_or (size - 1), size - 1) - *first + 1 };
}
}

struct VideoServer::Connection
{
    explicit Connection (std::unique_ptr<juce::StreamingSocket> socketToUse) : socket (std::move (socketToUse)) {}

    int handle() const { return socket->getRawSocketHandle(); }
    bool isSending() const { return sent < output.size() || body != nullptr; }

    void answer (const juce::String& status, const juce::String& headers = {}, juce::int64 length = 0)
    {
        const auto text = "HTTP/1.1 " + status + "\r\nCache-Control: no-store\r\nContent-Length: " + juce::String (length) + "\r\n"
                        + (closesAfterResponse ? "Connection: close\r\n" : "") + headers + "\r\n";
        output = text.toStdString();
        sent = 0;
    }

    /** Falso si se ha cerrado o cortado. */
    bool receive()
    {
        const auto previous = input.size();
        input.resize (maxRequestSize);
        const auto count = receiveBytes (handle(), input.data() + previous, input.size() - previous);
        const auto isOpen = count > 0 || (count < 0 && wouldBlock());
        input.resize (previous + static_cast<std::size_t> (std::max (count, 0)));
        if (count > 0)
            lastActivity = juce::Time::getMillisecondCounterHiRes();
        return isOpen;
    }

    /** Manda lo que quepa ahora. Falso si se ha cortado o no se puede leer el archivo. */
    bool send()
    {
        if (sent == output.size() && ! readChunk())
            return false;

        const auto count = sendBytes (handle(), output.data() + sent, output.size() - sent);
        if (count < 0)
            return wouldBlock();
        sent += static_cast<std::size_t> (count);
        lastActivity = juce::Time::getMillisecondCounterHiRes();
        return true;
    }

    const std::unique_ptr<juce::StreamingSocket> socket;
    std::string input, output;
    std::size_t sent = 0;
    std::unique_ptr<juce::FileInputStream> body; // solo mientras queda algo por leer
    juce::int64 remaining = 0;
    bool closesAfterResponse = false;
    double lastActivity = juce::Time::getMillisecondCounterHiRes();

private:
    bool readChunk()
    {
        output.resize (static_cast<std::size_t> (std::min (remaining, static_cast<juce::int64> (chunkSize))));
        sent = 0;
        const auto count = body->read (output.data(), static_cast<int> (output.size()));
        if (count <= 0)
            return false;
        output.resize (static_cast<std::size_t> (count));
        remaining -= count;
        if (remaining == 0)
            body.reset();
        return true;
    }
};

VideoServer::VideoServer() : juce::Thread ("VideoServer") {}

VideoServer::~VideoServer() { stop(); }

std::optional<juce::String> VideoServer::serve (const juce::File& file)
{
    release();
    stopThread (-1);
    video = file;
    if ((listener.isConnected() || listen()) && startThread())
        return "http://" + host + path;

    stop();
    return std::nullopt;
}

void VideoServer::release()
{
    stopThread (-1);
    video.reset();
    // Las que estaban a medias no pueden terminar.
    std::erase_if (connections, [] (const auto& connection) { return connection->body != nullptr; });
    if (listener.isConnected())
        startThread();
}

void VideoServer::stop()
{
    stopThread (-1);
    video.reset();
    connections.clear();
    listener.close();
}

bool VideoServer::listen()
{
    const juce::String address ("127.0.0.1");
    if (! listener.createListener (0, address) || ! makeNonBlocking (listener.getRawSocketHandle()))
        return false;
    host = address + ":" + juce::String (listener.getBoundPort());
    path = randomPath();
    return true;
}

void VideoServer::run()
{
    while (! threadShouldExit())
    {
        waitForActivity();
        // Nada de esto espera: se prueba con todas, haya o no algo que hacer.
        acceptConnection();
        std::erase_if (connections, [this] (const auto& connection) { return ! advance (*connection); });
    }
}

void VideoServer::waitForActivity() const
{
    std::vector<Interest> interests { { listener.getRawSocketHandle(), false } };
    for (const auto& connection : connections)
        interests.push_back ({ connection->handle(), connection->isSending() });
    waitForAny (interests);
}

void VideoServer::acceptConnection()
{
    std::unique_ptr<juce::StreamingSocket> socket (listener.waitForNextConnection());
    if (socket == nullptr || ! makeNonBlocking (socket->getRawSocketHandle()) || ! avoidPipeSignal (socket->getRawSocketHandle()))
        return;

    // Se corta la que lleva más tiempo quieta. Si era de la ventana web, vuelve a pedir lo que le falte.
    if (connections.size() == maxConnections)
        connections.erase (std::min_element (connections.begin(), connections.end(), [] (const auto& a, const auto& b)
                                             { return a->lastActivity < b->lastActivity; }));
    connections.push_back (std::make_unique<Connection> (std::move (socket)));
}

/** Falso si hay que cerrar la conexión. */
bool VideoServer::advance (Connection& connection) const
{
    if (! connection.isSending())
    {
        constexpr std::string_view blankLine = "\r\n\r\n";
        auto end = connection.input.find (blankLine);
        if (end == std::string::npos)
        {
            if (! connection.receive())
                return false;
            end = connection.input.find (blankLine);
        }

        if (end != std::string::npos)
        {
            respond (connection, juce::String::fromUTF8 (connection.input.data(), static_cast<int> (end)));
            connection.input.erase (0, end + blankLine.size());
        }
        else if (connection.input.size() == maxRequestSize)
        {
            connection.closesAfterResponse = true;
            connection.answer ("431 Request Header Fields Too Large");
        }
        else
        {
            return true;
        }
    }

    return connection.send() && (connection.isSending() || ! connection.closesAfterResponse);
}

void VideoServer::respond (Connection& connection, const juce::String& request) const
{
    const auto lines = juce::StringArray::fromLines (request);
    const auto start = juce::StringArray::fromTokens (lines[0], " ", {}); // «GET /ruta HTTP/1.1»
    juce::StringPairArray headers (true); // sin distinguir mayúsculas
    for (int i = 1; i < lines.size(); ++i)
        headers.set (lines[i].upToFirstOccurrenceOf (":", false, false).trim(),
                     lines[i].fromFirstOccurrenceOf (":", false, false).trim());

    connection.closesAfterResponse = start[2] != "HTTP/1.1" || headers["Connection"].equalsIgnoreCase ("close");

    // Otra web podría llegar aquí con un nombre suyo que apunte a este ordenador.
    if (headers["Host"] != host)
        return connection.answer ("403 Forbidden");

    const auto isHead = start[0] == "HEAD";
    if (! isHead && start[0] != "GET")
    {
        connection.closesAfterResponse = true; // puede traer contenido, que no se lee
        return connection.answer ("405 Method Not Allowed", "Allow: GET, HEAD\r\n");
    }

    auto file = start[1] == path && video.has_value() ? std::make_unique<juce::FileInputStream> (*video) : nullptr;
    if (file == nullptr || file->failedToOpen())
        return connection.answer ("404 Not Found");

    const auto size = file->getTotalLength();
    const auto range = isHead ? std::nullopt : parseRange (headers["Range"], size);
    const auto part = range.value_or (Part { 0, size });
    if (range.has_value() && part.length == 0)
        return connection.answer ("416 Range Not Satisfiable", "Content-Range: bytes */" + juce::String (size) + "\r\n");
    if (! file->setPosition (part.first))
        return connection.answer ("404 Not Found");

    const juce::String videoHeaders ("Content-Type: video/mp4\r\nAccept-Ranges: bytes\r\n");
    if (range.has_value())
        connection.answer ("206 Partial Content",
                           videoHeaders + "Content-Range: bytes " + juce::String (part.first) + "-"
                               + juce::String (part.first + part.length - 1) + "/" + juce::String (size) + "\r\n",
                           part.length);
    else
        connection.answer ("200 OK", videoHeaders, part.length);

    if (! isHead && part.length > 0)
    {
        connection.remaining = part.length;
        connection.body = std::move (file);
    }
}
}
