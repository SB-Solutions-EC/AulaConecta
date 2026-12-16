-- T1209-M/T1210-M/T1211-M/T1214-M: planificación microcurricular ERCA, semanas, estados y observaciones (RF-09 a RF-14).
-- CreateEnum
CREATE TYPE "EstadoPlanificacion" AS ENUM ('BORRADOR', 'EN_REVISION', 'APROBADA', 'CON_OBSERVACIONES');

-- CreateTable
CREATE TABLE "planificacion" (
    "id" UUID NOT NULL,
    "id_asignacion" UUID NOT NULL,
    "unidad" SMALLINT NOT NULL,
    "titulo" VARCHAR(150) NOT NULL,
    "estado" "EstadoPlanificacion" NOT NULL DEFAULT 'BORRADOR',
    "datos_informativos" JSONB NOT NULL,
    "enviada_en" TIMESTAMPTZ(3),
    "revisada_en" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3),

    CONSTRAINT "planificacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "semana_planificacion" (
    "id" UUID NOT NULL,
    "id_planificacion" UUID NOT NULL,
    "numero" SMALLINT NOT NULL,
    "inicio" DATE NOT NULL,
    "fin" DATE NOT NULL,
    "contenido" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "semana_planificacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "observacion_planificacion" (
    "id" UUID NOT NULL,
    "id_planificacion" UUID NOT NULL,
    "id_autor_usuario" UUID NOT NULL,
    "campo" VARCHAR(80) NOT NULL,
    "texto" TEXT NOT NULL,
    "resuelta" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "observacion_planificacion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "planificacion_estado_idx" ON "planificacion"("estado");

-- CreateIndex
CREATE UNIQUE INDEX "planificacion_id_asignacion_unidad_key" ON "planificacion"("id_asignacion", "unidad");

-- CreateIndex
CREATE UNIQUE INDEX "semana_planificacion_id_planificacion_numero_key" ON "semana_planificacion"("id_planificacion", "numero");

-- CreateIndex
CREATE INDEX "observacion_planificacion_id_planificacion_creado_en_idx" ON "observacion_planificacion"("id_planificacion", "creado_en");

-- AddForeignKey
ALTER TABLE "planificacion" ADD CONSTRAINT "planificacion_id_asignacion_fkey" FOREIGN KEY ("id_asignacion") REFERENCES "asignacion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "semana_planificacion" ADD CONSTRAINT "semana_planificacion_id_planificacion_fkey" FOREIGN KEY ("id_planificacion") REFERENCES "planificacion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "observacion_planificacion" ADD CONSTRAINT "observacion_planificacion_id_planificacion_fkey" FOREIGN KEY ("id_planificacion") REFERENCES "planificacion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Unidad desde 1; la semana termina el mismo día o después de empezar
ALTER TABLE "planificacion" ADD CONSTRAINT "planificacion_unidad_check" CHECK ("unidad" >= 1);
ALTER TABLE "semana_planificacion" ADD CONSTRAINT "semana_planificacion_fechas_check" CHECK ("numero" >= 1 AND "fin" >= "inicio");
