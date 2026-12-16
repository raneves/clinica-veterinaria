// RF-09: peso em kg com 2 casas, registrado em cada atendimento antes da anamnese. Pesar de novo cria outro registro;
// os anteriores nunca são apagados.
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { catchError, of, switchMap } from 'rxjs';
import { toObservable } from '@angular/core/rxjs-interop';
import { AtendimentoClinicoService } from '../../../core/api/atendimento-clinico.service';
import { Pesagem } from '../../../core/models/atendimento.models';
import { AtendimentoStore } from '../atendimento.store';
import { NotasSecaoComponent } from './notas-secao.component';

@Component({
  selector: 'app-secao-peso',
  imports: [DatePipe, DecimalPipe, ReactiveFormsModule, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule, MatTableModule, NotasSecaoComponent],
  template: `
    <app-notas-secao secao="peso" />
    @if (store.podeEditar('peso')) {
      <form class="linha" [formGroup]="form" (ngSubmit)="registrar()" novalidate>
        <mat-form-field class="peso">
          <mat-label>Peso (kg)</mat-label>
          <input matInput formControlName="pesoKg" inputmode="decimal" placeholder="0,00" required>
          <span matTextSuffix>kg</span>
          <mat-hint>Até 2 casas decimais</mat-hint>
          @if (form.controls.pesoKg.hasError('required')) { <mat-error>Obrigatório</mat-error> }
          @else if (form.controls.pesoKg.hasError('pattern')) { <mat-error>Use números com até 2 casas (ex.: 12,35)</mat-error> }
        </mat-form-field>
        <mat-form-field class="ecc">
          <mat-label>Escore corporal (1–9){{ exigeEcc() ? ' *' : '' }}</mat-label>
          <mat-select formControlName="escoreCorporal">
            <mat-option [value]="null">—</mat-option>
            @for (n of escores; track n) { <mat-option [value]="n">{{ n }}</mat-option> }
          </mat-select>
          @if (estadoDoEcc(form.controls.escoreCorporal.value); as e) { <mat-hint>Estado nutricional correspondente: {{ e }} (cães e gatos)</mat-hint> }
        </mat-form-field>
        <button mat-flat-button type="submit" [disabled]="salvando()"><mat-icon>monitor_weight</mat-icon>{{ store.temPeso() ? 'Registrar nova pesagem' : 'Registrar peso' }}</button>
      </form>
      @if (exigeEcc()) { <p class="aviso"><mat-icon>science</mat-icon>Este caso tem autorização de pesquisa: o escore corporal (ECC) é obrigatório.</p> }
      @if (!store.temPeso()) { <p class="aviso"><mat-icon>info</mat-icon>Registre o peso antes da anamnese. Ele também é usado no cálculo das doses.</p> }
    }

    <h3>Pesagens deste atendimento</h3>
    @if (pesagens().length) {
      <ul class="pesagens">
        @for (p of pesagens(); track p.id; let ult = $last) {
          <li [class.atual]="ult"><b class="num">{{ p.pesoKg | number: '1.2-2' : 'pt-BR' }} kg</b>
            <span>@if (p.escoreCorporal) { ECC {{ p.escoreCorporal }} · } {{ p.dataHora | date: 'dd/MM/yyyy HH:mm' }} · {{ p.registradoPor.nome }}</span>
            @if (ult) { <span class="pv-badge success">usado nas doses</span> }</li>
        }
      </ul>
    } @else { <p class="vazio">Nenhuma pesagem neste atendimento.</p> }

    <h3>Histórico de pesos do paciente</h3>
    @if (historico().length) {
      <div class="pv-table-wrap">
        <table mat-table [dataSource]="historico()">
          <ng-container matColumnDef="data"><th mat-header-cell *matHeaderCellDef>Data e hora</th><td mat-cell *matCellDef="let p" class="num">{{ p.dataHora | date: 'dd/MM/yyyy HH:mm' }}</td></ng-container>
          <ng-container matColumnDef="peso"><th mat-header-cell *matHeaderCellDef>Peso</th><td mat-cell *matCellDef="let p" class="num">{{ p.pesoKg | number: '1.2-2' : 'pt-BR' }} kg</td></ng-container>
          <ng-container matColumnDef="ecc"><th mat-header-cell *matHeaderCellDef>ECC</th><td mat-cell *matCellDef="let p">{{ p.escoreCorporal ?? '—' }}</td></ng-container>
          <ng-container matColumnDef="quem"><th mat-header-cell *matHeaderCellDef>Registrado por</th><td mat-cell *matCellDef="let p">{{ p.registradoPor.nome }}</td></ng-container>
          <tr mat-header-row *matHeaderRowDef="colunas"></tr>
          <tr mat-row *matRowDef="let row; columns: colunas" [class.deste]="row.atendimentoId === store.atendimento()?.id"></tr>
        </table>
      </div>
    }
  `,
  styles: [`
    :host { display: flex; flex-direction: column; gap: 12px; }
    .linha { display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-start; button { margin-top: 6px; } }
    .peso { width: 180px; } .ecc { width: 200px; }
    h3 { margin: 12px 0 0; font-size: 15px; }
    .pesagens { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px;
      li { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 8px 12px; border: 1px solid var(--pv-border); border-radius: var(--pv-radius-sm); color: var(--pv-text-muted); font-size: 13.5px; b { color: var(--pv-text); font-size: 15px; } }
      li.atual { border-color: var(--pv-success-bd); background: var(--pv-success-bg); } }
    .aviso { display: flex; gap: 8px; align-items: center; margin: 0; color: var(--pv-info-fg); font-size: 13.5px; mat-icon { font-size: 18px; width: 18px; height: 18px; } }
    .vazio { color: var(--pv-text-muted); margin: 0; }
    tr.deste td { background: var(--pv-primary-50); }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecaoPesoComponent {
  protected readonly store = inject(AtendimentoStore);
  private readonly service = inject(AtendimentoClinicoService);
  private readonly fb = inject(FormBuilder);

  protected readonly escores = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  protected readonly colunas = ['data', 'peso', 'ecc', 'quem'];
  protected readonly salvando = signal(false);
  protected readonly pesagens = computed(() => this.store.dados()?.pesagens ?? []);
  protected readonly form = this.fb.group({
    pesoKg: ['', [Validators.required, Validators.pattern(/^\d{1,4}([.,]\d{1,2})?$/)]],
    escoreCorporal: this.fb.control<number | null>(null),
  });

  /** Histórico de todos os atendimentos do animal; recarrega quando entra pesagem nova. */
  protected readonly historico = toSignal(
    toObservable(computed(() => ({ animalId: this.store.dados()?.animal.id, n: this.pesagens().length }))).pipe(
      switchMap(({ animalId }) => (animalId ? this.service.pesagensDoAnimal(animalId).pipe(catchError(() => of([] as Pesagem[]))) : of([] as Pesagem[]))),
    ),
    { initialValue: [] as Pesagem[] },
  );

  /** RF-12: com TCLE e autorização de pesquisa, o ECC é obrigatório. */
  protected exigeEcc(): boolean { const c = this.store.dados()?.animal.consentimento; return !!c?.tcle && !!c.pesquisa; }
  /** Estado nutricional que corresponde ao ECC, pela tabela editável em Listas e faixas. */
  protected estadoDoEcc(ecc: number | null): string {
    return ecc ? (this.store.dominios()?.tabelaEcc ?? []).find(x => ecc >= x.min && ecc <= x.max)?.estado ?? '' : '';
  }

  protected registrar(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const v = this.form.getRawValue();
    if (this.exigeEcc() && !v.escoreCorporal) { this.store.aviso('Informe o escore corporal (ECC): o caso tem autorização de pesquisa.'); return; }
    const peso = Number(String(v.pesoKg).replace(',', '.'));
    this.salvando.set(true);
    this.service.pesar(this.store.atendimento()!.id, peso, v.escoreCorporal).subscribe({
      next: () => { this.salvando.set(false); this.form.reset({ pesoKg: '', escoreCorporal: null }); this.store.aviso('Peso registrado.'); this.store.recarregar(); },
      error: e => { this.salvando.set(false); this.store.erro(e); },
    });
  }
}
