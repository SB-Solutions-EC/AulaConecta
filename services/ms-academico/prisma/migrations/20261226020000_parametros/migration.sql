-- CreateTable
CREATE TABLE "parametro" (
    "id" UUID NOT NULL,
    "clave" VARCHAR(100) NOT NULL,
    "valor" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "actualizado_por" UUID,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3),

    CONSTRAINT "parametro_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "parametro_clave_key" ON "parametro"("clave");


-- Ponderaciones oficiales 70 / 15 / 15 y nota mínima de aprobación 7 (RN-02, RNF-10)
INSERT INTO "parametro" ("id", "clave", "valor", "version")
VALUES (gen_random_uuid(), 'ponderaciones_calificaciones', '{"aportes": 70, "proyecto": 15, "examen": 15, "minimoAprobacion": 7}', 1)
ON CONFLICT ("clave") DO NOTHING;
