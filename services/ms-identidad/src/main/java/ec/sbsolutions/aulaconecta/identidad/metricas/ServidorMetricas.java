package ec.sbsolutions.aulaconecta.identidad.metricas;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import io.micrometer.prometheusmetrics.PrometheusMeterRegistry;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.SmartLifecycle;
import org.springframework.stereotype.Component;

/**
 * Métricas de Prometheus en un puerto propio (T1202-A, RNF-06). No van por el puerto 8080 porque el gateway
 * publica ese puerto en /api/identidad/*: así solo Prometheus, desde la red interna, puede leerlas.
 * Responde únicamente GET /metrics; con el puerto en -1 el servidor no se abre.
 */
@Component
public class ServidorMetricas implements SmartLifecycle {

    private static final String TIPO = "text/plain; version=0.0.4; charset=utf-8";

    private final PrometheusMeterRegistry registro;
    private final int puertoConfigurado;
    private HttpServer servidor;

    public ServidorMetricas(PrometheusMeterRegistry registro, @Value("${aulaconecta.metricas.puerto:9464}") int puerto) {
        this.registro = registro;
        this.puertoConfigurado = puerto;
    }

    @Override
    public void start() {
        if (puertoConfigurado < 0) {
            return;
        }
        try {
            servidor = HttpServer.create(new InetSocketAddress(puertoConfigurado), 0);
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo abrir el puerto de métricas " + puertoConfigurado, e);
        }
        servidor.createContext("/", this::responder);
        servidor.start();
    }

    private void responder(HttpExchange intercambio) throws IOException {
        try {
            if (!"/metrics".equals(intercambio.getRequestURI().getPath())) {
                intercambio.sendResponseHeaders(404, -1);
                return;
            }
            if (!"GET".equals(intercambio.getRequestMethod())) {
                intercambio.getResponseHeaders().add("Allow", "GET");
                intercambio.sendResponseHeaders(405, -1);
                return;
            }
            byte[] cuerpo = registro.scrape().getBytes(StandardCharsets.UTF_8);
            intercambio.getResponseHeaders().add("Content-Type", TIPO);
            intercambio.sendResponseHeaders(200, cuerpo.length);
            intercambio.getResponseBody().write(cuerpo);
        } finally {
            intercambio.close();
        }
    }

    @Override
    public void stop() {
        if (servidor != null) {
            servidor.stop(0);
            servidor = null;
        }
    }

    @Override
    public boolean isRunning() {
        return servidor != null;
    }

    /** Puerto en el que escucha (útil cuando se configura 0 en las pruebas). */
    public int puerto() {
        return servidor.getAddress().getPort();
    }
}
