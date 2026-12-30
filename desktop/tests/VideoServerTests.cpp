#include "VideoServer.h"

#include <juce_core/juce_core.h>

#include <algorithm>
#include <cstddef>
#include <cstring>
#include <memory>
#include <optional>
#include <vector>

// El vídeo que se ve antes de guardarlo, pedido por un socket de verdad, como lo pide la ventana web.
//
// VideoServer:
//   std::optional<juce::String> serve (const juce::File&)  Da la dirección, o nada si no puede escuchar.
//   void release()  Suelta el archivo, también si lo está mandando. Hasta otro serve(), responde 404.
//   void stop()     Deja de escuchar y corta lo que haya abierto. También lo hace el destructor.
//
// Los plazos solo sirven para no quedarse esperando si el servidor falla.
namespace
{
using namespace trastazo;

constexpr juce::int64 megabyte = 1024 * 1024;
constexpr int timeoutMs = 3000;

juce::String utf8 (const char* text) { return juce::String::fromUTF8 (text); }

/** Bytes distintos según la posición, para notar un trozo desplazado. */
juce::MemoryBlock pattern (juce::int64 size)
{
    juce::MemoryBlock data (static_cast<std::size_t> (size));
    auto* bytes = static_cast<char*> (data.getData());
    for (std::size_t i = 0; i < data.getSize(); ++i)
        bytes[i] = static_cast<char> ((i * 31 + i / 251) & 0xff);
    return data;
}

struct TemporaryVideo
{
    explicit TemporaryVideo (const juce::MemoryBlock& content)
    {
        folder.createDirectory();
        file.replaceWithData (content.getData(), content.getSize());
    }

    ~TemporaryVideo() { folder.deleteRecursively(); }

    const juce::File folder = juce::File::getSpecialLocation (juce::File::tempDirectory)
                                  .getChildFile ("trastazo-tests-" + juce::Uuid().toString());
    const juce::File file = folder.getChildFile ("video.mp4");
};

struct Address
{
    explicit Address (const juce::String& url)
        : host (url.fromFirstOccurrenceOf ("http://", false, false).upToFirstOccurrenceOf ("/", false, false)),
          path (url.fromFirstOccurrenceOf (host, false, false)),
          port (host.fromFirstOccurrenceOf (":", false, false).getIntValue())
    {
    }

    juce::String host, path; // «127.0.0.1:1234» y «/ruta»
    int port;
};

struct Response
{
    juce::String header (const juce::String& name) const { return headers[name]; }
    juce::int64 length() const { return header ("Content-Length").getLargeIntValue(); }

    int status = 0; // 0 si no ha llegado una respuesta entera
    juce::StringPairArray headers { true }; // sin distinguir mayúsculas
    juce::MemoryBlock body;
};

class Client
{
public:
    explicit Client (int port) : connected (socket.connect ("127.0.0.1", port, timeoutMs)) {}

    bool send (const juce::String& text)
    {
        const auto size = static_cast<int> (text.getNumBytesAsUTF8());
        return connected && socket.write (text.toRawUTF8(), size) == size;
    }

    /** Lo que haya llegado, hasta `size`. Cero si el otro lado ha cerrado, y -1 si pasa el plazo o se ha cortado. */
    int receive (void* data, int size)
    {
        return socket.waitUntilReady (true, timeoutMs) == 1 ? socket.read (data, size, false) : -1;
    }

    Response receiveHeaders()
    {
        juce::MemoryOutputStream text;
        char byte = 0;
        while (! text.toString().endsWith ("\r\n\r\n"))
        {
            if (text.getDataSize() > 8192 || receive (&byte, 1) != 1)
                return {};
            text.writeByte (byte);
        }

        auto lines = juce::StringArray::fromLines (text.toString().trimEnd());
        Response response;
        if (lines[0].startsWith ("HTTP/1.1 "))
            response.status = lines[0].substring (9).getIntValue();
        for (int i = 1; i < lines.size(); ++i)
            response.headers.set (lines[i].upToFirstOccurrenceOf (":", false, false).trim(),
                                  lines[i].fromFirstOccurrenceOf (":", false, false).trim());
        return response;
    }

    juce::MemoryBlock receiveBody (juce::int64 size)
    {
        juce::MemoryBlock data (static_cast<std::size_t> (size));
        juce::int64 total = 0;
        while (total < size)
        {
            const auto count = receive (static_cast<char*> (data.getData()) + total,
                                        static_cast<int> (std::min (size - total, megabyte)));
            if (count <= 0)
                break;
            total += count;
        }
        data.setSize (static_cast<std::size_t> (total));
        return data;
    }

    /** Lee lo que quede y dice si el otro lado ha cerrado o cortado, sin agotar el plazo. */
    bool isClosedByServer()
    {
        std::vector<char> data (static_cast<std::size_t> (megabyte));
        while (socket.waitUntilReady (true, timeoutMs) != 0)
            if (socket.read (data.data(), static_cast<int> (data.size()), false) <= 0)
                return true;
        return false;
    }

    void close() { socket.close(); }

private:
    juce::StreamingSocket socket;

public:
    const bool connected;
};

/** Sin `Connection`, como los navegadores: la conexión puede seguir abierta después. */
juce::String request (const Address& address, const juce::String& method = "GET", const juce::String& range = {})
{
    return method + " " + address.path + " HTTP/1.1\r\nHost: " + address.host + "\r\n"
         + (range.isNotEmpty() ? "Range: " + range + "\r\n" : juce::String()) + "\r\n";
}

juce::String requestWithHostLine (const Address& address, const juce::String& hostLine)
{
    return "GET " + address.path + " HTTP/1.1\r\n" + hostLine + "Connection: close\r\n\r\n";
}

/** Si el archivo sigue abierto, Windows no lo deja mover. En Linux se mira directamente. En Mac no se comprueba. */
bool isReleased (const juce::File& file)
{
   #if JUCE_LINUX
    for (const auto& entry : juce::File ("/proc/self/fd").findChildFiles (juce::File::findFilesAndDirectories, false))
        if (entry.getNativeLinkedTarget() == file.getFullPathName())
            return false;
    return true;
   #else
    const auto moved = file.getSiblingFile ("movido.mp4");
    return file.moveFileTo (moved) && moved.moveFileTo (file);
   #endif
}

class VideoServerTests final : public juce::UnitTest
{
public:
    VideoServerTests() : juce::UnitTest ("VideoServer", "trastazo") {}

    void runTest() override
    {
        testWholeFile();
        testRanges();
        testWhoCanAsk();
        testSeveralConnections();
        testClientsThatLeave();
        testHugeFile();
        testReleasing();
        testStopping();
    }

private:
    void testWholeFile()
    {
        beginTest (utf8 ("El vídeo entero, sin copia en la caché"));
        const auto content = pattern (100'000);
        const TemporaryVideo video (content);
        VideoServer server;
        const auto address = serve (server, video.file);
        auto response = ask (address, request (address));
        expectEquals (response.status, 200);
        expect (response.body == content, "otro contenido");
        expectEquals (response.length(), juce::int64 { 100'000 });
        expectVideoHeaders (response);

        beginTest (utf8 ("HEAD da lo mismo, sin el contenido"));
        Client client (address.port);
        client.send (request (address, "HEAD").replace ("\r\n\r\n", "\r\nConnection: close\r\n\r\n"));
        response = client.receiveHeaders();
        expectEquals (response.status, 200);
        expectEquals (response.length(), juce::int64 { 100'000 });
        expectVideoHeaders (response);
        char extra = 0;
        expectEquals (client.receive (&extra, 1), 0, "ha mandado contenido o no ha cerrado");

        beginTest (utf8 ("Otra ruta da 404"));
        for (const auto* path : { "/", "/video.mp4", "/../video.mp4" })
            expectMissing (address, path);
        expectMissing (address, address.path + "0");
        expectMissing (address, address.path.dropLastCharacters (1));
    }

    void testRanges()
    {
        beginTest (utf8 ("Un trozo del vídeo"));
        const auto content = pattern (100'000);
        const TemporaryVideo video (content);
        VideoServer server;
        const auto address = serve (server, video.file);

        const auto expectPart = [&] (const juce::String& range, int first, int last)
        {
            const auto response = ask (address, request (address, "GET", range));
            const auto size = static_cast<std::size_t> (last - first + 1);
            expectEquals (response.status, 206, range);
            expectEquals (response.header ("Content-Range"),
                          "bytes " + juce::String (first) + "-" + juce::String (last) + "/100000", range);
            expectEquals (response.length(), static_cast<juce::int64> (size), range);
            expect (response.body.getSize() == size
                        && std::memcmp (response.body.getData(), static_cast<const char*> (content.getData()) + first, size) == 0,
                    "otro contenido con " + range);
            expectVideoHeaders (response);
        };
        expectPart ("bytes=0-0", 0, 0);
        expectPart ("bytes=0-1", 0, 1); // lo primero que pide Safari
        expectPart ("bytes=1000-70999", 1000, 70'999);
        expectPart ("bytes=99999-99999", 99'999, 99'999);

        beginTest (utf8 ("Desde una posición hasta el final"));
        expectPart ("bytes=0-", 0, 99'999);
        expectPart ("bytes=60000-", 60'000, 99'999);
        expectPart ("bytes=99000-200000", 99'000, 99'999);

        beginTest (utf8 ("Los últimos bytes"));
        expectPart ("bytes=-500", 99'500, 99'999);
        expectPart ("bytes=-200000", 0, 99'999);

        beginTest (utf8 ("Un trozo que no existe da 416"));
        for (const auto* range : { "bytes=100000-", "bytes=100000-100010", "bytes=-0", "bytes=99999999999999999999999-" })
        {
            const auto response = ask (address, request (address, "GET", range));
            expectEquals (response.status, 416, range);
            expectEquals (response.header ("Content-Range"), juce::String ("bytes */100000"), range);
        }

        beginTest (utf8 ("Un Range mal formado se ignora: el vídeo entero"));
        for (const auto* range : { "bytes=", "bytes=-", "bytes=abc", "bytes=10-5", "bytes=1x-5", "bytes=1-5x", "bytes=--5", "bytes", "segundos=0-5" })
        {
            const auto response = ask (address, request (address, "GET", range));
            expectEquals (response.status, 200, range);
            expect (response.body == content, "otro contenido con " + juce::String (range));
        }
    }

    void testWhoCanAsk()
    {
        beginTest (utf8 ("La dirección es de este ordenador, con una ruta al azar"));
        const TemporaryVideo video (pattern (1000));
        VideoServer server;
        const auto address = serve (server, video.file);
        expectEquals (address.host, "127.0.0.1:" + juce::String (address.port));
        // 128 bits son 32 cifras hexadecimales.
        expect (address.path.substring (1, 33).length() == 32
                    && address.path.substring (1, 33).containsOnly ("0123456789abcdefABCDEF"),
                "ruta corta: " + address.path);
        VideoServer other;
        const auto otherAddress = serve (other, video.file);
        expect (otherAddress.path != address.path, "misma ruta en dos servidores");
        expectMissing (otherAddress, address.path);

        beginTest (utf8 ("Solo escucha en 127.0.0.1"));
        auto interfaces = juce::IPAddress::getAllAddresses (false);
       #if JUCE_LINUX
        interfaces.add (juce::IPAddress ("127.0.0.2")); // también es de este ordenador, aunque no haya red
       #endif
        for (const auto& local : interfaces)
            if (local != juce::IPAddress::local())
            {
                juce::StreamingSocket socket;
                expect (! socket.connect (local.toString(), address.port, 500), "escucha en " + local.toString());
            }

        beginTest (utf8 ("Rechaza una cabecera Host que no es la suya"));
        const auto port = juce::String (address.port);
        for (const auto& line : { "Host: ejemplo.com\r\n"                          + juce::String(),
                                  "Host: ejemplo.com:" + port + "\r\n",
                                  "Host: 127.0.0.1.ejemplo.com:" + port + "\r\n",
                                  "Host: 127.0.0.1:" + port + "0\r\n",
                                  "Host: 127.0.0.1\r\n"                            + juce::String(),
                                  juce::String() })
        {
            const auto response = ask (address, requestWithHostLine (address, line));
            expect (response.status >= 400 && response.status < 500,
                    juce::String (response.status) + " con: " + line.trim());
        }
        // Los nombres de las cabeceras no distinguen mayúsculas.
        expectEquals (ask (address, requestWithHostLine (address, "host: " + address.host + "\r\n")).status, 200);
    }

    void testSeveralConnections()
    {
        beginTest (utf8 ("Responde a otra conexión mientras manda el vídeo"));
        const auto content = pattern (16 * megabyte); // no cabe entero en la conexión: se queda a medias
        const TemporaryVideo video (content);
        VideoServer server;
        const auto address = serve (server, video.file);
        Client slow (address.port), silent (address.port);
        slow.send (request (address));
        const auto started = slow.receiveHeaders();
        expectEquals (started.status, 200);
        expect (silent.connected, utf8 ("no acepta otra conexión"));

        auto part = ask (address, request (address, "GET", "bytes=5000000-5000999"));
        expectEquals (part.status, 206);
        expect (part.body == juce::MemoryBlock (static_cast<const char*> (content.getData()) + 5'000'000, 1000), "otro contenido");

        beginTest (utf8 ("La primera recibe el vídeo entero"));
        if (started.status == 200)
            expect (slow.receiveBody (16 * megabyte) == content, "otro contenido");
    }

    void testClientsThatLeave()
    {
        beginTest (utf8 ("Sigue respondiendo si alguien corta a mitad"));
        const auto content = pattern (16 * megabyte);
        const TemporaryVideo video (content);
        VideoServer server;
        const auto address = serve (server, video.file);

        // En Mac y en Linux, escribir en una conexión cortada manda SIGPIPE, que cierra el programa entero.
        for (int i = 0; i < 10; ++i)
        {
            Client client (address.port);
            client.send (request (address));
            expectEquals (client.receiveHeaders().status, 200);
            client.receiveBody (i * 100'000);
            client.close();
        }
        for (const auto* text : { "", "GET /", "GET / HTTP/1.1\r\nHost: " })
        {
            Client client (address.port);
            client.send (text);
            client.close();
        }
        const auto response = ask (address, request (address, "GET", "bytes=-1000"));
        expectEquals (response.status, 206);
        expectEquals (static_cast<int> (response.body.getSize()), 1000);
    }

    void testHugeFile()
    {
       #if ! JUCE_WINDOWS // allí ocuparía de verdad los 5 GB
        beginTest (utf8 ("Un vídeo de más de 4 GB no se carga en memoria"));
        constexpr auto size = 5 * 1024 * megabyte;
        const TemporaryVideo video ({});
        {
            // Con un hueco: en el disco solo ocupa el final.
            juce::FileOutputStream stream (video.file);
            expect (stream.setPosition (size - 5) && stream.write ("final", 5), "no se puede crear el archivo");
        }
        expectEquals (video.file.getSize(), size);

        VideoServer server;
        const auto address = serve (server, video.file);
        const auto before = residentBytes();
        Client client (address.port);
        client.send (request (address));
        const auto whole = client.receiveHeaders();
        expectEquals (whole.status, 200);
        expectEquals (whole.length(), size);
        expectEquals (static_cast<juce::int64> (client.receiveBody (32 * megabyte).getSize()), 32 * megabyte);
        expectLessThan (residentBytes() - before, 100 * megabyte);

        const auto end = ask (address, request (address, "GET", "bytes=" + juce::String (size - 5) + "-"));
        expectEquals (end.status, 206);
        expectEquals (end.header ("Content-Range"),
                      "bytes " + juce::String (size - 5) + "-" + juce::String (size - 1) + "/" + juce::String (size));
        expectEquals (end.body.toString(), juce::String ("final"));
       #endif
    }

    void testReleasing()
    {
        beginTest (utf8 ("Suelta el archivo al pedírselo, aunque lo esté mandando"));
        const auto content = pattern (16 * megabyte);
        const TemporaryVideo video (content);
        VideoServer server;
        const auto address = serve (server, video.file);
        Client client (address.port);
        client.send (request (address));
        expectEquals (client.receiveHeaders().status, 200);
        expectQuick ([&] { server.release(); });
        expect (isReleased (video.file), "sigue abierto");
        expectMissing (address, address.path);
        expect (isReleased (video.file), "lo ha vuelto a abrir");

        // Si no se puede guardar, el vídeo sigue a la vista y `saveFailed` no lleva otra dirección.
        beginTest (utf8 ("Al volver a servirlo, conserva la dirección"));
        const auto again = serve (server, video.file);
        expectEquals (again.host + again.path, address.host + address.path);
        const auto response = ask (address, request (address, "GET", "bytes=0-9"));
        expectEquals (response.status, 206);
        expect (response.body == juce::MemoryBlock (content.getData(), 10), "otro contenido");
    }

    void testStopping()
    {
        const TemporaryVideo video (pattern (16 * megabyte));

        beginTest (utf8 ("Deja de responder al cerrarse, también con conexiones abiertas"));
        VideoServer server;
        const auto address = serve (server, video.file);
        Client busy (address.port), silent (address.port);
        busy.send (request (address));
        expectEquals (busy.receiveHeaders().status, 200);
        expectQuick ([&] { server.stop(); });
        expect (busy.isClosedByServer(), utf8 ("sigue abierta la que recibía el vídeo"));
        expect (silent.isClosedByServer(), utf8 ("sigue abierta la que no había pedido nada"));
        expect (! Client (address.port).connected, "sigue escuchando");
        expect (isReleased (video.file), "el archivo sigue abierto");
        expectQuick ([&] { server.stop(); }); // otra vez no hace nada

        beginTest (utf8 ("El vídeo siguiente tiene otra ruta"));
        const auto next = serve (server, video.file);
        expect (next.path != address.path, "misma ruta");
        expectEquals (ask (next, request (next, "GET", "bytes=0-9")).status, 206);
        expectMissing (next, address.path);

        beginTest (utf8 ("Destruirlo con una conexión abierta no se queda colgado"));
        auto temporary = std::make_unique<VideoServer>();
        const auto last = serve (*temporary, video.file);
        Client open (last.port);
        open.send (request (last));
        expectEquals (open.receiveHeaders().status, 200);
        expectQuick ([&] { temporary.reset(); });
        expect (! Client (last.port).connected, "sigue escuchando");
        expect (isReleased (video.file), "el archivo sigue abierto");
    }

    Address serve (VideoServer& server, const juce::File& file)
    {
        const auto url = server.serve (file);
        expect (url.has_value() && url->startsWith ("http://127.0.0.1:"), utf8 ("sin dirección"));
        return Address (url.value_or (juce::String()));
    }

    /** Una conexión nueva, con la respuesta entera. */
    Response ask (const Address& address, const juce::String& text)
    {
        Client client (address.port);
        client.send (text);
        auto response = client.receiveHeaders();
        expect (response.status != 0, "sin respuesta");
        // Cualquier otra web podría leer el vídeo, y un <video> no lo necesita.
        expect (! response.headers.containsKey ("Access-Control-Allow-Origin"), "deja leer a otras webs");
        response.body = client.receiveBody (response.length());
        return response;
    }

    void expectVideoHeaders (const Response& response)
    {
        expectEquals (response.header ("Content-Type"), juce::String ("video/mp4"));
        expectEquals (response.header ("Accept-Ranges"), juce::String ("bytes"));
        expectEquals (response.header ("Cache-Control"), juce::String ("no-store"));
    }

    void expectMissing (const Address& address, const juce::String& path)
    {
        auto other = address;
        other.path = path;
        expectEquals (ask (address, request (other)).status, 404, path);
    }

    /** El límite es amplio: solo distingue cerrar de esperar a que la otra parte lea o corte. */
    template <typename Action>
    void expectQuick (Action&& action)
    {
        const auto start = juce::Time::getMillisecondCounter();
        action();
        expectLessThan (static_cast<int> (juce::Time::getMillisecondCounter() - start), 2000);
    }

    /** Memoria del programa. Cero donde no se puede mirar así. */
    static juce::int64 residentBytes()
    {
       #if JUCE_LINUX
        const auto fields = juce::StringArray::fromTokens (juce::File ("/proc/self/statm").loadFileAsString(), false);
        return fields[1].getLargeIntValue() * 4096;
       #else
        return 0;
       #endif
    }
};

VideoServerTests videoServerTests;
}
