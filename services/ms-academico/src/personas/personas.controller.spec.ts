import { Test } from '@nestjs/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UsuarioToken } from '../autenticacion/verificador-jwt';
import { PersonasController } from './personas.controller';
import { ServicioPersonas } from './personas.service';
import { SolicitudPersona } from './solicitudes.dto';

// Prueba unitaria del controlador con el servicio simulado: comprueba que cada ruta llama al método
// correcto con el id de la ruta y el usuario del token. Los permisos (@Roles) se prueban en los e2e.

const ID = '0b9a8c7d-6e5f-4a3b-8c2d-1e0f9a8b7c6d';
const usuario: UsuarioToken = { id: 'cuenta', roles: ['SECRETARIA'], debeCambiarClave: false };

describe('PersonasController', () => {
  let controlador: PersonasController;
  const servicio = {
    crear: vi.fn(),
    listar: vi.fn(),
    obtener: vi.fn(),
    actualizar: vi.fn(),
    desactivar: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    const modulo = await Test.createTestingModule({
      controllers: [PersonasController],
      providers: [{ provide: ServicioPersonas, useValue: servicio }],
    }).compile();
    controlador = modulo.get(PersonasController);
  });

  it('POST delega el alta en el servicio', async () => {
    const solicitud = Object.assign(new SolicitudPersona(), { tipo: 'ESTUDIANTE', nombres: 'Prueba', apellidos: 'Ficticia' });
    servicio.crear.mockResolvedValue({ id: ID });

    await expect(controlador.crear(solicitud)).resolves.toEqual({ id: ID });
    expect(servicio.crear).toHaveBeenCalledWith(solicitud);
  });

  it('GET pasa el filtro y el usuario del token', async () => {
    servicio.listar.mockResolvedValue([]);

    await expect(controlador.listar({ tipo: 'DOCENTE', q: 'pru' }, usuario)).resolves.toEqual([]);
    expect(servicio.listar).toHaveBeenCalledWith({ tipo: 'DOCENTE', q: 'pru' }, usuario);
  });

  it('GET por id pasa el id de la ruta y el usuario del token', async () => {
    servicio.obtener.mockResolvedValue({ id: ID });

    await controlador.obtener({ id: ID }, usuario);

    expect(servicio.obtener).toHaveBeenCalledWith(ID, usuario);
  });

  it('PATCH pasa el id y los cambios', async () => {
    servicio.actualizar.mockResolvedValue({ id: ID, version: 2 });

    await expect(controlador.actualizar({ id: ID }, { nombres: 'Nuevo', version: 1 })).resolves.toEqual({ id: ID, version: 2 });
    expect(servicio.actualizar).toHaveBeenCalledWith(ID, { nombres: 'Nuevo', version: 1 });
  });

  it('DELETE da de baja por id', async () => {
    servicio.desactivar.mockResolvedValue(undefined);

    await controlador.desactivar({ id: ID });

    expect(servicio.desactivar).toHaveBeenCalledWith(ID);
  });
});
