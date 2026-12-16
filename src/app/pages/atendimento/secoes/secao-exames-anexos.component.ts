// RF-50: exames do atendimento e arquivamento dos resultados (PDF ou imagem). A recepção anexa na abertura ou depois,
// quando o resultado chega; vale também para atendimento validado (o resultado não altera o registro clínico validado).
// A lista de exames vem do catálogo (RF-42, observação do RF-04); um nome fora da lista também é aceito.
import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl, FormGroupDirective, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { catchError, filter, map, of, startWith, switchMap } from 'rxjs';
import { RequisitosService } from '../../../core/api/requisitos.service';
import { DialogosService } from '../../../shared/dialogs/dialogos.service';
import { ArquivoService, tamanhoLegivel } from '../../../core/api/arquivo.service';
import { CatalogoService } from '../../../core/api/catalogo.service';
import { ExameService } from '../../../core/api/prontuario.services';
import { ItemLista } from '../../../core/models/atendimento.models';
import { Exame } from '../../../core/models/clinica.models';
import { mensagemDeFalha } from '../../../core/util/http-error';
import { AnexosExameComponent } from '../../../shared/anexos-exame.component';
import { StatusBadgeComponent } from '../../../shared/status-badge.component';
import { AtendimentoStore } from '../atendimento.store';
import { semAcento } from '../../../core/util/texto';


@Component({
  selector: 'app-secao-exames-anexos',
  imports: [DatePipe, ReactiveFormsModule, MatAutocompleteModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressBarModule, MatSelectModule, MatTooltipModule, AnexosExameComponent, StatusBadgeComponent],
  template: `
    <p class="muted">Exames pedidos neste atendimento e resultados trazidos pelo responsável ou recebidos depois (PDF ou imagem).
      O resultado pode ser anexado a qualquer momento, inclusive depois da validação.</p>

    <!-- RF-55: vários exames na mesma solicitação, com situação própria -->
    @if (store.ehClinico() && store.podeEditar('anexos')) {
      <section class="solicitar">
        <h3>Solicitar exames</h3>
        <div class="campos">
          <mat-form-field class="nome">
            <mat-label>Exames a solicitar</mat-label>
            <mat-select multiple [formControl]="pedidos">@for (e of catalogo(); track e.id) { <mat-option [value]="e.nome">{{ e.nome }}</mat-option> }</mat-select>
          </mat-form-field>
          <mat-form-field class="info"><mat-label>Observação para o laboratório (opcional)</mat-label><input matInput [formControl]="obsPedido"></mat-form-field>
        </div>
        <div><button mat-flat-button type="button" (click)="solicitar()" [disabled]="!pedidos.value.length || solicitando()"><mat-icon>science</mat-icon>Solicitar {{ pedidos.value.length || '' }} exame(s)</button>
          @if (!store.ehVeterinario()) { <span class="muted"> O pedido do aluno é validado pelo professor junto com a revisão.</span> }</div>
      </section>
    }

    <form class="novo" [formGroup]="form" (ngSubmit)="registrar()" novalidate>
      <div class="campos">
        <mat-form-field class="nome">
          <mat-label>Exame</mat-label>
          <input matInput formControlName="nome" [matAutocomplete]="auto" required placeholder="Ex.: Hemograma">
          <mat-autocomplete #auto="matAutocomplete">
            @for (e of sugestoes(); track e.id) { <mat-option [value]="e.nome">{{ e.nome }} <span class="cat">· {{ e.categoria }}</span></mat-option> }
          </mat-autocomplete>
          @if (form.controls.nome.hasError('required')) { <mat-error>Informe o exame</mat-error> }
        </mat-form-field>
        <mat-form-field class="info">
          <mat-label>Observação (opcional)</mat-label>
          <input matInput formControlName="info" placeholder="Ex.: laboratório externo, sem alterações">
        </mat-form-field>
      </div>
      <div class="arquivos">
        <button mat-stroked-button type="button" (click)="seletor.click()" [disabled]="salvando()"><mat-icon>attach_file</mat-icon>Escolher resultado(s)</button>
        @for (f of escolhidos(); track $index) {
          <span class="escolhido"><mat-icon>{{ f.type === 'application/pdf' ? 'picture_as_pdf' : 'image' }}</mat-icon>{{ f.name }} <small>{{ tamanho(f.size) }}</small>
            <button type="button" (click)="tirar($index)" [attr.aria-label]="'Tirar ' + f.name"><mat-icon>close</mat-icon></button></span>
        } @empty { <span class="muted">Sem arquivo, o exame fica como "aguardando resultado".</span> }
        <input #seletor type="file" multiple accept="application/pdf,image/*" hidden (change)="escolher($event)">
      </div>
      @if (salvando()) { <mat-progress-bar mode="indeterminate" aria-label="Enviando" /> }
      <div><button mat-flat-button type="submit" [disabled]="salvando()"><mat-icon>add</mat-icon>{{ escolhidos().length ? 'Registrar exame com resultado' : 'Registrar exame solicitado' }}</button></div>
    </form>

    <h3>Exames deste atendimento</h3>
    @for (e of exames(); track e.id) {
      <div class="exame">
        <mat-icon [class.pendente]="e.pendente">{{ e.icone }}</mat-icon>
        <div class="corpo">
          <div class="linha"><b>{{ e.nome }}</b>
            <app-status-badge [texto]="situacao(e)" [tom]="tomSituacao(e)" />
            @if (e.validacao?.status === 'Pendente') { <app-status-badge texto="Pedido aguardando validação do professor" tom="warning" /> }
            @if (e.validacao?.status === 'Recusada') { <app-status-badge texto="Pedido recusado" tom="danger" /> }</div>
          <span class="cell-sub">Solicitado em {{ (e.dataSolicitacao ?? e.data) | date: 'dd/MM/yyyy' }}@if (e.solicitadoPor) { por {{ e.solicitadoPor.nome }} }@if (e.info && e.info !== 'Solicitado') { · {{ e.info }} }@if (e.motivoCancelamento) { · motivo: {{ e.motivoCancelamento }} }</span>
          <div class="acoes-exame">
            @if (e.validacao?.status === 'Pendente' && store.ehVeterinario()) {
              <button mat-stroked-button type="button" (click)="validarPedido(e, true)"><mat-icon>check</mat-icon>Validar pedido</button>
              <button mat-button type="button" (click)="validarPedido(e, false)">Recusar</button>
            }
            @if (situacao(e) === 'Solicitado' && store.ehClinico() && store.podeEditar('anexos')) { <button mat-button type="button" (click)="mudar(e, 'Realizado')">Marcar como realizado</button> }
            @if (['Solicitado', 'Realizado'].includes(situacao(e)) && store.ehClinico() && store.podeEditar('anexos')) { <button mat-button type="button" (click)="cancelar(e)">Cancelar exame</button> }
          </div>
          <app-anexos-exame [exame]="e" (alterado)="atualizar($event)" />
        </div>
      </div>
    } @empty { <p class="vazio">Nenhum exame registrado neste atendimento.</p> }
  `,
  styleUrl: './secoes.scss',
  styles: [`
    .novo { padding: 14px 16px; border: 1px solid var(--pv-border); border-radius: var(--pv-radius); background: var(--pv-surface-alt); }
    .campos { display: flex; flex-wrap: wrap; gap: 12px; .nome { flex: 1 1 260px; } .info { flex: 2 1 320px; } }
    .cat { color: var(--pv-text-muted); font-size: 12.5px; }
    .solicitar { padding: 14px 16px; border: 1px solid var(--pv-border); border-radius: var(--pv-radius); margin-bottom: 12px; display: flex; flex-direction: column; gap: 8px; h3 { margin: 0; font-size: 15px; } }
    .acoes-exame { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
    .arquivos { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .escolhido { display: inline-flex; align-items: center; gap: 6px; padding: 2px 4px 2px 10px; border-radius: 999px; background: #fff; border: 1px solid var(--pv-border); font-size: 12.5px;
      mat-icon { font-size: 16px; width: 16px; height: 16px; color: var(--pv-primary-600); }
      small { color: var(--pv-text-subtle); }
      button { display: inline-flex; border: 0; background: none; cursor: pointer; color: var(--pv-text-muted); padding: 2px; border-radius: 50%; } }
    .exame { display: flex; gap: 12px; padding: 12px 0; border-bottom: 1px solid var(--pv-border); &:last-of-type { border-bottom: 0; }
      > mat-icon { color: var(--pv-primary-600); flex: none; } > mat-icon.pendente { color: var(--pv-warning); }
      .corpo { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; }
      .linha { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecaoExamesAnexosComponent {
  protected readonly store = inject(AtendimentoStore);
  private readonly exameService = inject(ExameService);
  private readonly arquivos = inject(ArquivoService);
  private readonly fb = inject(FormBuilder);
  protected readonly tamanho = tamanhoLegivel;

  protected readonly form = this.fb.nonNullable.group({ nome: ['', Validators.required], info: [''] });
  /** Para limpar também o estado "enviado" (senão o campo vazio aparece em vermelho depois de registrar). */
  private readonly formDir = viewChild.required(FormGroupDirective);
  protected readonly escolhidos = signal<File[]>([]);
  protected readonly salvando = signal(false);
  protected readonly exames = computed(() => this.store.dados()?.exames ?? []);
  private readonly req = inject(RequisitosService);
  private readonly dialogos = inject(DialogosService);
  protected readonly pedidos = new FormControl<string[]>([], { nonNullable: true });
  protected readonly obsPedido = new FormControl('', { nonNullable: true });
  protected readonly solicitando = signal(false);

  protected situacao(e: Exame): string { return e.situacao ?? (e.anexos?.length ? 'Resultado disponível' : e.pendente ? 'Solicitado' : 'Realizado'); }
  protected tomSituacao(e: Exame): 'success' | 'warning' | 'neutral' | 'info' {
    const s = this.situacao(e);
    return s === 'Resultado disponível' ? 'success' : s === 'Cancelado' ? 'neutral' : s === 'Realizado' ? 'info' : 'warning';
  }
  protected solicitar(): void {
    const a = this.store.atendimento();
    if (!a || !this.pedidos.value.length) return;
    this.solicitando.set(true);
    this.req.solicitarExames(a.id, this.pedidos.value, this.obsPedido.value).subscribe({
      next: novos => {
        this.solicitando.set(false);
        this.pedidos.reset([]); this.obsPedido.reset('');
        this.store.dados.update(d => (d ? { ...d, exames: [...novos, ...d.exames] } : d));
        this.store.aviso(`${novos.length} exame(s) solicitado(s).`);
      },
      error: e => { this.solicitando.set(false); this.store.erro(e); },
    });
  }
  protected mudar(e: Exame, situacao: string, motivo?: string): void {
    this.req.situacaoExame(e.id, situacao, motivo).subscribe({ next: x => this.atualizar(x), error: err => this.store.erro(err) });
  }
  protected cancelar(e: Exame): void {
    this.dialogos.pedirTexto({ titulo: `Cancelar ${e.nome}`, rotulo: 'Motivo do cancelamento', confirmar: 'Cancelar exame', perigo: true })
      .pipe(filter((m): m is string => !!m)).subscribe(m => this.mudar(e, 'Cancelado', m));
  }
  protected validarPedido(e: Exame, aceita: boolean): void {
    if (aceita) { this.req.validarPedido(e.id, true).subscribe({ next: x => this.atualizar(x), error: err => this.store.erro(err) }); return; }
    this.dialogos.pedirTexto({ titulo: `Recusar o pedido de ${e.nome}`, rotulo: 'Motivo da recusa', confirmar: 'Recusar', perigo: true })
      .pipe(filter((m): m is string => !!m), switchMap(m => this.req.validarPedido(e.id, false, m))).subscribe({ next: x => this.atualizar(x), error: err => this.store.erro(err) });
  }

  protected readonly catalogo = toSignal(inject(CatalogoService).listar('examesCatalogo', true).pipe(catchError(() => of([] as ItemLista[]))), { initialValue: [] as ItemLista[] });
  private readonly texto = toSignal(this.form.controls.nome.valueChanges.pipe(startWith(''), map(v => semAcento(v))), { initialValue: '' });
  protected readonly sugestoes = computed(() => this.catalogo().filter(e => !this.texto() || semAcento(e.nome).includes(this.texto())).slice(0, 30));

  protected escolher(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const novos = Array.from(input.files ?? []);
    input.value = '';
    this.escolhidos.update(l => [...l, ...novos]);
  }
  protected tirar(i: number): void { this.escolhidos.update(l => l.filter((_, j) => j !== i)); }

  protected registrar(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const a = this.store.atendimento();
    if (!a) return;
    const v = this.form.getRawValue();
    const arquivos = this.escolhidos();
    this.salvando.set(true);
    (arquivos.length ? this.arquivos.enviarResultados(arquivos) : of([])).pipe(
      switchMap(infos => this.exameService.criarComAnexos(
        { atendimentoId: a.id, nome: v.nome.trim(), info: v.info.trim(), pendente: !infos.length, icone: infos.length ? '' : 'hourglass_top' },
        infos.map(i => i.id),
      )),
    ).subscribe({
      next: e => {
        this.salvando.set(false);
        this.formDir().resetForm({ nome: '', info: '' });
        this.escolhidos.set([]);
        this.store.dados.update(d => (d ? { ...d, exames: [e, ...d.exames] } : d));
        this.store.aviso(e.anexos?.length ? 'Exame registrado com o resultado.' : 'Exame registrado. Anexe o resultado quando chegar.');
      },
      error: e => { this.salvando.set(false); this.store.aviso(mensagemDeFalha(e)); },
    });
  }

  protected atualizar(e: Exame): void {
    this.store.dados.update(d => (d ? { ...d, exames: d.exames.map(x => (x.id === e.id ? e : x)) } : d));
  }
}
