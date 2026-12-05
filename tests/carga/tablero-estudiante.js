// Prueba de carga del tablero del estudiante (T1204-A; RF-28, RF-37; RNF-06) con k6.
//
// Cada usuario virtual es un estudiante que inicia sesión una vez y abre su tablero cada pocos segundos, como en clase.
// RNF-06: el 95 % de las peticiones responde en ≤ 0,5 s, con menos de 1 % de errores.
//
// El tablero: si el servicio ya tiene GET /reportes/mi-tablero (T1204-M), se mide ese endpoint. Mientras no exista,
// se miden las llamadas que hoy arman el tablero: la cuenta (/auth/me) y las notas propias (/calificaciones).
// En los dos casos se comprueba, bajo carga, que cada estudiante reciba solo sus notas (RNF-04).
//
// Uso (ver tests/carga/README.md):
//   k6 run -e BASE_URL=https://localhost -e CLAVE_DATOS_PRUEBA=... tests/carga/tablero-estudiante.js
// Variables: VUS (500), SUBIDA (2m), DURACION (5m), PENSAR_MIN/PENSAR_MAX en segundos (5/10),
//            PREPARAR_DATOS=1 para crear asignaciones y notas ficticias antes de medir (solo en ambientes de prueba).

import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';

const BASE_URL = (__ENV.BASE_URL || 'https://localhost').replace(/\/$/, '');
const CLAVE = __ENV.CLAVE_DATOS_PRUEBA;
const VUS = Number(__ENV.VUS || 500);
const PENSAR_MIN = Number(__ENV.PENSAR_MIN || 5);
const PENSAR_MAX = Number(__ENV.PENSAR_MAX || 10);
const DATOS = JSON.parse(open('../../infra/datos-prueba/datos.json'));
const ESTUDIANTES = DATOS.estudiantes;

const duracionTablero = new Trend('tablero_duracion', true);
const erroresTablero = new Rate('tablero_errores');
const privacidad = new Rate('tablero_solo_lo_propio');
const limitadas = new Counter('respuestas_429');

export const options = {
  // El certificado local es autofirmado; contra el ambiente de pruebas, con su dominio, se valida
  insecureSkipTLSVerify: /^https:\/\/(localhost|127\.0\.0\.1|host\.docker\.internal)(:\d+)?$/.test(BASE_URL),
  scenarios: {
    estudiantes: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: __ENV.SUBIDA || '2m', target: VUS },
        { duration: __ENV.DURACION || '5m', target: VUS },
        { duration: '30s', target: 0 },
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: {
    // RNF-06 sobre las peticiones del tablero
    'http_req_duration{tipo:tablero}': ['p(95)<=500'],
    'http_req_failed{tipo:tablero}': ['rate<0.01'],
    tablero_errores: ['rate<0.01'],
    // RNF-04 bajo carga: nadie recibe notas ajenas
    tablero_solo_lo_propio: ['rate==1'],
    // Informativo: el inicio de sesión (Argon2id) es caro a propósito; se reporta, el umbral solo marca un problema grave
    'http_req_duration{tipo:login}': ['p(95)<5000'],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

function json(respuesta) {
  try {
    return respuesta.json();
  } catch (_) {
    return null;
  }
}

function iniciarSesion(nombreUsuario) {
  const respuesta = http.post(`${BASE_URL}/api/identidad/auth/login`, JSON.stringify({ nombreUsuario, clave: CLAVE }), {
    headers: { 'Content-Type': 'application/json' },
    tags: { tipo: 'login' },
  });
  if (respuesta.status === 429) {
    limitadas.add(1);
  }
  const cuerpo = json(respuesta);
  check(respuesta, { 'login 200': (r) => r.status === 200 && cuerpo && typeof cuerpo.accessToken === 'string' });
  return cuerpo && cuerpo.accessToken ? cuerpo.accessToken : null;
}

const conToken = (token, tipo) => ({ headers: { Authorization: `Bearer ${token}` }, tags: { tipo } });

/** Asignaciones y notas ficticias para que el tablero tenga datos (idempotente: si ya existen, sigue). */
function prepararDatos() {
  const admin = iniciarSesion(DATOS.personal.find((p) => p.roles.includes('ADMIN')).nombreUsuario);
  const materias = DATOS.materias.slice(0, 3);
  let notas = 0;
  DATOS.cursos.forEach((curso, i) => {
    materias.forEach((materia, j) => {
      const docente = DATOS.docentes[(i + j) % DATOS.docentes.length];
      const creada = http.post(`${BASE_URL}/api/academico/asignaciones`, JSON.stringify({ docenteId: docente.id, materiaId: materia.id, cursoId: curso.id }), {
        headers: { Authorization: `Bearer ${admin}`, 'Content-Type': 'application/json' },
        tags: { tipo: 'preparacion' },
      });
      let asignacionId = creada.status === 201 ? json(creada).id : null;
      if (!asignacionId) {
        const lista = json(http.get(`${BASE_URL}/api/academico/asignaciones?cursoId=${curso.id}&docenteId=${docente.id}`, conToken(admin, 'preparacion'))) || [];
        const encontrada = (Array.isArray(lista) ? lista : lista.items || []).find((a) => a.materiaId === materia.id);
        asignacionId = encontrada ? encontrada.id : null;
      }
      if (!asignacionId) {
        return;
      }
      const tokenDocente = iniciarSesion(docente.nombreUsuario);
      ESTUDIANTES.filter((e) => e.cursoId === curso.id).forEach((estudiante, k) => {
        const base = 6 + ((i + j + k) % 4);
        const nota = http.put(
          `${BASE_URL}/api/academico/calificaciones`,
          JSON.stringify({ asignacionId, matriculaId: estudiante.matriculaId, trimestre: 1, aportesBloque1: [base, base + 0.5], aportesBloque2: [base + 1, base], refuerzo: null, notaProyecto: base + 0.5, notaExamen: base, version: 0 }),
          { headers: { Authorization: `Bearer ${tokenDocente}`, 'Content-Type': 'application/json' }, tags: { tipo: 'preparacion' } },
        );
        notas += nota.status === 200 || nota.status === 201 ? 1 : 0;
      });
    });
  });
  return notas;
}

export function setup() {
  if (!CLAVE) {
    throw new Error('Falta CLAVE_DATOS_PRUEBA (la clave de las cuentas de prueba; se comparte por el canal del equipo)');
  }
  const salud = http.get(`${BASE_URL}/api/academico/health`, { tags: { tipo: 'preparacion' } });
  if (salud.status !== 200) {
    throw new Error(`El ambiente no responde en ${BASE_URL}: HTTP ${salud.status}`);
  }
  const notasCreadas = __ENV.PREPARAR_DATOS === '1' ? prepararDatos() : 0;
  // ¿Ya existe el tablero del estudiante (T1204-M)? Sin la ruta, el servicio responde 404
  const token = iniciarSesion(ESTUDIANTES[0].nombreUsuario);
  const prueba = http.get(`${BASE_URL}/api/academico/reportes/mi-tablero`, conToken(token, 'preparacion'));
  const modo = prueba.status === 404 ? 'compuesto' : 'mi-tablero';
  console.log(`Modo: ${modo}. Notas creadas o actualizadas: ${notasCreadas}. ${VUS} usuarios virtuales con ${ESTUDIANTES.length} cuentas de estudiante.`);
  return { modo };
}

// Por usuario virtual: su estudiante y su token (se renueva si vence: dura 15 minutos)
let estudiante;
let token;

export default function (datos) {
  if (!estudiante) {
    estudiante = ESTUDIANTES[(__VU - 1) % ESTUDIANTES.length];
  }
  if (!token) {
    token = iniciarSesion(estudiante.nombreUsuario);
    if (!token) {
      sleep(PENSAR_MIN);
      return;
    }
  }

  group('tablero del estudiante', () => {
    const respuestas =
      datos.modo === 'mi-tablero'
        ? [http.get(`${BASE_URL}/api/academico/reportes/mi-tablero`, conToken(token, 'tablero'))]
        : http.batch([
            ['GET', `${BASE_URL}/api/identidad/auth/me`, null, conToken(token, 'tablero')],
            ['GET', `${BASE_URL}/api/academico/calificaciones`, null, conToken(token, 'tablero')],
          ]);
    for (const respuesta of respuestas) {
      duracionTablero.add(respuesta.timings.duration);
      erroresTablero.add(respuesta.status !== 200);
      if (respuesta.status === 429) {
        limitadas.add(1);
      }
      if (respuesta.status === 401) {
        token = null;
      }
    }
    check(respuestas[0], { 'tablero 200': (r) => r.status === 200 });

    // Bajo carga, cada estudiante recibe solo sus notas
    const notas = datos.modo === 'mi-tablero' ? (json(respuestas[0]) || {}).calificaciones : json(respuestas[respuestas.length - 1]);
    if (Array.isArray(notas)) {
      privacidad.add(notas.every((n) => n.matriculaId === estudiante.matriculaId));
    }
  });

  sleep(PENSAR_MIN + Math.random() * (PENSAR_MAX - PENSAR_MIN));
}

function fila(nombre, metrica, campo, unidad) {
  const valor = metrica && metrica.values ? metrica.values[campo] : undefined;
  return `| ${nombre} | ${valor === undefined ? '—' : `${Number(valor).toFixed(unidad === '%' ? 2 : 0)}${unidad}`} |`;
}

/** Reporte en Markdown y JSON (evidencia del Drive), además del resumen en la consola. */
export function handleSummary(datos) {
  const m = datos.metrics;
  const tasa = (nombre) => (m[nombre] ? m[nombre].values.rate * 100 : undefined);
  const umbrales = Object.entries(m)
    .filter(([, metrica]) => metrica.thresholds)
    .flatMap(([nombre, metrica]) => Object.entries(metrica.thresholds).map(([regla, r]) => `| \`${nombre}\` | \`${regla}\` | ${r.ok ? '✅ cumple' : '❌ no cumple'} |`));
  const reporte = [
    '# Prueba de carga del tablero del estudiante (k6, T1204-A)',
    '',
    `- Destino: \`${BASE_URL}\` · Modo: **${datos.setup_data ? datos.setup_data.modo : '—'}** · Usuarios virtuales: **${VUS}** · Cuentas de estudiante: ${ESTUDIANTES.length}`,
    `- Iteraciones: ${m.iterations ? m.iterations.values.count : 0} · Peticiones: ${m.http_reqs ? m.http_reqs.values.count : 0} (${m.http_reqs ? m.http_reqs.values.rate.toFixed(1) : 0} por segundo)`,
    '',
    '## RNF-06: el 95 % ≤ 0,5 s y menos de 1 % de errores',
    '',
    '| Medida | Valor |',
    '|---|---|',
    fila('Tablero: mediana', m['http_req_duration{tipo:tablero}'], 'med', ' ms'),
    fila('Tablero: p95', m['http_req_duration{tipo:tablero}'], 'p(95)', ' ms'),
    fila('Tablero: p99', m['http_req_duration{tipo:tablero}'], 'p(99)', ' ms'),
    fila('Tablero: máximo', m['http_req_duration{tipo:tablero}'], 'max', ' ms'),
    `| Tablero: errores | ${tasa('tablero_errores') === undefined ? '—' : `${tasa('tablero_errores').toFixed(2)} %`} |`,
    `| Respuestas 429 (límite de peticiones del gateway) | ${m.respuestas_429 ? m.respuestas_429.values.count : 0} |`,
    `| Solo sus propias notas (RNF-04) | ${tasa('tablero_solo_lo_propio') === undefined ? '—' : `${tasa('tablero_solo_lo_propio').toFixed(2)} %`} |`,
    fila('Inicio de sesión: p95', m['http_req_duration{tipo:login}'], 'p(95)', ' ms'),
    '',
    '## Umbrales',
    '',
    '| Métrica | Regla | Resultado |',
    '|---|---|---|',
    ...umbrales,
    '',
  ].join('\n');
  const carpeta = __ENV.CARPETA_REPORTE || 'tests/carga/reportes';
  return {
    stdout: `${reporte}\n`,
    [`${carpeta}/tablero-estudiante.md`]: reporte,
    [`${carpeta}/tablero-estudiante.json`]: JSON.stringify(datos, null, 2),
  };
}
