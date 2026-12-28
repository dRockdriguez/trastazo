import numpy as np
import pytest
import soundfile as sf

import evaluar
from detector import GUITARRA, ataques, comprobar, suena_acorde, suena_nota
from sintetizar import FS, cuerda, generar
from tomas import AFINACION, POR_ID, TOMAS


def nota(m, seg=0.6):
    return np.concatenate([np.zeros(FS // 10), 0.3 * cuerda(m, seg, np.random.default_rng(m))])


@pytest.mark.parametrize("m", [40, 52, 64, 76])
def test_acepta_la_nota_y_rechaza_vecinas_y_octavas(m):
    y = nota(m)
    assert suena_nota(y, FS, 0.1, GUITARRA, m)
    for k in (-12, -1, 1, 12):
        assert not suena_nota(y, FS, 0.1, GUITARRA, m + k), k


def test_silencio_no_es_ni_nota_ni_acorde():
    y = np.zeros(FS)
    assert not suena_nota(y, FS, 0.1, GUITARRA, 45)
    assert suena_acorde(y, FS, 0.1, GUITARRA, (45, 52, 57)) == [False] * 3


def test_posiciones_de_las_tomas_existen():
    for t in TOMAS:
        for e in t.eventos:
            for c, traste in e.pos:
                assert c in AFINACION[t.instrumento] and 0 <= traste <= 24


@pytest.mark.parametrize("retardo", [0.0, 0.035, 0.12])
def test_grabacion_real_se_alinea_sola(tmp_path, monkeypatch, capsys, retardo):
    """Una carpeta de WAV con retardo de interfaz da lo mismo que sin él."""
    toma = POR_ID["g1-notas"]
    y, _ = generar(toma, "cuerda", 3)
    sf.write(tmp_path / "g1-notas.wav", np.concatenate([np.zeros(int(retardo * FS)), y]), FS)
    monkeypatch.setattr("sys.argv", ["evaluar.py", str(tmp_path)])
    assert evaluar.main() == 1  # faltan las demás tomas: nunca se da por cumplido
    salida = capsys.readouterr().out
    fila = next(l for l in salida.splitlines() if l.startswith("Notas sueltas"))
    assert "bien" in fila
    desfase = float(salida.split("Desfase (s): g1-notas ")[1].split()[0])
    assert desfase == pytest.approx(retardo, abs=0.012)


def test_un_roce_antes_de_la_nota_no_la_estropea():
    """Lo que hizo fallar la primera medición con grabaciones reales."""
    rng = np.random.default_rng(0)
    y = 0.001 * rng.standard_normal(FS)
    y[int(0.42 * FS):int(0.43 * FS)] += 0.05 * rng.standard_normal(int(0.43 * FS) - int(0.42 * FS))
    y[FS // 2:] += 0.5 * cuerda(45, 0.5, rng)
    det = ataques(y, FS, GUITARRA)
    parte, ataque = comprobar(y, FS, [0.42, *det], 0.45, GUITARRA, (45,), 0.1)
    assert parte == 1 and ataque == pytest.approx(0.5, abs=0.015)
    assert comprobar(y, FS, [0.42, *det], 0.45, GUITARRA, (46,), 0.1)[0] == 0


def test_los_ataques_no_dependen_del_volumen():
    y, _ = generar(POR_ID["g2-rapida"], "cuerda", 1)
    fuerte, flojo = ataques(y, FS, GUITARRA), ataques(y / 5, FS, GUITARRA)
    assert len(fuerte) == len(flojo)
    assert np.allclose(fuerte, flojo, atol=0.006)
