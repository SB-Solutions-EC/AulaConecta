# Demostración del módulo de calificaciones (T1127-M)

Guía para la demostración al vicerrector. Cubre lo que ya está integrado en `dev`: libreta y cálculo oficial (RF-17, RF-18), historial inalterable de notas (RNF-09), ponderaciones configurables (RNF-10) y bloqueo al cerrar el trimestre (RN-18).

Todos los datos son ficticios. No incluyas en la demostración contraseñas ni claves reales.

## 1. Preparación

Reconstruir el servicio académico para que incluya los cambios de T1124-M a T1126-M. La imagen que ya está corriendo es anterior a esos cambios:

```powershell
docker compose -f infra/docker-compose.yml up -d --build ms-academico
```

Comprobar que las migraciones se aplicaron (`migraciones-academico` debe terminar sin error) y que `ms-academico` está `healthy`:

```powershell
docker compose -f infra/docker-compose.yml ps
```

Si la base no tiene datos de prueba, cargar la semilla académica (perfil `datos-prueba`). Las cuentas de prueba se cargan con la semilla de identidad; la clave está en `infra/.env` (`CLAVE_DATOS_PRUEBA`) y no se muestra en la demostración.

Cuentas que usa la demostración:

| Rol | Usuario de prueba | Para qué |
|---|---|---|
| Administrador | `rosa.prueba` | Cambiar ponderaciones y cerrar el trimestre |
| Docente | `marta.ficticia` | Registrar y editar notas, ver el historial de sus notas |

## 2. Guion

1. **Libreta del docente.** Entrar como `marta.ficticia`, abrir la libreta de calificaciones. Mostrar que la nota final y el cualitativo se calculan con el mismo motor oficial que usa el servidor.
2. **Alertas.** Mostrar las materias con nota final menor a 7,00 (alerta de promedio bajo).
3. **Cambio de nota e historial.** Cambiar un aporte de un estudiante y guardar. Abrir el historial de esa nota: aparece el registro con el valor anterior, el nuevo, el autor y la fecha. Un guardado sin cambios no genera registro.
4. **Ponderaciones.** Entrar como `rosa.prueba`, abrir Parámetros. Mostrar el simulador en vivo y la regla oficial 70 / 15 / 15. Probar una combinación que no sume 100 %: el sistema la rechaza y no cambia nada. Guardar una combinación válida y mostrar que las notas de los trimestres abiertos se recalculan.
5. **Cierre de trimestre.** Cerrar el trimestre con `POST /api/academico/periodos/{id}/cerrar` (rol ADMIN). En la PWA todavía no hay botón para cerrar; la demostración debe hacerse con esa llamada, por ejemplo desde la documentación de la API o con PowerShell:

   ```powershell
   Invoke-RestMethod -Method Post -Uri "https://localhost/api/academico/periodos/<ID_PERIODO>/cerrar" -Headers @{ Authorization = "Bearer <TOKEN_ADMIN>" }
   ```

6. **Bloqueo.** Como `marta.ficticia`, intentar cambiar una nota del trimestre cerrado. El servidor responde `409 TRIMESTRE_CERRADO` y la nota no cambia. El cierre aparece en el historial del trimestre, visible solo para el administrador.

## 3. Lo que no se demuestra todavía

- **Prueba de carga de línea base (T1126-A, k6):** no está integrada en `dev`. Sin ella, no hay cifras de rendimiento que mostrar.
- **Botón de cierre en la PWA:** el cierre se hace por API. Es un pendiente de interfaz, no de backend.
- **Reapertura de trimestres:** no existe. Si el vicerrector la pide, es trabajo nuevo.
- **Promoción `dev → test` (T1127-A):** depende de T1126-A.
- **Verificación de CI:** el check `quality-pr` falla en todas las PR por el secreto `SONAR_ORGANIZATION`, que falta en el repositorio.

## 4. Antes de presentar

- Ejecutar `npx vitest run` en `services/ms-academico` y `npx vitest run` en `apps/pwa` en la rama de la demostración.
- Confirmar que la libreta muestra datos de la semilla para `marta.ficticia`.
