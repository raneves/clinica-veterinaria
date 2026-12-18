import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Observable, map } from 'rxjs';
import { ConfirmDialogComponent, DadosConfirmacao } from './confirm-dialog/confirm-dialog.component';
import { DadosFormulario, FormDialogComponent } from './form-dialog/form-dialog.component';
import { DadosTexto, MotivoDialogComponent } from './motivo-dialog/motivo-dialog.component';

@Injectable({ providedIn: 'root' })
export class DialogosService {
  private readonly dialog = inject(MatDialog);

  confirmar(dados: DadosConfirmacao): Observable<boolean> {
    return this.dialog.open<ConfirmDialogComponent, DadosConfirmacao, boolean>(ConfirmDialogComponent, { data: dados, width: '440px' })
      .afterClosed().pipe(map(Boolean));
  }

  /** Pede um texto (motivo, justificativa). Emite o texto, ou `null` se o usuário cancelar. */
  pedirTexto(dados: DadosTexto): Observable<string | null> {
    return this.dialog.open<MotivoDialogComponent, DadosTexto, string | null>(MotivoDialogComponent, { data: dados, width: '480px', maxWidth: '95vw' })
      .afterClosed().pipe(map(v => v ?? null));
  }

  /** Abre o formulário; emite `true` se o registro foi salvo. */
  formulario(dados: DadosFormulario): Observable<boolean> {
    return this.dialog.open<FormDialogComponent, DadosFormulario, boolean>(FormDialogComponent, { data: dados, width: '640px', maxWidth: '95vw', autoFocus: 'first-tabbable' })
      .afterClosed().pipe(map(Boolean));
  }
}
