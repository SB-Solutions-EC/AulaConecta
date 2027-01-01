import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Phone,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  enlaceWhatsApp,
  servicioEnviosApi,
  type AvisoPendiente,
  type NumerosInstitucionales,
  type PuestoNumero,
  type RegistroEnvio,
  type ServicioEnviosApi,
} from '../api/enviosApi';
import { ErrorHttpApi, type CodigoRol } from '../api/clienteHttp';

export interface PropiedadesPantallaEnvioAvisos {
  rolActivo: CodigoRol;
  servicio?: ServicioEnviosApi;
}

const ETIQUETA_MOTIVO: Record<string, string> = {
  PROMEDIO_BAJO: 'Promedio bajo',
  FALTA_SIN_JUSTIFICAR: 'Falta sin justificar',
  TAREA_BAJA: 'Tarea con nota baja',
};

const TARJETA = 'rounded-2xl bg-surface border border-violet-200 p-4 space-y-3';
const BOTON =
  'inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-transform duration-150 active:scale-[0.97] disabled:opacity-60';
const BOTON_SECUNDARIO = `${BOTON} border border-slate-200 bg-white hover:bg-slate-100 text-primary`;
const BOTON_PRINCIPAL = `${BOTON} bg-primary hover:bg-primary-dark text-white`;
const CAMPO =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-primary focus:outline-none focus:ring-4 focus:ring-violet-200';

const PUESTOS: ReadonlyArray<{ puesto: PuestoNumero; clave: keyof NumerosInstitucionales; nombre: string }> = [
  { puesto: 'SECRETARIA', clave: 'secretaria', nombre: 'Secretaría' },
  { puesto: 'VICERRECTORADO', clave: 'vicerrectorado', nombre: 'Vicerrectorado' },
];

const mensajeDe = (error: unknown, respaldo: string): string =>
  error instanceof ErrorHttpApi && error.message ? error.message : respaldo;

/** Avisos por enviar (CR-01, nivel 2): se revisan, se abren en WhatsApp y se deja constancia. */
export function PantallaEnvioAvisos({
  rolActivo,
  servicio = servicioEnviosApi,
}: Readonly<PropiedadesPantallaEnvioAvisos>) {
  const [avisos, setAvisos] = useState<AvisoPendiente[]>([]);
  const [textos, setTextos] = useState<Record<string, string>>({});
  const [abiertos, setAbiertos] = useState<ReadonlySet<string>>(new Set());
  const [numeros, setNumeros] = useState<NumerosInstitucionales>({ secretaria: null, vicerrectorado: null });
  const [edicion, setEdicion] = useState<{ puesto: PuestoNumero; valor: string } | null>(null);
  // Número pendiente de confirmar: '' significa quitarlo
  const [confirmacion, setConfirmacion] = useState<string | null>(null);
  const [registro, setRegistro] = useState<RegistroEnvio[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const [lista, actual] = await Promise.all([
        servicio.listarPendientes(),
        servicio.verNumeros(),
      ]);
      setAvisos(lista);
      setNumeros(actual);
      setRegistro(await servicio.verRegistro());
    } catch (fallo) {
      setError(mensajeDe(fallo, 'No se pudo cargar los avisos pendientes.'));
    } finally {
      setCargando(false);
    }
  }, [servicio]);

  useEffect(() => {
    cargar().catch(() => undefined);
  }, [cargar]);

  const atender = async (
    aviso: AvisoPendiente,
    accion: 'marcar-enviada-manual' | 'descartar',
  ) => {
    setError(null);
    setExito(null);
    try {
      const texto = accion === 'descartar' ? undefined : (textos[aviso.id] ?? aviso.mensaje);
      await servicio.atender(aviso.id, accion, aviso.version, texto);
      setAvisos((previos) => previos.filter((a) => a.id !== aviso.id));
      setExito(
        accion === 'descartar'
          ? `Aviso de ${aviso.estudiante} quitado: no se enviará.`
          : `Envío del aviso de ${aviso.estudiante} registrado.`,
      );
      setRegistro(await servicio.verRegistro());
    } catch (fallo) {
      setError(mensajeDe(fallo, 'No se pudo registrar. Actualiza la lista.'));
    }
  };

  const copiar = async (texto: string) => {
    setError(null);
    try {
      await navigator.clipboard.writeText(texto);
      setExito('Mensaje copiado.');
    } catch {
      setError('No se pudo copiar el mensaje.');
    }
  };

  const enEdicion = PUESTOS.find((p) => p.puesto === edicion?.puesto);
  const anterior = enEdicion ? numeros[enEdicion.clave] : null;
  // Cada quien envía desde el suyo; si vicerrectorado no tiene uno propio, desde el de secretaría
  const propio = (rolActivo === 'ADMIN' && numeros.vicerrectorado) || numeros.secretaria;

  const cerrarEdicion = () => {
    setEdicion(null);
    setConfirmacion(null);
  };

  const guardarNumero = async () => {
    if (!edicion || confirmacion === null) {
      return;
    }
    setError(null);
    setExito(null);
    try {
      setNumeros(await servicio.cambiarNumero(edicion.puesto, confirmacion || null, anterior));
      setEdicion(null);
      setExito(confirmacion ? 'Número actualizado.' : 'Número quitado.');
    } catch (fallo) {
      setError(mensajeDe(fallo, 'No se pudo cambiar el número.'));
    } finally {
      setConfirmacion(null);
    }
  };

  return (
    <div data-testid="pantalla-envio-avisos" className="space-y-4 entrada-escalonada">
      <section className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="font-display text-2xl font-bold text-primary">
            Envío de avisos
          </h2>
          <p className="text-sm text-slate-600 max-w-2xl">
            Revisa cada aviso, ábrelo en WhatsApp desde el número de la
            institución y confirma cuando lo hayas enviado.
          </p>
        </div>
        <button
          type="button"
          className={BOTON_SECUNDARIO}
          disabled={cargando}
          onClick={() => {
            cargar().catch(() => undefined);
          }}
        >
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
          Actualizar
        </button>
      </section>

      <section className={TARJETA} data-testid="tarjeta-numero-institucional">
        <p className="inline-flex items-center gap-2 text-sm text-primary">
          <Phone className="w-4 h-4" aria-hidden="true" />
          Tú envías desde: <strong>{propio ?? 'número sin registrar'}</strong>
        </p>
        <ul className="space-y-2">
          {PUESTOS.map(({ puesto, clave, nombre }) => (
            <li key={puesto} className="flex flex-wrap items-center justify-between gap-2 text-sm text-primary">
              <span>
                {nombre}: <strong>{numeros[clave] ?? (puesto === 'SECRETARIA' ? 'sin registrar' : 'sin número (opcional)')}</strong>
              </span>
              {rolActivo === 'ADMIN' && !edicion && (
                <button
                  type="button"
                  className={BOTON_SECUNDARIO}
                  aria-label={`${numeros[clave] ? 'Cambiar' : 'Agregar'} número de ${nombre}`}
                  onClick={() => setEdicion({ puesto, valor: '' })}
                >
                  {numeros[clave] ? 'Cambiar' : 'Agregar'}
                </button>
              )}
            </li>
          ))}
        </ul>
        <p className="text-xs text-slate-500">
          WhatsApp envía desde la cuenta abierta en este equipo. Si el teléfono tiene dos números, elige el que
          corresponde.
        </p>
        {edicion && confirmacion === null && (
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(evento) => {
              evento.preventDefault();
              setConfirmacion(edicion.valor.trim());
            }}
          >
            <label className="flex-1 min-w-48">
              <span className="sr-only">Nuevo número de {enEdicion?.nombre}</span>
              <input
                type="tel"
                required
                className={CAMPO}
                placeholder="Nuevo número (09… o +593…)"
                value={edicion.valor}
                onChange={(e) => setEdicion({ ...edicion, valor: e.target.value })}
              />
            </label>
            <button type="submit" className={BOTON_PRINCIPAL}>Continuar</button>
            {edicion.puesto === 'VICERRECTORADO' && anterior && (
              <button type="button" className={BOTON_SECUNDARIO} onClick={() => setConfirmacion('')}>
                Quitar número
              </button>
            )}
            <button type="button" className={BOTON_SECUNDARIO} onClick={cerrarEdicion}>
              Cancelar
            </button>
          </form>
        )}
        {edicion && confirmacion !== null && (
          <div role="alertdialog" aria-label="Confirmar cambio de número" className="space-y-2">
            <p className="text-sm text-primary">
              {confirmacion ? (
                <>
                  ¿Cambiar el número de {enEdicion?.nombre} de <strong>{anterior ?? 'sin registrar'}</strong> a{' '}
                  <strong>{confirmacion}</strong>?
                </>
              ) : (
                <>
                  ¿Quitar el número <strong>{anterior}</strong> de {enEdicion?.nombre}?
                </>
              )}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                className={BOTON_PRINCIPAL}
                onClick={() => {
                  guardarNumero().catch(() => undefined);
                }}
              >
                Sí, confirmar
              </button>
              <button type="button" className={BOTON_SECUNDARIO} onClick={() => setConfirmacion(null)}>
                No
              </button>
            </div>
          </div>
        )}
      </section>

      {error && (
        <p role="alert" className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-800">
          {error}
        </p>
      )}
      {exito && (
        <p role="status" className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800">
          {exito}
        </p>
      )}

      <p className="text-sm font-semibold text-primary" data-testid="contador-pendientes">
        {cargando ? 'Cargando…' : `Pendientes: ${avisos.length}`}
      </p>

      {!cargando && !error && avisos.length === 0 && (
        <p className="text-sm text-slate-500 py-8 text-center rounded-2xl bg-surface border border-dashed border-violet-200">
          No hay avisos por enviar.
        </p>
      )}

      <ul className="space-y-3 entrada-escalonada">
        {avisos.map((aviso) => {
          const texto = textos[aviso.id] ?? aviso.mensaje;
          const enlace = enlaceWhatsApp(aviso.numero, texto);
          return (
            <li key={aviso.id} className={TARJETA} data-testid={`aviso-pendiente-${aviso.id}`}>
              <div className="space-y-1">
                <span className="text-xs font-bold text-violet-700">
                  {ETIQUETA_MOTIVO[aviso.motivo] ?? aviso.motivo}
                </span>
                <p className="text-sm font-semibold text-primary">
                  {aviso.estudiante} · {aviso.materia}
                  {aviso.tarea ? ` · ${aviso.tarea}` : ''}
                  {aviso.fecha ? ` · ${aviso.fecha}` : ''}
                </p>
                <p className="text-xs text-slate-600">
                  Para {aviso.representante} · {aviso.numero}
                </p>
              </div>
              <details>
                <summary className="text-xs font-semibold text-primary cursor-pointer">
                  Revisar o editar el mensaje
                </summary>
                <textarea
                  aria-label={`Mensaje para ${aviso.representante}`}
                  rows={8}
                  className={`${CAMPO} mt-2`}
                  value={texto}
                  onChange={(e) =>
                    setTextos((previos) => ({ ...previos, [aviso.id]: e.target.value }))
                  }
                />
                <p className="text-xs text-slate-500">
                  No escribas notas exactas ni datos de otros estudiantes.
                </p>
              </details>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  className={`${BOTON} border border-rose-200 bg-white text-rose-700 hover:bg-rose-50`}
                  onClick={() => {
                    atender(aviso, 'descartar').catch(() => undefined);
                  }}
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  No enviar
                </button>
                <button
                  type="button"
                  className={BOTON_SECUNDARIO}
                  onClick={() => {
                    copiar(texto).catch(() => undefined);
                  }}
                >
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  Copiar
                </button>
                {enlace && (
                  <a
                    href={enlace}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={BOTON_PRINCIPAL}
                    onClick={() => setAbiertos((previos) => new Set(previos).add(aviso.id))}
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    Abrir WhatsApp
                  </a>
                )}
                <button
                  type="button"
                  className={abiertos.has(aviso.id) ? BOTON_PRINCIPAL : BOTON_SECUNDARIO}
                  onClick={() => {
                    atender(aviso, 'marcar-enviada-manual').catch(() => undefined);
                  }}
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  Ya lo envié
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      <details className={TARJETA} data-testid="registro-envios">
        <summary className="cursor-pointer text-sm font-semibold text-primary">
          Registro de envíos ({registro.length})
        </summary>
        {registro.length === 0 && <p className="text-sm text-slate-500">Todavía no se ha atendido ningún aviso.</p>}
        <ul className="divide-y divide-slate-200">
          {registro.map((fila) => (
            <li key={fila.id} className="py-2 text-xs text-slate-600 space-y-0.5">
              <p className="text-sm text-primary">
                <strong>{fila.estado === 'DESCARTADA' ? 'Quitado' : 'Enviado'}</strong> por{' '}
                {fila.puesto === 'VICERRECTORADO' ? 'Vicerrectorado' : 'Secretaría'} ·{' '}
                {new Date(fila.atendidaEn).toLocaleString('es-EC')}
              </p>
              <p>
                {ETIQUETA_MOTIVO[fila.motivo] ?? fila.motivo} · {fila.estudiante} · {fila.materia}
                {fila.tarea ? ` · ${fila.tarea}` : ''}
              </p>
              <p>
                Para {fila.representante} ({fila.numero})
                {fila.numeroOrigen ? ` desde ${fila.numeroOrigen}` : ''}
              </p>
              {fila.mensaje && (
                <details>
                  <summary className="cursor-pointer">Ver mensaje</summary>
                  <p className="whitespace-pre-wrap pt-1">{fila.mensaje}</p>
                </details>
              )}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
