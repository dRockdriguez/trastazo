cmake_minimum_required(VERSION 3.22)

set(CMAKE_OSX_DEPLOYMENT_TARGET "12.0" CACHE STRING "")
set(TRASTAZO_VERSION "0.1.0" CACHE STRING "La que enseña la app. Al publicar, sale de la etiqueta de git.")
project(Trastazo VERSION ${TRASTAZO_VERSION} LANGUAGES C CXX)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

# Sin firmar el acuerdo de Steinberg, lo compilado con ASIO no se puede repartir (issue 33).
option(TRASTAZO_ASIO "Añade los aparatos ASIO. Solo en Windows." OFF)

if(MSVC)
    # Así no hace falta instalar aparte las bibliotecas de Visual C++.
    set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
    # Con /MP compila varios archivos a la vez.
    add_compile_options(/utf-8 /MP)
endif()

include(FetchContent)
if(WIN32)
    # La ventana web. Un .nupkg es un zip.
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

# Lo comparten la app y los tests. Main.cpp y los adaptadores de cada sistema no van aquí.
set(core_sources
    src/AtomicWrite.cpp
    src/AudioClock.cpp
    src/AudioEngine.cpp
    src/BankSynth.cpp
    src/BankVoice.cpp
    src/DeviceSession.cpp
    src/DrumInput.cpp
    src/DrumJudge.cpp
    src/DrumSession.cpp
    src/FeedUpdateSource.cpp
    src/FolderScan.cpp
    src/Hardware.cpp
    src/JsonValues.cpp
    src/JuceAudioDevices.cpp
    src/JuceMidiDevices.cpp
    src/JucePluginHost.cpp
    src/LibraryController.cpp
    src/LibraryProtocol.cpp
    src/LibraryStore.cpp
    src/Measurements.cpp
    src/NoteChecker.cpp
    src/NoteDetector.cpp
    src/NoteJudge.cpp
    src/OutputTap.cpp
    src/PageServer.cpp
    src/PluginSession.cpp
    src/SettingsStore.cpp
    src/SongPassage.cpp
    src/SongPlayer.cpp
    src/SoundBank.cpp
    src/SoundController.cpp
    src/SoundConverter.cpp
    src/SoundProtocol.cpp
    src/Transport.cpp
    src/Tuner.cpp
    src/TunerPitch.cpp
    src/UpdateController.cpp
    src/UpdateFeed.cpp
    src/UpdateProtocol.cpp
    src/VideoController.cpp
    src/VideoFile.cpp
    src/VideoProtocol.cpp
    src/VideoServer.cpp
    src/WindowsRules.cpp)

# La página ya compilada va dentro del ejecutable.
get_filename_component(page_dir "${CMAKE_CURRENT_SOURCE_DIR}/../ui/dist" ABSOLUTE)
if(NOT EXISTS "${page_dir}/index.html")
    message(FATAL_ERROR
        "Falta la página compilada en ${page_dir}. Ejecuta antes «npm ci && npm run build» en la carpeta ui.")
endif()
file(GLOB_RECURSE page_files CONFIGURE_DEPENDS "${page_dir}/*")
juce_add_binary_data(Page HEADER_NAME PageData.h NAMESPACE PageData SOURCES ${page_files})

# JUCE solo guarda el nombre de cada archivo. Esta tabla añade su ruta, en el mismo orden.
set(page_paths "")
foreach(file IN LISTS page_files)
    file(RELATIVE_PATH path "${page_dir}" "${file}")
    string(APPEND page_paths "    \"${path}\",\n")
endforeach()
file(GENERATE OUTPUT "${CMAKE_CURRENT_BINARY_DIR}/page/PagePaths.h" CONTENT
"#pragma once

namespace PageData
{
inline constexpr const char* paths[] =
{
${page_paths}};
}
")
target_include_directories(Page INTERFACE "${CMAKE_CURRENT_BINARY_DIR}/page")

# El banco de sonidos y su licencia también van dentro. Salen de alphaTab, dependencia de ui.
get_filename_component(sound_dir
    "${CMAKE_CURRENT_SOURCE_DIR}/../ui/node_modules/@coderline/alphatab/dist/soundfont" ABSOLUTE)
set(sound_files "${sound_dir}/default.sf3" "${sound_dir}/default-LICENSE.txt")
foreach(file IN LISTS sound_files)
    if(NOT EXISTS "${file}")
        message(FATAL_ERROR
            "Falta el banco de sonidos o su licencia: ${file}. Ejecuta antes «npm ci» en la carpeta ui.")
    endif()
endforeach()
juce_add_binary_data(Sound HEADER_NAME SoundData.h NAMESPACE SoundData SOURCES ${sound_files})

# La página ve el vídeo grabado por HTTP, desde este mismo Mac.
set(plist_keys "<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>")

# Las actualizaciones: en Mac con Sparkle y en Windows con WinSparkle, que no va con ASIO.
if(APPLE)
    set(feed_file appcast.xml)
else()
    set(feed_file appcast-windows.xml)
endif()
# Se pueden cambiar para probar en local.
set(TRASTAZO_FEED_URL "https://github.com/dRockdriguez/trastazo/releases/download/appcast/${feed_file}"
    CACHE STRING "Dónde se anuncia la última versión.")
set(TRASTAZO_SPARKLE_PUBLIC_KEY "" CACHE STRING "Clave pública de las actualizaciones. Vacía, la de sparkle-public-key.txt.")
set(public_key "${TRASTAZO_SPARKLE_PUBLIC_KEY}")
# Con el comodín, se vuelve a configurar al añadir el archivo.
file(GLOB public_key_file CONFIGURE_DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/sparkle-public-key.txt")
if(public_key_file)
    set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${public_key_file}")
    if(public_key STREQUAL "")
        file(READ "${public_key_file}" public_key)
        string(STRIP "${public_key}" public_key)
    endif()
endif()

if(WIN32 AND NOT TRASTAZO_ASIO)
    # Trae winsparkle-tool.exe, con el que app-windows.yml firma el instalador.
    FetchContent_Declare(WinSparkle
        URL https://github.com/vslavik/winsparkle/releases/download/v0.9.4/WinSparkle-0.9.4.zip
        URL_HASH SHA256=6037df37fc263bd1650a1c4949681a9d40ffe991d01f35892a406cb5d103c976
        DOWNLOAD_EXTRACT_TIMESTAMP TRUE)
    FetchContent_MakeAvailable(WinSparkle)
    # Según la versión de CMake, la carpeta del zip se conserva o no.
    set(winsparkle_dir "${winsparkle_SOURCE_DIR}")
    if(NOT EXISTS "${winsparkle_dir}/include/winsparkle.h")
        set(winsparkle_dir "${winsparkle_SOURCE_DIR}/WinSparkle-0.9.4")
    endif()
endif()

if(APPLE)
    FetchContent_Declare(Sparkle
        URL https://github.com/sparkle-project/Sparkle/releases/download/2.11.2/Sparkle-2.11.2.tar.xz
        URL_HASH SHA256=5bf1bedbee125ed4de7fa2499969976ba5bd8e2a5bd0c2e3a6ad8757178ac528
        DOWNLOAD_EXTRACT_TIMESTAMP TRUE)
    FetchContent_MakeAvailable(Sparkle)

    string(APPEND plist_keys
        "<key>SUFeedURL</key><string>${TRASTAZO_FEED_URL}</string>"
        "<key>SUEnableAutomaticChecks</key><true/>"
        "<key>SUAllowsAutomaticUpdates</key><false/>"
        "<key>SUVerifyUpdateBeforeExtraction</key><true/>"
        "<key>CFBundleDevelopmentRegion</key><string>es</string>"
        "<key>CFBundleLocalizations</key><array><string>es</string></array>")
    # Sin clave, la app se compila igual, pero no busca actualizaciones.
    if(NOT public_key STREQUAL "")
        string(APPEND plist_keys "<key>SUPublicEDKey</key><string>${public_key}</string>")
    endif()
endif()

juce_add_gui_app(Trastazo
    PRODUCT_NAME "Trastazo"
    COMPANY_NAME "trastazo"
    BUNDLE_ID com.trastazo.app
    NEEDS_WEB_BROWSER TRUE
    NEEDS_WEBVIEW2 TRUE
    MICROPHONE_PERMISSION_ENABLED TRUE
    MICROPHONE_PERMISSION_TEXT "Para oír tu guitarra o tu bajo desde la interfaz de audio."
    CAMERA_PERMISSION_ENABLED TRUE
    CAMERA_PERMISSION_TEXT "Para grabarte en vídeo mientras tocas."
    PLIST_TO_MERGE "<plist><dict>${plist_keys}</dict></plist>")
target_sources(Trastazo PRIVATE ${core_sources}
    src/Bridge.cpp
    src/Main.cpp)
if(APPLE)
    target_sources(Trastazo PRIVATE src/Platform_mac.mm src/Updater_mac.mm)
    set_source_files_properties(src/Platform_mac.mm PROPERTIES COMPILE_FLAGS -fobjc-arc)
    set_source_files_properties(src/Updater_mac.mm PROPERTIES COMPILE_OPTIONS "-fobjc-arc;-F${sparkle_SOURCE_DIR}")
    target_link_libraries(Trastazo PRIVATE "${sparkle_SOURCE_DIR}/Sparkle.framework")
    # El framework va dentro de la app, con sus enlaces simbólicos, y su licencia con los recursos.
    set_target_properties(Trastazo PROPERTIES
        BUILD_WITH_INSTALL_RPATH TRUE
        INSTALL_RPATH "@executable_path/../Frameworks")
    add_custom_command(TARGET Trastazo POST_BUILD
        COMMAND ditto "${sparkle_SOURCE_DIR}/Sparkle.framework"
                "$<TARGET_BUNDLE_CONTENT_DIR:Trastazo>/Frameworks/Sparkle.framework"
        COMMAND ditto "${sparkle_SOURCE_DIR}/LICENSE"
                "$<TARGET_BUNDLE_CONTENT_DIR:Trastazo>/Resources/Sparkle-LICENSE.txt"
        VERBATIM)
    target_link_libraries(Trastazo PRIVATE "-framework AVFoundation" "-framework CoreAudio" "-framework WebKit")
elseif(WIN32)
    target_sources(Trastazo PRIVATE src/Platform_windows.cpp)
    if(TRASTAZO_ASIO)
        target_sources(Trastazo PRIVATE src/Updater_none.cpp)
    else()
        target_sources(Trastazo PRIVATE src/Updater_windows.cpp)
        target_include_directories(Trastazo PRIVATE "${winsparkle_dir}/include")
        target_link_libraries(Trastazo PRIVATE "${winsparkle_dir}/x64/Release/WinSparkle.lib")
        target_compile_definitions(Trastazo PRIVATE
            TRASTAZO_FEED_URL="${TRASTAZO_FEED_URL}"
            TRASTAZO_SPARKLE_PUBLIC_KEY="${public_key}")
        # La DLL y sus licencias van junto al ejecutable, de donde las coge Trastazo.iss.
        add_custom_command(TARGET Trastazo POST_BUILD
            COMMAND ${CMAKE_COMMAND} -E copy_if_different "${winsparkle_dir}/x64/Release/WinSparkle.dll"
                    "$<TARGET_FILE_DIR:Trastazo>/WinSparkle.dll"
            COMMAND ${CMAKE_COMMAND} -E copy_if_different "${winsparkle_dir}/COPYING"
                    "$<TARGET_FILE_DIR:Trastazo>/WinSparkle-COPYING.txt"
            COMMAND ${CMAKE_COMMAND} -E copy_if_different "${winsparkle_dir}/COPYING.expat"
                    "$<TARGET_FILE_DIR:Trastazo>/WinSparkle-COPYING.expat.txt"
            VERBATIM)
    endif()
    target_compile_definitions(Trastazo PRIVATE
        JUCE_USE_WIN_WEBVIEW2_WITH_STATIC_LINKING=1
        JUCE_ASIO=$<BOOL:${TRASTAZO_ASIO}>)
else()
    target_sources(Trastazo PRIVATE src/Platform_linux.cpp src/Updater_none.cpp)
endif()
target_compile_definitions(Trastazo PRIVATE
    JUCE_USE_CURL=0
    JUCE_PLUGINHOST_VST3=1
    $<$<PLATFORM_ID:Darwin>:JUCE_PLUGINHOST_AU=1>
    JUCE_APPLICATION_NAME_STRING="$<TARGET_PROPERTY:Trastazo,JUCE_PRODUCT_NAME>"
    JUCE_APPLICATION_VERSION_STRING="$<TARGET_PROPERTY:Trastazo,JUCE_VERSION>")
target_link_libraries(Trastazo PRIVATE
    Page
    Sound
    juce::juce_audio_utils
    juce::juce_cryptography
    juce::juce_dsp
    juce::juce_gui_extra
    juce::juce_recommended_config_flags
    juce::juce_recommended_warning_flags)

enable_testing()

# Plugins mínimos para probar la carga real. No se instalan en la carpeta del usuario.
function(add_test_plugin target source code)
    juce_add_plugin(${target}
        PRODUCT_NAME "${target}"
        COMPANY_NAME "trastazo"
        BUNDLE_ID "com.trastazo.tests.${target}"
        PLUGIN_MANUFACTURER_CODE Tras
        PLUGIN_CODE ${code}
        FORMATS VST3
        COPY_PLUGIN_AFTER_BUILD FALSE
        ${ARGN})
    target_sources(${target} PRIVATE ${source})
    target_compile_definitions(${target} PUBLIC
        JUCE_WEB_BROWSER=0
        JUCE_USE_CURL=0
        JUCE_VST3_CAN_REPLACE_VST2=0)
    target_link_libraries(${target}
        PRIVATE juce::juce_audio_processors
        PUBLIC juce::juce_recommended_config_flags juce::juce_recommended_warning_flags)
endfunction()

add_test_plugin(TrastazoHalfGain tests/plugin/HalfGainPlugin.cpp Half)
add_test_plugin(TrastazoTestSynth tests/plugin/TestSynthPlugin.cpp Synt IS_SYNTH TRUE NEEDS_MIDI_INPUT TRUE)

juce_add_console_app(TrastazoTests PRODUCT_NAME "TrastazoTests")
file(GLOB test_files CONFIGURE_DEPENDS tests/*.cpp)
# La medida del detector con grabaciones: fuera de la app y de la compilación normal.
set(evaluation_sources evaluation/Evaluation.cpp)
target_sources(TrastazoTests PRIVATE ${core_sources} ${evaluation_sources} ${test_files})
target_include_directories(TrastazoTests PRIVATE src evaluation)
target_compile_definitions(TrastazoTests PRIVATE
    JUCE_WEB_BROWSER=0
    JUCE_USE_CURL=0
    JUCE_UNIT_TESTS=0
    JUCE_PLUGINHOST_VST3=1
    $<$<PLATFORM_ID:Darwin>:JUCE_PLUGINHOST_AU=1>
    # Para dejar correr el bucle de mensajes mientras se carga un plugin.
    JUCE_MODAL_LOOPS_PERMITTED=1
    TRASTAZO_PROTOCOL_DIR="${CMAKE_CURRENT_SOURCE_DIR}/protocol"
    TRASTAZO_PAGE_DIR="${page_dir}"
    TRASTAZO_EVALUATION_DIR="${CMAKE_CURRENT_SOURCE_DIR}/evaluation"
    TRASTAZO_EFFECT_PLUGIN="$<GENEX_EVAL:$<TARGET_PROPERTY:TrastazoHalfGain_VST3,JUCE_PLUGIN_ARTEFACT_FILE>>"
    TRASTAZO_INSTRUMENT_PLUGIN="$<GENEX_EVAL:$<TARGET_PROPERTY:TrastazoTestSynth_VST3,JUCE_PLUGIN_ARTEFACT_FILE>>")
add_dependencies(TrastazoTests TrastazoHalfGain_VST3 TrastazoTestSynth_VST3)
if(MSVC)
    # Los tests guardan motores enteros en la pila, y Windows solo da 1 MB. En la app están en memoria aparte.
    target_link_options(TrastazoTests PRIVATE /STACK:8388608)
endif()
target_link_libraries(TrastazoTests PRIVATE
    Page
    Sound
    juce::juce_audio_utils
    juce::juce_cryptography
    juce::juce_dsp
    juce::juce_recommended_config_flags
    juce::juce_recommended_warning_flags)

juce_add_console_app(TrastazoEvaluate PRODUCT_NAME "TrastazoEvaluate")
set_target_properties(TrastazoEvaluate PROPERTIES EXCLUDE_FROM_ALL TRUE)
target_sources(TrastazoEvaluate PRIVATE ${evaluation_sources} evaluation/Main.cpp src/NoteDetector.cpp src/NoteJudge.cpp src/SongPassage.cpp)
target_include_directories(TrastazoEvaluate PRIVATE src evaluation)
target_compile_definitions(TrastazoEvaluate PRIVATE
    JUCE_WEB_BROWSER=0
    JUCE_USE_CURL=0
    TRASTAZO_EVALUATION_DIR="${CMAKE_CURRENT_SOURCE_DIR}/evaluation")
target_link_libraries(TrastazoEvaluate PRIVATE
    juce::juce_audio_formats
    juce::juce_dsp
    juce::juce_recommended_config_flags
    juce::juce_recommended_warning_flags)

add_test(NAME desktop COMMAND TrastazoTests)
# Un test bloqueado, por ejemplo por un aviso de Windows, no puede gastar toda la hora de GitHub.
set_tests_properties(desktop PROPERTIES TIMEOUT 300)
