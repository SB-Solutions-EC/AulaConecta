package ec.sbsolutions.aulaconecta.identidad.metricas;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import ec.sbsolutions.aulaconecta.identidad.PruebaIntegracion;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;

/** Métricas de Prometheus (T1202-A): solo en su puerto interno, nunca en el puerto que publica el gateway. */
@SpringBootTest(properties = "aulaconecta.metricas.puerto=0")
@AutoConfigureMockMvc
class MetricasTests extends PruebaIntegracion {

    private static final HttpClient CLIENTE = HttpClient.newHttpClient();

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ServidorMetricas metricas;

    private HttpResponse<String> pedir(String metodo, String ruta) throws Exception {
        HttpRequest peticion = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + metricas.puerto() + ruta))
                .method(metodo, HttpRequest.BodyPublishers.noBody())
                .build();
        return CLIENTE.send(peticion, HttpResponse.BodyHandlers.ofString());
    }

    @Test
    void publicaLasMetricasDeLaJvmYDeLasPeticionesHttp() throws Exception {
        mockMvc.perform(get("/health")).andExpect(status().isOk());

        HttpResponse<String> respuesta = pedir("GET", "/metrics");

        assertThat(respuesta.statusCode()).isEqualTo(200);
        assertThat(respuesta.headers().firstValue("Content-Type")).hasValueSatisfying(tipo -> assertThat(tipo).startsWith("text/plain"));
        assertThat(respuesta.body()).contains("jvm_memory_used_bytes", "http_server_requests_seconds_count", "uri=\"/health\"");
    }

    @Test
    void soloRespondeGetEnMetrics() throws Exception {
        assertThat(pedir("POST", "/metrics").statusCode()).isEqualTo(405);
        assertThat(pedir("GET", "/").statusCode()).isEqualTo(404);
        assertThat(pedir("GET", "/health").statusCode()).isEqualTo(404);
    }

    // Por el puerto 8080 (el que llega desde el gateway) las métricas no existen, ni siquiera con un token válido
    @ParameterizedTest
    @ValueSource(strings = {"/metrics", "/prometheus", "/actuator/prometheus", "/actuator/metrics"})
    void noSeExponenPorElPuertoPublico(String ruta) throws Exception {
        mockMvc.perform(get(ruta).with(jwt().jwt(token -> token.claim("tipo", "usuario"))))
                .andExpect(status().isNotFound());
    }
}
