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
import { RequisitosService } from '../../../../core/api/requisitos.service';
import { DialogosService } from '../../../../shared/dialogs/dialogos.service';
import { ArquivoService, tamanhoLegivel } from '../../../../core/api/arquivo.service';
import { CatalogoService } from '../../../../core/api/catalogo.service';
import { ExameService } from '../../../../core/api/prontuario.services';
import { ItemLista } from '../../../../core/models/atendimento.models';
import { Exame } from '../../../../core/models/clinica.models';
import { mensagemDeFalha } from '../../../../core/util/http-error';
import { AnexosExameComponent } from '../../../../shared/anexos-exame/anexos-exame.component';
import { StatusBadgeComponent } from '../../../../shared/status-badge/status-badge.component';
import { AtendimentoStore } from '../../atendimento.store';
import { NotasSecaoComponent } from '../notas-secao/notas-secao.component';
import { semAcento } from '../../../../core/util/texto';


@Component({
  selector: 'app-secao-exames-anexos',
  imports: [DatePipe, ReactiveFormsModule, MatAutocompleteModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressBarModule, MatSelectModule, MatTooltipModule, AnexosExameComponent, NotasSecaoComponent, StatusBadgeComponent],
  templateUrl: './secao-exames-anexos.component.html',
  styleUrls: ['../secoes.css', './secao-exames-anexos.component.css'],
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
