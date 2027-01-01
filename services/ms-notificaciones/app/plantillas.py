"""Reglas de contenido de las plantillas de avisos (T1222-A, RNF-05, riesgo R6).

Las plantillas se envían a números que pueden ser equivocados: dicen *qué pasó* y remiten a
AulaConecta para el detalle. Aquí queda por escrito qué variable puede llevar cada una; las
pruebas fallan si una plantilla agrega una variable nueva o un dato que no debería viajar.
"""

import re

# Variable -> qué dato la llena. Es la lista completa de lo que puede viajar por WhatsApp
VARIABLES_PERMITIDAS: dict[str, dict[int, str]] = {
    "CONFIRMACION_AUTORIZACION": {1: "representante", 2: "estudiante"},
    "PROMEDIO_BAJO": {1: "representante", 2: "estudiante", 3: "materia", 4: "docente"},
    "FALTA_SIN_JUSTIFICAR": {1: "representante", 2: "estudiante", 3: "fecha", 4: "materia", 5: "docente"},
    "TAREA_BAJA": {1: "representante", 2: "estudiante", 3: "tarea", 4: "materia", 5: "docente"},
}

# Meta nombra las plantillas en minúsculas con guiones bajos
NOMBRE_META = re.compile(r"^[a-z][a-z0-9_]{0,99}$")
_VARIABLE = re.compile(r"\{\{(\d+)\}\}")

# Qué no puede aparecer escrito en el texto fijo (las variables ya están restringidas arriba)
_DATOS_SENSIBLES = {
    "cédula o teléfono (7 o más dígitos seguidos)": re.compile(r"\d{7,}"),
    "correo electrónico": re.compile(r"\S+@\S+\.\S+"),
    "nota exacta (por ejemplo 6,5 o 8.25)": re.compile(r"\d{1,2}[.,]\d{1,2}"),
    "enlace con datos en la dirección": re.compile(r"https?://\S*[?&=]"),
}


def variables_de(texto: str) -> list[int]:
    """Números de las variables {{n}} en orden de aparición, sin repetir."""
    vistas: list[int] = []
    for coincidencia in _VARIABLE.finditer(texto):
        numero = int(coincidencia.group(1))
        if numero not in vistas:
            vistas.append(numero)
    return vistas


def datos_sensibles_en(texto: str) -> list[str]:
    """Qué clases de dato sensible aparecen en el texto (cédula o teléfono, correo, nota exacta, enlace con datos)."""
    return [descripcion for descripcion, patron in _DATOS_SENSIBLES.items() if patron.search(texto)]


def problemas_de(codigo: str, texto: str) -> list[str]:
    """Lista de problemas del texto de una plantilla; vacía si cumple las reglas."""
    permitidas = VARIABLES_PERMITIDAS.get(codigo)
    if permitidas is None:
        return [f"{codigo}: no es una plantilla oficial"]
    problemas = []
    usadas = variables_de(texto)
    for numero in usadas:
        if numero not in permitidas:
            problemas.append(f"{codigo}: la variable {{{{{numero}}}}} no está permitida")
    for numero in permitidas:
        if numero not in usadas:
            problemas.append(f"{codigo}: falta la variable {{{{{numero}}}}} ({permitidas[numero]})")
    # Meta exige variables correlativas desde {{1}}
    if usadas and sorted(usadas) != list(range(1, len(usadas) + 1)):
        problemas.append(f"{codigo}: las variables deben ser correlativas desde {{{{1}}}}")
    sin_variables = _VARIABLE.sub("", texto)
    problemas.extend(f"{codigo}: el texto fijo lleva {descripcion}" for descripcion in datos_sensibles_en(sin_variables))
    return problemas
