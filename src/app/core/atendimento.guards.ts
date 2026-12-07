import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivateFn, Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { catchError, map, of } from 'rxjs';
import { AtendimentoListaService } from './api/atendimento-lista.service';

/** `/revisao/proximo`: abre a ficha do atendimento mais antigo em revisão; sem nenhum, volta para a fila. */
export const revisarProximoGuard: CanActivateFn = () => {
  const router = inject(Router);
  const snack = inject(MatSnackBar);
  return inject(AtendimentoListaService).proximoParaRevisar().pipe(
    map(a => {
      if (a) return router.createUrlTree(['/ficha-animal', a.animalId]);
      snack.open('Não há atendimentos aguardando revisão.', 'Fechar', { duration: 4000 });
      return router.createUrlTree(['/revisao']);
    }),
    catchError(() => of(router.createUrlTree(['/revisao']))),
  );
};

/** `/atendimentos/:numero`: abre a ficha do paciente do atendimento (número como LDA-2027-000123). */
export const abrirAtendimentoGuard: CanActivateFn = (rota: ActivatedRouteSnapshot) => {
  const router = inject(Router);
  const snack = inject(MatSnackBar);
  return inject(AtendimentoListaService).porNumero(rota.paramMap.get('numero') ?? '').pipe(
    map(a => {
      if (a) return router.createUrlTree(['/ficha-animal', a.animalId]);
      snack.open('Atendimento não encontrado.', 'Fechar', { duration: 4000 });
      return router.createUrlTree(['/atendimentos']);
    }),
    catchError(() => of(router.createUrlTree(['/atendimentos']))),
  );
};
