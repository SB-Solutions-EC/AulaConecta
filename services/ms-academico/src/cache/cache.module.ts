import { Global, Module } from '@nestjs/common';
import { CacheTablero } from './cache-tablero.service';

/** Caché Redis del tablero (T1202-A); global para que el servicio del tablero y el de notas la usen. */
@Global()
@Module({
  providers: [CacheTablero],
  exports: [CacheTablero],
})
export class CacheModule {}
