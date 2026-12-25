import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { CodigoRol } from '../api/clienteHttp';
import { CATALOGO_MODULOS, ORDEN_ROLES, RutaProtegida, obtenerModulosPorRol } from './rutasProtegidas';

// Acceso al calendario por rol (RF-16, T1217-A). El calendario está en «Mi tablero» (estudiante y representante)
// y en «Horario» (solo el estudiante). Las listas se escriben a mano: si alguien amplía los roles de un módulo,
// estas pruebas fallan y obligan a decidirlo.
const VEN_EL_TABLERO: CodigoRol[] = ['ESTUDIANTE', 'REPRESENTANTE'];
const VEN_EL_HORARIO: CodigoRol[] = ['ESTUDIANTE'];

const tablero = CATALOGO_MODULOS.find((m) => m.id === 'seguimiento-estudiantil')!;

function abrirComo(rol: CodigoRol) {
  render(
    <RutaProtegida
      autenticado
      debeCambiarClave={false}
      rolActivo={rol}
      rolesPermitidos={tablero.rolesPermitidos}
      tituloModulo={tablero.etiqueta}
    >
      <p>contenido protegido</p>
    </RutaProtegida>,
  );
}

describe('Acceso al calendario por rol (RF-16)', () => {
  describe('menú', () => {
    it.each(ORDEN_ROLES)('%s', (rol) => {
      const modulos = obtenerModulosPorRol(rol).map((m) => m.id);
      expect(modulos.includes('seguimiento-estudiantil')).toBe(VEN_EL_TABLERO.includes(rol));
      expect(modulos.includes('horario-estudiante')).toBe(VEN_EL_HORARIO.includes(rol));
    });
  });

  describe('guarda de la ruta', () => {
    it.each(ORDEN_ROLES)('%s', (rol) => {
      abrirComo(rol);
      if (VEN_EL_TABLERO.includes(rol)) {
        expect(screen.getByText('contenido protegido')).toBeInTheDocument();
        expect(screen.queryByTestId('vista-acceso-denegado')).not.toBeInTheDocument();
      } else {
        expect(screen.getByTestId('vista-acceso-denegado')).toHaveTextContent(`Sin permisos para ${tablero.etiqueta}`);
        expect(screen.queryByText('contenido protegido')).not.toBeInTheDocument();
      }
    });
  });
});
