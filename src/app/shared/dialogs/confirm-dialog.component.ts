import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';

export interface DadosConfirmacao { titulo: string; mensagem: string; confirmar?: string; cancelar?: string; perigo?: boolean; }

@Component({
  selector: 'app-confirm-dialog',
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>{{ dados.titulo }}</h2>
    <mat-dialog-content><p class="msg">{{ dados.mensagem }}</p></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button [mat-dialog-close]="false">{{ dados.cancelar ?? 'Cancelar' }}</button>
      <button mat-flat-button [class.btn-perigo]="dados.perigo" [mat-dialog-close]="true" cdkFocusInitial>{{ dados.confirmar ?? 'Confirmar' }}</button>
    </mat-dialog-actions>
  `,
  styles: ['.msg { margin: 0; color: var(--pv-text-muted); line-height: 22px; }'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmDialogComponent {
  protected readonly dados = inject<DadosConfirmacao>(MAT_DIALOG_DATA);
}
