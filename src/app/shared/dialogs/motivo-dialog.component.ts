import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

export interface DadosTexto { titulo: string; rotulo: string; mensagem?: string; confirmar?: string; obrigatorio?: boolean; perigo?: boolean; }

/** Pede um texto curto (motivo, justificativa) antes de uma ação. Fecha com o texto, ou `null` se cancelar. */
@Component({
  selector: 'app-motivo-dialog',
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule],
  template: `
    <h2 mat-dialog-title>{{ dados.titulo }}</h2>
    <mat-dialog-content>
      @if (dados.mensagem) { <p class="msg">{{ dados.mensagem }}</p> }
      <mat-form-field class="campo">
        <mat-label>{{ dados.rotulo }}</mat-label>
        <textarea matInput rows="3" [formControl]="texto" cdkFocusInitial></textarea>
        @if (texto.hasError('required')) { <mat-error>Campo obrigatório</mat-error> }
      </mat-form-field>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" (click)="ref.close(null)">Cancelar</button>
      <button mat-flat-button type="button" [class.btn-perigo]="dados.perigo" (click)="confirmar()">{{ dados.confirmar ?? 'Confirmar' }}</button>
    </mat-dialog-actions>
  `,
  styles: ['.msg { margin: 0 0 8px; color: var(--pv-text-muted); line-height: 22px; } .campo { width: 100%; }'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MotivoDialogComponent {
  protected readonly dados = inject<DadosTexto>(MAT_DIALOG_DATA);
  protected readonly ref = inject<MatDialogRef<MotivoDialogComponent, string | null>>(MatDialogRef);
  protected readonly texto = new FormControl('', { nonNullable: true, validators: this.dados.obrigatorio === false ? [] : [Validators.required] });

  protected confirmar(): void {
    this.texto.markAsTouched();
    if (this.texto.invalid) return;
    this.ref.close(this.texto.value.trim());
  }
}
