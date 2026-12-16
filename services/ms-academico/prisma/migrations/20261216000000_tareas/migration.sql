-- T1119-M: tareas, pruebas y proyectos con fecha de entrega (RF-19). Una tarea con bloque cuenta como aporte (RF-17).
-- CreateEnum
CREATE TYPE "TipoTarea" AS ENUM ('TAREA', 'PRUEBA', 'PROYECTO');

-- CreateTable
CREATE TABLE "tarea" (
    "id" UUID NOT NULL,
    "id_asignacion" UUID NOT NULL,
    "id_periodo" UUID NOT NULL,
    "tipo" "TipoTarea" NOT NULL,
    "bloque" SMALLINT,
    "titulo" VARCHAR(150) NOT NULL,
    "descripcion" TEXT,
    "fecha_entrega" DATE NOT NULL,
    "enlace_recurso" VARCHAR(255),
    "version" INTEGER NOT NULL DEFAULT 1,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3),

    CONSTRAINT "tarea_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tarea_id_asignacion_fecha_entrega_idx" ON "tarea"("id_asignacion", "fecha_entrega");

-- AddForeignKey
ALTER TABLE "tarea" ADD CONSTRAINT "tarea_id_asignacion_fkey" FOREIGN KEY ("id_asignacion") REFERENCES "asignacion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tarea" ADD CONSTRAINT "tarea_id_periodo_fkey" FOREIGN KEY ("id_periodo") REFERENCES "periodo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Bloque de aportes: 1 o 2 (nulo si no es aporte)
ALTER TABLE "tarea" ADD CONSTRAINT "tarea_bloque_check" CHECK ("bloque" IS NULL OR "bloque" IN (1, 2));
