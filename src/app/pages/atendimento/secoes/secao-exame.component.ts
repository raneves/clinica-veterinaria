// RF-10 (sinais vitais com alerta de faixa), RF-12 (parâmetros clínicos) e RF-11 (avaliação dos 15 sistemas).
// O valor fora da faixa da espécie é destacado, mas nunca impede o registro.
import { ChangeDetectionStrategy, Component, effect, inject, signal, untracked } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { AtendimentoClinico, DominiosClinicos, ExameFisico, SinaisVitais } from '../../../core/models/atendimento.models';
import { StatusBadgeComponent } from '../../../shared/status-badge.component';
import { AtendimentoStore } from '../atendimento.store';
import { NotasSecaoComponent } from './notas-secao.component';

const SINAIS = [
  { campo: 'fc', codigo: 'FC', rotulo: 'Freq. cardíaca (FC)', unidade: 'bpm', passo: 1 },
  { campo: 'fr', codigo: 'FR', rotulo: 'Freq. respiratória (FR)', unidade: 'mpm', passo: 1 },
  { campo: 'temp', codigo: 'TEMP', rotulo: 'Temperatura', unidade: '°C', passo: 0.1 },
  { campo: 'tpc', codigo: 'TPC', rotulo: 'TPC', unidade: 's', passo: 0.5 },
] as const;

@Component({
  selector: 'app-secao-exame',
  imports: [DecimalPipe, ReactiveFormsModule, MatButtonModule, MatButtonToggleModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule, StatusBadgeComponent, NotasSecaoComponent],
  template: `
    <app-notas-secao secao="exame" />
    @if (form(); as f) {
      <form [formGroup]="f" (ngSubmit)="salvar()" novalidate>
        <h3>Sinais vitais</h3>
        <div formGroupName="sinaisVitais" class="sinais">
          @for (s of sinais; track s.campo) {
            @let c = classe(s.codigo, s.campo);
            <div class="sinal" [class]="'sinal ' + (c.estado ?? 'VAZIO')">
              <mat-form-field subscriptSizing="fixed">
                <mat-label>{{ s.rotulo }}</mat-label>
                <input matInput type="number" [formControlName]="s.campo" [step]="s.passo" min="0">
                <span matTextSuffix>{{ s.unidade }}</span>
                @if (c.minimo !== null && c.maximo !== null) { <mat-hint>Referência: {{ c.minimo | number: '1.0-1' : 'pt-BR' }} a {{ c.maximo | number: '1.0-1' : 'pt-BR' }} {{ s.unidade }}</mat-hint> }
              </mat-form-field>
              @switch (c.estado) {
                @case ('NORMAL') { <app-status-badge texto="Normal" tom="success" /> }
                @case ('ABAIXO') { <app-status-badge texto="Abaixo da faixa" tom="info" /> }
                @case ('ACIMA') { <app-status-badge texto="Acima da faixa" tom="danger" /> }
                @case ('SEM_REFERENCIA') { <app-status-badge texto="Sem faixa para a espécie" tom="neutral" /> }
              }
            </div>
          }
        </div>

        <h3>Parâmetros clínicos</h3>
        <div formGroupName="parametros" class="parametros">
          @for (p of d().parametrosClinicos; track p.campo) {
            <mat-form-field>
              <mat-label>{{ p.rotulo }}</mat-label>
              <mat-select [formControlName]="p.campo" required>@for (o of p.opcoes; track o) { <mat-option [value]="o">{{ o }}</mat-option> }</mat-select>
            </mat-form-field>
          }
        </div>

        <div class="bloco-titulo">
          <h3>Avaliação por sistemas</h3>
          <span class="muted">{{ avaliados() }} de {{ d().sistemasExame.length }} avaliados. "Alterado" exige descrição.
            @if (editavel()) { <button mat-stroked-button type="button" (click)="normalRestantes(f)"><mat-icon>done_all</mat-icon>Restantes normais</button> }</span>
        </div>
        <div formGroupName="sistemas" class="sistemas">
          @for (s of d().sistemasExame; track s) {
            <div [formGroupName]="s" class="sistema" [class.alterado]="f.get(['sistemas', s, 'situacao'])?.value === 'Alterado'">
              <span class="nome">{{ s }}</span>
              <mat-button-toggle-group formControlName="situacao" [attr.aria-label]="s" hideSingleSelectionIndicator>
                <mat-button-toggle value="Normal">Normal</mat-button-toggle><mat-button-toggle value="Alterado">Alterado</mat-button-toggle>
              </mat-button-toggle-group>
              @if (f.get(['sistemas', s, 'situacao'])?.value === 'Alterado') {
                <mat-form-field class="desc" subscriptSizing="fixed"><mat-label>Descreva a alteração</mat-label><input matInput formControlName="descricao" required></mat-form-field>
              }
            </div>
          }
        </div>

        @if (editavel()) {
          <div class="rodape-secao"><span class="muted">Valores fora da faixa ficam destacados, mas podem ser salvos.</span>
            <button mat-flat-button type="submit" [disabled]="salvando() || f.pristine"><mat-icon>save</mat-icon>Salvar exame físico</button></div>
        }
      </form>
    }
  `,
  styleUrl: './secoes.scss',
  styles: [`
    .sinais { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; @media (max-width: 900px) { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    .sinal { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px 8px; border-radius: var(--pv-radius); border: 1px solid var(--pv-border);
      &.ACIMA { border-color: var(--pv-danger-bd); background: var(--pv-danger-bg); } &.ABAIXO { border-color: var(--pv-info-bd); background: var(--pv-info-bg); }
      &.NORMAL { border-color: var(--pv-success-bd); } app-status-badge { align-self: flex-start; } }
    .parametros { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; @media (max-width: 900px) { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    .sistemas { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 16px; @media (max-width: 900px) { grid-template-columns: 1fr; } }
    .sistema { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 6px 10px; border-radius: var(--pv-radius-sm); border: 1px solid var(--pv-border);
      .nome { flex: 1 1 160px; font-size: 14px; } .desc { flex: 1 1 100%; } &.alterado { border-color: var(--pv-warning-bd); background: var(--pv-warning-bg); } }
    .bloco-titulo .muted { display: inline-flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecaoExameComponent {
  protected readonly store = inject(AtendimentoStore);
  private readonly fb = inject(FormBuilder);
  protected readonly sinais = SINAIS;
  protected readonly form = signal<FormGroup | null>(null);
  protected readonly d = signal<DominiosClinicos>(null as unknown as DominiosClinicos);
  protected readonly salvando = signal(false);
  protected readonly editavel = signal(false);
  private readonly valor = signal<{ sinaisVitais?: SinaisVitais; sistemas?: Record<string, { situacao: string; descricao: string }> }>({});

  constructor() {
    effect(() => {
      const a = this.store.atendimento(), d = this.store.dominios();
      if (!a || !d) return;
      untracked(() => {
        this.d.set(d);
        this.editavel.set(this.store.podeEditar('exame'));
        const atual = this.form();
        if (!atual || atual.pristine) this.montar(a, d);
      });
    });
  }

  private montar(a: AtendimentoClinico, d: DominiosClinicos): void {
    const sv = a.sinaisVitais ?? {}, ef: ExameFisico = a.exameFisico ?? {};
    const f = this.fb.group({
      sinaisVitais: this.fb.group(Object.fromEntries(SINAIS.map(s => [s.campo, [sv[s.campo] ?? null, Validators.min(0)]]))),
      parametros: this.fb.group(Object.fromEntries(d.parametrosClinicos.map(p => [p.campo, [ef.parametros?.[p.campo] ?? '']]))),
      sistemas: this.fb.group(Object.fromEntries(d.sistemasExame.map(s => [s, this.fb.group({ situacao: [ef.sistemas?.[s]?.situacao ?? ''], descricao: [ef.sistemas?.[s]?.descricao ?? ''] })]))),
    });
    if (!this.editavel()) f.disable({ emitEvent: false });
    f.valueChanges.subscribe(() => this.valor.set(f.getRawValue() as never));
    this.form.set(f);
    this.valor.set(f.getRawValue() as never);
  }

  protected classe(codigo: string, campo: string) {
    const v = this.valor().sinaisVitais?.[campo as keyof SinaisVitais];
    return this.store.classificar(codigo, typeof v === 'number' ? v : null);
  }
  protected avaliados(): number {
    return Object.values(this.valor().sistemas ?? {}).filter(x => x.situacao === 'Normal' || (x.situacao === 'Alterado' && String(x.descricao ?? '').trim())).length;
  }
  protected normalRestantes(f: FormGroup): void {
    for (const s of this.d().sistemasExame) { const c = f.get(['sistemas', s, 'situacao']); if (c && !c.value) c.setValue('Normal'); }
    f.markAsDirty();
  }

  protected salvar(): void {
    const f = this.form();
    if (!f) return;
    // Salva como rascunho mesmo incompleto: parâmetros e sistemas são cobrados ao enviar à revisão (pendências).
    // Só impede valor inválido nos sinais vitais (negativo).
    const sv = f.get('sinaisVitais')!;
    if (sv.invalid) { sv.markAllAsTouched(); this.store.aviso('Confira os sinais vitais: o valor não pode ser negativo.'); return; }
    const v = f.getRawValue();
    const faltam = this.d().parametrosClinicos.filter(p => !v.parametros[p.campo]).length
      + this.d().sistemasExame.filter(n => !v.sistemas[n]?.situacao || (v.sistemas[n].situacao === 'Alterado' && !String(v.sistemas[n].descricao ?? '').trim())).length;
    const sinaisVitais = Object.fromEntries(Object.entries(v.sinaisVitais as Record<string, unknown>).map(([k, x]) => [k, x === '' || x === null ? null : Number(x)]));
    this.salvando.set(true);
    const mensagem = faltam ? `Exame físico salvo. Faltam ${faltam} item(ns) para enviar à revisão.` : 'Exame físico salvo.';
    this.store.salvar({ sinaisVitais, exameFisico: { parametros: v.parametros, sistemas: v.sistemas } }, mensagem).subscribe({
      next: () => { this.salvando.set(false); f.markAsPristine(); },
      error: () => this.salvando.set(false),
    });
  }
}
