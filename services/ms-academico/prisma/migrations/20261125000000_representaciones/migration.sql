-- T1111-M: vínculo entre representante y estudiante (RF-29, RNF-04). Sin columna de cédula ni de contacto.
-- CreateTable
CREATE TABLE "representacion" (
    "id" UUID NOT NULL,
    "id_estudiante" UUID NOT NULL,
    "id_representante" UUID NOT NULL,
    "parentesco" VARCHAR(40) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3),

    CONSTRAINT "representacion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "representacion_id_estudiante_id_representante_key" ON "representacion"("id_estudiante", "id_representante");

-- CreateIndex
CREATE INDEX "representacion_id_representante_idx" ON "representacion"("id_representante");

-- AddForeignKey
ALTER TABLE "representacion" ADD CONSTRAINT "representacion_id_estudiante_fkey" FOREIGN KEY ("id_estudiante") REFERENCES "persona"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "representacion" ADD CONSTRAINT "representacion_id_representante_fkey" FOREIGN KEY ("id_representante") REFERENCES "persona"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
