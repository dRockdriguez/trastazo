# TEMPORAL (tarea 1.1 de actualizar-app-windows): se borra con el trabajo del workflow.
cmake_minimum_required(VERSION 3.22)
project(winsparkle_probe CXX)

add_executable(probe probe.cpp)
target_include_directories(probe PRIVATE "${WINSPARKLE_DIR}/include")
target_link_libraries(probe PRIVATE "${WINSPARKLE_DIR}/x64/Release/WinSparkle.lib")
add_custom_command(TARGET probe POST_BUILD
    COMMAND ${CMAKE_COMMAND} -E copy "${WINSPARKLE_DIR}/x64/Release/WinSparkle.dll" "$<TARGET_FILE_DIR:probe>")
