// Abertura do atendimento (RF-04 a RF-07 e RF-23): tipo, origem do retorno, equipe, queixa principal e,
// no primeiro atendimento do responsável, como ele conheceu a clínica. Número, data e hora vêm da API.
// Mostra os últimos atendimentos, os dias desde o primeiro e os exames em aberto (RF-04, RF-23, RF-55) e permite incluir outro
// responsável (RF-54).
// RF-50: já na abertura, a recepção pode anexar resultados de exames trazidos pelo responsável (PDF ou imagem).
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { ArquivoService, tamanhoLegivel } from '../../../core/api/arquivo.service';
import { ExameService } from '../../../core/api/prontuario.services';
import { AtendimentoClinicoService } from '../../../core/api/atendimento-clinico.service';
import { AuthService } from '../../../core/auth/auth.service';
import { AtendimentoAnterior, AtendimentoClinico, OpcoesEquipe, ResumoAbertura, TipoAtendimento } from '../../../core/models/atendimento.models';
import { Animal, Responsavel } from '../../../core/models/clinica.models';
import { mensagemDeErro, mensagemDeFalha } from '../../../core/util/http-error';
import { StatusBadgeComponent } from '../../../shared/status-badge/status-badge.component';
import { ExamesAbertosComponent } from '../../ficha-animal/exames-abertos/exames-abertos.component';
import { ResponsaveisAnimalComponent } from '../../pacientes/responsaveis-animal/responsaveis-animal.component';

export interface DadosAbrirAtendimento { animal: Animal; responsavel: Responsavel; tipo?: TipoAtendimento; }
/** Atendimento aberto; `avisoAnexos` explica se os resultados escolhidos na abertura não puderam ser anexados. */
export type ResultadoAbertura = AtendimentoClinico & { avisoAnexos?: string };

@Component({
  selector: 'app-abrir-atendimento',
  imports: [
    DatePipe, DecimalPipe, ReactiveFormsModule, MatDialogModule, MatButtonModule, MatButtonToggleModule, MatFormFieldModule, MatIconModule,
    MatInputModule, MatProgressBarModule, MatSelectModule, StatusBadgeComponent, ExamesAbertosComponent, ResponsaveisAnimalComponent,
  ],
  templateUrl: './abrir-atendimento.dialog.html',
  styleUrl: './abrir-atendimento.dialog.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AbrirAtendimentoDialog {
  protected readonly dados = inject<DadosAbrirAtendimento>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<AbrirAtendimentoDialog, ResultadoAbertura>>(MatDialogRef);
  private readonly service = inject(AtendimentoClinicoService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly arquivoService = inject(ArquivoService);
  private readonly exames = inject(ExameService);

  /** RF-50: arquivos escolhidos para anexar ao abrir. */
  protected readonly arquivos = signal<File[]>([]);
  protected readonly tamanho = tamanhoLegivel;

  protected readonly tipos: TipoAtendimento[] = ['Primeira consulta', 'Retorno', 'Nova consulta'];
  /** Principal atual: muda se a recepção trocar o principal aqui mesmo (RF-54). */
  protected readonly responsavel = signal(this.dados.responsavel);
  protected readonly perguntarOrigem = computed(() => !this.responsavel().origem);
  protected readonly salvando = signal(false);
  protected readonly erro = signal('');
  protected readonly carregando = signal(true);
  protected readonly equipe = signal<OpcoesEquipe>({ alunos: [], professores: [] });
  protected readonly anteriores = signal<AtendimentoAnterior[]>([]);
  /** RF-04 e RF-23: últimos atendimentos, dias desde o primeiro e sugestão de tipo. */
  protected readonly resumo = signal<ResumoAbertura | null>(null);
  /** Prazo de retorno da clínica ativa. */
  protected readonly prazo = computed(() => this.resumo()?.retornoDiasMaximo ?? 30);
  protected readonly dominios = toSignal(this.service.dominios$.pipe(catchError(() => of(null))), { initialValue: null });

  protected readonly form = this.fb.nonNullable.group({
    tipo: this.fb.nonNullable.control<TipoAtendimento>(this.dados.tipo ?? 'Primeira consulta', Validators.required),
    atendimentoOrigemId: this.fb.control<number | null>(null),
    queixaPrincipal: ['', Validators.required],
    professores: this.fb.nonNullable.control<number[]>([], Validators.required),
    alunos: this.fb.nonNullable.control<number[]>([]),
    origemResponsavel: [''],
    origemOutro: [''],
    exameNome: [''],
  });
  private readonly origemId = toSignal(this.form.controls.atendimentoOrigemId.valueChanges, { initialValue: null });
  protected readonly origemEscolhida = computed(() => this.anteriores().find(a => a.id === this.origemId()) ?? null);

  constructor() {
    const clinicaId = this.auth.clinica()?.id ?? '';
    forkJoin({
      equipe: this.service.equipe(clinicaId),
      anteriores: this.service.anteriores(this.dados.animal.id),
      resumo: this.service.resumoAbertura(this.dados.animal.id),
    }).subscribe({
      next: ({ equipe, anteriores, resumo }) => {
        this.equipe.set(equipe);
        this.anteriores.set(anteriores);
        this.resumo.set(resumo);
        // quem abre já entra na equipe: aluno como aluno, professor como professor
        const eu = this.auth.usuario()?.id;
        if (eu && equipe.professores.some(p => p.id === eu)) this.form.controls.professores.setValue([eu]);
        if (eu && equipe.alunos.some(p => p.id === eu)) this.form.controls.alunos.setValue([eu]);
        // sem tipo definido por quem abriu, começa pela sugestão (a recepção decide)
        if (!this.dados.tipo && this.form.controls.tipo.pristine) this.form.controls.tipo.setValue(resumo.sugestao);
        const elegivel = anteriores.find(a => a.elegivel);
        if (this.form.controls.tipo.value === 'Retorno' && elegivel) this.form.controls.atendimentoOrigemId.setValue(elegivel.id);
        this.carregando.set(false);
      },
      error: e => { this.erro.set(mensagemDeErro(e, 'Não foi possível carregar a equipe e os atendimentos anteriores.')); this.carregando.set(false); },
    });
    this.form.controls.tipo.valueChanges.subscribe(t => {
      const c = this.form.controls.atendimentoOrigemId;
      c.setValidators(t === 'Retorno' ? Validators.required : null);
      if (t !== 'Retorno') c.setValue(null);
      c.updateValueAndValidity();
    });
    if (this.dados.tipo === 'Retorno') this.form.controls.atendimentoOrigemId.setValidators(Validators.required);
  }

  protected origensLista(): string[] { return this.dominios()?.origens ?? []; }

  protected escolherArquivos(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const novos = Array.from(input.files ?? []);
    input.value = '';
    this.arquivos.update(l => [...l, ...novos]);
  }
  protected tirarArquivo(i: number): void { this.arquivos.update(l => l.filter((_, j) => j !== i)); }

  protected abrir(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const v = this.form.getRawValue();
    this.salvando.set(true);
    this.erro.set('');
    this.service.abrir({
      animalId: this.dados.animal.id, clinicaId: this.auth.clinica()?.id ?? '', tipo: v.tipo, atendimentoOrigemId: v.atendimentoOrigemId,
      queixaPrincipal: v.queixaPrincipal.trim(), equipe: { alunos: v.alunos, professores: v.professores },
      origemResponsavel: this.perguntarOrigem() ? v.origemResponsavel : undefined, origemOutro: v.origemOutro.trim(),
    }).subscribe({
      next: a => (this.arquivos().length ? this.anexar(a, v.exameNome.trim()) : this.ref.close(a)),
      error: e => { this.salvando.set(false); this.erro.set(mensagemDeErro(e)); },
    });
  }

  /** O atendimento já existe: anexa os resultados; se falhar, o atendimento abre assim mesmo e o aviso explica. */
  private anexar(a: AtendimentoClinico, nome: string): void {
    this.arquivoService.enviarResultados(this.arquivos()).pipe(
      switchMap(infos => this.exames.criarComAnexos({ atendimentoId: a.id, nome: nome || 'Exame trazido pelo responsável', info: '' }, infos.map(i => i.id))),
      map(() => null),
      catchError(e => of(mensagemDeFalha(e, 'Não foi possível anexar os resultados.'))),
    ).subscribe(falha => this.ref.close(falha
      ? { ...a, avisoAnexos: `Atendimento ${a.numero} aberto, mas os resultados não foram anexados: ${falha} Anexe na aba Exames e resultados.` }
      : a));
  }
}
