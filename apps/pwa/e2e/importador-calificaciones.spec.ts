import { expect, test } from '@playwright/test';

function crearZipSinCompresion(
  entradas: Array<{ nombre: string; datos: Uint8Array }>,
): Buffer {
  const locales: Buffer[] = [];
  const centrales: Buffer[] = [];
  let offset = 0;

  for (const entrada of entradas) {
    const nombreBuf = Buffer.from(entrada.nombre, 'utf8');
    const datosBuf = Buffer.from(entrada.datos);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(datosBuf.length, 18);
    local.writeUInt32LE(datosBuf.length, 22);
    local.writeUInt16LE(nombreBuf.length, 26);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(datosBuf.length, 20);
    central.writeUInt32LE(datosBuf.length, 24);
    central.writeUInt16LE(nombreBuf.length, 28);
    central.writeUInt32LE(offset, 42);

    locales.push(local, nombreBuf, datosBuf);
    centrales.push(central, nombreBuf);
    offset += local.length + nombreBuf.length + datosBuf.length;
  }

  const directorio = Buffer.concat(centrales);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(entradas.length, 8);
  fin.writeUInt16LE(entradas.length, 10);
  fin.writeUInt32LE(directorio.length, 12);
  fin.writeUInt32LE(offset, 16);

  return Buffer.concat([...locales, directorio, fin]);
}

function generarLibroNotasXlsx(): Buffer {
  const sheetXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetData>' +
    '<row r="1">' +
    '<c r="A1" t="inlineStr"><is><t>Estudiante</t></is></c>' +
    '<c r="B1" t="inlineStr"><is><t>B1</t></is></c>' +
    '<c r="C1" t="inlineStr"><is><t>B2</t></is></c>' +
    '<c r="D1" t="inlineStr"><is><t>Refuerzo</t></is></c>' +
    '<c r="E1" t="inlineStr"><is><t>Proyecto</t></is></c>' +
    '<c r="F1" t="inlineStr"><is><t>Examen</t></is></c>' +
    '</row>' +
    '<row r="2">' +
    '<c r="A2" t="inlineStr"><is><t>Ana Pérez</t></is></c>' +
    '<c r="B2"><v>9.2</v></c>' +
    '<c r="C2"><v>9.4</v></c>' +
    '<c r="E2"><v>9.0</v></c>' +
    '<c r="F2"><v>9.5</v></c>' +
    '</row>' +
    '</sheetData>' +
    '</worksheet>';

  return crearZipSinCompresion([
    {
      nombre: 'xl/worksheets/sheet1.xml',
      datos: Buffer.from(sheetXml, 'utf8'),
    },
  ]);
}

test.describe('Importador de calificaciones con vista previa (RF-26, RF-27)', () => {
  test('docente selecciona libro .xlsx, revisa vista previa y confirma importación', async ({
    page,
  }) => {
    await page.route('**/api/*/health', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'UP' }),
      });
    });

    await page.route('**/api/academico/cursos**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'cur-1',
            anioLectivoId: 'anio-1',
            nivel: '8vo EGB',
            paralelo: 'A',
            version: 1,
          },
        ]),
      });
    });

    await page.route('**/api/academico/materias**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'mat-1',
            codigo: 'MAT',
            nombre: 'Matemáticas',
            area: 'Ciencias Exactas',
            version: 1,
          },
        ]),
      });
    });

    await page.route(
      '**/api/academico/calificaciones/importar',
      async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            totalFilas: 1,
            importados: 1,
            errores: [],
          }),
        });
      },
    );

    await page.goto('/');

    await page.getByRole('button', { name: 'Docente' }).click();
    await page.getByTestId('nav-item-importador-calificaciones').click();
    await expect(
      page.getByTestId('pantalla-importador-calificaciones'),
    ).toBeVisible();

    await page.getByTestId('input-archivo-calificaciones').setInputFiles({
      name: 'notas-8voA.xlsx',
      mimeType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: generarLibroNotasXlsx(),
    });

    await expect(
      page.getByTestId('vista-previa-calificaciones'),
    ).toBeVisible();
    await expect(page.getByTestId('vista-previa-calificaciones')).toContainText(
      'Ana Pérez',
    );

    await page.getByTestId('btn-confirmar-importacion-calif').click();
    await expect(
      page.getByTestId('resultado-importacion-calificaciones'),
    ).toContainText('1');
  });
});
