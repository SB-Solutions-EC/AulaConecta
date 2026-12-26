-- CreateTable
CREATE TABLE "comportamiento" (
    "id" UUID NOT NULL,
    "id_matricula" UUID NOT NULL,
    "id_periodo" UUID NOT NULL,
    "indicadores" JSONB NOT NULL,
    "nota" DECIMAL(4,2) NOT NULL,
    "cualitativo" CHAR(1) NOT NULL,
    "descripcion" VARCHAR(255) NOT NULL,
    "actualizado_por" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3),

    CONSTRAINT "comportamiento_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "comportamiento_id_matricula_id_periodo_key" ON "comportamiento"("id_matricula", "id_periodo");

-- AddForeignKey
ALTER TABLE "comportamiento" ADD CONSTRAINT "comportamiento_id_matricula_fkey" FOREIGN KEY ("id_matricula") REFERENCES "matricula"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comportamiento" ADD CONSTRAINT "comportamiento_id_periodo_fkey" FOREIGN KEY ("id_periodo") REFERENCES "periodo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

