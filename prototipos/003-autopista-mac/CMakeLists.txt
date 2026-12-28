cmake_minimum_required(VERSION 3.22)

set(CMAKE_OSX_DEPLOYMENT_TARGET "12.0" CACHE STRING "")
project(PrototipoAutopistaMac VERSION 0.1.0 LANGUAGES C CXX)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

set(ui "${CMAKE_CURRENT_SOURCE_DIR}/../../ui")
file(GLOB pagina CONFIGURE_DEPENDS "${ui}/dist/*.html" "${ui}/dist/assets/*")
if(NOT pagina)
    message(FATAL_ERROR "Falta compilar la interfaz: npm ci && npm run build en ui/")
endif()

include(FetchContent)
FetchContent_Declare(JUCE
    URL https://codeload.github.com/juce-framework/JUCE/tar.gz/refs/tags/9.0.7
    DOWNLOAD_EXTRACT_TIMESTAMP TRUE)
FetchContent_MakeAvailable(JUCE)

juce_add_gui_app(PruebaAutopista
    PRODUCT_NAME "Trastazo Prueba Autopista"
    BUNDLE_ID com.trastazo.prueba-autopista
    NEEDS_WEB_BROWSER TRUE
    MICROPHONE_PERMISSION_ENABLED TRUE
    MICROPHONE_PERMISSION_TEXT "Para recibir la guitarra desde la interfaz de audio.")
juce_add_binary_data(Pagina SOURCES ${pagina} src/fluidez.js src/diagnostico.js "${ui}/tests/scores/demo.gp")

target_sources(PruebaAutopista PRIVATE src/Main.cpp)
if(APPLE)
    target_sources(PruebaAutopista PRIVATE src/Ritmo_mac.mm)
    target_link_libraries(PruebaAutopista PRIVATE "-framework WebKit")
endif()
target_include_directories(PruebaAutopista PRIVATE ../002-audio-plugin/src)
target_link_libraries(PruebaAutopista
    PRIVATE Pagina juce::juce_audio_utils juce::juce_gui_extra
    PUBLIC juce::juce_recommended_config_flags juce::juce_recommended_warning_flags)
target_compile_definitions(PruebaAutopista
    PRIVATE JUCE_PLUGINHOST_VST3=1 JUCE_PLUGINHOST_AU=1 JUCE_WEB_BROWSER=1 JUCE_USE_CURL=0)
