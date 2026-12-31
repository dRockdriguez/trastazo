#include "FolderScan.h"

#include <algorithm>
#include <filesystem>
#include <system_error>
#include <vector>

namespace trastazo
{
namespace
{
namespace fs = std::filesystem;

// En Windows, con rutas anchas: las estrechas pierden lo que no cabe en su página de códigos.
fs::path pathOf (const juce::File& file)
{
   #if JUCE_WINDOWS
    return fs::path (file.getFullPathName().toWideCharPointer());
   #else
    return fs::path (file.getFullPathName().toRawUTF8());
   #endif
}

juce::String textOf (const fs::path& path)
{
   #if JUCE_WINDOWS
    return juce::String (path.c_str());
   #else
    return juce::String::fromUTF8 (path.c_str());
   #endif
}

void sortByName (juce::StringArray& names)
{
    std::sort (names.begin(), names.end(), [] (const juce::String& a, const juce::String& b)
    {
        const auto order = a.compareIgnoreCase (b);
        return order != 0 ? order < 0 : a.compare (b) < 0;
    });
}

// Si la carpeta es una de las del camino, o las contiene.
bool containsAny (const fs::path& folder, const std::vector<fs::path>& way)
{
    return std::any_of (way.begin(), way.end(), [&folder] (const fs::path& step)
    {
        return std::mismatch (folder.begin(), folder.end(), step.begin(), step.end()).first == folder.end();
    });
}

class Scanner
{
public:
    explicit Scanner (const std::function<bool()>& cancelledToUse) : cancelled (cancelledToUse) {}

    // relative es la ruta dentro de la elegida, vacía para ella. Falso si se cancela.
    bool scan (const juce::File& folder, const juce::String& relative)
    {
        juce::StringArray files, folders;
        std::error_code error;
        const fs::directory_iterator end;

        for (fs::directory_iterator entry (pathOf (folder), error); ! error && entry != end; entry.increment (error))
        {
            if (cancelled())
                return false;

            const auto name = textOf (entry->path().filename());
            const juce::File child (textOf (entry->path()));
            if (name.startsWithChar ('.') || child.isHidden())
                continue;

            // Los dos siguen los enlaces, así que uno roto no es ni carpeta ni archivo.
            std::error_code ignored;
            if (entry->is_directory (ignored))
                folders.add (name);
            else if (entry->is_regular_file (ignored) && child.hasFileExtension ("gp3;gp4;gp5;gpx;gp"))
                files.add (name);
        }

        if (error)
            result.unreadable.add (relative.isEmpty() ? folder.getFileName() : relative);

        const auto prefix = relative.isEmpty() ? juce::String() : relative + "/";

        sortByName (files);
        for (const auto& name : files)
            result.files.add (prefix + name);

        sortByName (folders);
        // Sin getChildFile: tomaría un nombre que empieza por «~» como una ruta del usuario.
        for (const auto& name : folders)
            if (! visit (juce::File (juce::File::addTrailingSeparator (folder.getFullPathName()) + name), prefix + name))
                return false;

        return ! cancelled();
    }

    // Entra en una carpeta, salvo que lleve de vuelta al camino recorrido.
    bool visit (const juce::File& folder, const juce::String& relative)
    {
        std::error_code error;
        const auto real = fs::canonical (pathOf (folder), error);

        if (! error && containsAny (real, way))
            return true;

        if (relative.isNotEmpty())
            result.folders.add (relative);

        // Sin la ruta real no se pueden detectar ciclos: no se entra.
        if (error)
        {
            result.unreadable.add (relative.isEmpty() ? folder.getFileName() : relative);
            return true;
        }

        way.push_back (real);
        const auto finished = scan (folder, relative);
        way.pop_back();
        return finished;
    }

    FolderScan result;

private:
    const std::function<bool()>& cancelled;
    std::vector<fs::path> way;
};
}

std::optional<FolderScan> scanFolder (const juce::File& root, const std::function<bool()>& cancelled)
{
    Scanner scanner (cancelled);
    if (cancelled() || ! scanner.visit (root, {}))
        return std::nullopt;

    return std::move (scanner.result);
}
}
