cmake_minimum_required(VERSION 3.22)

set(CMAKE_OSX_DEPLOYMENT_TARGET "12.0" CACHE STRING "")
project(PrototipoGrabarVideo VERSION 0.1.0 LANGUAGES C CXX)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

get_filename_component(repo "${CMAKE_CURRENT_SOURCE_DIR}/../.." ABSOLUTE)
set(app "${repo}/desktop/src")

if(MSVC)
    set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
    add_compile_options(/utf-8 /MP)
endif()

include(FetchContent)
if(WIN32)
    FetchContent_Declare(WebView2
        URL https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3485.44/microsoft.web.webview2.1.0.3485.44.nupkg
        URL_HASH SHA256=bc09150b179246ac90189649b13be8e6b11b3ac200e817e18df106e1f3cf489e
        DOWNLOAD_NAME webview2.zip
        SOURCE_DIR "${CMAKE_BINARY_DIR}/packages/Microsoft.Web.WebView2")
    FetchContent_MakeAvailable(WebView2)
    set(JUCE_WEBVIEW2_PACKAGE_LOCATION "${CMAKE_BINARY_DIR}/packages")
endif()
FetchContent_Declare(JUCE
    URL https://codeload.github.com/juce-framework/JUCE/tar.gz/refs/tags/9.0.7
    DOWNLOAD_EXTRACT_TIMESTAMP TRUE)
FetchContent_MakeAvailable(JUCE)

# Como en desktop/CMakeLists.txt: la página y el banco de sonidos van dentro.
set(page_dir "${repo}/ui/dist")
file(GLOB_RECURSE page_files CONFIGURE_DEPENDS "${page_dir}/*")
if(NOT page_files)
    message(FATAL_ERROR "Falta compilar la interfaz: npm ci && npm run build en ui/")
endif()
juce_add_binary_data(Page HEADER_NAME PageData.h NAMESPACE PageData SOURCES ${page_files})
set(page_paths "")
foreach(file IN LISTS page_files)
    file(RELATIVE_PATH path "${page_dir}" "${file}")
    string(APPEND page_paths "    \"${path}\",\n")
endforeach()
file(GENERATE OUTPUT "${CMAKE_CURRENT_BINARY_DIR}/page/PagePaths.h" CONTENT
"#pragma once
namespace PageData { inline constexpr const char* paths[] = {
${page_paths}}; }
")
target_include_directories(Page INTERFACE "${CMAKE_CURRENT_BINARY_DIR}/page")
juce_add_binary_data(Sound HEADER_NAME SoundData.h NAMESPACE SoundData
    SOURCES "${repo}/ui/node_modules/@coderline/alphatab/dist/soundfont/default.sf3")
juce_add_binary_data(Prueba HEADER_NAME PruebaData.h NAMESPACE PruebaData
    SOURCES dist/grabar.js "${repo}/ui/tests/scores/demo.gp")

# El motor de la app, con una línea más que se lleva lo que sale por los altavoces.
file(READ "${app}/AudioEngine.cpp" motor)
set(linea "    writeOutput (outputs, numOutputs, numSamples);\n")
string(FIND "${motor}" "${linea}" donde)
if(donde EQUAL -1)
    message(FATAL_ERROR "AudioEngine.cpp ha cambiado: no se encuentra dónde coger el sonido")
endif()
string(REPLACE "${linea}" "${linea}    prueba::llevarSonido (outputs, numOutputs, numSamples, mixRate);\n" motor "${motor}")
file(WRITE "${CMAKE_CURRENT_BINARY_DIR}/motor/AudioEngine.cpp" "#include \"Sonido.h\"\n${motor}")

juce_add_gui_app(PruebaVideo
    PRODUCT_NAME "Trastazo Prueba Video"
    BUNDLE_ID com.trastazo.prueba-video
    NEEDS_WEB_BROWSER TRUE
    NEEDS_WEBVIEW2 TRUE
    CAMERA_PERMISSION_ENABLED TRUE
    CAMERA_PERMISSION_TEXT "Para grabarte mientras tocas."
    MICROPHONE_PERMISSION_ENABLED TRUE
    MICROPHONE_PERMISSION_TEXT "Para recibir la guitarra desde la interfaz de audio."
    PLIST_TO_MERGE "<plist><dict><key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict></dict></plist>")
foreach(nombre AudioClock OutputTap VideoProtocol VideoServer BankSynth BankVoice DeviceSession Hardware JsonValues JuceAudioDevices JucePluginHost
        Measurements PageServer PluginSession SettingsStore SongPlayer SoundBank SoundController SoundProtocol
        Transport WindowsRules)
    target_sources(PruebaVideo PRIVATE "${app}/${nombre}.cpp")
endforeach()
target_sources(PruebaVideo PRIVATE
    "${CMAKE_CURRENT_BINARY_DIR}/motor/AudioEngine.cpp" src/Main.cpp src/Sonido.cpp)
target_include_directories(PruebaVideo PRIVATE src "${app}")
if(APPLE)
    target_sources(PruebaVideo PRIVATE "${app}/Platform_mac.mm")
    set_source_files_properties("${app}/Platform_mac.mm" PROPERTIES COMPILE_FLAGS -fobjc-arc)
    target_link_libraries(PruebaVideo PRIVATE "-framework AVFoundation" "-framework CoreAudio" "-framework WebKit")
elseif(WIN32)
    target_sources(PruebaVideo PRIVATE "${app}/Platform_windows.cpp")
    target_compile_definitions(PruebaVideo PRIVATE JUCE_USE_WIN_WEBVIEW2_WITH_STATIC_LINKING=1 JUCE_ASIO=0)
else()
    target_sources(PruebaVideo PRIVATE "${app}/Platform_linux.cpp")
endif()
target_compile_definitions(PruebaVideo PRIVATE
    JUCE_USE_CURL=0 JUCE_PLUGINHOST_VST3=1 $<$<PLATFORM_ID:Darwin>:JUCE_PLUGINHOST_AU=1>)
target_link_libraries(PruebaVideo PRIVATE Page Sound Prueba juce::juce_audio_utils juce::juce_gui_extra
    juce::juce_recommended_config_flags)
