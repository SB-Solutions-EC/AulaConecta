-- CreateEnum
CREATE TYPE "EstadoAsistencia" AS ENUM ('PRESENTE', 'FALTA', 'ATRASO', 'JUSTIFICADA');

-- CreateEnum
CREATE TYPE "EstadoJustificacion" AS ENUM ('SOLICITADA', 'APROBADA');

-- CreateTable
CREATE TABLE "asistencia" (
    "id" UUID NOT NULL,
    "id_asignacion" UUID NOT NULL,
    "id_matricula" UUID NOT NULL,
    "fecha" DATE NOT NULL,
    "estado" "EstadoAsistencia" NOT NULL,
    "justificacion" VARCHAR(255),
    "estado_justificacion" "EstadoJustificacion",
    "version" INTEGER NOT NULL DEFAULT 1,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3),

    CONSTRAINT "asistencia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outbox" (
    "id" UUID NOT NULL,
    "tipo" VARCHAR(60) NOT NULL,
    "payload" JSONB NOT NULL,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publicado_en" TIMESTAMP(3),

    CONSTRAINT "outbox_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "asistencia_id_matricula_idx" ON "asistencia"("id_matricula");

-- CreateIndex
CREATE UNIQUE INDEX "asistencia_id_asignacion_id_matricula_fecha_key" ON "asistencia"("id_asignacion", "id_matricula", "fecha");

-- CreateIndex
CREATE INDEX "outbox_publicado_en_idx" ON "outbox"("publicado_en");

-- AddForeignKey
ALTER TABLE "asistencia" ADD CONSTRAINT "asistencia_id_asignacion_fkey" FOREIGN KEY ("id_asignacion") REFERENCES "asignacion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asistencia" ADD CONSTRAINT "asistencia_id_matricula_fkey" FOREIGN KEY ("id_matricula") REFERENCES "matricula"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

