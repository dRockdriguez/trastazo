// TEMPORAL (tarea 1.1 de actualizar-app-windows): se borra con el trabajo del workflow.
// Programa mínimo que pide a WinSparkle.dll la actualización de un anuncio e informa de qué hace con ella.
// Uso: probe <anuncio> <clave pública>
// Sale con 0 si entrega el instalador, 3 si llama a error_callback y con otro número si no llega a probarse.
#include <windows.h>
#include <winsparkle.h>

#include <cstdio>

namespace
{
HANDLE finished;
int result = 4; // Sin respuesta a tiempo.

void finish(int code)
{
    result = code;
    fflush(stdout);
    SetEvent(finished);
}

void __cdecl onError()
{
    puts("RESULT error_callback");
    finish(3);
}

void __cdecl onNoUpdate()
{
    puts("RESULT did_not_find_update_callback");
    finish(5);
}

int __cdecl onRunInstaller(const wchar_t* path)
{
    wprintf(L"RESULT user_run_installer_callback %ls\n", path);
    finish(0);
    return 1; // El instalador no se ejecuta.
}

void __cdecl onShutdownRequest() {}
} // namespace

int main(int argc, char** argv)
{
    if (argc != 3)
        return 2;

    finished = CreateEventW(nullptr, TRUE, FALSE, nullptr);

    win_sparkle_set_app_details(L"Trastazo", L"Trastazo signature probe", L"0.1.0");
    win_sparkle_set_appcast_url(argv[1]);
    if (win_sparkle_set_eddsa_public_key(argv[2]) != 1)
    {
        puts("RESULT invalid_public_key");
        return 2;
    }
    // Sin esto, WinSparkle puede abrir una ventana que pide permiso.
    win_sparkle_set_automatic_check_for_updates(0);
    win_sparkle_set_error_callback(onError);
    win_sparkle_set_did_not_find_update_callback(onNoUpdate);
    win_sparkle_set_user_run_installer_callback(onRunInstaller);
    win_sparkle_set_shutdown_request_callback(onShutdownRequest);
    win_sparkle_init();
    win_sparkle_check_update_with_ui_and_install();

    WaitForSingleObject(finished, 60000);
    if (result == 4)
        puts("RESULT timeout");
    fflush(stdout);
    // Sin win_sparkle_cleanup: una ventana abierta no debe dejar colgado el runner.
    TerminateProcess(GetCurrentProcess(), static_cast<UINT>(result));
    return result;
}
