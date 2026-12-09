import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, ValidatorFn, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { Observable } from 'rxjs';
import { mensagemDeErro } from '../../core/util/http-error';
import { TipoAvatar } from '../avatar.component';
import { FotoCampoComponent } from '../foto-campo.component';

/** `multiselect`: lista de valores (ex.: raças de uma pelagem) · `imagem`: envia a imagem e guarda o id (ex.: logomarca). */
export type TipoCampo = 'texto' | 'numero' | 'data' | 'select' | 'multiselect' | 'area' | 'checkbox' | 'imagem';
export interface OpcaoCampo { valor: string | number; rotulo: string; }
export interface CampoForm {
  nome: string; rotulo: string; tipo: TipoCampo; obrigatorio?: boolean;
  opcoes?: (string | OpcaoCampo)[]; min?: number; max?: number; passo?: number; dica?: string; inteira?: boolean;
  /** Campo `imagem`: tipo de imagem padrão e categoria do arquivo (logo = logomarca; pessoa/animal = foto). */
  imagem?: TipoAvatar;
}
export interface DadosFormulario {
  titulo: string; subtitulo?: string; campos: CampoForm[]; valor?: Record<string, unknown>; confirmar?: string;
  /** Persistência: se falhar, o erro aparece no próprio diálogo e ele continua aberto. */
  salvar: (valor: Record<string, unknown>) => Observable<unknown>;
}

/** Diálogo de formulário genérico, descrito por uma lista de campos. */
@Component({
  selector: 'app-form-dialog',
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatCheckboxModule, MatFormFieldModule, MatInputModule, MatProgressBarModule, MatSelectModule, FotoCampoComponent],
  template: `
    @if (salvando()) { <mat-progress-bar mode="indeterminate" /> }
    <h2 mat-dialog-title>{{ dados.titulo }}</h2>
    <form [formGroup]="form" (ngSubmit)="salvar()" novalidate>
      <mat-dialog-content>
        @if (dados.subtitulo) { <p class="sub">{{ dados.subtitulo }}</p> }
        @if (erro()) { <div class="pv-erro-form" role="alert">{{ erro() }}</div> }
        <div class="pv-dialog-grid">
          @for (c of dados.campos; track c.nome) {
            @switch (c.tipo) {
              @case ('checkbox') {
                <mat-checkbox [formControlName]="c.nome" class="inteira" color="primary">{{ c.rotulo }}</mat-checkbox>
              }
              @case ('imagem') {
                <app-foto-campo [formControlName]="c.nome" class="inteira campo-imagem" [tipo]="c.imagem ?? 'logo'" [rotulo]="c.rotulo" [tamanho]="72"
                                [dica]="c.dica ?? 'Opcional. PNG, JPG ou WebP.'" />
              }
              @case ('multiselect') {
                <mat-form-field appearance="outline" [class.inteira]="c.inteira">
                  <mat-label>{{ c.rotulo }}</mat-label>
                  <mat-select [formControlName]="c.nome" multiple [required]="!!c.obrigatorio">
                    @for (o of opcoes(c); track o.valor) { <mat-option [value]="o.valor">{{ o.rotulo }}</mat-option> }
                  </mat-select>
                  @if (c.dica) { <mat-hint>{{ c.dica }}</mat-hint> }
                  @if (form.get(c.nome)?.hasError('required')) { <mat-error>Obrigatório</mat-error> }
                </mat-form-field>
              }
              @case ('select') {
                <mat-form-field appearance="outline" [class.inteira]="c.inteira">
                  <mat-label>{{ c.rotulo }}</mat-label>
                  <mat-select [formControlName]="c.nome" [required]="!!c.obrigatorio">
                    @if (!c.obrigatorio) { <mat-option [value]="''">—</mat-option> }
                    @for (o of opcoes(c); track o.valor) { <mat-option [value]="o.valor">{{ o.rotulo }}</mat-option> }
                  </mat-select>
                  @if (form.get(c.nome)?.hasError('required')) { <mat-error>Obrigatório</mat-error> }
                </mat-form-field>
              }
              @case ('area') {
                <mat-form-field appearance="outline" class="inteira">
                  <mat-label>{{ c.rotulo }}</mat-label>
                  <textarea matInput rows="3" [formControlName]="c.nome" [required]="!!c.obrigatorio"></textarea>
                  @if (form.get(c.nome)?.hasError('required')) { <mat-error>Obrigatório</mat-error> }
                </mat-form-field>
              }
              @default {
                <mat-form-field appearance="outline" [class.inteira]="c.inteira">
                  <mat-label>{{ c.rotulo }}</mat-label>
                  <input matInput [formControlName]="c.nome" [required]="!!c.obrigatorio"
                         [type]="c.tipo === 'numero' ? 'number' : c.tipo === 'data' ? 'date' : 'text'"
                         [attr.min]="c.min" [attr.max]="c.max" [attr.step]="c.passo">
                  @if (c.dica) { <mat-hint>{{ c.dica }}</mat-hint> }
                  @if (form.get(c.nome)?.hasError('required')) { <mat-error>Obrigatório</mat-error> }
                  @else if (form.get(c.nome)?.hasError('min') || form.get(c.nome)?.hasError('max')) { <mat-error>Valor fora do intervalo</mat-error> }
                </mat-form-field>
              }
            }
          }
        </div>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close [disabled]="salvando()">Cancelar</button>
        <button mat-flat-button type="submit" [disabled]="salvando()">{{ dados.confirmar ?? 'Salvar' }}</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: [':host { display: block; min-width: min(560px, 90vw); } .sub { margin: 0 0 12px; color: var(--pv-text-muted); } .campo-imagem { margin-bottom: 8px; }'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormDialogComponent {
  protected readonly dados = inject<DadosFormulario>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<FormDialogComponent, boolean>>(MatDialogRef);
  private readonly fb = inject(FormBuilder);

  readonly salvando = signal(false);
  readonly erro = signal('');
  readonly form = this.fb.group(Object.fromEntries(this.dados.campos.map(c => {
    const validadores: ValidatorFn[] = [];
    if (c.obrigatorio && c.tipo !== 'checkbox') validadores.push(Validators.required);
    if (c.min !== undefined) validadores.push(Validators.min(c.min));
    if (c.max !== undefined) validadores.push(Validators.max(c.max));
    const vazio = c.tipo === 'checkbox' ? false : c.tipo === 'multiselect' ? [] : c.tipo === 'imagem' ? null : '';
    const inicial = this.dados.valor?.[c.nome] ?? vazio;
    return [c.nome, [inicial, validadores]];
  })));

  protected opcoes(c: CampoForm): OpcaoCampo[] {
    return (c.opcoes ?? []).map(o => (typeof o === 'string' ? { valor: o, rotulo: o } : o));
  }

  protected salvar(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.salvando.set(true);
    this.erro.set('');
    const valor = Object.fromEntries(this.dados.campos.map(c => {
      const v = this.form.get(c.nome)?.value;
      return [c.nome, c.tipo === 'numero' && v !== '' && v !== null ? Number(v) : v];
    }));
    this.dados.salvar(valor).subscribe({
      next: () => this.ref.close(true),
      error: e => { this.salvando.set(false); this.erro.set(mensagemDeErro(e)); },
    });
  }
}
