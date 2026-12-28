cmake_minimum_required(VERSION 3.22)

set(CMAKE_OSX_DEPLOYMENT_TARGET "12.0" CACHE STRING "")
project(PrototipoAudioPlugin VERSION 0.1.0 LANGUAGES C CXX)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

include(FetchContent)
FetchContent_Declare(JUCE
    URL https://codeload.github.com/juce-framework/JUCE/tar.gz/refs/tags/9.0.7
    DOWNLOAD_EXTRACT_TIMESTAMP TRUE)
FetchContent_MakeAvailable(JUCE)

juce_add_gui_app(PruebaAudio
    PRODUCT_NAME "Trastazo Prueba Audio"
    BUNDLE_ID com.trastazo.prueba-audio
    MICROPHONE_PERMISSION_ENABLED TRUE
    MICROPHONE_PERMISSION_TEXT "Para recibir la guitarra desde la interfaz de audio.")
target_sources(PruebaAudio PRIVATE src/Main.cpp)

# Plugin mínimo con retardo y ganancia conocidos, para probar la carga.
juce_add_plugin(PluginPrueba
    FORMATS VST3
    PRODUCT_NAME "Plugin Prueba"
    COMPANY_NAME Trastazo
    PLUGIN_MANUFACTURER_CODE Trst
    PLUGIN_CODE Prb1
    COPY_PLUGIN_AFTER_BUILD FALSE)
target_sources(PluginPrueba PRIVATE pruebas/PluginPrueba.cpp)
target_link_libraries(PluginPrueba
    PRIVATE juce::juce_audio_utils
    PUBLIC juce::juce_recommended_config_flags)

juce_add_console_app(Pruebas PRODUCT_NAME "Pruebas")
target_sources(Pruebas PRIVATE pruebas/Pruebas.cpp)
target_include_directories(Pruebas PRIVATE src)
add_dependencies(Pruebas PluginPrueba_VST3)

foreach(objetivo PruebaAudio Pruebas)
    target_link_libraries(${objetivo}
        PRIVATE juce::juce_audio_utils
        PUBLIC juce::juce_recommended_config_flags juce::juce_recommended_warning_flags)
    target_compile_definitions(${objetivo} PRIVATE JUCE_PLUGINHOST_VST3=1 JUCE_PLUGINHOST_AU=1)
endforeach()
foreach(objetivo PruebaAudio PluginPrueba Pruebas)
    target_compile_definitions(${objetivo} PUBLIC JUCE_WEB_BROWSER=0 JUCE_USE_CURL=0 JUCE_VST3_CAN_REPLACE_VST2=0)
endforeach()

enable_testing()
get_target_property(vst3 PluginPrueba_VST3 JUCE_PLUGIN_ARTEFACT_FILE)
add_test(NAME pruebas COMMAND Pruebas "${vst3}")
