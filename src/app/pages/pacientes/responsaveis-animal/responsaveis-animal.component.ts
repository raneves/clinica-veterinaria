// RF-54: responsável principal, outros responsáveis com vínculo e histórico de trocas do principal.
// Usado no cadastro do paciente (novo e edição) e na abertura do atendimento.
import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Observable, catchError, filter, map, of, switchMap } from 'rxjs';
import { AtendimentoClinicoService } from '../../../core/api/atendimento-clinico.service';
import { RequisitosService } from '../../../core/api/requisitos.service';
import { ResponsavelService } from '../../../core/api/responsavel.service';
import { Responsavel } from '../../../core/models/clinica.models';
import { ResponsaveisDoAnimal } from '../../../core/models/requisitos.models';
import { mensagemDeErro } from '../../../core/util/http-error';
import { DialogosService } from '../../../shared/dialogs/dialogos.service';

@Component({
  selector: 'app-responsaveis-animal',
  imports: [DatePipe, FormsModule, MatAutocompleteModule, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule],
  templateUrl: './responsaveis-animal.component.html',
  styleUrl: './responsaveis-animal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResponsaveisAnimalComponent {
  private readonly req = inject(RequisitosService);
  private readonly clinico = inject(AtendimentoClinicoService);
  private readonly resp = inject(ResponsavelService);
  private readonly dialogos = inject(DialogosService);
  private readonly snack = inject(MatSnackBar);
  /** Sem id (paciente novo): a lista fica no formulário e é gravada junto com o cadastro (`outrosAlterados`). */
  readonly animalId = input<number | null>(null);
  readonly outrosAlterados = output<{ responsavelId: number; vinculo: string }[]>();
  /** Avisa o formulário do paciente: sem isso, salvar o cadastro depois da troca devolveria o principal antigo. */
  readonly principalTrocado = output<Responsavel>();
  protected readonly dados = signal<ResponsaveisDoAnimal | null>(null);
  protected readonly opcoes = signal<Responsavel[]>([]);
  protected readonly busca = signal('');
  protected readonly escolhido = signal<Responsavel | null>(null);
  protected readonly vinculo = signal('');
  protected readonly mostrar = (r: Responsavel | string | null) => (typeof r === 'string' ? r : r?.nome ?? '');

  constructor() {
    toObservable(this.animalId).pipe(switchMap(id => (id ? this.req.responsaveisDoAnimal(id) : this.novo()).pipe(catchError(() => of(null))))).subscribe(d => this.dados.set(d));
  }
  private novo(): Observable<ResponsaveisDoAnimal> {
    return this.clinico.dominios$.pipe(map(d => ({ principal: null, outros: [], historico: [], vinculos: d.vinculosResponsavel })));
  }
  /** Paciente ainda não gravado: muda a lista na tela e avisa o formulário. */
  private alterarLocal(outros: ResponsaveisDoAnimal['outros']): void {
    this.aplicar({ ...this.dados()!, outros });
    this.outrosAlterados.emit(outros.map(({ responsavelId, vinculo }) => ({ responsavelId, vinculo })));
  }
  protected buscar(q: string | Responsavel): void {
    if (typeof q !== 'string') return;
    this.busca.set(q); this.escolhido.set(null);
    if (q.trim().length < 2) { this.opcoes.set([]); return; }
    this.resp.listar({ q, pagina: 1, tamanho: 8, ordenarPor: 'nome' }).pipe(catchError(() => of(null))).subscribe(p => this.opcoes.set(p?.itens ?? []));
  }
  private aplicar(d: ResponsaveisDoAnimal): void { this.dados.set(d); this.busca.set(''); this.escolhido.set(null); this.vinculo.set(''); }
  private erro(e: unknown): void { this.snack.open(mensagemDeErro(e), 'Fechar', { duration: 6000 }); }
  protected incluir(): void {
    const r = this.escolhido(), id = this.animalId();
    if (!r) return;
    if (!id) {
      const outros = (this.dados()?.outros ?? []).filter(o => o.responsavelId !== r.id);
      this.alterarLocal([...outros, { responsavelId: r.id, vinculo: this.vinculo(), responsavel: r }]);
      return;
    }
    this.req.incluirResponsavel(id, r.id, this.vinculo()).subscribe({ next: d => this.aplicar(d), error: e => this.erro(e) });
  }
  protected retirar(id: number, nome: string): void {
    const animalId = this.animalId();
    if (!animalId) { this.alterarLocal((this.dados()?.outros ?? []).filter(o => o.responsavelId !== id)); return; }
    this.dialogos.confirmar({ titulo: 'Retirar responsável', mensagem: `Retirar ${nome} dos responsáveis deste paciente?`, confirmar: 'Retirar' })
      .pipe(filter(Boolean), switchMap(() => this.req.retirarResponsavel(animalId, id))).subscribe({ next: d => this.aplicar(d), error: e => this.erro(e) });
  }
  protected tornarPrincipal(id: number, nome: string): void {
    const animalId = this.animalId();
    if (!animalId) return;
    this.dialogos.pedirTexto({ titulo: `Tornar ${nome} o principal`, rotulo: 'Motivo da troca', confirmar: 'Trocar' }).pipe(filter((m): m is string => !!m),
      switchMap(m => this.req.trocarPrincipal(animalId, id, this.dados()?.vinculos[0] ?? 'Outro', m))).subscribe({ next: d => { this.aplicar(d); if (d.principal) this.principalTrocado.emit(d.principal); }, error: e => this.erro(e) });
  }
}
