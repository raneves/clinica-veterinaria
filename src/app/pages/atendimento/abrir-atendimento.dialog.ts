// Abertura do atendimento (RF-04 a RF-07 e RF-23): tipo, origem do retorno, equipe, queixa principal e,
// no primeiro atendimento do responsável, como ele conheceu a clínica. Número, data e hora vêm da API.
// RF-50: já na abertura, a recepção pode anexar resultados de exames trazidos pelo responsável (PDF ou imagem).
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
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
import { ArquivoService, tamanhoLegivel } from '../../core/api/arquivo.service';
import { ExameService } from '../../core/api/prontuario.services';
import { AtendimentoClinicoService } from '../../core/api/atendimento-clinico.service';
import { AuthService } from '../../core/auth.service';
import { AtendimentoAnterior, AtendimentoClinico, OpcoesEquipe, TipoAtendimento } from '../../core/models/atendimento.models';
import { Animal, Responsavel } from '../../core/models/clinica.models';
import { mensagemDeErro, mensagemDeFalha } from '../../core/util/http-error';

export interface DadosAbrirAtendimento { animal: Animal; responsavel: Responsavel; tipo?: TipoAtendimento; }
/** Atendimento aberto; `avisoAnexos` explica se os resultados escolhidos na abertura não puderam ser anexados. */
export type ResultadoAbertura = AtendimentoClinico & { avisoAnexos?: string };

@Component({
  selector: 'app-abrir-atendimento',
  imports: [
    DatePipe, ReactiveFormsModule, MatDialogModule, MatButtonModule, MatButtonToggleModule, MatFormFieldModule, MatIconModule,
    MatInputModule, MatProgressBarModule, MatSelectModule,
  ],
  template: `
    @if (salvando() || carregando()) { <mat-progress-bar mode="indeterminate" /> }
    <h2 mat-dialog-title>Abrir atendimento</h2>
    <form [formGroup]="form" (ngSubmit)="abrir()" novalidate>
      <mat-dialog-content>
        <p class="sub"><b>{{ dados.animal.nome }}</b> · prontuário {{ dados.animal.prontuario }} · responsável {{ dados.responsavel.nome }}<br>
          O número do atendimento, a data e a hora são gerados pelo sistema e não podem ser alterados.</p>
        @if (erro()) { <div class="pv-erro-form" role="alert">{{ erro() }}</div> }

        <div class="bloco">
          <span class="rotulo">Tipo de atendimento *</span>
          <mat-button-toggle-group formControlName="tipo" aria-label="Tipo de atendimento" class="tipos">
            @for (t of tipos; track t) { <mat-button-toggle [value]="t">{{ t }}</mat-button-toggle> }
          </mat-button-toggle-group>
        </div>

        @if (form.controls.tipo.value === 'Retorno') {
          <mat-form-field class="inteira">
            <mat-label>Atendimento de origem</mat-label>
            <mat-select formControlName="atendimentoOrigemId" required>
              @for (a of anteriores(); track a.id) {
                <mat-option [value]="a.id" [disabled]="!a.elegivel">
                  {{ a.numero }} · {{ a.data | date: 'dd/MM/yyyy' }} · {{ a.diagnostico || a.tipo }}
                  @if (!a.elegivel) { (há {{ a.dias }} dias: abra como nova consulta) }
                </mat-option>
              } @empty { <mat-option disabled>Este paciente não tem atendimento anterior.</mat-option> }
            </mat-select>
            <mat-hint>Retorno só vale até {{ prazo() }} dias após a consulta de origem. Depois disso, é nova consulta.</mat-hint>
            @if (form.controls.atendimentoOrigemId.hasError('required')) { <mat-error>Escolha o atendimento de origem</mat-error> }
          </mat-form-field>
          @if (origemEscolhida(); as o) {
            <div class="aviso info"><mat-icon>history</mat-icon><span>Último peso na origem: <b>{{ o.ultimoPesoKg ?? '—' }} kg</b>. A prescrição anterior aparece na aba Retorno do atendimento.</span></div>
          }
        }

        <mat-form-field class="inteira">
          <mat-label>Queixa principal</mat-label>
          <textarea matInput rows="2" formControlName="queixaPrincipal" required placeholder="O que trouxe o animal hoje, nas palavras do responsável"></textarea>
          @if (form.controls.queixaPrincipal.hasError('required')) { <mat-error>Obrigatória na recepção</mat-error> }
        </mat-form-field>

        <div class="pv-dialog-grid">
          <mat-form-field>
            <mat-label>Professor(es) responsável(is)</mat-label>
            <mat-select formControlName="professores" multiple required>
              @for (p of equipe().professores; track p.id) { <mat-option [value]="p.id">{{ p.nome }} · {{ p.crmv }}</mat-option> }
            </mat-select>
            <mat-hint>Só aparecem professores e médicos-veterinários com CRMV ativo.</mat-hint>
            @if (form.controls.professores.hasError('required')) { <mat-error>Informe ao menos um professor</mat-error> }
          </mat-form-field>
          <mat-form-field>
            <mat-label>Aluno(s)</mat-label>
            <mat-select formControlName="alunos" multiple>
              @for (a of equipe().alunos; track a.id) { <mat-option [value]="a.id">{{ a.nome }}</mat-option> }
            </mat-select>
            <mat-hint>Sem aluno, o próprio professor faz o atendimento.</mat-hint>
          </mat-form-field>
        </div>

        <div class="anexos">
          <span class="rotulo">Resultados de exames trazidos pelo responsável (opcional)</span>
          @if (arquivos().length) {
            <mat-form-field class="inteira" subscriptSizing="dynamic">
              <mat-label>Exame</mat-label>
              <input matInput formControlName="exameNome" placeholder="Ex.: Hemograma, Ultrassom abdominal">
              <mat-hint>Mais exames e resultados podem ser anexados depois, na aba Exames e resultados.</mat-hint>
            </mat-form-field>
          }
          <div class="lista">
            @for (f of arquivos(); track $index) {
              <span class="arq"><mat-icon>{{ f.type === 'application/pdf' ? 'picture_as_pdf' : 'image' }}</mat-icon>{{ f.name }} <small>{{ tamanho(f.size) }}</small>
                <button type="button" (click)="tirarArquivo($index)" [attr.aria-label]="'Tirar ' + f.name"><mat-icon>close</mat-icon></button></span>
            }
            <button mat-stroked-button type="button" (click)="seletor.click()"><mat-icon>attach_file</mat-icon>{{ arquivos().length ? 'Mais arquivos' : 'Anexar resultado' }}</button>
          </div>
          <input #seletor type="file" multiple accept="application/pdf,image/*" hidden (change)="escolherArquivos($event)">
        </div>

        @if (perguntarOrigem) {
          <div class="pv-dialog-grid">
            <mat-form-field>
              <mat-label>Como o responsável conheceu a clínica?</mat-label>
              <mat-select formControlName="origemResponsavel">
                <mat-option value="">Não informado</mat-option>
                @for (o of origensLista(); track o) { <mat-option [value]="o">{{ o }}</mat-option> }
              </mat-select>
              <mat-hint>Perguntado só no primeiro atendimento do responsável.</mat-hint>
            </mat-form-field>
            @if (form.controls.origemResponsavel.value === 'Outro') {
              <mat-form-field><mat-label>Qual?</mat-label><input matInput formControlName="origemOutro" required></mat-form-field>
            }
          </div>
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close [disabled]="salvando()">Cancelar</button>
        <button mat-flat-button type="submit" [disabled]="salvando() || carregando()"><mat-icon>add</mat-icon>Abrir atendimento</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: [`
    :host { display: block; min-width: min(640px, 92vw); }
    .sub { margin: 0 0 14px; color: var(--pv-text-muted); font-size: 13.5px; line-height: 1.5; b { color: var(--pv-text); } }
    .bloco { display: flex; flex-direction: column; gap: 6px; margin-bottom: 16px; }
    .rotulo { font-size: 13px; color: var(--pv-text-muted); }
    .tipos { flex-wrap: wrap; }
    .inteira { width: 100%; margin-bottom: 12px; }
    .anexos { display: flex; flex-direction: column; gap: 8px; margin: 4px 0 16px; padding: 12px; border: 1px dashed var(--pv-border-strong); border-radius: var(--pv-radius-sm); }
    .anexos .lista { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .anexos .inteira { margin: 4px 0 0; }
    .arq { display: inline-flex; align-items: center; gap: 6px; padding: 2px 4px 2px 10px; border-radius: 999px; background: var(--pv-surface-alt); border: 1px solid var(--pv-border); font-size: 12.5px;
      mat-icon { font-size: 16px; width: 16px; height: 16px; color: var(--pv-primary-600); } small { color: var(--pv-text-subtle); }
      button { display: inline-flex; border: 0; background: none; cursor: pointer; color: var(--pv-text-muted); padding: 2px; } }
    .aviso.info { display: flex; gap: 8px; align-items: center; padding: 10px 12px; border-radius: var(--pv-radius-sm); background: var(--pv-info-bg); color: var(--pv-info-fg); border: 1px solid var(--pv-info-bd); margin: 0 0 14px; font-size: 13.5px; }
  `],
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
  protected readonly perguntarOrigem = !this.dados.responsavel.origem;
  protected readonly salvando = signal(false);
  protected readonly erro = signal('');
  protected readonly carregando = signal(true);
  protected readonly equipe = signal<OpcoesEquipe>({ alunos: [], professores: [] });
  protected readonly anteriores = signal<AtendimentoAnterior[]>([]);
  protected readonly prazo = signal(30);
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
      config: this.service.config$,
    }).subscribe({
      next: ({ equipe, anteriores, config }) => {
        this.equipe.set(equipe);
        this.anteriores.set(anteriores);
        this.prazo.set(config.retornoDiasMaximo);
        // quem abre já entra na equipe: aluno como aluno, professor como professor
        const eu = this.auth.usuario()?.id;
        if (eu && equipe.professores.some(p => p.id === eu)) this.form.controls.professores.setValue([eu]);
        if (eu && equipe.alunos.some(p => p.id === eu)) this.form.controls.alunos.setValue([eu]);
        const elegivel = anteriores.find(a => a.elegivel);
        if (this.dados.tipo === 'Retorno' && elegivel) this.form.controls.atendimentoOrigemId.setValue(elegivel.id);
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
      origemResponsavel: this.perguntarOrigem ? v.origemResponsavel : undefined, origemOutro: v.origemOutro.trim(),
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
