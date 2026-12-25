-- T1120-M: nota y retroalimentación del docente por tarea y estudiante (RF-20). El estudiante no sube archivos.
-- CreateTable
CREATE TABLE "entrega" (
    "id" UUID NOT NULL,
    "id_tarea" UUID NOT NULL,
    "id_matricula" UUID NOT NULL,
    "nota" DECIMAL(4,2) NOT NULL,
    "retroalimentacion" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "calificado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "entrega_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "entrega_id_tarea_id_matricula_key" ON "entrega"("id_tarea", "id_matricula");

-- CreateIndex
CREATE INDEX "entrega_id_matricula_calificado_en_idx" ON "entrega"("id_matricula", "calificado_en");

-- AddForeignKey
ALTER TABLE "entrega" ADD CONSTRAINT "entrega_id_tarea_fkey" FOREIGN KEY ("id_tarea") REFERENCES "tarea"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entrega" ADD CONSTRAINT "entrega_id_matricula_fkey" FOREIGN KEY ("id_matricula") REFERENCES "matricula"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Nota de 0 a 10 (RF-20)
ALTER TABLE "entrega" ADD CONSTRAINT "entrega_nota_check" CHECK ("nota" >= 0 AND "nota" <= 10);
