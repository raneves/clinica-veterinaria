import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';

export const authGuard: CanActivateFn = () =>
  inject(AuthService).logado() ? true : inject(Router).createUrlTree(['/login']);
