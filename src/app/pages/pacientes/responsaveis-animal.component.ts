// RF-54: responsável principal, outros responsáveis com vínculo e histórico de trocas do principal.
import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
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
import { catchError, filter, of, switchMap } from 'rxjs';
import { RequisitosService } from '../../core/api/requisitos.service';
import { ResponsavelService } from '../../core/api/responsavel.service';
import { Responsavel } from '../../core/models/clinica.models';
import { ResponsaveisDoAnimal } from '../../core/models/requisitos.models';
import { mensagemDeErro } from '../../core/util/http-error';
import { DialogosService } from '../../shared/dialogs/dialogos.service';

@Component({
  selector: 'app-responsaveis-animal',
  imports: [DatePipe, FormsModule, MatAutocompleteModule, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule],
  template: `
    @if (dados(); as d) {
      <mat-card>
        <mat-card-header><mat-card-title>Responsáveis pelo paciente</mat-card-title><mat-card-subtitle>O principal é quem assina e recebe os avisos. Os demais ficam vinculados ao prontuário.</mat-card-subtitle></mat-card-header>
        <mat-card-content>
          <ul class="lista">
            <li><mat-icon>star</mat-icon><span><b>{{ d.principal?.nome }}</b> <span class="cell-sub">principal</span></span></li>
            @for (o of d.outros; track o.responsavelId) {
              <li><mat-icon>person</mat-icon><span><b>{{ o.responsavel?.nome }}</b> <span class="cell-sub">{{ o.vinculo }}</span></span>
                <button mat-button type="button" (click)="tornarPrincipal(o.responsavelId, o.responsavel?.nome ?? '')">Tornar principal</button>
                <button mat-icon-button type="button" (click)="retirar(o.responsavelId, o.responsavel?.nome ?? '')" [attr.aria-label]="'Retirar ' + o.responsavel?.nome"><mat-icon>close</mat-icon></button></li>
            }
          </ul>
          <div class="novo">
            <mat-form-field subscriptSizing="dynamic"><mat-label>Incluir responsável</mat-label>
              <input matInput [ngModelOptions]="{ standalone: true }" [ngModel]="busca()" (ngModelChange)="buscar($event)" [matAutocomplete]="auto" placeholder="Nome ou CPF">
              <mat-autocomplete #auto="matAutocomplete" (optionSelected)="escolhido.set($event.option.value)" [displayWith]="mostrar">
                @for (r of opcoes(); track r.id) { <mat-option [value]="r">{{ r.nome }}</mat-option> }
              </mat-autocomplete></mat-form-field>
            <mat-form-field subscriptSizing="dynamic"><mat-label>Vínculo</mat-label>
              <mat-select [ngModelOptions]="{ standalone: true }" [ngModel]="vinculo()" (ngModelChange)="vinculo.set($event)">@for (v of d.vinculos; track v) { <mat-option [value]="v">{{ v }}</mat-option> }</mat-select></mat-form-field>
            <button mat-stroked-button type="button" (click)="incluir()" [disabled]="!escolhido() || !vinculo()"><mat-icon>person_add</mat-icon>Incluir</button>
          </div>
          @if (d.historico.length) {
            <details><summary>Histórico do responsável principal ({{ d.historico.length }})</summary>
              <ul class="hist">@for (h of d.historico; track h.em) { <li>{{ h.em | date: 'dd/MM/yyyy HH:mm' }} · {{ h.por.nome }} · {{ h.anterior ?? '—' }} → <b>{{ h.novo }}</b>@if (h.motivo) { · {{ h.motivo }} }</li> }</ul>
            </details>
          }
        </mat-card-content>
      </mat-card>
    }
  `,
  styles: [`.lista, .hist { list-style: none; margin: 0 0 12px; padding: 0; li { display: flex; gap: 8px; align-items: center; padding: 4px 0; } } .novo { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; mat-form-field { width: 260px; } } .hist { font-size: 13px; color: var(--pv-text-muted); } summary { cursor: pointer; }`],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResponsaveisAnimalComponent {
  private readonly req = inject(RequisitosService);
  private readonly resp = inject(ResponsavelService);
  private readonly dialogos = inject(DialogosService);
  private readonly snack = inject(MatSnackBar);
  readonly animalId = input.required<number>();
  protected readonly dados = signal<ResponsaveisDoAnimal | null>(null);
  protected readonly opcoes = signal<Responsavel[]>([]);
  protected readonly busca = signal('');
  protected readonly escolhido = signal<Responsavel | null>(null);
  protected readonly vinculo = signal('');
  protected readonly mostrar = (r: Responsavel | string | null) => (typeof r === 'string' ? r : r?.nome ?? '');

  constructor() {
    toObservable(this.animalId).pipe(switchMap(id => this.req.responsaveisDoAnimal(id).pipe(catchError(() => of(null))))).subscribe(d => this.dados.set(d));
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
    const r = this.escolhido();
    if (r) this.req.incluirResponsavel(this.animalId(), r.id, this.vinculo()).subscribe({ next: d => this.aplicar(d), error: e => this.erro(e) });
  }
  protected retirar(id: number, nome: string): void {
    this.dialogos.confirmar({ titulo: 'Retirar responsável', mensagem: `Retirar ${nome} dos responsáveis deste paciente?`, confirmar: 'Retirar' })
      .pipe(filter(Boolean), switchMap(() => this.req.retirarResponsavel(this.animalId(), id))).subscribe({ next: d => this.aplicar(d), error: e => this.erro(e) });
  }
  protected tornarPrincipal(id: number, nome: string): void {
    this.dialogos.pedirTexto({ titulo: `Tornar ${nome} o principal`, rotulo: 'Motivo da troca', confirmar: 'Trocar' }).pipe(filter((m): m is string => !!m),
      switchMap(m => this.req.trocarPrincipal(this.animalId(), id, this.dados()?.vinculos[0] ?? 'Outro', m))).subscribe({ next: d => this.aplicar(d), error: e => this.erro(e) });
  }
}
