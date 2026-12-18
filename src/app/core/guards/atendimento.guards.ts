import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { catchError, map, of } from 'rxjs';
import { AtendimentoListaService } from '../api/atendimento-lista.service';

/** `/revisao/proximo`: abre o atendimento mais antigo em revisão; sem nenhum, volta para a fila. */
export const revisarProximoGuard: CanActivateFn = () => {
  const router = inject(Router);
  const snack = inject(MatSnackBar);
  return inject(AtendimentoListaService).proximoParaRevisar().pipe(
    map(a => {
      if (a) return router.createUrlTree(['/atendimentos', a.numero]);
      snack.open('Não há atendimentos aguardando revisão.', 'Fechar', { duration: 4000 });
      return router.createUrlTree(['/revisao']);
    }),
    catchError(() => of(router.createUrlTree(['/revisao']))),
  );
};
