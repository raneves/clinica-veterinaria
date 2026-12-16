// RNF-05 e RF-47: trilha de auditoria, só leitura. Quem fez, quando, o quê e os valores antes e depois.
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { catchError, combineLatest, debounceTime, of, startWith, switchMap } from 'rxjs';
import { RequisitosService } from '../../core/api/requisitos.service';
import { EventoAuditoria } from '../../core/models/requisitos.models';
import { PageHeaderComponent } from '../../shared/page-header.component';

@Component({
  selector: 'app-auditoria',
  imports: [DatePipe, FormsModule, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatPaginatorModule, MatProgressBarModule, PageHeaderComponent],
  template: `
    <div class="pv-page">
      <app-page-header titulo="Trilha de auditoria" subtitulo="Registro de tudo o que foi criado, alterado ou exportado, com usuário, data e hora e os valores antes e depois. Não pode ser alterado."
                       [trilha]="[{ rotulo: 'Início', rota: '/inicio' }, { rotulo: 'Auditoria' }]" />
      <mat-card>
        <div class="filtros">
          <mat-form-field subscriptSizing="dynamic"><mat-label>De</mat-label><input matInput type="date" [ngModel]="de()" (ngModelChange)="de.set($event); pagina.set(1)"></mat-form-field>
          <mat-form-field subscriptSizing="dynamic"><mat-label>Até</mat-label><input matInput type="date" [ngModel]="ate()" (ngModelChange)="ate.set($event); pagina.set(1)"></mat-form-field>
          <mat-form-field subscriptSizing="dynamic"><mat-label>Usuário</mat-label><input matInput [ngModel]="usuario()" (ngModelChange)="usuario.set($event); pagina.set(1)"></mat-form-field>
          <mat-form-field subscriptSizing="dynamic"><mat-label>Prontuário ou paciente</mat-label><input matInput [ngModel]="prontuario()" (ngModelChange)="prontuario.set($event); pagina.set(1)" placeholder="Ex.: LDA-P-000319 ou nome"></mat-form-field>
          <mat-form-field subscriptSizing="dynamic"><mat-label>Ação</mat-label><input matInput [ngModel]="acao()" (ngModelChange)="acao.set($event); pagina.set(1)" placeholder="Ex.: exportou"></mat-form-field>
        </div>
        @if (dados() === undefined) { <mat-progress-bar mode="indeterminate" /> }
        @if (dados() === null) {
          <div class="pv-state erro" role="alert"><mat-icon>error</mat-icon><p>Não foi possível carregar a auditoria. Só o administrador tem acesso.</p></div>
        } @else if (dados(); as d) {
          <div class="pv-table-wrap">
            <table class="tabela">
              <thead><tr><th>Data e hora</th><th>Usuário</th><th>Ação</th><th>Registro</th><th>Antes e depois</th></tr></thead>
              <tbody>
                @for (e of d.itens; track e.id) {
                  <tr>
                    <td class="num">{{ e.dataHora | date: 'dd/MM/yyyy HH:mm:ss' }}</td>
                    <td>{{ e.usuario?.nome ?? '—' }}<span class="cell-sub">{{ e.perfil }}{{ e.clinicaId ? ' · ' + e.clinicaId.toUpperCase() : '' }}</span></td>
                    <td><b>{{ e.acao }}</b></td>
                    <td>{{ e.colecao }}@if (e.registroId) { #{{ e.registroId }} }@if (e.numero) { <span class="cell-sub">{{ e.numero }}</span> }
                      @if (e.animal) { <span class="cell-sub">{{ e.animal }} · {{ e.prontuario }}</span> }</td>
                    <td>@if (campos(e); as cs) {
                      <details><summary>{{ cs.length }} campo(s)</summary>
                        @for (c of cs; track c.nome) { <div class="campo"><b>{{ c.nome }}</b><span class="antes">{{ c.antes }}</span><mat-icon>arrow_forward</mat-icon><span class="depois">{{ c.depois }}</span></div> }
                      </details>
                    } @else { <span class="cell-sub">—</span> }</td>
                  </tr>
                } @empty { <tr><td colspan="5" class="vazio">Nenhum evento para estes filtros.</td></tr> }
              </tbody>
            </table>
          </div>
          <mat-paginator [length]="d.total" [pageSize]="50" [pageIndex]="pagina() - 1" (page)="mudarPagina($event)" [hidePageSize]="true" />
        }
      </mat-card>
    </div>
  `,
  styles: [`
    .filtros { display: flex; flex-wrap: wrap; gap: 12px; padding: 4px 4px 12px; mat-form-field { width: 190px; } }
    .tabela { width: 100%; border-collapse: collapse; font-size: 13.5px; th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--pv-border); vertical-align: top; } th { color: var(--pv-text-muted); font-weight: 500; }
      .vazio { text-align: center; color: var(--pv-text-muted); padding: 24px; } }
    .campo { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 4px; .antes { color: var(--pv-danger); text-decoration: line-through; max-width: 280px; overflow-wrap: anywhere; } .depois { color: var(--pv-success-fg, #146c2e); max-width: 280px; overflow-wrap: anywhere; } mat-icon { font-size: 16px; width: 16px; height: 16px; } }
    summary { cursor: pointer; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuditoriaComponent {
  private readonly req = inject(RequisitosService);
  protected readonly de = signal('');
  protected readonly ate = signal('');
  protected readonly usuario = signal('');
  protected readonly prontuario = signal('');
  protected readonly acao = signal('');
  protected readonly pagina = signal(1);

  protected readonly dados = toSignal(combineLatest([toObservable(this.de), toObservable(this.ate), toObservable(this.usuario), toObservable(this.prontuario), toObservable(this.acao), toObservable(this.pagina)]).pipe(
    debounceTime(300),
    switchMap(([de, ate, usuario, prontuario, acao, pagina]) => this.req.auditoria({ de, ate, usuario, prontuario, acao, pagina, limite: 50 }).pipe(catchError(() => of(null)), startWith(undefined))),
  ), { initialValue: undefined as { total: number; itens: EventoAuditoria[] } | null | undefined });

  protected mudarPagina(e: PageEvent): void { this.pagina.set(e.pageIndex + 1); }
  protected campos(e: EventoAuditoria): { nome: string; antes: string; depois: string }[] | null {
    if (!e.mudancas) return null;
    const txt = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));
    const lista = Object.entries(e.mudancas).map(([nome, v]) => ({ nome, antes: txt(v.antes), depois: txt(v.depois) }));
    return lista.length ? lista : null;
  }
}
