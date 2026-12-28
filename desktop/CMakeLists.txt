cmake_minimum_required(VERSION 3.22)

set(CMAKE_OSX_DEPLOYMENT_TARGET "12.0" CACHE STRING "")
project(Trastazo VERSION 0.1.0 LANGUAGES C CXX)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

include(FetchContent)
FetchContent_Declare(JUCE
    URL https://codeload.github.com/juce-framework/JUCE/tar.gz/refs/tags/9.0.7
    DOWNLOAD_EXTRACT_TIMESTAMP TRUE)
FetchContent_MakeAvailable(JUCE)

# Lo comparten la app y los tests. Main.cpp y los adaptadores de Mac no van aquí.
set(core_sources
    src/AudioEngine.cpp
    src/DeviceSession.cpp
    src/Hardware.cpp
    src/JsonValues.cpp
    src/Measurements.cpp
    src/PluginSession.cpp
    src/SettingsStore.cpp
    src/SoundController.cpp
    src/SoundProtocol.cpp)

enable_testing()

juce_add_console_app(TrastazoTests PRODUCT_NAME "TrastazoTests")
file(GLOB test_files CONFIGURE_DEPENDS tests/*.cpp)
target_sources(TrastazoTests PRIVATE ${core_sources} ${test_files})
target_include_directories(TrastazoTests PRIVATE src)
target_compile_definitions(TrastazoTests PRIVATE
    JUCE_WEB_BROWSER=0
    JUCE_USE_CURL=0
    JUCE_UNIT_TESTS=0
    TRASTAZO_PROTOCOL_DIR="${CMAKE_CURRENT_SOURCE_DIR}/protocol")
target_link_libraries(TrastazoTests PRIVATE
    juce::juce_audio_utils
    juce::juce_recommended_config_flags
    juce::juce_recommended_warning_flags)

add_test(NAME desktop COMMAND TrastazoTests)
