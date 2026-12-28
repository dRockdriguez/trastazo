#pragma once

// Cuenta la memoria que se pide o se libera mientras corre el código del hilo de audio.
// AudioEngineTests.cpp reemplaza operator new y malloc en todo el ejecutable de tests, pero
// solo se cuenta en el hilo y en el momento en que CountedCallback lo activa.
inline thread_local bool countingMemory = false;
inline thread_local int memoryOperations = 0;

struct CountedCallback
{
    CountedCallback() { memoryOperations = 0; countingMemory = true; }
    ~CountedCallback() { countingMemory = false; }
};
