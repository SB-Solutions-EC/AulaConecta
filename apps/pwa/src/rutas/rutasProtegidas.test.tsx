import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { CodigoRol } from '../api/clienteHttp';
import { CATALOGO_MODULOS, ORDEN_ROLES, RutaProtegida } from './rutasProtegidas';

const modulo = CATALOGO_MODULOS.find((m) => m.id === 'seguimiento-estudiantil')!;
const permitidos: CodigoRol[] = ['ESTUDIANTE', 'REPRESENTANTE'];

function abrirComo(rol: CodigoRol) {
  render(
    <RutaProtegida
      autenticado
      debeCambiarClave={false}
      rolActivo={rol}
      rolesPermitidos={modulo.rolesPermitidos}
      tituloModulo={modulo.etiqueta}
    >
      <p>contenido protegido</p>
    </RutaProtegida>,
  );
}

describe('RutaProtegida en el tablero con calendario (RF-16)', () => {
  it.each(ORDEN_ROLES.filter((rol) => !permitidos.includes(rol)))('bloquea a %s', (rol) => {
    abrirComo(rol);
    expect(screen.getByTestId('vista-acceso-denegado')).toHaveTextContent(`Sin permisos para ${modulo.etiqueta}`);
    expect(screen.queryByText('contenido protegido')).not.toBeInTheDocument();
  });

  it.each(permitidos)('deja entrar a %s', (rol) => {
    abrirComo(rol);
    expect(screen.getByText('contenido protegido')).toBeInTheDocument();
    expect(screen.queryByTestId('vista-acceso-denegado')).not.toBeInTheDocument();
  });
});
