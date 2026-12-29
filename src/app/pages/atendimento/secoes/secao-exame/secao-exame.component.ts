// RF-10 (sinais vitais com alerta de faixa), RF-12 (parâmetros clínicos) e RF-11 (avaliação dos 15 sistemas).
// O valor fora da faixa da espécie é destacado, mas nunca impede o registro.
import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { AtendimentoClinico, DominiosClinicos, ExameFisico, NAO_AVALIADO, NaoAvaliado, SinaisVitais } from '../../../../core/models/atendimento.models';
import { StatusBadgeComponent } from '../../../../shared/status-badge/status-badge.component';
import { AtendimentoStore } from '../../atendimento.store';
import { criarAutosave } from '../../autosave';
import { NotasSecaoComponent } from '../notas-secao/notas-secao.component';

const SINAIS = [
  { campo: 'fc', codigo: 'FC', rotulo: 'Freq. cardíaca (FC)', unidade: 'bpm', passo: 1 },
  { campo: 'fr', codigo: 'FR', rotulo: 'Freq. respiratória (FR)', unidade: 'mpm', passo: 1 },
  { campo: 'temp', codigo: 'TEMP', rotulo: 'Temperatura', unidade: '°C', passo: 0.1 },
  { campo: 'tpc', codigo: 'TPC', rotulo: 'TPC', unidade: 's', passo: 0.5 },
] as const;

@Component({
  selector: 'app-secao-exame',
  imports: [DecimalPipe, ReactiveFormsModule, MatButtonModule, MatButtonToggleModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule, StatusBadgeComponent, NotasSecaoComponent],
  templateUrl: './secao-exame.component.html',
  styleUrls: ['../secoes.css', './secao-exame.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecaoExameComponent {
  protected readonly store = inject(AtendimentoStore);
  private readonly fb = inject(FormBuilder);
  protected readonly sinais = SINAIS;
  protected readonly naoAvaliado = NAO_AVALIADO;
  private readonly destroyRef = inject(DestroyRef);
  private readonly ligarAutosave = criarAutosave(this.store, 'exame', () => this.form(),
    () => (this.form()?.get('sinaisVitais')?.invalid ? null : this.parcial()), this.destroyRef);
  protected readonly form = signal<FormGroup | null>(null);
  protected readonly d = signal<DominiosClinicos>(null as unknown as DominiosClinicos);
  protected readonly salvando = signal(false);
  protected readonly editavel = signal(false);
  private readonly valor = signal<{ sinaisVitais?: SinaisVitais; sistemas?: Record<string, { situacao: string; descricao: string; motivo?: string }> }>({});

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
    const naGrupo = (x?: NaoAvaliado) => this.fb.group({ ativo: [!!x], motivo: [x?.motivo ?? ''], justificativa: [x?.justificativa ?? ''] });
    const f = this.fb.group({
      sinaisVitais: this.fb.group({
        ...Object.fromEntries(SINAIS.map(s => [s.campo, [sv[s.campo] ?? null, [Validators.min(this.limite(s.campo).min), Validators.max(this.limite(s.campo).max)]]])),
        ...Object.fromEntries(SINAIS.map(s => [`na_${s.campo}`, naGrupo(sv.naoAvaliado?.[s.campo])])),
      }),
      parametros: this.fb.group({
        ...Object.fromEntries(d.parametrosClinicos.map(p => [p.campo, [ef.parametros?.[p.campo] ?? '']])),
        ...Object.fromEntries(d.parametrosClinicos.map(p => [`na_${p.campo}`, this.fb.group({ motivo: [ef.naoAvaliado?.[p.campo]?.motivo ?? ''], justificativa: [ef.naoAvaliado?.[p.campo]?.justificativa ?? ''] })])),
      }),
      sistemas: this.fb.group(Object.fromEntries(d.sistemasExame.map(s => [s, this.fb.group({
        situacao: [ef.sistemas?.[s]?.situacao ?? ''], descricao: [ef.sistemas?.[s]?.descricao ?? ''], motivo: [ef.sistemas?.[s]?.motivo ?? ''],
      })]))),
    });
    if (!this.editavel()) f.disable({ emitEvent: false });
    f.valueChanges.subscribe(() => this.valor.set(f.getRawValue() as never));
    this.ligarAutosave(f);
    this.form.set(f);
    this.valor.set(f.getRawValue() as never);
  }

  /** RNF-14: menor e maior valor possível do sinal (erro de digitação). Não é a faixa normal da espécie, que só destaca. */
  protected limite(campo: string): { min: number; max: number } { return this.d().limitesPlausiveis?.[campo] ?? { min: 0, max: 9999 }; }

  protected classe(codigo: string, campo: string) {
    const v = this.valor().sinaisVitais?.[campo as keyof SinaisVitais];
    return this.store.classificar(codigo, typeof v === 'number' ? v : null);
  }
  protected avaliados(): number {
    return Object.values(this.valor().sistemas ?? {}).filter(x => x.situacao === 'Normal'
      || (x.situacao === 'Alterado' && String(x.descricao ?? '').trim())
      || (x.situacao === 'Não avaliado' && (this.valorMotivoOk(x.motivo, x.descricao)))).length;
  }
  private valorMotivoOk(motivo: unknown, justificativa: unknown): boolean { return !!String(motivo ?? '').trim() && (motivo !== 'Outro' || !!String(justificativa ?? '').trim()); }
  protected normalRestantes(f: FormGroup): void {
    for (const s of this.d().sistemasExame) { const c = f.get(['sistemas', s, 'situacao']); if (c && !c.value) c.setValue('Normal'); }
    f.markAsDirty();
  }
  /** RF-10: marca ou desmarca "não foi possível avaliar" num sinal vital (o valor digitado é descartado ao marcar). */
  protected alternarSinal(f: FormGroup, campo: string, marcar: boolean): void {
    f.get(['sinaisVitais', `na_${campo}`, 'ativo'])?.setValue(marcar);
    if (marcar) f.get(['sinaisVitais', campo])?.setValue(null); else f.get(['sinaisVitais', `na_${campo}`])?.patchValue({ motivo: '', justificativa: '' });
    f.markAsDirty();
  }
  /** RF-12: estado nutricional ↔ ECC (tabela editável em Listas e faixas; vale para cães e gatos). */
  protected dicaEcc(estado: string): string {
    const linha = this.d().tabelaEcc?.find(x => x.estado === estado);
    if (!linha) return '';
    const faixa = linha.min === linha.max ? `${linha.min}` : `${linha.min} a ${linha.max}`;
    const atual = this.store.dados()?.pesagens.at(-1)?.escoreCorporal;
    const diverge = atual && (atual < linha.min || atual > linha.max);
    return `ECC correspondente: ${faixa}${atual ? ` · ECC registrado: ${atual}${diverge ? ' (diverge do estado)' : ''}` : ''} (cães e gatos)`;
  }

  /** O que a seção grava: sinais vitais com seus "não avaliado" e o exame físico. */
  private parcial(): Partial<AtendimentoClinico> | null {
    const f = this.form();
    if (!f) return null;
    const v = f.getRawValue() as { sinaisVitais: Record<string, any>; parametros: Record<string, any>; sistemas: NonNullable<ExameFisico['sistemas']> };
    const sinaisVitais: SinaisVitais = {};
    const naSinais: Record<string, NaoAvaliado> = {};
    for (const s of SINAIS) {
      const na = v.sinaisVitais[`na_${s.campo}`];
      const x = v.sinaisVitais[s.campo];
      sinaisVitais[s.campo] = na.ativo || x === '' || x === null ? null : Number(x);
      if (na.ativo) naSinais[s.campo] = { motivo: na.motivo, ...(na.motivo === 'Outro' ? { justificativa: na.justificativa } : {}) };
    }
    if (Object.keys(naSinais).length) sinaisVitais.naoAvaliado = naSinais;
    const parametros: Record<string, string> = {};
    const naoAvaliadoPar: Record<string, NaoAvaliado> = {};
    for (const p of this.d().parametrosClinicos) {
      parametros[p.campo] = v.parametros[p.campo];
      if (v.parametros[p.campo] === NAO_AVALIADO) {
        const na = v.parametros[`na_${p.campo}`];
        naoAvaliadoPar[p.campo] = { motivo: na.motivo, ...(na.motivo === 'Outro' ? { justificativa: na.justificativa } : {}) };
      }
    }
    const sistemas = Object.fromEntries(Object.entries(v.sistemas).map(([k, x]) => [k, x.situacao === 'Não avaliado' ? { situacao: x.situacao, motivo: x.motivo, descricao: x.motivo === 'Outro' ? x.descricao : '' } : { situacao: x.situacao, descricao: x.situacao === 'Alterado' ? x.descricao : '' }]));
    return { sinaisVitais, exameFisico: { parametros, naoAvaliado: naoAvaliadoPar, sistemas: sistemas as NonNullable<ExameFisico['sistemas']> } };
  }

  protected salvar(): void {
    const f = this.form();
    if (!f) return;
    // Salva como rascunho mesmo incompleto: parâmetros e sistemas são cobrados ao enviar à revisão (pendências).
    // Só impede valor impossível nos sinais vitais (RNF-14).
    const sv = f.get('sinaisVitais')!;
    if (sv.invalid) { sv.markAllAsTouched(); this.store.aviso('Confira os sinais vitais: há um valor fora do que é possível medir.'); return; }
    const p = this.parcial()!;
    const faltam = this.d().parametrosClinicos.filter(x => !p.exameFisico!.parametros![x.campo]).length
      + this.d().sistemasExame.filter(n => { const x = p.exameFisico!.sistemas![n]; return !x?.situacao || (x.situacao === 'Alterado' && !String(x.descricao ?? '').trim()) || (x.situacao === 'Não avaliado' && !this.valorMotivoOk(x.motivo, x.descricao)); }).length
      + SINAIS.filter(s => p.sinaisVitais![s.campo] === null && !p.sinaisVitais!.naoAvaliado?.[s.campo]?.motivo).length;
    this.salvando.set(true);
    const mensagem = faltam ? `Exame físico salvo. Faltam ${faltam} item(ns) para enviar à revisão.` : 'Exame físico salvo.';
    this.store.salvar(p, mensagem).subscribe({
      next: () => { this.salvando.set(false); f.markAsPristine(); },
      error: () => this.salvando.set(false),
    });
  }
}
