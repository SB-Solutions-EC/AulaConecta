-- El comportamiento se calcula como en la hoja del colegio (RF-22): Siempre 4, Frecuentemente 3, Ocasionalmente 2,
-- Nunca 1; nota = suma x 10 / 36 truncada a 2 decimales; cualitativo A+ a F-. Las evaluaciones ya guardadas se
-- vuelven a calcular desde sus indicadores.
ALTER TABLE "comportamiento" ALTER COLUMN "cualitativo" TYPE VARCHAR(2);

UPDATE "comportamiento" AS c
SET "nota" = FLOOR(s.suma * 250.0 / 9) / 100,
    "version" = c."version" + 1,
    "actualizado_en" = CURRENT_TIMESTAMP
FROM (
    SELECT "id", SUM(CASE v.value WHEN 'SIEMPRE' THEN 4 WHEN 'FRECUENTEMENTE' THEN 3 WHEN 'OCASIONALMENTE' THEN 2 ELSE 1 END) AS suma
    FROM "comportamiento", jsonb_each_text("indicadores") AS v
    GROUP BY "id"
) AS s
WHERE s."id" = c."id";

UPDATE "comportamiento"
SET "cualitativo" = CASE
        WHEN "nota" >= 10 THEN 'A+' WHEN "nota" >= 9 THEN 'A-' WHEN "nota" >= 8 THEN 'B+' WHEN "nota" >= 7 THEN 'B-'
        WHEN "nota" >= 6 THEN 'C+' WHEN "nota" >= 5 THEN 'C-' WHEN "nota" >= 4 THEN 'E+' WHEN "nota" >= 3 THEN 'E-'
        WHEN "nota" >= 2 THEN 'F+' ELSE 'F-' END,
    "descripcion" = CASE
        WHEN "nota" >= 9 THEN 'Transforma los desacuerdos en oportunidades de crecimiento y cooperación'
        WHEN "nota" >= 7 THEN 'Se involucra y participa en iniciativas que favorecen la convivencia pacífica'
        WHEN "nota" >= 5 THEN 'Demuestra habilidades para llegar a acuerdos y asumir compromisos'
        WHEN "nota" >= 3 THEN 'Muestra limitaciones para llegar a acuerdos y asumir compromisos'
        ELSE 'Requiere acompañamiento comportamental' END;
