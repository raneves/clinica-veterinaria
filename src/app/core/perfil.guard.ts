import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { Perfil } from './models/inicio.models';

/** Libera a rota só para os perfis informados; os demais voltam ao início. */
export const perfilGuard = (...permitidos: Perfil[]): CanActivateFn => () => {
  const perfil = inject(AuthService).usuario()?.perfil;
  return perfil && permitidos.includes(perfil) ? true : inject(Router).createUrlTree(['/inicio']);
};
