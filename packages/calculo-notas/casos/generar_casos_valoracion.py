"""Valoración de logros esperada para las pruebas del reporte (T1201-A, RF-24).

Reproduce el reporte trimestral «Valoración de logros» del colegio, tal como lo validó el vicerrector en el
prototipo (PRT-07, docs/prototipo/capturas/07_docente_valoracion.png), con aritmética EXACTA de fracciones:

    DOMINAN 9,00 a 10,00 · ALCANZAN 7,00 a 8,99 · INICIADO 4,01 a 6,99 · NO INICIADO 0 a 4,00 · RETIRADOS O SIN NOTA
    % de cada nivel        = cantidad ÷ total × 100, redondeado a entero desde ,5 hacia arriba (3 de 8 → 38 %)
    refuerzo académico     = estudiantes con promedio general menor que 7 (sin contar retirados)
    promedio de asignatura = PROMEDIO de las notas finales, truncado a 2 decimales (pendiente de validar: el prototipo
                             podría redondear; ver packages/calculo-notas/README.md)

Es un oráculo independiente: no comparte código con packages/calculo-notas/src.

Casos:
  - los 4 cursos de la hoja oficial anonimizada (30 estudiantes cada uno, notas generadas por generar_casos.py);
  - las 5 columnas del reporte del prototipo validado (1ro BGU «A» a 2do BGU «B»): sus cantidades, porcentajes,
    refuerzo y promedio, con notas construidas para que den esos valores;
  - casos límite: cada borde de nivel, porcentajes de tercios y sextos, retirados, cursos sin notas y vacíos.

Uso:
    python casos/generar_casos_valoracion.py              # escribe valoracion-hoja-oficial.json
    python casos/generar_casos_valoracion.py --verificar  # falla si el archivo no coincide con este script
"""

import argparse
import json
import sys
from fractions import Fraction
from math import floor
from pathlib import Path
from typing import Any

import generar_casos as hoja

ARCHIVO = Path(__file__).with_name("valoracion-hoja-oficial.json")
NIVELES = ["DOMINAN", "ALCANZAN", "INICIADO", "NO_INICIADO", "RETIRADOS_O_SIN_NOTA"]

Estudiante = dict[str, Any]  # {"notaFinal": Fraction | None, "requiereRefuerzo": bool, "retirado": bool}


def nivel(estudiante: Estudiante) -> str:
    nota = estudiante["notaFinal"]
    if estudiante.get("retirado") or nota is None:
        return "RETIRADOS_O_SIN_NOTA"
    if nota >= 9:
        return "DOMINAN"
    if nota >= 7:
        return "ALCANZAN"
    if nota >= Fraction("4.01"):
        return "INICIADO"
    return "NO_INICIADO"


def porcentaje(cantidad: int, total: int) -> int:
    """Entero, redondeado desde ,5 hacia arriba."""
    return 0 if total == 0 else floor(Fraction(100 * cantidad, total) + Fraction(1, 2))


def valorar(estudiantes: list[Estudiante]) -> dict[str, Any]:
    total = len(estudiantes)
    cantidades = {n: sum(1 for e in estudiantes if nivel(e) == n) for n in NIVELES}
    vigentes = [e for e in estudiantes if not e.get("retirado")]
    notas = [e["notaFinal"] for e in vigentes if e["notaFinal"] is not None]
    promedio = hoja.truncar(sum(notas, Fraction(0)) / len(notas)) if notas else None
    return {
        "niveles": {n: {"cantidad": cantidades[n], "porcentaje": porcentaje(cantidades[n], total)} for n in NIVELES},
        "total": total,
        "refuerzo": sum(1 for e in vigentes if e["requiereRefuerzo"]),
        "promedio": promedio,
        "sinDatos": not notas,
    }


def estudiante(nota: str | None, refuerzo: bool = False, retirado: bool = False) -> Estudiante:
    return {"notaFinal": Fraction(nota) if nota is not None else None, "requiereRefuerzo": refuerzo, "retirado": retirado}


# ---------------------------- Columnas del reporte validado en el prototipo ----------------------------

# (curso, dominan, alcanzan, iniciado, refuerzo, promedio, porcentajes que muestra el reporte)
PROTOTIPO = [
    ("1ro BGU «A»", 3, 4, 1, 1, "8.59", [38, 50, 13, 0, 0]),
    ("1ro BGU «B»", 3, 3, 2, 2, "8.33", [38, 38, 25, 0, 0]),
    ("1ro BGU «C»", 2, 5, 1, 1, "8.04", [25, 63, 13, 0, 0]),
    ("2do BGU «A»", 4, 4, 0, 0, "8.87", [50, 50, 0, 0, 0]),
    ("2do BGU «B»", 5, 3, 0, 0, "9.05", [63, 38, 0, 0, 0]),
]


def curso_del_prototipo(dominan: int, alcanzan: int, iniciado: int, refuerzo: int, promedio: str) -> list[Estudiante]:
    """Notas (en centésimas) dentro de cada nivel cuya suma da exactamente el promedio del reporte."""
    rangos = [(900, 1000)] * dominan + [(700, 899)] * alcanzan + [(401, 699)] * iniciado
    objetivo = int(Fraction(promedio) * 100) * len(rangos)
    notas = [minimo for minimo, _ in rangos]
    falta = objetivo - sum(notas)
    for i, (minimo, maximo) in enumerate(rangos):
        subir = min(falta, maximo - minimo)
        notas[i] += subir
        falta -= subir
    assert falta == 0, "el promedio del prototipo no cabe en sus niveles"
    # Los de refuerzo son los iniciados (su promedio general es menor que 7)
    return [
        estudiante(f"{n / 100:.2f}", refuerzo=(i >= dominan + alcanzan and i - dominan - alcanzan < refuerzo))
        for i, n in enumerate(notas)
    ]


# ---------------------------- Casos límite ----------------------------


def casos_limite() -> list[tuple[str, list[Estudiante]]]:
    return [
        ("Cada borde de nivel: 10, 9,00, 8,99, 7,00, 6,99, 4,01, 4,00 y 0",
         [estudiante(n) for n in ["10", "9.00", "8.99", "7.00", "6.99", "4.01", "4.00", "0"]]),
        ("Nota 4,50: INICIADO por el rango oficial (la letra D+ la llevaría a «no alcanza»)", [estudiante("4.50", refuerzo=True)]),
        ("Tercios: 1 de 3 es 33 % y 2 de 3 es 67 %", [estudiante("9.5"), estudiante("8"), estudiante("8.5")]),
        ("Sextos: 1 de 6 es 16,67 %, se muestra 17 %",
         [estudiante("9.5"), estudiante("8"), estudiante("8"), estudiante("8"), estudiante("8"), estudiante("8")]),
        ("Octavos: 1 de 8 es 12,5 %, se muestra 13 %", [estudiante("9.5")] + [estudiante("8")] * 7),
        ("Promedio periódico 8,333…: se trunca a 8,33", [estudiante("8"), estudiante("8"), estudiante("9")]),
        ("Promedio 9,9866…: se trunca a 9,98, no se redondea a 9,99", [estudiante("9.99"), estudiante("9.99"), estudiante("9.98")]),
        ("Un estudiante sin nota cuenta en «retirados o sin nota» y no entra en el promedio",
         [estudiante("9"), estudiante("7"), estudiante(None)]),
        ("Un retirado con nota cuenta como retirado: no entra en el promedio ni en el refuerzo",
         [estudiante("9"), estudiante("5", refuerzo=True, retirado=True), estudiante("8")]),
        ("Curso sin notas: reporte vacío con aviso (RF-24)", [estudiante(None)] * 5),
        ("Curso sin estudiantes", []),
        ("Todos en refuerzo", [estudiante("5", refuerzo=True), estudiante("6.5", refuerzo=True)]),
    ]


# ---------------------------- Archivo de casos ----------------------------


def a_json(estudiantes: list[Estudiante]) -> list[dict[str, Any]]:
    return [
        {"notaFinal": float(e["notaFinal"]) if e["notaFinal"] is not None else None, "requiereRefuerzo": e["requiereRefuerzo"],
         **({"retirado": True} if e.get("retirado") else {})}
        for e in estudiantes
    ]


def esperado_json(valoracion: dict[str, Any]) -> dict[str, Any]:
    return {**valoracion, "promedio": float(valoracion["promedio"]) if valoracion["promedio"] is not None else None}


def construir() -> dict[str, Any]:
    datos = hoja.construir()
    por_id = {c["id"]: c for c in datos["casos"]}
    casos: list[dict[str, Any]] = []

    for curso in datos["cursos"]:
        estudiantes = [
            {
                "notaFinal": Fraction(str(por_id[i]["esperado"]["notaFinal"])) if por_id[i]["esperado"]["notaFinal"] is not None else None,
                "requiereRefuerzo": por_id[i]["esperado"]["requiereRefuerzo"],
            }
            for i in curso["casos"]
        ]
        casos.append({"id": curso["curso"], "grupo": "Hoja oficial anonimizada", "descripcion": f"{curso['curso']}: 30 estudiantes",
                      "casos": curso["casos"], "estudiantes": a_json(estudiantes), "esperado": esperado_json(valorar(estudiantes))})

    for nombre, dominan, alcanzan, iniciado, refuerzo, promedio, porcentajes in PROTOTIPO:
        estudiantes = curso_del_prototipo(dominan, alcanzan, iniciado, refuerzo, promedio)
        valoracion = valorar(estudiantes)
        # Lo que muestra el reporte validado: si el cálculo no lo reproduce, el oráculo está mal
        assert [valoracion["niveles"][n]["porcentaje"] for n in NIVELES] == porcentajes, nombre
        assert valoracion["refuerzo"] == refuerzo and valoracion["promedio"] == Fraction(promedio), nombre
        casos.append({"id": f"PRT-07 {nombre}", "grupo": "Reporte validado en el prototipo (PRT-07)",
                      "descripcion": f"{nombre}: {dominan} dominan, {alcanzan} alcanzan, {iniciado} iniciado; promedio {promedio}",
                      "estudiantes": a_json(estudiantes), "esperado": esperado_json(valoracion)})

    for numero, (descripcion, estudiantes) in enumerate(casos_limite(), start=1):
        casos.append({"id": f"L{numero:02d}", "grupo": "Casos límite", "descripcion": descripcion,
                      "estudiantes": a_json(estudiantes), "esperado": esperado_json(valorar(estudiantes))})

    return {
        "descripcion": "Valoración de logros esperada: niveles con cantidad y porcentaje, total, refuerzo y promedio (RF-24)",
        "origen": "Reporte trimestral del colegio validado en el prototipo (PRT-07); notas generadas, nunca transcritas "
                  "(docs/seguridad/datos_sensibles.md, sección 3)",
        "generadoPor": "packages/calculo-notas/casos/generar_casos_valoracion.py",
        "totalCasos": len(casos),
        "casos": casos,
    }


def principal() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--verificar", action="store_true", help="comprobar el archivo sin escribirlo")
    contenido = json.dumps(construir(), ensure_ascii=False, indent=1) + "\n"
    if parser.parse_args().verificar:
        if not ARCHIVO.exists() or ARCHIVO.read_text(encoding="utf-8") != contenido:
            sys.exit(f"{ARCHIVO.name} no coincide con generar_casos_valoracion.py: vuelve a generarlo")
        print(f"{ARCHIVO.name} está al día")
        return
    ARCHIVO.write_text(contenido, encoding="utf-8", newline="\n")
    print(f"{ARCHIVO.name}: {json.loads(contenido)['totalCasos']} casos")


if __name__ == "__main__":
    principal()
