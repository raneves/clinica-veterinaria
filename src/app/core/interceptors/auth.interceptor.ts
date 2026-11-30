import { HttpErrorResponse, HttpEvent, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, tap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../auth.service';

/**
 * - anexa o token nas chamadas à API;
 * - renova o token a cada resposta (sessão expira após N minutos sem uso);
 * - se a API responder 401 com sessão aberta, encerra e volta ao login com o aviso de sessão expirada.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(environment.apiUrl)) return next(req);

  const auth = inject(AuthService);
  const router = inject(Router);
  const token = auth.token();
  const autenticada = token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;

  return next(autenticada).pipe(
    tap((evt: HttpEvent<unknown>) => {
      if (evt instanceof HttpResponse) {
        const novo = evt.headers.get('X-Token-Renovado');
        if (novo) auth.renovarToken(novo);
      }
    }),
    catchError((e: unknown) => {
      if (e instanceof HttpErrorResponse && e.status === 401 && auth.logado()) {
        auth.logout();
        router.navigate(['/login'], { queryParams: { motivo: 'expirada' } });
      }
      return throwError(() => e);
    }),
  );
};
