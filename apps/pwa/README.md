# apps/pwa — PWA de AulaConecta

Aplicación web instalable (**PWA**) en **React + Vite + TypeScript** con Tailwind CSS, Workbox y Dexie (IndexedDB). Por ahora es el esqueleto (T1027-C): aplica la identidad visual de la **Unidad Educativa "Andoas"** (`primary` `#1E3A5F`, `accent` `#E8833A`, `surface` `#F6F7FB`), verifica en tiempo real el estado `/health` de los 3 microservicios a través del Gateway Traefik, detecta el estado de conexión de red y expone su propio `/health` (`{"status":"UP"}`).

| Cuándo | Qué se construye |
|---|---|
| Sprint 3 (27/10) | Esqueleto con los colores del colegio, conectado a `/health` de los 3 servicios |
| Sprint 4 | Layout por rol, rutas protegidas, inicio de sesión y pantallas académicas |
| Sprint 9 | Service worker (Workbox), almacenamiento local cifrado (Dexie + WebCrypto) y sincronización con resolución de conflictos |

## Cómo ejecutarla

En desarrollo local (Node.js 22+):

```bash
cd apps/pwa
npm install
npm run dev
```

Ejecutar verificación de tipos y pruebas unitarias con Vitest:

```bash
npm run typecheck
npm test
```

Ejecutar la prueba E2E de login con Playwright (modo local con mocks o contra el ambiente de pruebas):

```bash
# Modo local (levanta Vite y simula las respuestas de ms-identidad)
npm run test:e2e:login

# Contra el ambiente de pruebas desplegado (cuentas sembradas en infra/datos-prueba/).
# El CI la ejecuta sola después de cada despliegue a test (infra/despliegue/README.md, T1116-A)
E2E_BASE_URL=https://localhost E2E_CLAVE_PRUEBA=<clave-de-pruebas> npm run test:e2e:login
```

Construir para producción:

```bash
npm run build
```

Con Docker, junto con el gateway (ver [infra/](../../infra)):

```bash
cp infra/.env.example infra/.env     # solo la primera vez
docker compose -f infra/docker-compose.yml up --build
curl -k https://localhost/health
```

## Almacenamiento local cifrado (RNF-01)

Módulo `src/almacenamiento/`. Es la base de la cola de cambios sin conexión: todo lo que la PWA guarde en el navegador para trabajar sin red pasa por aquí.

- **Qué se cifra:** el valor de cada registro (serializado a JSON). Solo la tabla y el id (UUID) quedan en claro, como clave del registro en IndexedDB (`aulaconecta-datos`). Cada registro es `{ v, iv, datos }`.
- **Con qué:** AES-GCM de 256 bits (WebCrypto). IV aleatorio de 12 bytes nuevo en cada escritura, y datos adicionales autenticados (tabla + id): un registro manipulado, copiado a otro sitio o cifrado con otra clave no se descifra; se trata como inexistente, se elimina y se registra solo el motivo (nunca datos).
- **Dónde queda la clave:** como `CryptoKey` **no extraíble** en su propio IndexedDB (`aulaconecta-clave`). No se puede exportar ni serializar, no está en `localStorage`/`sessionStorage` y no se deriva del token. Se crea en el primer uso.
- **Borrado:** `borrarDatosLocales()` elimina las bases de IndexedDB (datos y clave: sin clave, lo que quedara es irrecuperable), Cache Storage y las claves `aulaconecta*` de `localStorage`/`sessionStorage`. Se ejecuta al cerrar sesión (manual, por inactividad o por 401) y, al iniciar sesión con otra cuenta, antes de continuar. Si otra pestaña mantiene la base abierta, espera un máximo de 3 s y sigue.
- **Qué NO protege:** un XSS activo mientras la sesión está abierta puede pedir descifrar a la API, porque la clave es utilizable desde la misma página. Por eso existen la CSP y el borrado al cerrar sesión. Tampoco protege frente a quien controle el equipo con la sesión abierta.

```ts
import { eliminar, guardar, leer, listar } from './almacenamiento';

await guardar<Cambio>('cambios-pendientes', id, cambio); // id: UUID
const uno = await leer<Cambio>('cambios-pendientes', id); // undefined si no existe o no se puede descifrar
const todos = await listar<Cambio>('cambios-pendientes');
await eliminar('cambios-pendientes', id);
```

Los datos deben ser JSON (sin funciones ni `Date`). Pruebas: unitarias con `fake-indexeddb` y e2e `@sprint9` (`npx playwright test --grep @sprint9`) que inspecciona IndexedDB en Chromium y comprueba que tras cerrar sesión no queda nada.

Diseño y cola local: [docs/arquitectura/Diagramas/trabajo_sin_conexion.md](../../docs/arquitectura/Diagramas/trabajo_sin_conexion.md) y [docs/arquitectura/guia_visual.md](../../docs/arquitectura/guia_visual.md).

Responsable del área: @cmbonifaz.
