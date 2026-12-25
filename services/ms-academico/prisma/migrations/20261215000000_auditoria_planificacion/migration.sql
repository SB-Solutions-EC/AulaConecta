CREATE TABLE "auditoria" (
    "id" UUID NOT NULL,
    "id_usuario" UUID,
    "entidad" VARCHAR(40) NOT NULL,
    "id_registro" UUID,
    "accion" VARCHAR(15) NOT NULL,
    "valor_anterior" JSONB,
    "valor_nuevo" JSONB,
    "ocurrido_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auditoria_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "auditoria_entidad_id_registro_ocurrido_en_idx"
    ON "auditoria"("entidad", "id_registro", "ocurrido_en");
CREATE INDEX "auditoria_id_usuario_ocurrido_en_idx"
    ON "auditoria"("id_usuario", "ocurrido_en");

CREATE FUNCTION rechazar_cambio_auditoria_academico() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'auditoria solo admite inserciones';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER auditoria_academico_sin_cambios
    BEFORE UPDATE OR DELETE ON "auditoria"
    FOR EACH ROW EXECUTE FUNCTION rechazar_cambio_auditoria_academico();

CREATE TRIGGER auditoria_academico_sin_truncate
    BEFORE TRUNCATE ON "auditoria"
    FOR EACH STATEMENT EXECUTE FUNCTION rechazar_cambio_auditoria_academico();
