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
import { AtendimentoClinicoService } from '../../../../core/api/atendimento-clinico.service';
import { Pesagem } from '../../../../core/models/atendimento.models';
import { AtendimentoStore } from '../../atendimento.store';
import { NotasSecaoComponent } from '../notas-secao/notas-secao.component';

@Component({
  selector: 'app-secao-peso',
  imports: [DatePipe, DecimalPipe, ReactiveFormsModule, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule, MatTableModule, NotasSecaoComponent],
  templateUrl: './secao-peso.component.html',
  styleUrl: './secao-peso.component.css',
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
