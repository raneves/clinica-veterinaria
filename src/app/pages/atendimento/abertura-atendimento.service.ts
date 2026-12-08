import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { filter } from 'rxjs';
import { AtendimentoClinico, TipoAtendimento } from '../../core/models/atendimento.models';
import { Animal, Responsavel } from '../../core/models/clinica.models';
import { AbrirAtendimentoDialog, DadosAbrirAtendimento } from './abrir-atendimento.dialog';

/** Abre o diálogo de abertura (RF-04) e, ao confirmar, leva para a tela do atendimento criado. */
@Injectable({ providedIn: 'root' })
export class AberturaAtendimentoService {
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);

  abrir(animal: Animal, responsavel: Responsavel, tipo?: TipoAtendimento): void {
    this.dialog.open<AbrirAtendimentoDialog, DadosAbrirAtendimento, AtendimentoClinico>(AbrirAtendimentoDialog, {
      data: { animal, responsavel, tipo }, width: '720px', maxWidth: '95vw', autoFocus: 'first-tabbable',
    }).afterClosed().pipe(filter((a): a is AtendimentoClinico => !!a)).subscribe(a => {
      this.snack.open(`Atendimento ${a.numero} aberto.`, 'Fechar', { duration: 4000 });
      this.router.navigate(['/atendimentos', a.numero]);
    });
  }
}
